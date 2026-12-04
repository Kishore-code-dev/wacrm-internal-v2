import { SignupClient } from "@/components/auth/signup-client";
import { getBootstrapStatus } from "@/lib/auth/bootstrap-status";

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  const status = await getBootstrapStatus();
  return <SignupClient initialAuthMode={status.authMode} />;
}
