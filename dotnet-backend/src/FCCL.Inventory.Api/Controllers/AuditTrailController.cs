using FCCL.Inventory.Api.Authorization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/audit-logs")]
[Authorize]
[RequireEndpointPermission("audit-logs")]
public class AuditTrailController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUser _currentUser;

    public AuditTrailController(IApplicationDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<IActionResult> GetAuditLogs(
        [FromQuery] int? entityId,
        [FromQuery] string? actor,
        [FromQuery] string? entityTypes,
        [FromQuery] string? action,
        [FromQuery] string? search,
        [FromQuery] int? page,
        [FromQuery] int? pageSize)
    {
        var query = _db.AuditLogs.AsQueryable();

        if (entityId.HasValue)
        {
            query = query.Where(l => l.EntityId == entityId.Value);
        }

        if (!string.IsNullOrWhiteSpace(actor))
        {
            query = query.Where(l => l.ActorId == actor);
        }

        if (!string.IsNullOrWhiteSpace(entityTypes))
        {
            var types = entityTypes.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            query = query.Where(l => types.Contains(l.EntityType));
        }

        if (!string.IsNullOrWhiteSpace(action))
        {
            query = query.Where(l => l.Action.Contains(action));
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            query = query.Where(l =>
                l.ActorId.Contains(search) ||
                l.Action.Contains(search) ||
                l.ChangeSummary!.Contains(search));
        }

        var totalCount = await query.CountAsync();

        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var logs = await query
            .OrderByDescending(l => l.Timestamp)
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync();

        return Ok(new {
            TotalCount = totalCount,
            Logs = logs
        });
    }

    [HttpPost]
    public async Task<IActionResult> AddAuditLog([FromBody] AuditLog log)
    {
        if (string.IsNullOrWhiteSpace(log.Action))
        {
            return BadRequest(new { error = "Audit log action is required." });
        }

        log.Timestamp = DateTime.UtcNow;
        if (string.IsNullOrWhiteSpace(log.ActorId))
        {
            log.ActorId = _currentUser.UserId.ToString();
            log.ActorRole = _currentUser.Role;
        }
        log.PlantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser, log.PlantId);

        _db.AuditLogs.Add(log);
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetAuditLogs), new { id = log.Id }, log);
    }
}
