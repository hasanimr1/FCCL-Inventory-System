using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace FCCL.Inventory.Api.Controllers;

internal static class ControllerHelpers
{
    public static async Task<Guid> ResolvePlantIdAsync(
        IApplicationDbContext db,
        ICurrentUser currentUser,
        Guid? requestedPlantId = null)
    {
        if (requestedPlantId.HasValue &&
            requestedPlantId.Value != Guid.Empty &&
            await db.Plants.AnyAsync(p => p.Id == requestedPlantId.Value))
        {
            return requestedPlantId.Value;
        }

        if (currentUser.PlantIds.Count > 0)
        {
            var userPlant = currentUser.PlantIds.First();
            if (await db.Plants.AnyAsync(p => p.Id == userPlant))
            {
                return userPlant;
            }
        }

        return await db.Plants.Select(p => p.Id).FirstOrDefaultAsync();
    }

    public static void QueueAuditLog(
        IApplicationDbContext db,
        ICurrentUser currentUser,
        string action,
        string entityType,
        int entityId,
        Guid plantId,
        string changeSummary)
    {
        db.AuditLogs.Add(new AuditLog
        {
            ActorId = currentUser.UserId != Guid.Empty ? currentUser.UserId.ToString() : "system",
            ActorRole = string.IsNullOrWhiteSpace(currentUser.Role) ? "System" : currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            PlantId = plantId,
            ChangeSummary = changeSummary
        });
    }
}
