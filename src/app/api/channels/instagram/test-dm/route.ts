import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { verifySameOriginMutation } from '@/lib/security/origin';

export async function GET() {
  try {
    await getCurrentAccount();
    return NextResponse.json({
      ok: true,
      disabled: true,
      message: 'Instagram DM is disabled. Use WhatsApp.',
      localDemoMode: false,
      hasLiveToken: false,
      hasVerifyToken: false,
      hasAppSecret: false,
      connectedAccount: null,
      capturedRecipients: [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 403 });
    }
    await requireRole('agent');
    return NextResponse.json(
      { ok: false, error: 'Instagram DM is disabled. Use WhatsApp.' },
      { status: 403 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
