using FCCL.Inventory.Api.Authorization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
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
    private readonly UserManager<ApplicationUser> _userManager;

    public AuditTrailController(
        IApplicationDbContext db,
        ICurrentUser currentUser,
        UserManager<ApplicationUser> userManager)
    {
        _db = db;
        _currentUser = currentUser;
        _userManager = userManager;
    }

    [HttpGet]
    public async Task<IActionResult> GetAuditLogs(
        [FromQuery] int? entityId,
        [FromQuery] string? actor,
        [FromQuery] string? entityTypes,
        [FromQuery] string? action,
        [FromQuery] string? search,
        [FromQuery] int? page,
        [FromQuery] int? pageSize,
        CancellationToken ct = default)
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

        var totalCount = await query.CountAsync(ct);

        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var logs = await query
            .OrderByDescending(l => l.Timestamp)
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync(ct);

        var allUsers = await _userManager.Users
            .Select(u => new { u.Id, u.FullName, u.UserName })
            .ToListAsync(ct);
        var userMap = allUsers.ToDictionary(u => u.Id, u =>
            !string.IsNullOrWhiteSpace(u.FullName) ? $"{u.FullName} ({u.UserName})" : (u.UserName ?? u.Id));

        var enriched = logs.Select(l => new
        {
            l.Id,
            ActorId = l.ActorId,
            Actor = userMap.TryGetValue(l.ActorId, out var displayName)
                ? displayName
                : (l.ActorId == "00000000-0000-0000-0000-000000000000" || string.IsNullOrWhiteSpace(l.ActorId)
                    ? "System"
                    : l.ActorId),
            ActorRole = string.IsNullOrWhiteSpace(l.ActorRole) ? "System" : l.ActorRole,
            Timestamp = DateTime.SpecifyKind(l.Timestamp, DateTimeKind.Utc).ToString("O"),
            l.Action,
            l.EntityType,
            l.EntityId,
            l.PlantId,
            l.OldValue,
            l.NewValue,
            l.ChangeSummary,
            l.IsSystemAction
        }).ToList();

        return Ok(new
        {
            TotalCount = totalCount,
            Logs = enriched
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
        log.ActorId = _currentUser.UserId != Guid.Empty ? _currentUser.UserId.ToString() : "system";
        log.ActorRole = string.IsNullOrWhiteSpace(_currentUser.Role) ? "System" : _currentUser.Role;
        log.IsSystemAction = false;
        log.PlantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser, log.PlantId);

        _db.AuditLogs.Add(log);
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetAuditLogs), new { id = log.Id }, log);
    }
}
