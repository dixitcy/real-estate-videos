export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '@/lib/firebase-admin';
import { composeRealEstateScript } from '@/server/services/real-estate/composeScript.js';
import { upsertVariantStepStatus } from '@/lib/pipelineStatus.js';

export async function POST(_request, context) {
  try {
    const { projectId } = await (context?.params || {});
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
    }

    const projectRef = firestore.doc(`projects/${projectId}`);
    const variantRef = firestore.doc(`projects/${projectId}/variants/en`);
    const scriptRef = firestore.doc(`projects/${projectId}/variants/en/script/default`);
    const [projectSnap, variantSnap] = await Promise.all([projectRef.get(), variantRef.get()]);
    if (!projectSnap.exists || !variantSnap.exists) {
      return NextResponse.json({ error: 'Project or variant not found' }, { status: 404 });
    }

    const project = projectSnap.data() || {};
    const variant = variantSnap.data() || {};
    const analysis = variant?.realEstate?.analysis?.data || null;
    if (!analysis) {
      return NextResponse.json({ error: 'Run analysis before composing the script' }, { status: 400 });
    }

    await upsertVariantStepStatus(variantRef, 'script', 'generating');
    await variantRef.set({
      realEstate: {
        ...(variant?.realEstate || {}),
        status: 'composing_script',
        script: {
          ...(variant?.realEstate?.script || {}),
          status: 'running',
          error: null,
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    const composition = await composeRealEstateScript({
      analysis,
      propertyImages: Array.isArray(project?.realEstate?.propertyImages) ? project.realEstate.propertyImages : [],
      brief: String(project?.realEstate?.brief || project?.briefPrompt || '').trim(),
      aspectRatio: String(project?.realEstate?.aspectRatio || project?.aspectRatio || '16:9'),
      maxShots: Number(project?.realEstate?.maxShots || 3),
    });

    await scriptRef.set({
      voiceoverText: composition?.script?.text || '',
      realEstate: {
        shots: composition?.shots || [],
        seedancePromptOutline: composition?.seedancePromptOutline || '',
      },
      updatedAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    await variantRef.set({
      realEstate: {
        ...(variant?.realEstate || {}),
        status: 'script_ready',
        script: {
          status: 'ready',
          data: composition,
          notes: composition?.notes || [],
          model: composition?.model || null,
          error: null,
          completedAt: FieldValue.serverTimestamp(),
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    await upsertVariantStepStatus(variantRef, 'script', 'ready');

    return NextResponse.json({
      success: true,
      composition,
    });
  } catch (error) {
    console.error('[real-estate/projects:compose] error', error);
    return NextResponse.json({
      error: 'Failed to compose persisted real-estate script',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}
