import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession, clearAuthCookie } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();

    if (session) {
      try {
        await prisma.auditLog.create({
          data: {
            userId: session.id,
            action: 'USER_LOGOUT',
            eventType: 'AUTH',
            severity: 'INFO',
            status: 'SUCCESS',
            ipAddress: req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1',
            userAgent: req.headers.get('user-agent') || 'Browser',
            details: JSON.stringify({ email: session.email }),
          },
        });
      } catch {
        // Non-blocking
      }
    }

    await clearAuthCookie();

    return NextResponse.json({
      success: true,
      message: 'Logged out successfully.',
    });
  } catch (error: any) {
    console.error('Logout API Error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to process logout cleanly.' },
      { status: 500 }
    );
  }
}
