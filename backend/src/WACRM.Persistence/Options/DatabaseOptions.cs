using System.ComponentModel.DataAnnotations;

namespace WACRM.Persistence.Options;

public sealed class DatabaseOptions
{
    public const string SectionName = "Database";

    [Required]
    public string MySqlVersion { get; set; } = "8.0.44-mysql";
}