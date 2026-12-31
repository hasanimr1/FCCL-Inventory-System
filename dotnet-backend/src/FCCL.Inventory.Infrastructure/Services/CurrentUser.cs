using System.Security.Claims;
using FCCL.Inventory.Domain.Interfaces;
using Microsoft.AspNetCore.Http;

namespace FCCL.Inventory.Infrastructure.Services;

public class CurrentUser : ICurrentUser
{
    private readonly IHttpContextAccessor _httpContextAccessor;

    public CurrentUser(IHttpContextAccessor httpContextAccessor)
    {
        _httpContextAccessor = httpContextAccessor;
    }

    public Guid UserId
    {
        get
        {
            var idClaim = _httpContextAccessor.HttpContext?.User?.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            return Guid.TryParse(idClaim, out var id) ? id : Guid.Empty;
        }
    }

    public string Role =>
        _httpContextAccessor.HttpContext?.User?.FindFirst(ClaimTypes.Role)?.Value ?? string.Empty;

    public bool IsAuthenticated =>
        _httpContextAccessor.HttpContext?.User?.Identity?.IsAuthenticated == true;

    public bool IsSystemAdmin =>
        Role.Equals("Admin", StringComparison.OrdinalIgnoreCase);

    public bool HasAllPlantAccess =>
        IsSystemAdmin ||
        (_httpContextAccessor.HttpContext?.User?.Claims
            .Any(c => c.Type.Equals("plantScope", StringComparison.OrdinalIgnoreCase) &&
                      c.Value.Equals("all", StringComparison.OrdinalIgnoreCase)) ?? false);

    public IReadOnlySet<Guid> PlantIds
    {
        get
        {
            var set = new HashSet<Guid>();
            var claims = _httpContextAccessor.HttpContext?.User?.Claims
                .Where(c => c.Type.Equals("plantId", StringComparison.OrdinalIgnoreCase));
            if (claims != null)
            {
                foreach (var claim in claims)
                {
                    if (Guid.TryParse(claim.Value, out var plantId))
                    {
                        set.Add(plantId);
                    }
                }
            }
            return set;
        }
    }
}
