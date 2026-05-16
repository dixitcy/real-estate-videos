export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { buildRealEstateSeedancePrompt } from '@/server/services/real-estate/buildSeedancePrompt.js';
import { runRealEstateSeedance2Reference } from '@/lib/real-estate/video/seedance2_reference_fal.js';

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const script = body?.script || null;
    const shots = Array.isArray(body?.shots) ? body.shots : [];
    const stagedImages = Array.isArray(body?.stagedImages) ? body.stagedImages : [];
    const analysis = body?.analysis || null;
    const voiceover = body?.voiceover || null;
    const aspectRatio = typeof body?.aspectRatio === 'string' ? body.aspectRatio : '16:9';

    if (!script?.text) {
      return NextResponse.json({ error: 'script is required' }, { status: 400 });
    }
    if (!shots.length) {
      return NextResponse.json({ error: 'shots are required' }, { status: 400 });
    }
    if (!stagedImages.length) {
      return NextResponse.json({ error: 'stagedImages are required' }, { status: 400 });
    }
    if (!voiceover?.url) {
      return NextResponse.json({ error: 'voiceover is required' }, { status: 400 });
    }

    const prompt = buildRealEstateSeedancePrompt({
      script,
      shots,
      stagedImages,
      analysis,
      aspectRatio,
    });

    const orderedImages = shots.map((shot) => (
      stagedImages.find((image) => image.shotId === shot.id)?.url
    )).filter(Boolean);

    const finalVideo = await runRealEstateSeedance2Reference({
      prompt,
      imageUrls: orderedImages,
      audioUrl: voiceover.url,
      aspectRatio,
      duration: '15',
      resolution: '720p',
    });

    return NextResponse.json({
      success: true,
      prompt,
      finalVideo,
    });
  } catch (error) {
    console.error('[real-estate/seedance] error', error);
    return NextResponse.json({
      error: 'Failed to generate final video',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}
