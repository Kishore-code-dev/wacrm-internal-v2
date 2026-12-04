import { LoginClient } from "@/components/auth/login-client";
import { getBootstrapStatus } from "@/lib/auth/bootstrap-status";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const status = await getBootstrapStatus();
  return (
    <LoginClient
      initialAuthMode={status.authMode}
      initialNeedsSetup={status.needsSetup}
    />
  );
}
