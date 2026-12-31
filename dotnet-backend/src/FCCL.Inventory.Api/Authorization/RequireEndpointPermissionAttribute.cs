using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using FCCL.Inventory.Api.Controllers;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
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
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUser _currentUser;

    public RequireEndpointPermissionFilter(
        string endpointKey,
        UserManager<ApplicationUser> userManager,
        IApplicationDbContext db,
        ICurrentUser currentUser)
    {
        _endpointKey = endpointKey;
        _userManager = userManager;
        _db = db;
        _currentUser = currentUser;
    }

    private async Task RecordAccessDeniedAsync(string summary)
    {
        try
        {
            var plantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser);
            if (plantId != Guid.Empty)
            {
                ControllerHelpers.QueueAuditLog(
                    _db,
                    _currentUser,
                    "Access Denied",
                    "Authorization",
                    0,
                    plantId,
                    summary);
                await _db.SaveChangesAsync();
            }
        }
        catch
        {
            // Never prevent 403 enforcement if audit persistence encounters an error
        }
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

        // Admin always retains full access
        if (principal.IsInRole("Admin"))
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
            await RecordAccessDeniedAsync($"403 Forbidden: inactive or missing user attempted {context.HttpContext.Request.Method} {context.HttpContext.Request.Path}");
            context.Result = new ObjectResult(new
            {
                error = "This account is inactive or no longer exists."
            })
            { StatusCode = StatusCodes.Status403Forbidden };
            return;
        }

        var roles = await _userManager.GetRolesAsync(user);
        if (roles.Contains("Admin"))
        {
            return;
        }

        if (!EndpointPermissionCatalog.HasPermission(user, _endpointKey))
        {
            await RecordAccessDeniedAsync($"403 Forbidden: user '{user.UserName}' lacks permission for endpoint '{_endpointKey}' ({context.HttpContext.Request.Method} {context.HttpContext.Request.Path})");
            context.Result = new ObjectResult(new
            {
                error = $"Access denied. You do not have permission to access '{_endpointKey}'. Contact your Admin.",
                endpoint = _endpointKey
            })
            { StatusCode = StatusCodes.Status403Forbidden };
            return;
        }

        // Auditors have strictly read-only access across all module endpoints
        if (roles.Contains("Auditor") &&
            !HttpMethods.IsGet(context.HttpContext.Request.Method) &&
            !HttpMethods.IsHead(context.HttpContext.Request.Method) &&
            !HttpMethods.IsOptions(context.HttpContext.Request.Method))
        {
            await RecordAccessDeniedAsync($"403 Forbidden: read-only Auditor '{user.UserName}' attempted write {context.HttpContext.Request.Method} {context.HttpContext.Request.Path}");
            context.Result = new ObjectResult(new
            {
                error = "Access denied. Auditor accounts have read-only access and cannot create, modify, or delete records.",
                endpoint = _endpointKey
            })
            { StatusCode = StatusCodes.Status403Forbidden };
        }
    }
}
