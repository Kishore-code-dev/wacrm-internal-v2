import { createClient } from "@/lib/supabase/server";
import type { Deal, Pipeline, PipelineStage } from "@/types";
import { PipelinesClient } from "@/components/pipelines/pipelines-client";

export const dynamic = "force-dynamic";

export default async function PipelinesPage() {
  const supabase = await createClient();
  const { data: pipelinesData } = await supabase
    .from("pipelines")
    .select("*")
    .order("created_at");

  const pipelines = (pipelinesData ?? []) as Pipeline[];
  const selectedPipelineId = pipelines[0]?.id ?? "";

  let stages: PipelineStage[] = [];
  let deals: Deal[] = [];

  if (selectedPipelineId) {
    const [stagesRes, dealsRes] = await Promise.all([
      supabase
        .from("pipeline_stages")
        .select("*")
        .eq("pipeline_id", selectedPipelineId)
        .order("position"),
      supabase
        .from("deals")
        .select(
          "*, contact:contacts(*), assignee:profiles!deals_assigned_to_fkey(*)"
        )
        .eq("pipeline_id", selectedPipelineId)
        .order("created_at", { ascending: false }),
    ]);
    stages = (stagesRes.data ?? []) as PipelineStage[];
    deals = (dealsRes.data ?? []) as Deal[];
  }

  return (
    <PipelinesClient
      initialData={{
        pipelines,
        selectedPipelineId,
        stages,
        deals,
      }}
    />
  );
}
