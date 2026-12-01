using Microsoft.EntityFrameworkCore;
using WACRM.Persistence.Entities;

namespace WACRM.Persistence;

public class WacrmDbContext(DbContextOptions<WacrmDbContext> options) : DbContext(options)
{
    public DbSet<AccountEntity> Accounts => Set<AccountEntity>();
    public DbSet<ProfileEntity> Profiles => Set<ProfileEntity>();
    public DbSet<SessionEntity> Sessions => Set<SessionEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(WacrmDbContext).Assembly);
    }
}