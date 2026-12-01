namespace WACRM.Application.Common;

public interface ITenantContext
{
    Guid? TenantId { get; }
    string? UserId { get; }
    bool IsResolved { get; }
}