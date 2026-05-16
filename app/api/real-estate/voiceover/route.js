export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { generateRealEstateVoiceover } from '@/server/services/real-estate/generateVoiceover.js';

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : '';
    const text = typeof body?.text === 'string' ? body.text : '';
    const voiceId = typeof body?.voiceId === 'string' ? body.voiceId : undefined;

    if (!sessionId) {
      return NextResponse.json({ error: 'sessionId is required' }, { status: 400 });
    }
    if (!text.trim()) {
      return NextResponse.json({ error: 'text is required' }, { status: 400 });
    }

    const voiceover = await generateRealEstateVoiceover({
      sessionId,
      text,
      voiceId,
    });

    return NextResponse.json({
      success: true,
      voiceover,
    });
  } catch (error) {
    console.error('[real-estate/voiceover] error', error);
    return NextResponse.json({
      error: 'Failed to generate voiceover',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}
