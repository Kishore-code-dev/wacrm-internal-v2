using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using WACRM.Persistence.Entities;

namespace WACRM.Persistence.Configurations;

public sealed class ProfileEntityConfiguration : IEntityTypeConfiguration<ProfileEntity>
{
    public void Configure(EntityTypeBuilder<ProfileEntity> builder)
    {
        builder.ToTable("profiles");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id").HasColumnType("char(36)");
        builder.Property(x => x.UserId).HasColumnName("user_id").HasColumnType("char(36)").IsRequired();
        builder.Property(x => x.FullName).HasColumnName("full_name").HasMaxLength(255);
        builder.Property(x => x.Email).HasColumnName("email").HasMaxLength(255).IsRequired();
        builder.Property(x => x.AvatarUrl).HasColumnName("avatar_url").HasMaxLength(500);
        builder.Property(x => x.Role).HasColumnName("role").HasMaxLength(50);
        builder.Property(x => x.BetaFeaturesJson).HasColumnName("beta_features").HasColumnType("json");
        builder.Property(x => x.AccountId).HasColumnName("account_id").HasColumnType("char(36)");
        builder.Property(x => x.AccountRole).HasColumnName("account_role").HasMaxLength(50);
        builder.Property(x => x.CreatedAtUtc).HasColumnName("created_at");
        builder.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at");
        builder.HasIndex(x => x.UserId).IsUnique();
        builder.HasIndex(x => x.AccountId);
    }
}