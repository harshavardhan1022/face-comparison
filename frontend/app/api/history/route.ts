import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json(
        { success: false, message: 'Authentication required.' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '50', 10)));
    const skip = (page - 1) * limit;

    const [comparisons, total] = await Promise.all([
      prisma.comparison.findMany({
        where: { userId: session.id },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip,
        include: {
          retainedImages: {
            select: {
              id: true,
              slot: true,
              storageKey: true,
              mimeType: true,
            },
          },
        },
      }),
      prisma.comparison.count({ where: { userId: session.id } }),
    ]);

    const formattedList = comparisons.map((c) => {
      const img1 = c.retainedImages.find((i) => i.slot === 'IMAGE_1');
      const img2 = c.retainedImages.find((i) => i.slot === 'IMAGE_2');
      let metadata: any = null;
      if (c.metadataJson) {
        try {
          metadata = JSON.parse(c.metadataJson);
        } catch {
          metadata = null;
        }
      }

      const photo1Url = img1?.storageKey || null;
      const photo2Url = img2?.storageKey || null;

      return {
        id: c.id,
        similarityScore: c.similarityScore,
        rawCosineScore: c.rawCosineScore,
        similarityCategory: c.similarityCategory,
        modelVersion: c.modelVersion,
        imageQuality: c.imageQuality,
        processingStatus: c.processingStatus,
        consentGiven: c.consentGiven,
        hasRetainedImages: c.consentGiven && Boolean(photo1Url || photo2Url),
        photo1Url,
        photo2Url,
        retainedImages: c.retainedImages,
        createdAt: c.createdAt,
        metadata,
      };
    });

    return NextResponse.json({
      success: true,
      data: formattedList,
      history: formattedList,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('History fetch error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to retrieve comparison history.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json(
        { success: false, message: 'Authentication required.' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const comparisonId = searchParams.get('id');

    if (comparisonId) {
      const record = await prisma.comparison.findFirst({
        where: { id: comparisonId, userId: session.id },
      });

      if (!record) {
        return NextResponse.json(
          { success: false, message: 'Record not found or not owned by user.' },
          { status: 404 }
        );
      }

      await prisma.comparison.delete({
        where: { id: comparisonId },
      });

      try {
        await prisma.auditLog.create({
          data: {
            userId: session.id,
            action: 'COMPARISON_DELETED',
            eventType: 'SECURITY',
            severity: 'INFO',
            details: JSON.stringify({ comparisonId }),
          },
        });
      } catch {
        // Non-blocking
      }

      return NextResponse.json({
        success: true,
        message: 'Comparison record and retained images deleted.',
      });
    }

    await prisma.comparison.deleteMany({
      where: { userId: session.id },
    });

    try {
      await prisma.auditLog.create({
        data: {
          userId: session.id,
          action: 'HISTORY_CLEARED',
          eventType: 'SECURITY',
          severity: 'INFO',
          details: JSON.stringify({ userId: session.id }),
        },
      });
    } catch {
      // Non-blocking
    }

    return NextResponse.json({
      success: true,
      message: 'All comparison history cleared successfully.',
    });
  } catch (error) {
    console.error('History delete error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete comparison record.' },
      { status: 500 }
    );
  }
}
