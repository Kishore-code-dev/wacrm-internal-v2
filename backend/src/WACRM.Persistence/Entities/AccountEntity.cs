namespace WACRM.Persistence.Entities;

public sealed class AccountEntity
{
    public Guid Id { get; set; }
    public required string Name { get; set; }
    public string DefaultCurrency { get; set; } = "USD";
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
}