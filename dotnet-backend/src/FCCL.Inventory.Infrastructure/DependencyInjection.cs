using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Persistence;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace FCCL.Inventory.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentUser, CurrentUser>();

        services.AddIdentity<ApplicationUser, IdentityRole>()
            .AddEntityFrameworkStores<ApplicationDbContext>()
            .AddDefaultTokenProviders();

        // services.AddSingleton<JsonDatabaseService>();
        services.AddSingleton<INotificationService, NotificationService>();
        services.AddScoped<IBulkImportService, BulkImportService>();

        bool useInMemory = configuration.GetValue<bool>("UseInMemoryDatabase", false);
        string? connectionString = configuration.GetConnectionString("DefaultConnection");

        if (useInMemory || string.IsNullOrEmpty(connectionString))
        {
            services.AddDbContext<ApplicationDbContext>(options =>
                options.UseInMemoryDatabase("FCCLInventoryDb")
                    .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)));

            services.AddDbContext<FCCLDbContext>(options =>
                options.UseInMemoryDatabase("FCCLInventoryDb")
                    .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)));
        }
        else
        {
            var serverVersion = new MySqlServerVersion(new Version(8, 0, 31)); // Assuming MySQL 8

            services.AddDbContext<ApplicationDbContext>(options =>
                options.UseMySql(
                    connectionString,
                    serverVersion,
                    b => b.MigrationsAssembly(typeof(ApplicationDbContext).Assembly.FullName)));

            // Maintain compatibility with any classes still using FCCLDbContext directly
            services.AddDbContext<FCCLDbContext>(options =>
                options.UseMySql(connectionString, serverVersion));
        }

        services.AddScoped<IApplicationDbContext>(provider => provider.GetRequiredService<ApplicationDbContext>());

        return services;
    }
}
