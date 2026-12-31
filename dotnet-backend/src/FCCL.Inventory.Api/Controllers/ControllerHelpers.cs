using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace FCCL.Inventory.Api.Controllers;

internal static class ControllerHelpers
{
    public static async Task<Guid> ResolvePlantIdAsync(
        IApplicationDbContext db,
        ICurrentUser currentUser,
        Guid? requestedPlantId = null,
        string? requestedPlantKey = null)
    {
        if (currentUser.IsAuthenticated && !currentUser.HasAllPlantAccess && currentUser.PlantIds.Count > 0)
        {
            var scopedPlant = currentUser.PlantIds.First();
            if (await db.Plants.AnyAsync(p => p.Id == scopedPlant))
            {
                return scopedPlant;
            }
        }

        if (!string.IsNullOrWhiteSpace(requestedPlantKey))
        {
            var key = requestedPlantKey.Trim();
            if (Guid.TryParse(key, out var parsedGuid) && parsedGuid != Guid.Empty &&
                await db.Plants.AnyAsync(p => p.Id == parsedGuid))
            {
                return parsedGuid;
            }

            var def = FCCL.Inventory.Infrastructure.Persistence.PlantCatalog.FindDefinition(key);
            if (def != null)
            {
                var matched = await db.Plants.FirstOrDefaultAsync(p => p.Code == def.Code || p.Id == def.DefaultId)
                    ?? (def.Slug == "plant-1" ? await db.Plants.FirstOrDefaultAsync(p => p.Code == "MAIN") : null);
                if (matched != null) return matched.Id;
            }
        }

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

        var defaultPlant = await db.Plants.IgnoreQueryFilters().FirstOrDefaultAsync(p => p.Code == "FCCL-JBT");
        if (defaultPlant != null) return defaultPlant.Id;

        return await db.Plants.IgnoreQueryFilters().Select(p => p.Id).FirstOrDefaultAsync();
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
