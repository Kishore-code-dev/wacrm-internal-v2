import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getMySQLClient, getAccountContext } from '@/lib/db/mysql';
import crypto from 'crypto';

const JWT_SECRET = process.env.JWT_SECRET || process.env.ENCRYPTION_KEY || 'dev-secret-change-in-production';

function verifyToken(token: string): { userId: string; exp: number } | null {
  try {
    const [headerB64, payloadB64, signatureB64] = token.split('.');
    if (!headerB64 || !payloadB64 || !signatureB64) return null;
    
    const expectedSignature = crypto
      .createHmac('sha256', JWT_SECRET)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');
    
    if (signatureB64 !== expectedSignature) return null;
    
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString());
    if (payload.exp && payload.exp * 1000 < Date.now()) return null;
    
    return { userId: payload.sub || payload.userId, exp: payload.exp };
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth_token')?.value;
    
    if (!token) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }
    
    const verified = verifyToken(token);
    if (!verified) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }
    
    const db = getMySQLClient();
    const context = await getAccountContext(db._pool, verified.userId);
    
    if (!context) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }
    
    // Get full profile
    const [profiles] = await db._pool.execute(
      `SELECT * FROM \`profiles\` WHERE user_id = ?`,
      [verified.userId]
    ) as any;
    
    const profile = profiles[0];
    if (!profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }
    
    return NextResponse.json({
      user: { id: verified.userId, email: profile.email },
      profile: {
        id: profile.id,
        full_name: profile.full_name,
        email: profile.email,
        avatar_url: profile.avatar_url,
        role: profile.role,
        beta_features: profile.beta_features || [],
        account_id: profile.account_id,
        account_role: profile.account_role,
      },
      loading: false,
      profileLoading: false,
      accountStatus: 'ready',
      accountStatusDetail: null,
      accountId: context.accountId,
      accountRole: context.role,
      account: { id: context.accountId, name: context.accountName, default_currency: 'USD' },
      defaultCurrency: 'USD',
      isOwner: context.role === 'owner',
      isAdmin: context.role === 'admin',
      isAgent: context.role === 'agent',
      isViewer: context.role === 'viewer',
      canManageMembers: context.role === 'owner' || context.role === 'admin',
      canEditSettings: context.role === 'owner' || context.role === 'admin',
      canSendMessages: context.role === 'owner' || context.role === 'admin' || context.role === 'agent',
    });
  } catch (err) {
    console.error('[auth/me] Error:', err);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}