using Microsoft.AspNetCore.HttpLogging;
using WACRM.Api.Infrastructure;
using WACRM.Api.Middleware;
using WACRM.Application.Common;
using WACRM.Persistence;
using WACRM.Persistence.Options;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOptions<DatabaseOptions>()
    .Bind(builder.Configuration.GetSection(DatabaseOptions.SectionName))
    .ValidateDataAnnotations()
    .ValidateOnStart();

builder.Services.AddHttpLogging(logging =>
{
    logging.LoggingFields = HttpLoggingFields.RequestPath | HttpLoggingFields.RequestMethod | HttpLoggingFields.ResponseStatusCode | HttpLoggingFields.Duration;
});

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ITenantContext, HttpTenantContext>();
builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();
builder.Services.AddPersistence(builder.Configuration);
builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendDev", policy =>
    {
        policy.WithOrigins("http://localhost:1008", "http://127.0.0.1:1008")
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

var app = builder.Build();

app.UseCorrelationId();
app.UseHttpLogging();
app.UseExceptionHandler();
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.UseCors("FrontendDev");
}

app.UseHttpsRedirection();

app.MapGet("/api/health", () => Results.Ok(new { status = "ok", service = "wacrm-backend", utc = DateTime.UtcNow }))
   .WithName("Health")
   .WithTags("System");

app.MapHealthChecks("/health");

// Compatibility shell - preserve existing frontend contract shape during migration.
app.MapGet("/api/auth/me", () => Results.Json(new { error = "Not authenticated" }, statusCode: StatusCodes.Status401Unauthorized))
   .WithName("AuthMeCompat")
   .WithTags("Compatibility");

app.Run();