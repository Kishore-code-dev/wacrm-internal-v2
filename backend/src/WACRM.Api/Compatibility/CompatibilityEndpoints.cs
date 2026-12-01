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

        var whatsapp = app.MapGroup("/api/whatsapp").WithTags("Compatibility.WhatsApp");
        whatsapp.MapPost("/send", () => Results.Problem("WhatsApp send endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("WhatsAppSendCompat");
        whatsapp.MapGet("/health", () => Results.Problem("WhatsApp health endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("WhatsAppHealthCompat");

        var ai = app.MapGroup("/api/ai").WithTags("Compatibility.AI");
        ai.MapGet("/config", () => Results.Problem("AI config endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("AiConfigCompat");
        ai.MapPost("/draft", () => Results.Problem("AI draft endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("AiDraftCompat");

        var leads = app.MapGroup("/api/leads").WithTags("Compatibility.Leads");
        leads.MapPost("/analyze", () => Results.Problem("Lead analyze endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("LeadsAnalyzeCompat");

        var content = app.MapGroup("/api/content").WithTags("Compatibility.Content");
        content.MapGet("/assets", () => Results.Problem("Content assets endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("ContentAssetsCompat");

        var contacts = app.MapGroup("/api/v1/contacts").WithTags("Compatibility.Contacts");
        contacts.MapGet("/", () => Results.Problem("Contacts endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("ContactsListCompat");

        var conversations = app.MapGroup("/api/v1/conversations").WithTags("Compatibility.Conversations");
        conversations.MapGet("/", () => Results.Problem("Conversations endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("ConversationsListCompat");

        var automations = app.MapGroup("/api/automations").WithTags("Compatibility.Automations");
        automations.MapGet("/", () => Results.Problem("Automations endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("AutomationsListCompat");

        var flows = app.MapGroup("/api/flows").WithTags("Compatibility.Flows");
        flows.MapGet("/", () => Results.Problem("Flows endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("FlowsListCompat");

        var broadcasts = app.MapGroup("/api/whatsapp/broadcast").WithTags("Compatibility.Broadcasts");
        broadcasts.MapPost("/", () => Results.Problem("Broadcast endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("BroadcastCreateCompat");

        var webhooks = app.MapGroup("/api/whatsapp/webhook").WithTags("Compatibility.Webhooks");
        webhooks.MapGet("/", () => Results.Problem("WhatsApp webhook verification not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("WhatsAppWebhookVerifyCompat");
        webhooks.MapPost("/", () => Results.Problem("WhatsApp webhook processing not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("WhatsAppWebhookReceiveCompat");

        var templates = app.MapGroup("/api/whatsapp/templates").WithTags("Compatibility.Templates");
        templates.MapGet("/sync", () => Results.Problem("Template sync endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("WhatsAppTemplatesSyncCompat");

        var v1 = app.MapGroup("/api/v1").WithTags("Compatibility.V1");
        v1.MapGet("/messages", () => Results.Problem("Messages endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("V1MessagesCompat");
        v1.MapGet("/broadcasts", () => Results.Problem("Broadcasts endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("V1BroadcastsCompat");
        v1.MapGet("/me", () => Results.Problem("V1 me endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("V1MeCompat");

        var contentPublish = app.MapGroup("/api/content/publish").WithTags("Compatibility.Content");
        contentPublish.MapPost("/", () => Results.Problem("Content publish endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("ContentPublishCompat");

        var aiTest = app.MapGroup("/api/ai/test").WithTags("Compatibility.AI");
        aiTest.MapPost("/", () => Results.Problem("AI test endpoint not yet migrated to .NET backend.", statusCode: StatusCodes.Status501NotImplemented))
            .WithName("AiTestCompat");

        return app;
    }
}