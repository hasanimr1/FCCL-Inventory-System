using Microsoft.AspNetCore.Identity;

namespace FCCL.Inventory.Domain.Entities;

public class ApplicationUser : IdentityUser
{
    public string FullName { get; set; } = string.Empty;
    public string Designation { get; set; } = string.Empty;
    public string PlantId { get; set; } = string.Empty;
    public string Department { get; set; } = "IT Infrastructure";
    public bool IsActive { get; set; } = true;
    public int FailedAttempts { get; set; }
    public DateTime? LockedUntil { get; set; }
    public string PinSalt { get; set; } = string.Empty;
    public string PinDigitHashesJson { get; set; } = string.Empty;
    public string PinDigitHashes { get; set; } = string.Empty;
    public string EndpointPermissionsJson { get; set; } = "{}";
    public bool IsLoggedIn { get; set; }
    public DateTime? LastLoginAt { get; set; }
    public DateTime? LastActivityAt { get; set; }
}
