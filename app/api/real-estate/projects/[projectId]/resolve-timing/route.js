export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '@/lib/firebase-admin';
import { resolveRealEstateSequenceTiming } from '@/server/services/real-estate/resolveTiming.js';

export async function POST(_request, context) {
  try {
    const { projectId } = await (context?.params || {});
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
    }

    const variantRef = firestore.doc(`projects/${projectId}/variants/en`);
    const variantSnap = await variantRef.get();
    if (!variantSnap.exists) {
      return NextResponse.json({ error: 'Variant not found' }, { status: 404 });
    }
    const variant = variantSnap.data() || {};
    const sequenceItems = Array.isArray(variant?.realEstate?.sequence?.items) ? variant.realEstate.sequence.items : [];
    const talkingBlocks = Array.isArray(variant?.realEstate?.talkingBlocks) ? variant.realEstate.talkingBlocks : [];
    const totalDurationSec = Number(variant?.voiceover?.durationSec || variant?.realEstate?.script?.data?.script?.durationSec || 15);
    if (!sequenceItems.length || !talkingBlocks.length) {
      return NextResponse.json({ error: 'Plan the sequence before resolving timing' }, { status: 400 });
    }

    const sequenceTiming = resolveRealEstateSequenceTiming({
      sequenceItems,
      talkingBlocks,
      totalDurationSec,
    });

    await variantRef.set({
      realEstate: {
        ...(variant?.realEstate || {}),
        status: 'timing_resolved',
        sequenceTiming: {
          ...sequenceTiming,
          completedAt: FieldValue.serverTimestamp(),
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    return NextResponse.json({
      success: true,
      sequenceTiming,
    });
  } catch (error) {
    console.error('[real-estate/projects:resolve-timing] error', error);
    return NextResponse.json({
      error: 'Failed to resolve persisted real-estate timing',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}

