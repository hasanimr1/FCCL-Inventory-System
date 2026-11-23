using FCCL.Inventory.Application.DTOs;
using FCCL.Inventory.Application.Interfaces;
using FCCL.Inventory.Domain.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace FCCL.Inventory.Application.Services;

public class AuditTrailService : IAuditTrailService
{
    private readonly IApplicationDbContext _context;

    public AuditTrailService(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<IEnumerable<AuditLogDto>> GetAuditLogsAsync(Guid plantId, DateTime? from = null, DateTime? to = null)
    {
        var query = _context.AuditLogs.Where(x => x.PlantId == plantId);

        if (from.HasValue) query = query.Where(x => x.Timestamp >= from.Value);
        if (to.HasValue) query = query.Where(x => x.Timestamp <= to.Value);

        return await query.Select(x => new AuditLogDto
        {
            Id = x.Id,
            ActorId = x.ActorId,
            ActorRole = x.ActorRole,
            Timestamp = x.Timestamp,
            Action = x.Action,
            EntityType = x.EntityType,
            EntityId = x.EntityId,
            PlantId = x.PlantId,
            OldValue = x.OldValue,
            NewValue = x.NewValue,
            ChangeSummary = x.ChangeSummary,
            IsSystemAction = x.IsSystemAction
        }).ToListAsync();
    }
}
