"use client"

import { use, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { useTranslations } from "next-intl"

import {
  AutomationBuilder,
  fromServerSteps,
  type BuilderInitial,
  type ServerStepNode,
} from "@/components/automations/automation-builder"
import { isLocalDataProvider } from "@/lib/data-provider"
import { listLocalTableRows } from "@/lib/supabase/client"
import type { AutomationTriggerType } from "@/types"

export default function EditAutomationPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  const router = useRouter()
  const t = useTranslations("Automations.edit")
  const [initial, setInitial] = useState<BuilderInitial | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (isLocalDataProvider()) {
        const localRows = await listLocalTableRows<Record<string, unknown>>("automations")
        const localAuto = localRows.find((r) => String(r.id) === id)
        if (localAuto) {
          const storedSteps = Array.isArray(localAuto.steps)
            ? (localAuto.steps as ServerStepNode[])
            : Array.isArray(localAuto.actions)
              ? (localAuto.actions as Array<Record<string, unknown>>).map((act, idx) => ({
                  id: `step-${idx}`,
                  step_type: String(act.type ?? "send_message"),
                  step_config: Object.fromEntries(
                    Object.entries(act).filter(([k]) => k !== "type"),
                  ),
                  branches: { yes: [], no: [] },
                }))
              : []
          if (!cancelled) {
            setInitial({
              id: String(localAuto.id),
              name: String(localAuto.name ?? ""),
              description: String(localAuto.description ?? ""),
              trigger_type: String(localAuto.trigger_type ?? "new_message_received") as AutomationTriggerType,
              trigger_config: (localAuto.trigger_config as Record<string, unknown>) ?? {},
              is_active: Boolean(localAuto.is_active),
              steps: fromServerSteps(storedSteps),
            })
          }
          return
        }
      }

      const res = await fetch(`/api/automations/${id}`)
      if (!res.ok) {
        if (!cancelled) setError(t("loadError", { status: res.status }))
        return
      }
      const body = await res.json()
      if (cancelled) return
      setInitial({
        id: body.automation.id,
        name: body.automation.name ?? "",
        description: body.automation.description ?? "",
        trigger_type: body.automation.trigger_type as AutomationTriggerType,
        trigger_config: body.automation.trigger_config ?? {},
        is_active: !!body.automation.is_active,
        steps: fromServerSteps((body.steps ?? []) as ServerStepNode[]),
      })
    }
    load()
    return () => {
      cancelled = true
    }
  }, [id, t])

  if (error) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3">
        <p className="text-sm text-red-400">{error}</p>
        <button
          onClick={() => router.push("/automations")}
          className="text-sm text-primary hover:text-primary/80"
        >
          {t("back")}
        </button>
      </div>
    )
  }

  if (!initial) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    )
  }

  return <AutomationBuilder initial={initial} />
}
