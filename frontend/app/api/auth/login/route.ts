import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { verifyPassword, signToken, setAuthCookie } from '@/lib/auth';

const loginSchema = z.object({
  email: z.string().email('Please provide a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  rememberMe: z.boolean().optional().default(true),
  isAdminPortal: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = loginSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { success: false, message: result.error.errors[0].message },
        { status: 400 }
      );
    }

    const { email, password, rememberMe, isAdminPortal } = result.data;
    const cleanEmail = email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Invalid email or password combination.' },
        { status: 401 }
      );
    }

    if (user.status !== 'ACTIVE') {
      return NextResponse.json(
        { success: false, message: 'Your account has been suspended. Please contact an administrator.' },
        { status: 403 }
      );
    }

    const passwordValid = await verifyPassword(password, user.passwordHash);
    if (!passwordValid) {
      return NextResponse.json(
        { success: false, message: 'Invalid email or password combination.' },
        { status: 401 }
      );
    }

    // Role check for admin login route
    if (isAdminPortal && user.role !== 'ADMIN' && user.role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { success: false, message: 'Access denied: You do not have administrative privileges.' },
        { status: 403 }
      );
    }

    // Update lastLoginAt
    try {
      await prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });
    } catch {
      // Non-blocking
    }

    // Generate JWT and set HTTP-only cookie
    const token = signToken(
      {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role as 'USER' | 'ADMIN' | 'SUPER_ADMIN',
      },
      rememberMe ? '30d' : '1d'
    );

    await setAuthCookie(token, rememberMe);

    // Record Audit Log
    try {
      await prisma.auditLog.create({
        data: {
          userId: user.id,
          action: isAdminPortal ? 'ADMIN_LOGIN' : 'USER_LOGIN',
          eventType: 'AUTH',
          severity: 'INFO',
          status: 'SUCCESS',
          ipAddress: req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1',
          userAgent: req.headers.get('user-agent') || 'Browser',
          details: JSON.stringify({
            email: user.email,
            role: user.role,
            portal: isAdminPortal ? 'admin' : 'user',
          }),
        },
      });
    } catch (auditErr) {
      console.warn('[Auth] Non-fatal audit log notice:', auditErr);
    }

    return NextResponse.json({
      success: true,
      message: 'Login successful.',
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        status: user.status,
      },
      redirectTo: isAdminPortal ? '/admin/dashboard' : '/dashboard',
    });
  } catch (error: any) {
    console.error('Login API Error:', error);
    return NextResponse.json(
      { success: false, message: 'An internal server error occurred during login.' },
      { status: 500 }
    );
  }
}
