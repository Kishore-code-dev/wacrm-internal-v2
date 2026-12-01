using WACRM.Domain.Common;

namespace WACRM.Domain.Tenancy;

public sealed class Tenant : BaseEntity
{
    public required string Name { get; set; }
    public string? Slug { get; set; }
    public bool IsActive { get; set; } = true;
}