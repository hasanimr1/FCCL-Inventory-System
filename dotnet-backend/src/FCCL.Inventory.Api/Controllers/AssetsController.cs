using FCCL.Inventory.Api.Authorization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;
using System.Text.Json.Nodes;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
[RequireEndpointPermission("assets")]
public class AssetsController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly INotificationService _notifications;
    private readonly ICurrentUser _currentUser;

    public AssetsController(IApplicationDbContext db, INotificationService notifications, ICurrentUser currentUser)
    {
        _db = db;
        _notifications = notifications;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<IActionResult> GetAssets([FromQuery] string? plantId, [FromQuery] string? search, [FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var query = _db.Assets.AsQueryable();

        if (!string.IsNullOrWhiteSpace(plantId) && !plantId.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            if (Guid.TryParse(plantId, out var pId))
            {
                query = query.Where(a => a.PlantId == pId);
            }
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            query = query.Where(a =>
                a.AssetTag.Contains(search) ||
                a.Model.Contains(search) ||
                a.SerialNumber.Contains(search) ||
                (a.AssignedEmployee != null && a.AssignedEmployee.Name.Contains(search)));
        }

        var totalCount = await query.CountAsync();

        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var assets = await query
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync();

        return Ok(new {
            TotalCount = totalCount,
            Assets = assets
        });
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetAsset(string id)
    {
        // Support searching by ID (if numeric) or AssetTag
        Asset? asset = null;
        if (int.TryParse(id, out int intId))
        {
            asset = await _db.Assets.FirstOrDefaultAsync(a => a.Id == intId);
        }

        if (asset == null)
        {
            asset = await _db.Assets.FirstOrDefaultAsync(a => a.AssetTag == id);
        }

        if (asset == null)
        {
            return NotFound(new { error = $"Asset with id or tag '{id}' not found." });
        }

        return Ok(asset);
    }

    [HttpPost]
    public async Task<IActionResult> CreateAsset([FromBody] Asset asset)
    {
        // Validate required fields
        if (string.IsNullOrWhiteSpace(asset.Model))
        {
            return BadRequest(new { error = "Asset model is required." });
        }
        if (asset.Model.Length > 100)
        {
            return BadRequest(new { error = "Asset model cannot exceed 100 characters." });
        }

        if (string.IsNullOrWhiteSpace(asset.SerialNumber))
        {
            return BadRequest(new { error = "Asset Serial Number is required." });
        }
        if (asset.SerialNumber.Length > 50)
        {
            return BadRequest(new { error = "Asset Serial Number cannot exceed 50 characters." });
        }

        if (asset.PurchaseCost < 0)
        {
            return BadRequest(new { error = "Purchase Cost must be a non-negative number." });
        }
        if (asset.PurchaseCost > 100000000) // arbitrary max limit
        {
            return BadRequest(new { error = "Purchase Cost cannot exceed 100,000,000 PKR." });
        }

        if (string.IsNullOrWhiteSpace(asset.AssetTag))
        {
            asset.AssetTag = $"AST-{DateTime.UtcNow.Year}-{new Random().Next(1000, 9999)}";
        }

        asset.PlantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser, asset.PlantId);
        if (asset.RackId.HasValue && (asset.RackId.Value <= 0 || !await _db.Racks.AnyAsync(r => r.Id == asset.RackId.Value)))
        {
            asset.RackId = null;
        }

        _db.Assets.Add(asset);
        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Registered Asset", "Asset", asset.Id, asset.PlantId,
            $"Registered device {asset.AssetTag} ({asset.Model}, SN: {asset.SerialNumber})");
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetAsset), new { id = asset.Id }, asset);
    }

    [HttpPost("{id}/issue")]
    public async Task<IActionResult> IssueAsset(string id, [FromBody] IssueAssetRequest request)
    {
        Asset? asset = null;
        if (int.TryParse(id, out int intId))
        {
            asset = await _db.Assets.FirstOrDefaultAsync(a => a.Id == intId);
        }
        if (asset == null)
        {
            asset = await _db.Assets.FirstOrDefaultAsync(a => a.AssetTag == id);
        }
        if (asset == null)
        {
            return NotFound(new { error = $"Asset '{id}' not found." });
        }

        if (int.TryParse(request.EmployeeId, out int empId) &&
            await _db.Employees.AnyAsync(e => e.Id == empId))
        {
            asset.AssignedEmployeeId = empId;
        }

        asset.Status = AssetStatus.InUse;
        if (!string.IsNullOrWhiteSpace(request.Notes))
        {
            asset.Notes = request.Notes;
        }

        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Issued Asset", "Asset", asset.Id, asset.PlantId,
            $"Issued asset {asset.AssetTag} to employee '{request.EmployeeId}'");
        await _db.SaveChangesAsync();

        return Ok(asset);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateAsset(string id, [FromBody] Asset updatedAsset)
    {
        Asset? existingAsset = null;
        if (int.TryParse(id, out int intId))
        {
            existingAsset = await _db.Assets.FirstOrDefaultAsync(a => a.Id == intId);
        }

        if (existingAsset == null)
        {
            existingAsset = await _db.Assets.FirstOrDefaultAsync(a => a.AssetTag == id);
        }

        if (existingAsset == null)
        {
            return NotFound(new { error = $"Asset with id or tag '{id}' not found." });
        }

        if (!string.IsNullOrWhiteSpace(updatedAsset.Model))
            existingAsset.Model = updatedAsset.Model;
        if (!string.IsNullOrWhiteSpace(updatedAsset.SerialNumber))
            existingAsset.SerialNumber = updatedAsset.SerialNumber;
        if (!string.IsNullOrWhiteSpace(updatedAsset.Type))
            existingAsset.Type = updatedAsset.Type;
        if (!string.IsNullOrWhiteSpace(updatedAsset.Brand))
            existingAsset.Brand = updatedAsset.Brand;
        if (!string.IsNullOrWhiteSpace(updatedAsset.Location))
            existingAsset.Location = updatedAsset.Location;
        if (updatedAsset.Vendor != null)
            existingAsset.Vendor = updatedAsset.Vendor;
        if (updatedAsset.PurchaseCost > 0)
            existingAsset.PurchaseCost = updatedAsset.PurchaseCost;
        if (updatedAsset.WarrantyEndDate.HasValue)
            existingAsset.WarrantyEndDate = updatedAsset.WarrantyEndDate;
        if (updatedAsset.AssignedEmployeeId.HasValue)
            existingAsset.AssignedEmployeeId = updatedAsset.AssignedEmployeeId;
        if (updatedAsset.RackId.HasValue)
            existingAsset.RackId = updatedAsset.RackId.Value > 0 ? updatedAsset.RackId : null;
        if (updatedAsset.RackUnitStart.HasValue)
            existingAsset.RackUnitStart = updatedAsset.RackUnitStart;
        if (updatedAsset.RackUnitHeight.HasValue)
            existingAsset.RackUnitHeight = updatedAsset.RackUnitHeight;
        if (updatedAsset.RackFace != null)
            existingAsset.RackFace = updatedAsset.RackFace;
        if (updatedAsset.Notes != null)
            existingAsset.Notes = updatedAsset.Notes;
        if (updatedAsset.CustomSpecifications != null)
            existingAsset.CustomSpecifications = updatedAsset.CustomSpecifications;
        existingAsset.Status = updatedAsset.Status;

        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Updated Asset", "Asset", existingAsset.Id, existingAsset.PlantId,
            $"Updated asset {existingAsset.AssetTag} ({existingAsset.Model})");
        await _db.SaveChangesAsync();

        return Ok(existingAsset);
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteAsset(string id)
    {
        Asset? asset = null;
        if (int.TryParse(id, out int intId))
        {
            asset = await _db.Assets.FirstOrDefaultAsync(a => a.Id == intId);
        }

        if (asset == null)
        {
            asset = await _db.Assets.FirstOrDefaultAsync(a => a.AssetTag == id);
        }

        if (asset == null)
        {
            return NotFound(new { error = $"Asset with id or tag '{id}' not found." });
        }

        _db.Assets.Remove(asset);
        await _db.SaveChangesAsync();

        return NoContent();
    }
}

public record IssueAssetRequest(string EmployeeId, string? Notes, string? IssuedBy);
