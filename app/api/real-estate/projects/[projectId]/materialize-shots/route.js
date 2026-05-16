export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '@/lib/firebase-admin';
import { upsertVariantStepStatus } from '@/lib/pipelineStatus.js';
import { materializeRealEstateShots } from '@/server/services/real-estate/materializeShots.js';

export async function POST(_request, context) {
  try {
    const { projectId } = await (context?.params || {});
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
    }

    const projectRef = firestore.doc(`projects/${projectId}`);
    const variantRef = firestore.doc(`projects/${projectId}/variants/en`);
    const [projectSnap, variantSnap] = await Promise.all([projectRef.get(), variantRef.get()]);
    if (!projectSnap.exists || !variantSnap.exists) {
      return NextResponse.json({ error: 'Project or variant not found' }, { status: 404 });
    }

    const project = projectSnap.data() || {};
    const variant = variantSnap.data() || {};
    await upsertVariantStepStatus(variantRef, 'planning', 'generating');
    const materialized = await materializeRealEstateShots({
      firestore,
      projectId,
      lang: 'en',
      project,
      variant,
    });

    await variantRef.set({
      realEstate: {
        ...(variant?.realEstate || {}),
        status: 'shots_materialized',
        generation: {
          ...(variant?.realEstate?.generation || {}),
          shotCount: materialized.materializedCount,
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    await upsertVariantStepStatus(variantRef, 'planning', 'ready');

    return NextResponse.json({
      success: true,
      ...materialized,
    });
  } catch (error) {
    console.error('[real-estate/projects:materialize-shots] error', error);
    return NextResponse.json({
      error: 'Failed to materialize persisted real-estate shots',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}

