import { getCurrentAccount } from "@/lib/auth/account";
import { loadWidgetConfig, DEFAULT_WIDGET_CONFIG, type WidgetConfig } from "@/lib/widget/config";
import { WidgetClient } from "@/components/widget/widget-client";

export const dynamic = "force-dynamic";

export default async function WebsiteWidgetPage() {
  let config: WidgetConfig = DEFAULT_WIDGET_CONFIG;
  try {
    const { accountId } = await getCurrentAccount();
    config = await loadWidgetConfig(accountId);
  } catch {
    config = DEFAULT_WIDGET_CONFIG;
  }

  return <WidgetClient initialConfig={config} initialLoaded={true} />;
}
