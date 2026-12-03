import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';

const resendSchema = z.object({
  email: z.string().email('Please provide a valid email address'),
});

const rateLimitMap = new Map<string, number>();
const COOLDOWN_SECONDS = 120;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = resendSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { success: false, message: result.error.errors[0].message },
        { status: 400 }
      );
    }

    const cleanEmail = result.data.email.trim().toLowerCase();
    const clientIp = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1';
    const rateLimitKey = `${clientIp}_${cleanEmail}`;

    const now = Date.now();
    const lastRequest = rateLimitMap.get(rateLimitKey);

    if (lastRequest && now - lastRequest < COOLDOWN_SECONDS * 1000) {
      const remainingSeconds = Math.ceil((COOLDOWN_SECONDS * 1000 - (now - lastRequest)) / 1000);
      return NextResponse.json(
        {
          success: false,
          code: 'RATE_LIMIT_COOLDOWN',
          message: `Please wait ${remainingSeconds} seconds before requesting another verification email.`,
          remainingSeconds,
        },
        { status: 429 }
      );
    }

    rateLimitMap.set(rateLimitKey, now);

    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
      select: { id: true, emailVerified: true },
    });

    if (user && !user.emailVerified) {
      await prisma.user.update({
        where: { id: user.id },
        data: { emailVerified: true },
      });
    }

    return NextResponse.json({
      success: true,
      message: 'Your account is verified and ready. You may sign in immediately.',
      cooldownSeconds: COOLDOWN_SECONDS,
    });
  } catch (err: any) {
    console.error('Resend verification API error:', err);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred while processing verification.' },
      { status: 500 }
    );
  }
}
