# WACRM AI Orchestration

## Status
Initial baseline. Existing TS AI libs exist (OpenAI/Anthropic/OpenAI-compatible/NVIDIA, multimodal); .NET orchestration not implemented.

## Target
- Provider abstraction, model config, prompt management, tenant context retrieval.
- Controlled tool registry/authorization; no unrestricted SQL for AI.
- Human approval levels: recommendation, approval required, pre-authorized controlled automation.
- Execution/audit/cost/latency logging per tenant.
- Business Brain + RAG + agent roles (Chat/Lead/Content/Analytics) with guardrails.