export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { firestore } from '@/lib/firebase-admin';
import { renderRealEstateShotOverlay } from '@/server/services/real-estate/renderShotOverlay.js';

export async function POST(_request, context) {
  try {
    const { projectId, lang, shotId } = await (context?.params || {});
    if (!projectId || !lang || !shotId) {
      return NextResponse.json({ error: 'projectId, lang, and shotId are required' }, { status: 400 });
    }
    const result = await renderRealEstateShotOverlay({
      firestore,
      projectId,
      lang,
      shotId,
    });
    return NextResponse.json({
      success: true,
      shotId,
      ...result,
    });
  } catch (error) {
    console.error('[real-estate/shot:overlay-render] error', error);
    return NextResponse.json({
      error: 'Failed to render persisted real-estate shot overlay',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}

