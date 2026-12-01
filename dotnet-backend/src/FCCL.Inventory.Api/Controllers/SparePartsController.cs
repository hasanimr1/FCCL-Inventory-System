using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;
using System.Text.Json.Nodes;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/spare-parts")]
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
    public async Task<IActionResult> GetAll([FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var query = _db.SpareParts.AsQueryable();

        var totalCount = await query.CountAsync();

        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var parts = await query
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync();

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

        _db.SpareParts.Add(part);
        await _db.SaveChangesAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Registered Spare Part",
            EntityType = "SparePart",
            EntityId = part.Id,
            PlantId = part.PlantId,
            ChangeSummary = $"Registered spare part {part.Name} ({part.SKU})"
        });
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetById), new { id = part.Id }, part);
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

        // Apply updates
        existingPart.Name = updatedPart.Name;
        existingPart.SKU = updatedPart.SKU;
        existingPart.Category = updatedPart.Category;
        existingPart.CurrentQuantity = updatedPart.CurrentQuantity;
        existingPart.MinimumThreshold = updatedPart.MinimumThreshold;
        existingPart.UnitPrice = updatedPart.UnitPrice;
        existingPart.ShelfLocation = updatedPart.ShelfLocation;

        await _db.SaveChangesAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Updated Spare Part",
            EntityType = "SparePart",
            EntityId = existingPart.Id,
            PlantId = existingPart.PlantId,
            ChangeSummary = $"Updated spare part {existingPart.Name} ({existingPart.SKU})"
        });
        await _db.SaveChangesAsync();

        return Ok(existingPart);
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id)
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
            return NotFound(new { error = $"Spare part '{id}' not found." });
        }

        _db.SpareParts.Remove(part);
        await _db.SaveChangesAsync();

        return NoContent();
    }
}
