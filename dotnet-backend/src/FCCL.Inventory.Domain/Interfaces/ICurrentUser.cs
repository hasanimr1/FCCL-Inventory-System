namespace FCCL.Inventory.Domain.Interfaces;

public interface ICurrentUser
{
    Guid UserId { get; }
    string Role { get; }
    IReadOnlySet<Guid> PlantIds { get; }
    bool IsSystemAdmin { get; }
}
