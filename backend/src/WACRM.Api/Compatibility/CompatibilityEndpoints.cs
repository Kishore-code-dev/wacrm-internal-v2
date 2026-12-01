namespace WACRM.Api.Compatibility;

public static class CompatibilityEndpoints
{
    public static IEndpointRouteBuilder MapCompatibilityEndpoints(this IEndpointRouteBuilder app)
    {
        var auth = app.MapGroup("/api/auth").WithTags("Compatibility.Auth");
        auth.MapGet("/me", () => Results.Json(new { error = "Not authenticated" }, statusCode: StatusCodes.Status401Unauthorized))
            .WithName("AuthMeCompat");
        auth.MapPost("/login", () => Results.Problem("Authentication endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("AuthLoginCompat");
        auth.MapPost("/signout", () => Results.Problem("Signout endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("AuthSignoutCompat");

        var channels = app.MapGroup("/api/channels").WithTags("Compatibility.Channels");
        channels.MapGet("/connections", () => Results.Problem("Channels connections endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("ChannelsConnectionsCompat");

        return app;
    }
}