import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

const COOKIE_NAME = 'ai_face_auth_token';
const JWT_SECRET = process.env.JWT_SECRET || 'super-secure-production-face-similarity-key-2026';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isUserProtected =
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/compare') ||
    pathname.startsWith('/history');
  const isAdminProtected = pathname.startsWith('/admin/dashboard');

  if (!isUserProtected && !isAdminProtected) {
    return NextResponse.next();
  }

  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = isAdminProtected ? '/admin/login' : '/login';
    return NextResponse.redirect(loginUrl);
  }

  try {
    const secret = new TextEncoder().encode(JWT_SECRET);
    const { payload } = await jwtVerify(token, secret);
    const role = String(payload.role || '').toUpperCase();

    if (isAdminProtected && role !== 'ADMIN' && role !== 'SUPER_ADMIN') {
      const dashUrl = request.nextUrl.clone();
      dashUrl.pathname = '/dashboard';
      return NextResponse.redirect(dashUrl);
    }

    return NextResponse.next();
  } catch {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = isAdminProtected ? '/admin/login' : '/login';
    return NextResponse.redirect(loginUrl);
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
