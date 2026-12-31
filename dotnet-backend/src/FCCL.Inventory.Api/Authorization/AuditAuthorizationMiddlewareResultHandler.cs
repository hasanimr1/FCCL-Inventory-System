using FCCL.Inventory.Api.Controllers;
using FCCL.Inventory.Domain.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;

namespace FCCL.Inventory.Api.Authorization;

/// <summary>
/// Intercepts authorization 403 Forbidden responses (such as [Authorize(Roles = "Admin")])
/// and persists an immutable audit log entry before completing the HTTP response.
/// </summary>
public sealed class AuditAuthorizationMiddlewareResultHandler : IAuthorizationMiddlewareResultHandler
{
    private readonly AuthorizationMiddlewareResultHandler _defaultHandler = new();

    public async Task HandleAsync(
        RequestDelegate next,
        HttpContext context,
        AuthorizationPolicy policy,
        PolicyAuthorizationResult authorizeResult)
    {
        if (authorizeResult.Forbidden)
        {
            try
            {
                var db = context.RequestServices.GetService<IApplicationDbContext>();
                var currentUser = context.RequestServices.GetService<ICurrentUser>();
                if (db != null && currentUser != null)
                {
                    var plantId = await ControllerHelpers.ResolvePlantIdAsync(db, currentUser);
                    if (plantId != Guid.Empty)
                    {
                        var method = context.Request.Method;
                        var path = context.Request.Path.Value ?? "/";
                        ControllerHelpers.QueueAuditLog(
                            db,
                            currentUser,
                            "Access Denied",
                            "Authorization",
                            0,
                            plantId,
                            $"403 Forbidden for role '{currentUser.Role}' on {method} {path}");
                        await db.SaveChangesAsync();
                    }
                }
            }
            catch
            {
                // Never mask a 403 security response due to audit logging errors
            }
        }

        await _defaultHandler.HandleAsync(next, context, policy, authorizeResult);
    }
}
