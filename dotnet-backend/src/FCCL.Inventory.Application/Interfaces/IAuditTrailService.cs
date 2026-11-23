using FCCL.Inventory.Application.DTOs;

namespace FCCL.Inventory.Application.Interfaces;

public interface IAuditTrailService
{
    Task<IEnumerable<AuditLogDto>> GetAuditLogsAsync(Guid plantId, DateTime? from = null, DateTime? to = null);
}
