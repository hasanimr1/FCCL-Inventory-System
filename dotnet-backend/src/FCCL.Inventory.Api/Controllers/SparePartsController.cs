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
[Route("api/spare-parts")]
[Authorize]
[RequireEndpointPermission("spare-parts")]
public class SparePartsController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUser _currentUser;

    public SparePartsController(IApplicationDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? page, [FromQuery] int? pageSize, CancellationToken ct = default)
    {
        var query = _db.SpareParts.AsQueryable();

        var totalCount = await query.CountAsync(ct);

        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var parts = await query
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync(ct);

        return Ok(new {
            TotalCount = totalCount,
            SpareParts = parts
        });
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(string id)
    {
        SparePart? part = null;
        if (int.TryParse(id, out int intId))
        {
            part = await _db.SpareParts.FirstOrDefaultAsync(s => s.Id == intId);
        }

        if (part == null)
        {
            part = await _db.SpareParts.FirstOrDefaultAsync(s => s.SKU == id);
        }

        if (part == null)
        {
            return NotFound(new { error = $"Spare part with id or SKU '{id}' not found." });
        }

        return Ok(part);
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] SparePart part)
    {
        if (string.IsNullOrWhiteSpace(part.Name))
        {
            return BadRequest(new { error = "Spare part name is required." });
        }
        if (part.CurrentQuantity < 0 || part.MinimumThreshold < 0 || part.UnitPrice < 0)
        {
            return BadRequest(new { error = "Stock quantities and unit price cannot be negative." });
        }

        if (string.IsNullOrWhiteSpace(part.SKU))
        {
            part.SKU = $"SKU-{DateTime.UtcNow.Year}-{Random.Shared.Next(1000, 9999)}";
        }
        part.SKU = part.SKU.Trim();
        part.Name = part.Name.Trim();
        part.LastRestocked ??= DateTime.UtcNow;
        part.PlantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser, part.PlantId);

        if (!string.IsNullOrWhiteSpace(part.Vendor) && int.TryParse(part.Vendor, out int vId))
        {
            var ven = await _db.Vendors.FindAsync(vId);
            if (ven != null) part.Vendor = ven.Name;
        }

        if (await _db.SpareParts.AnyAsync(s => s.SKU == part.SKU && s.PlantId == part.PlantId))
        {
            return Conflict(new { error = $"Spare part with SKU '{part.SKU}' already exists." });
        }

        _db.SpareParts.Add(part);
        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Registered Spare Part", "StockItem", part.Id, part.PlantId,
            $"Registered spare part {part.Name} ({part.SKU})");
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetById), new { id = part.Id }, part);
    }

    [HttpPost("{id}/restock")]
    public async Task<IActionResult> Restock(string id, [FromBody] RestockSpareRequest request)
    {
        var part = await FindPartAsync(id);
        if (part == null) return NotFound(new { error = $"Spare part '{id}' not found." });
        if (request.Quantity <= 0) return BadRequest(new { error = "Restock quantity must be positive." });

        part.CurrentQuantity += request.Quantity;
        part.LastRestocked = DateTime.UtcNow;
        if (request.MinThreshold.HasValue && request.MinThreshold.Value >= 0)
        {
            part.MinimumThreshold = request.MinThreshold.Value;
        }

        _db.StockTransactions.Add(new StockTransaction
        {
            SparePartId = part.Id,
            PlantId = part.PlantId,
            Type = TransactionType.Receipt,
            Quantity = request.Quantity,
            Timestamp = DateTime.UtcNow,
            ActorId = _currentUser.UserId != Guid.Empty ? _currentUser.UserId.ToString() : "system",
            Reason = "Stock replenishment",
            PurchaseOrderReference = request.PoNumber
        });

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Restocked Spare Part", "SparePart", part.Id, part.PlantId,
            $"Restocked +{request.Quantity} units of {part.SKU} via {request.PoNumber}");
        await _db.SaveChangesAsync();

        return Ok(part);
    }

    [HttpPost("{id}/issue")]
    public async Task<IActionResult> Issue(string id, [FromBody] IssueSpareRequest request)
    {
        var part = await FindPartAsync(id);
        if (part == null) return NotFound(new { error = $"Spare part '{id}' not found." });
        if (request.Quantity <= 0) return BadRequest(new { error = "Issue quantity must be positive." });
        if (request.Quantity > part.CurrentQuantity)
        {
            return BadRequest(new
            {
                error = $"Insufficient stock for '{part.Name}' ({part.SKU}). Available: {part.CurrentQuantity}, requested: {request.Quantity}."
            });
        }

        part.CurrentQuantity -= request.Quantity;

        int? relatedAssetId = null;
        if (!string.IsNullOrWhiteSpace(request.AssetTag))
        {
            var asset = await _db.Assets.FirstOrDefaultAsync(a => a.AssetTag == request.AssetTag);
            relatedAssetId = asset?.Id;
        }

        _db.StockTransactions.Add(new StockTransaction
        {
            SparePartId = part.Id,
            PlantId = part.PlantId,
            Type = TransactionType.Issue,
            Quantity = request.Quantity,
            Timestamp = DateTime.UtcNow,
            ActorId = _currentUser.UserId != Guid.Empty ? _currentUser.UserId.ToString() : "system",
            Reason = request.Reason ?? string.Empty,
            RelatedAssetId = relatedAssetId
        });

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Issued Spare Part", "SparePart", part.Id, part.PlantId,
            $"Issued {request.Quantity} unit(s) of {part.SKU} to {request.AssetTag}");
        await _db.SaveChangesAsync();

        return Ok(part);
    }

    private async Task<SparePart?> FindPartAsync(string id)
    {
        if (int.TryParse(id, out int intId))
        {
            var byId = await _db.SpareParts.FirstOrDefaultAsync(s => s.Id == intId);
            if (byId != null) return byId;
        }
        return await _db.SpareParts.FirstOrDefaultAsync(s => s.SKU == id);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, [FromBody] SparePart updatedPart)
    {
        SparePart? existingPart = null;
        if (int.TryParse(id, out int intId))
        {
            existingPart = await _db.SpareParts.FirstOrDefaultAsync(s => s.Id == intId);
        }

        if (existingPart == null)
        {
            existingPart = await _db.SpareParts.FirstOrDefaultAsync(s => s.SKU == id);
        }

        if (existingPart == null)
        {
            return NotFound(new { error = $"Spare part '{id}' not found." });
        }

        if (updatedPart.CurrentQuantity < 0 || updatedPart.MinimumThreshold < 0 || updatedPart.UnitPrice < 0)
        {
            return BadRequest(new { error = "Stock quantities and unit price cannot be negative." });
        }

        if (!string.IsNullOrWhiteSpace(updatedPart.Name))
            existingPart.Name = updatedPart.Name.Trim();
        if (!string.IsNullOrWhiteSpace(updatedPart.SKU))
            existingPart.SKU = updatedPart.SKU.Trim();
        if (!string.IsNullOrWhiteSpace(updatedPart.Category))
            existingPart.Category = updatedPart.Category.Trim();
        if (updatedPart.Vendor != null)
            existingPart.Vendor = updatedPart.Vendor;
        existingPart.CurrentQuantity = updatedPart.CurrentQuantity;
        existingPart.MinimumThreshold = updatedPart.MinimumThreshold;
        existingPart.UnitPrice = updatedPart.UnitPrice;
        if (!string.IsNullOrWhiteSpace(updatedPart.Location))
            existingPart.Location = updatedPart.Location.Trim();

        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Updated Spare Part", "StockItem", existingPart.Id, existingPart.PlantId,
            $"Updated spare part {existingPart.Name} ({existingPart.SKU})");
        await _db.SaveChangesAsync();

        return Ok(existingPart);
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id)
    {
        var part = await FindPartAsync(id);
        if (part == null)
        {
            return NotFound(new { error = $"Spare part '{id}' not found." });
        }

        var transactions = await _db.StockTransactions.Where(t => t.SparePartId == part.Id).ToListAsync();
        if (transactions.Count > 0)
        {
            _db.StockTransactions.RemoveRange(transactions);
        }

        _db.SpareParts.Remove(part);
        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Deleted Spare Part", "StockItem", part.Id, part.PlantId,
            $"Deleted spare part {part.Name} ({part.SKU})");
        await _db.SaveChangesAsync();

        return NoContent();
    }
}

public record RestockSpareRequest(int Quantity, string? PoNumber, int? MinThreshold);
public record IssueSpareRequest(int Quantity, string? AssetTag, string? Reason);
