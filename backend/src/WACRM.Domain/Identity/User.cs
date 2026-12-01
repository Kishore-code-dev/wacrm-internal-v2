using WACRM.Domain.Common;

namespace WACRM.Domain.Identity;

public sealed class User : TenantEntity
{
    public required string Email { get; set; }
    public string? FullName { get; set; }
    public bool IsActive { get; set; } = true;
}