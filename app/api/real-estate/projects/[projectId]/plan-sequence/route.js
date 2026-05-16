export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '@/lib/firebase-admin';
import { upsertVariantStepStatus } from '@/lib/pipelineStatus.js';
import { planRealEstateSequence } from '@/server/services/real-estate/planSequence.js';

export async function POST(_request, context) {
  try {
    const { projectId } = await (context?.params || {});
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
    }

    const projectRef = firestore.doc(`projects/${projectId}`);
    const variantRef = firestore.doc(`projects/${projectId}/variants/en`);
    const cuesRef = firestore.doc(`projects/${projectId}/variants/en/captions/intentCues`);
    const [projectSnap, variantSnap, cuesSnap] = await Promise.all([projectRef.get(), variantRef.get(), cuesRef.get()]);
    if (!projectSnap.exists || !variantSnap.exists) {
      return NextResponse.json({ error: 'Project or variant not found' }, { status: 404 });
    }

    const project = projectSnap.data() || {};
    const variant = variantSnap.data() || {};
    const analysis = variant?.realEstate?.analysis?.data || null;
    const scriptData = variant?.realEstate?.script?.data || null;
    if (!analysis || !scriptData) {
      return NextResponse.json({ error: 'Analyze inputs and compose the script before planning the sequence' }, { status: 400 });
    }

    await upsertVariantStepStatus(variantRef, 'planning', 'generating');
    await variantRef.set({
      realEstate: {
        ...(variant?.realEstate || {}),
        status: 'planning_sequence',
        sequence: {
          ...(variant?.realEstate?.sequence || {}),
          status: 'running',
          error: null,
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    const alignedSpans = Array.isArray(cuesSnap.data()?.cues) ? cuesSnap.data().cues : [];
    const planned = planRealEstateSequence({
      analysis,
      scriptData,
      propertyImages: Array.isArray(project?.realEstate?.propertyImages) ? project.realEstate.propertyImages : [],
      alignedSpans,
      maxShots: Number(project?.realEstate?.maxShots || 3),
    });

    await projectRef.set({
      realEstate: {
        ...(project?.realEstate || {}),
        heroCandidates: planned.heroCandidates,
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    await variantRef.set({
      realEstate: {
        ...(variant?.realEstate || {}),
        status: 'sequence_ready',
        talkingBlocks: planned.talkingBlocks,
        sequence: {
          status: 'ready',
          items: planned.sequence.items,
          overlayIntents: planned.sequence.overlayIntents,
          error: null,
          completedAt: FieldValue.serverTimestamp(),
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    return NextResponse.json({
      success: true,
      talkingBlocks: planned.talkingBlocks,
      sequence: planned.sequence,
      heroCandidates: planned.heroCandidates,
    });
  } catch (error) {
    console.error('[real-estate/projects:plan-sequence] error', error);
    return NextResponse.json({
      error: 'Failed to plan persisted real-estate sequence',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}
