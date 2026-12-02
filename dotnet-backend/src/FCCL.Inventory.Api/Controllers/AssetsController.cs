using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;
using System.Text.Json.Nodes;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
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
        if (string.IsNullOrWhiteSpace(asset.Model))
        {
            return BadRequest(new { error = "Asset model is required." });
        }

        if (asset.PurchaseCost < 0)
        {
            return BadRequest(new { error = "PurchaseCost must be a non-negative number." });
        }

        if (string.IsNullOrWhiteSpace(asset.AssetTag))
        {
            asset.AssetTag = $"AST-{DateTime.UtcNow.Year}-{new Random().Next(1000, 9999)}";
        }

        if (asset.PlantId == Guid.Empty || !await _db.Plants.AnyAsync(p => p.Id == asset.PlantId))
        {
            var defaultPlant = await _db.Plants.FirstOrDefaultAsync();
            if (defaultPlant != null)
            {
                asset.PlantId = defaultPlant.Id;
            }
        }

        _db.Assets.Add(asset);
        await _db.SaveChangesAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Registered Asset",
            EntityType = "Asset",
            EntityId = asset.Id,
            PlantId = asset.PlantId,
            ChangeSummary = $"Registered device {asset.AssetTag} ({asset.Model}, SN: {asset.SerialNumber})"
        });
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetAsset), new { id = asset.Id }, asset);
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

        // Apply updates
        existingAsset.Model = updatedAsset.Model;
        existingAsset.SerialNumber = updatedAsset.SerialNumber;
        existingAsset.Status = updatedAsset.Status;
        existingAsset.Location = updatedAsset.Location;
        existingAsset.PurchaseCost = updatedAsset.PurchaseCost;
        // ... update other fields ...

        await _db.SaveChangesAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Updated Asset",
            EntityType = "Asset",
            EntityId = existingAsset.Id,
            PlantId = existingAsset.PlantId,
            ChangeSummary = $"Updated asset {existingAsset.AssetTag} ({existingAsset.Model})"
        });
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
