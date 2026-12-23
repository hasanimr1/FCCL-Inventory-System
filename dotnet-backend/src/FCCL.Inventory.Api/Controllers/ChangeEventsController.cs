using FCCL.Inventory.Api.Authorization;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/change-events")]
[Authorize]
[RequireEndpointPermission("change-events")]
public class ChangeEventsController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUser _currentUser;

    public ChangeEventsController(IApplicationDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] string? plantId,
        [FromQuery] string? status,
        [FromQuery] int? assetId,
        [FromQuery] int? page,
        [FromQuery] int? pageSize)
    {
        var query = _db.ChangeEvents.AsQueryable();

        if (!string.IsNullOrWhiteSpace(plantId) && !plantId.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            if (Guid.TryParse(plantId, out var pId))
                query = query.Where(c => c.PlantId == pId);
        }

        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("all", StringComparison.OrdinalIgnoreCase))
            query = query.Where(c => c.Status == status);

        if (assetId.HasValue)
            query = query.Where(c => c.AssetId == assetId.Value);

        var totalCount = await query.CountAsync();
        int pageNum = Math.Max(1, page ?? 1);
        int pSize = Math.Clamp(pageSize ?? 100, 1, 200);

        var changeEvents = await query
            .OrderByDescending(c => c.TimestampUtc)
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync();

        return Ok(new { TotalCount = totalCount, ChangeEvents = changeEvents });
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var evt = await _db.ChangeEvents.FirstOrDefaultAsync(c => c.Id == id);
        if (evt == null) return NotFound(new { error = $"Change event '{id}' not found." });
        return Ok(evt);
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] ChangeEvent evt)
    {
        if (string.IsNullOrWhiteSpace(evt.AssetTag))
            return BadRequest(new { error = "Asset tag is required." });
        if (string.IsNullOrWhiteSpace(evt.FieldChanged))
            return BadRequest(new { error = "Changed field is required." });

        evt.PlantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser, evt.PlantId);
        evt.TimestampUtc = evt.TimestampUtc == default ? DateTime.UtcNow : evt.TimestampUtc;

        if (evt.AssetId.HasValue && (evt.AssetId.Value <= 0 || !await _db.Assets.AnyAsync(a => a.Id == evt.AssetId.Value)))
        {
            var matchedAsset = await _db.Assets.FirstOrDefaultAsync(a => a.AssetTag == evt.AssetTag);
            evt.AssetId = matchedAsset?.Id;
        }
        else if (!evt.AssetId.HasValue)
        {
            var matchedAsset = await _db.Assets.FirstOrDefaultAsync(a => a.AssetTag == evt.AssetTag);
            evt.AssetId = matchedAsset?.Id;
        }

        if (evt.MatchedWorkOrderId.HasValue &&
            (evt.MatchedWorkOrderId.Value <= 0 || !await _db.WorkOrders.AnyAsync(w => w.Id == evt.MatchedWorkOrderId.Value)))
        {
            evt.MatchedWorkOrderId = null;
        }

        if (string.IsNullOrWhiteSpace(evt.Status))
            evt.Status = evt.IsAuthorized ? "Auto-Resolved" : "Requires Review";

        _db.ChangeEvents.Add(evt);
        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            evt.IsAuthorized ? "Authorized Hardware Change" : "Unauthorized Hardware Mutation Alert",
            "Asset", evt.AssetId ?? evt.Id, evt.PlantId,
            $"{evt.AssetTag}: {evt.FieldChanged} changed from '{evt.OldValue}' to '{evt.NewValue}'");
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetById), new { id = evt.Id }, evt);
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] ChangeEvent updated)
    {
        var existing = await _db.ChangeEvents.FirstOrDefaultAsync(c => c.Id == id);
        if (existing == null) return NotFound(new { error = $"Change event '{id}' not found." });

        if (!string.IsNullOrWhiteSpace(updated.Status))
            existing.Status = updated.Status;
        existing.IsAuthorized = updated.IsAuthorized;
        if (updated.TechnicianAttributed != null)
            existing.TechnicianAttributed = updated.TechnicianAttributed;
        if (updated.Notes != null)
            existing.Notes = updated.Notes;
        if (updated.MatchedWorkOrderId.HasValue &&
            await _db.WorkOrders.AnyAsync(w => w.Id == updated.MatchedWorkOrderId.Value))
        {
            existing.MatchedWorkOrderId = updated.MatchedWorkOrderId.Value;
        }

        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Updated Change Event", "Asset", existing.AssetId ?? existing.Id, existing.PlantId,
            $"Updated change event #{existing.Id} for {existing.AssetTag} (Status: {existing.Status})");
        await _db.SaveChangesAsync();

        return Ok(existing);
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var evt = await _db.ChangeEvents.FirstOrDefaultAsync(c => c.Id == id);
        if (evt == null) return NotFound(new { error = $"Change event '{id}' not found." });

        _db.ChangeEvents.Remove(evt);
        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Deleted Change Event", "Asset", evt.AssetId ?? evt.Id, evt.PlantId,
            $"Deleted change event #{evt.Id} for {evt.AssetTag}");
        await _db.SaveChangesAsync();

        return NoContent();
    }
}
