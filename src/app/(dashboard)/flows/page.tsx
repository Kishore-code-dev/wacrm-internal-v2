import { createClient } from "@/lib/supabase/server";
import { listFlowTemplates } from "@/lib/flows/templates";
import {
  FlowsClient,
  type FlowRow,
  type TemplateSummary,
} from "@/components/flows/flows-client";

export const dynamic = "force-dynamic";

export default async function FlowsPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("flows")
    .select("*")
    .order("created_at", { ascending: false });

  const templates: TemplateSummary[] = listFlowTemplates().map((tmpl) => ({
    slug: tmpl.slug,
    name: tmpl.name,
    description: tmpl.description,
    icon: tmpl.icon,
    trigger_type: tmpl.trigger_type,
    node_count: tmpl.nodes.length,
  }));

  return (
    <FlowsClient
      initialFlows={(data ?? []) as FlowRow[]}
      initialTemplates={templates}
      initialLoaded={true}
    />
  );
}
