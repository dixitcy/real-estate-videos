export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { analyzeRealEstateInputs } from '@/server/services/real-estate/analyzeInputs.js';

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const avatarImage = body?.avatarImage || null;
    const propertyImages = Array.isArray(body?.propertyImages) ? body.propertyImages : [];
    const brief = typeof body?.brief === 'string' ? body.brief : '';

    if (!avatarImage?.url) {
      return NextResponse.json({ error: 'avatarImage is required' }, { status: 400 });
    }

    if (!propertyImages.length) {
      return NextResponse.json({ error: 'propertyImages are required' }, { status: 400 });
    }

    const analysis = await analyzeRealEstateInputs({
      avatarImage,
      propertyImages,
      brief,
    });

    return NextResponse.json({
      success: true,
      analysis,
    });
  } catch (error) {
    console.error('[real-estate/analyze] error', error);
    return NextResponse.json({
      error: 'Failed to analyze real-estate inputs',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}
