export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { composeRealEstateScript } from '@/server/services/real-estate/composeScript.js';

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const analysis = body?.analysis || null;
    const propertyImages = Array.isArray(body?.propertyImages) ? body.propertyImages : [];
    const brief = typeof body?.brief === 'string' ? body.brief : '';
    const aspectRatio = typeof body?.aspectRatio === 'string' ? body.aspectRatio : '16:9';

    if (!analysis) {
      return NextResponse.json({ error: 'analysis is required' }, { status: 400 });
    }

    if (!propertyImages.length) {
      return NextResponse.json({ error: 'propertyImages are required' }, { status: 400 });
    }

    const composition = await composeRealEstateScript({
      analysis,
      propertyImages,
      brief,
      aspectRatio,
    });

    return NextResponse.json({
      success: true,
      composition,
    });
  } catch (error) {
    console.error('[real-estate/compose] error', error);
    return NextResponse.json({
      error: 'Failed to compose real-estate script',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}
