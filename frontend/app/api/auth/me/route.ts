import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json(
        { authenticated: false, success: false, user: null, message: 'Unauthenticated' },
        { status: 401 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: session.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        createdAt: true,
      },
    });

    if (!user || user.status !== 'ACTIVE') {
      return NextResponse.json(
        { authenticated: false, success: false, user: null, message: 'Unauthenticated' },
        { status: 401 }
      );
    }

    return NextResponse.json({
      authenticated: true,
      success: true,
      user,
    });
  } catch (error: any) {
    console.error('Auth /me API Error:', error);
    return NextResponse.json(
      { authenticated: false, success: false, message: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
