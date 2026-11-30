import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getMySQLClient } from '@/lib/db/mysql';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';

const JWT_SECRET = process.env.JWT_SECRET || process.env.ENCRYPTION_KEY || 'dev-secret-change-in-production';

function createToken(userId: string, expiresInMs: number = 7 * 24 * 60 * 60 * 1000): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ 
    sub: userId, 
    iat: now, 
    exp: now + Math.floor(expiresInMs / 1000) 
  })).toString('base64url');
  
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  
  return `${header}.${payload}.${signature}`;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json();
    
    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password required' }, { status: 400 });
    }
    
    const db = getMySQLClient();
    
    // Find user by email
    const [profiles] = await db._pool.execute(
      `SELECT p.*, a.name as account_name 
       FROM \`profiles\` p 
       JOIN \`accounts\` a ON p.account_id = a.id 
       WHERE p.email = ?`,
      [email]
    ) as any;
    
    if (!profiles.length) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }
    
    const profile = profiles[0];
    
    // For demo: accept any password or check against stored hash
    // In production, store password_hash in profiles table
    const validPassword = profile.password_hash 
      ? await bcrypt.compare(password, profile.password_hash)
      : password === 'demo' || password === 'password'; // Demo fallback
    
    if (!validPassword) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }
    
    if (!profile.account_id) {
      return NextResponse.json({ error: 'No account linked' }, { status: 403 });
    }
    
    // Create JWT token
    const token = createToken(profile.user_id);
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    
    // Store session
    await db._pool.execute(
      `INSERT INTO \`sessions\` (\`user_id\`, \`token_hash\`, \`expires_at\`) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE \`token_hash\` = VALUES(\`token_hash\`), \`expires_at\` = VALUES(\`expires_at\`)`,
      [profile.user_id, tokenHash, expiresAt]
    );
    
    // Set cookie
    const cookieStore = await cookies();
    cookieStore.set('auth_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60, // 7 days
    });
    
    return NextResponse.json({
      user: { id: profile.user_id, email: profile.email },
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
      accountId: profile.account_id,
      accountRole: profile.account_role,
      account: { id: profile.account_id, name: profile.account_name, default_currency: 'USD' },
    });
  } catch (err) {
    console.error('[auth/login] Error:', err);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}