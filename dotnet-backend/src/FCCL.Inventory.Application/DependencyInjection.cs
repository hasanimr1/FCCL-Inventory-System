using FCCL.Inventory.Application.Interfaces;
using FCCL.Inventory.Application.Services;
using Microsoft.Extensions.DependencyInjection;

namespace FCCL.Inventory.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddScoped<IAuditTrailService, AuditTrailService>();
        return services;
    }
}
