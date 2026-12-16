"use client";

import { Camera, Globe, MessageCircle, MessagesSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChannelType } from "@/types";
import { getChannelDisplayLabel } from "@/lib/inbox/composer-policy";

interface ChannelBadgeProps {
  channel?: ChannelType | string | null;
  isWidget?: boolean;
  compact?: boolean;
  className?: string;
}

export function ChannelBadge({
  channel,
  isWidget = false,
  compact = false,
  className,
}: ChannelBadgeProps) {
  const fullLabel = getChannelDisplayLabel(channel, isWidget);
  const resolved = isWidget ? "widget" : (channel || "whatsapp");

  const Icon =
    resolved === "widget"
      ? Globe
      : resolved === "instagram"
        ? Camera
        : resolved === "facebook"
          ? MessagesSquare
          : MessageCircle;

  const isDisabledChannel = resolved === "instagram" || resolved === "facebook";
  const displayTitle = isDisabledChannel ? `${fullLabel} (Disabled)` : fullLabel;

  const tone =
    resolved === "widget"
      ? "border-violet-500/30 bg-violet-500/10 text-violet-300"
      : isDisabledChannel
        ? "border-zinc-500/30 bg-zinc-500/10 text-zinc-400 in-data-[mode=light]:text-zinc-600"
        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";

  const label = compact
    ? resolved === "widget"
      ? "Web"
      : resolved === "instagram"
        ? "IG · Off"
        : resolved === "facebook"
          ? "FB · Off"
          : "WA"
    : displayTitle;

  return (
    <span
      title={displayTitle}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide",
        tone,
        className,
      )}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span>{label}</span>
    </span>
  );
}
