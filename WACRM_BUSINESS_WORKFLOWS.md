# WACRM Business Workflows

## Status
Initial baseline. Existing automations/flows exist in TS; .NET workflow engine not implemented.

## Target Lifecycle
BUSINESS CONTEXT -> CUSTOMER UNDERSTANDING -> LEAD DISCOVERY -> LEAD QUALIFICATION -> MARKETING -> CUSTOMER COMMUNICATION -> FOLLOW-UP -> SALES CONVERSION -> PERFORMANCE ANALYSIS -> BUSINESS IMPROVEMENT.

## Workflow Engine Requirements
- Event/time triggers, conditions, branching, actions, delays, approvals, notifications, retries, cancellation.
- Tenant-configurable, versioned workflows with execution history.
- Idempotency and loop/execution limits.