namespace WACRM.Persistence.Entities;

public sealed class ProfileEntity
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string? FullName { get; set; }
    public required string Email { get; set; }
    public string? AvatarUrl { get; set; }
    public string? Role { get; set; }
    public string BetaFeaturesJson { get; set; } = "[]";
    public Guid? AccountId { get; set; }
    public string? AccountRole { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
}