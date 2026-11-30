using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Persistence;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace FCCL.Inventory.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentUser, CurrentUser>();
        services.AddSingleton<JsonDatabaseService>();
        services.AddSingleton<INotificationService, NotificationService>();

        bool useInMemory = configuration.GetValue<bool>("UseInMemoryDatabase", true);
        string? connectionString = configuration.GetConnectionString("DefaultConnection");

        if (useInMemory || string.IsNullOrEmpty(connectionString))
        {
            services.AddDbContext<ApplicationDbContext>(options =>
                options.UseInMemoryDatabase("FCCLInventoryDb"));

            services.AddDbContext<FCCLDbContext>(options =>
                options.UseInMemoryDatabase("FCCLInventoryDb"));
        }
        else
        {
            services.AddDbContext<ApplicationDbContext>(options =>
                options.UseSqlServer(
                    connectionString,
                    b => b.MigrationsAssembly(typeof(ApplicationDbContext).Assembly.FullName)));

            // Maintain compatibility with any classes still using FCCLDbContext directly
            services.AddDbContext<FCCLDbContext>(options =>
                options.UseSqlServer(connectionString));
        }

        services.AddScoped<IApplicationDbContext>(provider => provider.GetRequiredService<ApplicationDbContext>());

        return services;
    }
}
