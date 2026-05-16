export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { firestore } from '@/lib/firebase-admin';
import { generateRealEstateShotMedia } from '@/server/services/real-estate/generateShotMedia.js';

export async function POST(request, context) {
  try {
    const { projectId, lang, shotId } = await (context?.params || {});
    if (!projectId || !lang || !shotId) {
      return NextResponse.json({ error: 'projectId, lang, and shotId are required' }, { status: 400 });
    }
    const body = await request.json().catch(() => ({}));
    const variantSnap = await firestore.doc(`projects/${projectId}/variants/${lang}`).get();
    if (!variantSnap.exists) {
      return NextResponse.json({ error: 'Variant not found' }, { status: 404 });
    }
    const variant = variantSnap.data() || {};
    const result = await generateRealEstateShotMedia({
      firestore,
      projectId,
      lang,
      shotId,
      provider: body?.provider || variant?.realEstate?.imageProvider || 'gpt-image-2/edit',
    });
    return NextResponse.json({
      success: true,
      shotId,
      ...result,
    });
  } catch (error) {
    console.error('[real-estate/shot:generate] error', error);
    return NextResponse.json({
      error: 'Failed to generate persisted real-estate shot',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}
