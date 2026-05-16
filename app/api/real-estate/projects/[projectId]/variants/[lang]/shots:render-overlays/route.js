export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '@/lib/firebase-admin';
import { renderRealEstateShotOverlay } from '@/server/services/real-estate/renderShotOverlay.js';

export async function POST(_request, context) {
  try {
    const { projectId, lang } = await (context?.params || {});
    if (!projectId || !lang) {
      return NextResponse.json({ error: 'projectId and lang are required' }, { status: 400 });
    }

    const variantRef = firestore.doc(`projects/${projectId}/variants/${lang}`);
    const variantSnap = await variantRef.get();
    if (!variantSnap.exists) {
      return NextResponse.json({ error: 'Variant not found' }, { status: 404 });
    }
    const variant = variantSnap.data() || {};
    const shotsSnap = await firestore.collection(`projects/${projectId}/variants/${lang}/shots`).orderBy('sortIndex').get();
    const shots = shotsSnap.docs
      .map((doc) => ({ id: doc.id, ...(doc.data() || {}) }))
      .filter((shot) => shot?.disabled !== true && shot?.overlayScene?.layers?.[0]?.editableMeta?.hyperframeOverlay);

    const results = [];
    for (const shot of shots) {
      results.push({
        shotId: shot.id,
        ...(await renderRealEstateShotOverlay({
          firestore,
          projectId,
          lang,
          shotId: shot.id,
        })),
      });
    }

    await variantRef.set({
      realEstate: {
        ...(variant?.realEstate || {}),
        generation: {
          ...(variant?.realEstate?.generation || {}),
          overlayCount: shots.length,
          renderedOverlayCount: results.length,
          lastRenderedOverlayShotId: results.length ? results[results.length - 1].shotId : null,
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    return NextResponse.json({
      success: true,
      renderedCount: results.length,
      results,
    });
  } catch (error) {
    console.error('[real-estate/shots:render-overlays] error', error);
    return NextResponse.json({
      error: 'Failed to render persisted real-estate overlays',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}

