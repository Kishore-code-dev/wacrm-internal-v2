import { NextResponse, type NextRequest } from 'next/server'
import crypto from 'crypto'

const JWT_SECRET = process.env.JWT_SECRET || process.env.ENCRYPTION_KEY || 'dev-secret-change-in-production'

function verifyToken(token: string): { userId: string; exp: number } | null {
  try {
    const [headerB64, payloadB64, signatureB64] = token.split('.')
    if (!headerB64 || !payloadB64 || !signatureB64) return null
    
    const expectedSignature = crypto
      .createHmac('sha256', JWT_SECRET)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url')
    
    if (signatureB64 !== expectedSignature) return null
    
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString())
    if (payload.exp && payload.exp * 1000 < Date.now()) return null
    
    return { userId: payload.sub || payload.userId, exp: payload.exp }
  } catch {
    return null
  }
}

export async function middleware(request: NextRequest) {
  const token = request.cookies.get('auth_token')?.value
  const isAuthPage = 
    request.nextUrl.pathname === '/login' ||
    request.nextUrl.pathname === '/signup' ||
    request.nextUrl.pathname === '/forgot-password'

  // Verify token for protected routes
  let isAuthenticated = false
  if (token) {
    const verified = verifyToken(token)
    isAuthenticated = !!verified
  }

  // Redirect authenticated users away from auth pages
  if (isAuthPage && isAuthenticated) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    url.search = ''
    return NextResponse.redirect(url)
  }

  // Allow access to dashboard and API routes (they handle their own auth)
  // The actual authorization happens in each API route via requireRole()
  
  return NextResponse.next({ request })
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}