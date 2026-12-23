using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace FCCL.Inventory.Api.Authorization;

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = false)]
public sealed class RequireEndpointPermissionAttribute : TypeFilterAttribute
{
    public RequireEndpointPermissionAttribute(string endpointKey)
        : base(typeof(RequireEndpointPermissionFilter))
    {
        Arguments = [endpointKey];
    }
}

public sealed class RequireEndpointPermissionFilter : IAsyncAuthorizationFilter
{
    private readonly string _endpointKey;
    private readonly UserManager<ApplicationUser> _userManager;

    public RequireEndpointPermissionFilter(string endpointKey, UserManager<ApplicationUser> userManager)
    {
        _endpointKey = endpointKey;
        _userManager = userManager;
    }

    public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
    {
        var principal = context.HttpContext.User;
        if (principal?.Identity?.IsAuthenticated != true)
        {
            context.Result = new UnauthorizedObjectResult(new
            {
                error = "Authentication required."
            });
            return;
        }

        // System Admin and Admin always retain full access
        if (principal.IsInRole("System Admin") || principal.IsInRole("Admin"))
        {
            return;
        }

        var userId = principal.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? principal.FindFirstValue(JwtRegisteredClaimNames.Sub);

        if (string.IsNullOrEmpty(userId))
        {
            context.Result = new UnauthorizedObjectResult(new
            {
                error = "Invalid authentication token."
            });
            return;
        }

        var user = await _userManager.FindByIdAsync(userId);
        if (user == null || !user.IsActive)
        {
            context.Result = new ObjectResult(new
            {
                error = "This account is inactive or no longer exists."
            })
            { StatusCode = StatusCodes.Status403Forbidden };
            return;
        }

        var roles = await _userManager.GetRolesAsync(user);
        if (roles.Contains("System Admin") || roles.Contains("Admin"))
        {
            return;
        }

        if (!EndpointPermissionCatalog.HasPermission(user, _endpointKey))
        {
            context.Result = new ObjectResult(new
            {
                error = $"Access denied. You do not have permission to access '{_endpointKey}'. Contact your System Admin.",
                endpoint = _endpointKey
            })
            { StatusCode = StatusCodes.Status403Forbidden };
        }
    }
}
