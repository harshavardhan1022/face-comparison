import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { sendPasswordResetEmail } from '@/lib/email';

const forgotPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = forgotPasswordSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { success: false, message: result.error.errors[0].message },
        { status: 400 }
      );
    }

    const cleanEmail = result.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    const neutralResponse = {
      success: true,
      message: 'If an account exists with this email address, a password reset link has been dispatched.',
    };

    if (!user) {
      return NextResponse.json(neutralResponse);
    }

    // Invalidate existing unused tokens for this user
    await prisma.passwordResetToken.deleteMany({
      where: { userId: user.id, usedAt: null },
    });

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    const appBaseUrl =
      req.headers.get('origin') ||
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.NEXTAUTH_URL ||
      'http://localhost:3000';
    const resetLink = `${appBaseUrl.replace(/\/$/, '')}/reset-password?token=${rawToken}`;

    await sendPasswordResetEmail({
      toEmail: user.email,
      userName: user.name,
      resetLink,
    });

    try {
      await prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'PASSWORD_RESET_REQUESTED',
          eventType: 'SECURITY',
          severity: 'INFO',
          ipAddress: req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1',
          userAgent: req.headers.get('user-agent') || 'Browser',
          details: JSON.stringify({ email: user.email }),
        },
      });
    } catch {
      // Non-blocking
    }

    return NextResponse.json(neutralResponse);
  } catch (error: any) {
    console.error('Forgot password API Error:', error);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred while initiating password reset.' },
      { status: 500 }
    );
  }
}
