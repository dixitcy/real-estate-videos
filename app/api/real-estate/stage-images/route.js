export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { stageRealEstateRooms } from '@/server/services/real-estate/generateRoomStaging.js';

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : '';
    const provider = typeof body?.provider === 'string' ? body.provider : 'gpt-image-2/edit';
    const aspectRatio = typeof body?.aspectRatio === 'string' ? body.aspectRatio : '16:9';
    const avatarImage = body?.avatarImage || null;
    const propertyImages = Array.isArray(body?.propertyImages) ? body.propertyImages : [];
    const analysis = body?.analysis || null;
    const shots = Array.isArray(body?.shots) ? body.shots : [];

    if (!sessionId) {
      return NextResponse.json({ error: 'sessionId is required' }, { status: 400 });
    }
    if (!avatarImage?.url) {
      return NextResponse.json({ error: 'avatarImage is required' }, { status: 400 });
    }
    if (!propertyImages.length) {
      return NextResponse.json({ error: 'propertyImages are required' }, { status: 400 });
    }
    if (!analysis?.avatar || !Array.isArray(analysis?.properties)) {
      return NextResponse.json({ error: 'analysis is required' }, { status: 400 });
    }
    if (!shots.length) {
      return NextResponse.json({ error: 'shots are required' }, { status: 400 });
    }

    const stagedImages = await stageRealEstateRooms({
      sessionId,
      provider,
      avatarImage,
      propertyImages,
      analysis,
      shots,
      aspectRatio,
    });

    return NextResponse.json({
      success: true,
      stagedImages,
    });
  } catch (error) {
    console.error('[real-estate/stage-images] error', error);
    return NextResponse.json({
      error: 'Failed to stage room images',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}
