using Microsoft.EntityFrameworkCore;

namespace WACRM.Persistence;

public class WacrmDbContext(DbContextOptions<WacrmDbContext> options) : DbContext(options)
{
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(WacrmDbContext).Assembly);
    }
}