using FCCL.Inventory.Api.Authorization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;
using FCCL.Inventory.Infrastructure.Helpers;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Globalization;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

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
        var query = _db.Assets
            .Include(a => a.AssignedEmployee)
            .AsQueryable();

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
            .OrderByDescending(a => a.Id)
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync();

        var response = new {
            TotalCount = totalCount,
            Assets = assets
        };

        var json = JsonSerializer.Serialize(response, new JsonSerializerOptions
        {
            ReferenceHandler = ReferenceHandler.IgnoreCycles
        });
        var etag = $"\"{ETagHelper.GenerateETag(json)}\"";
        Response.Headers.CacheControl = "private, no-cache";
        Response.Headers.ETag = etag;

        if (Request.Headers.IfNoneMatch == etag)
        {
            return StatusCode(304);
        }

        return Ok(response);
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
        if (await _db.Assets.IgnoreQueryFilters().AnyAsync(a => a.PlantId == asset.PlantId && a.AssetTag == asset.AssetTag))
        {
            return Conflict(new { error = $"Asset tag '{asset.AssetTag}' already exists at this plant." });
        }

        if (asset.RackId.HasValue)
        {
            if (asset.RackId.Value <= 0)
            {
                asset.RackId = null;
            }
            else
            {
                var (rackOk, rackStatus, rackError) = await ValidateRackPlacementAsync(asset, null);
                if (!rackOk)
                {
                    return StatusCode(rackStatus, new { error = rackError });
                }
            }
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

    [HttpPost("import")]
    public async Task<IActionResult> ImportCsv(IFormFile? file)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest(new { error = "A non-empty CSV file is required." });
        }

        var errors = new List<object>();
        var importedAssets = new List<Asset>();
        int totalRows = 0;

        using var stream = file.OpenReadStream();
        using var reader = new StreamReader(stream);
        var headerLine = await reader.ReadLineAsync();
        if (string.IsNullOrWhiteSpace(headerLine))
        {
            return BadRequest(new { error = "CSV file has no header row." });
        }

        var headers = BulkImportService.ParseCsvLine(headerLine)
            .Select(h => h.Trim())
            .ToList();

        int rowNumber = 1;
        while (!reader.EndOfStream)
        {
            var line = await reader.ReadLineAsync();
            rowNumber++;
            if (string.IsNullOrWhiteSpace(line)) continue;
            totalRows++;

            var cells = BulkImportService.ParseCsvLine(line);
            string GetCell(params string[] names)
            {
                for (int idx = 0; idx < headers.Count && idx < cells.Count; idx++)
                {
                    if (names.Any(n => headers[idx].Equals(n, StringComparison.OrdinalIgnoreCase)))
                        return cells[idx].Trim();
                }
                return string.Empty;
            }

            var model = GetCell("Model", "ModelName");
            var serial = GetCell("SerialNumber", "Serial");
            var tag = GetCell("AssetTag", "Tag");
            var type = GetCell("Type", "Category");
            var brand = GetCell("Brand");
            var location = GetCell("Location", "LocationRoom");
            var vendor = GetCell("Vendor");
            var costRaw = GetCell("PurchaseCost", "CostPKR", "Cost");
            var statusRaw = GetCell("Status");
            var plantRaw = GetCell("PlantId", "Plant", "PlantCode");

            if (string.IsNullOrWhiteSpace(model))
            {
                errors.Add(new { row = rowNumber, field = "Model", message = "Model is required." });
                continue;
            }
            if (string.IsNullOrWhiteSpace(serial))
            {
                errors.Add(new { row = rowNumber, field = "SerialNumber", message = "SerialNumber is required." });
                continue;
            }

            decimal cost = 0;
            if (!string.IsNullOrWhiteSpace(costRaw) &&
                (!decimal.TryParse(costRaw, NumberStyles.Any, CultureInfo.InvariantCulture, out cost) || cost < 0))
            {
                errors.Add(new { row = rowNumber, field = "PurchaseCost", message = "PurchaseCost must be a non-negative number." });
                continue;
            }

            var resolvedStatus = AssetStatus.InStock;
            if (!string.IsNullOrWhiteSpace(statusRaw))
            {
                if (!Enum.TryParse<AssetStatus>(statusRaw.Replace(" ", ""), true, out resolvedStatus))
                {
                    errors.Add(new { row = rowNumber, field = "Status", message = $"Invalid status '{statusRaw}'." });
                    continue;
                }
            }

            var resolvedTag = string.IsNullOrWhiteSpace(tag)
                ? $"AST-{DateTime.UtcNow.Year}-{Random.Shared.Next(10000, 99999)}"
                : tag;
            var resolvedPlant = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser, null, plantRaw);

            if (await _db.Assets.IgnoreQueryFilters().AnyAsync(a => a.PlantId == resolvedPlant && a.AssetTag == resolvedTag) ||
                importedAssets.Any(a => a.PlantId == resolvedPlant && a.AssetTag == resolvedTag))
            {
                errors.Add(new { row = rowNumber, field = "AssetTag", message = $"Duplicate AssetTag '{resolvedTag}'." });
                continue;
            }

            var newAsset = new Asset
            {
                AssetTag = resolvedTag,
                SerialNumber = serial,
                Type = string.IsNullOrWhiteSpace(type) ? "Server" : type,
                Brand = brand,
                Model = model,
                PlantId = resolvedPlant,
                Location = string.IsNullOrWhiteSpace(location) ? "Main Facility" : location,
                Vendor = string.IsNullOrWhiteSpace(vendor) ? null : vendor,
                Status = resolvedStatus,
                PurchaseDate = DateTime.UtcNow,
                PurchaseCost = cost
            };
            _db.Assets.Add(newAsset);
            importedAssets.Add(newAsset);
        }

        if (importedAssets.Count > 0)
        {
            await _db.SaveChangesAsync();
            var auditPlant = importedAssets[0].PlantId;
            ControllerHelpers.QueueAuditLog(
                _db, _currentUser,
                "Bulk Imported Assets", "Asset", importedAssets[0].Id, auditPlant,
                $"Imported {importedAssets.Count} asset(s) from CSV ({errors.Count} row(s) skipped)");
            await _db.SaveChangesAsync();
        }

        return Ok(new
        {
            importedCount = importedAssets.Count,
            skippedCount = errors.Count,
            totalRows,
            errors,
            importedAssets
        });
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

        Employee? employee = null;
        if (!string.IsNullOrWhiteSpace(request.EmployeeId))
        {
            if (int.TryParse(request.EmployeeId, out int empId))
            {
                employee = await _db.Employees.FirstOrDefaultAsync(e => e.Id == empId);
            }
            if (employee == null)
            {
                employee = await _db.Employees.FirstOrDefaultAsync(e => e.EmployeeNumber == request.EmployeeId);
            }
        }
        if (employee == null)
        {
            return BadRequest(new { error = $"Employee '{request.EmployeeId}' not found at this facility." });
        }

        asset.AssignedEmployeeId = employee.Id;
        asset.Status = AssetStatus.InUse;
        if (!string.IsNullOrWhiteSpace(request.Notes))
        {
            asset.Notes = request.Notes;
        }

        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Issued Asset", "Asset", asset.Id, asset.PlantId,
            $"Issued asset {asset.AssetTag} to {employee.Name} ({employee.EmployeeNumber})");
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

        if (updatedAsset.PurchaseCost < 0)
        {
            return BadRequest(new { error = "Purchase Cost must be a non-negative number." });
        }
        if (updatedAsset.PurchaseCost > 100000000)
        {
            return BadRequest(new { error = "Purchase Cost cannot exceed 100,000,000 PKR." });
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

        if (existingAsset.RackId.HasValue)
        {
            var (rackOk, rackStatus, rackError) = await ValidateRackPlacementAsync(existingAsset, existingAsset.Id);
            if (!rackOk)
            {
                return StatusCode(rackStatus, new { error = rackError });
            }
        }

        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Updated Asset", "Asset", existingAsset.Id, existingAsset.PlantId,
            $"Updated asset {existingAsset.AssetTag} ({existingAsset.Model})");
        await _db.SaveChangesAsync();

        return Ok(existingAsset);
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = "Admin")]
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

        var tag = asset.AssetTag;
        var model = asset.Model;
        var plantId = asset.PlantId;
        var assetId = asset.Id;
        _db.Assets.Remove(asset);
        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Deleted Asset", "Asset", assetId, plantId,
            $"Deleted asset {tag} ({model})");
        await _db.SaveChangesAsync();

        return NoContent();
    }

    private async Task<(bool Ok, int StatusCode, string? Error)> ValidateRackPlacementAsync(Asset candidate, int? excludeAssetId)
    {
        if (!candidate.RackId.HasValue) return (true, 200, null);

        var rack = await _db.Racks.IgnoreQueryFilters().FirstOrDefaultAsync(r => r.Id == candidate.RackId.Value);
        if (rack == null)
        {
            return (false, StatusCodes.Status400BadRequest, $"Referenced rack '{candidate.RackId.Value}' does not exist.");
        }

        double unitStart = candidate.RackUnitStart ?? 1.0;
        double unitHeight = candidate.RackUnitHeight ?? 1.0;
        if (unitStart < 1.0 || unitHeight <= 0)
        {
            return (false, StatusCodes.Status400BadRequest, "Rack unit start must be >= 1.0U and unit height must be > 0.");
        }

        double candStart = Math.Round(unitStart, 1);
        double candEnd = Math.Round(unitStart + unitHeight, 1);
        if (candEnd > rack.UHeight + 1)
        {
            return (false, StatusCodes.Status400BadRequest, $"Asset extends to {candEnd}U, exceeding maximum rack height of {rack.UHeight}U.");
        }

        string candidateFace = string.IsNullOrWhiteSpace(candidate.RackFace) ? "front" : candidate.RackFace.Trim().ToLowerInvariant();
        var peers = await _db.Assets
            .IgnoreQueryFilters()
            .Where(a => a.RackId == candidate.RackId.Value && (!excludeAssetId.HasValue || a.Id != excludeAssetId.Value))
            .ToListAsync();

        foreach (var peer in peers)
        {
            if (!peer.RackUnitStart.HasValue || !peer.RackUnitHeight.HasValue) continue;
            string peerFace = string.IsNullOrWhiteSpace(peer.RackFace) ? "front" : peer.RackFace.Trim().ToLowerInvariant();
            if (!peerFace.Equals(candidateFace, StringComparison.OrdinalIgnoreCase)) continue;

            double existStart = Math.Round(peer.RackUnitStart.Value, 1);
            double existEnd = Math.Round(peer.RackUnitStart.Value + peer.RackUnitHeight.Value, 1);
            if (Math.Max(candStart, existStart) < Math.Min(candEnd, existEnd))
            {
                return (false, StatusCodes.Status409Conflict,
                    $"Collision detected with {peer.AssetTag} occupying U{existStart} to U{existEnd} on {candidateFace} face.");
            }
        }

        return (true, 200, null);
    }
}

public record IssueAssetRequest(string EmployeeId, string? Notes, string? IssuedBy);
