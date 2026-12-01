using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace WACRM.Persistence;

public static class DependencyInjection
{
    public static IServiceCollection AddPersistence(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("DefaultConnection");
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException("ConnectionStrings:DefaultConnection is required.");
        }

        var serverVersion = ServerVersion.AutoDetect(connectionString);
        services.AddDbContext<WacrmDbContext>(options =>
        {
            options.UseMySql(connectionString, serverVersion, mySql =>
            {
                mySql.MigrationsAssembly(typeof(WacrmDbContext).Assembly.FullName);
            });
        });

        services.AddHealthChecks().AddDbContextCheck<WacrmDbContext>("mysql");
        return services;
    }
}