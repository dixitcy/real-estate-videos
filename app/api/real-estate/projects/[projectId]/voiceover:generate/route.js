export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '@/lib/firebase-admin';
import { upsertVariantStepStatus } from '@/lib/pipelineStatus.js';
import { generatePersistedRealEstateVoiceover } from '@/server/services/real-estate/generatePersistedVoiceover.js';
import { transcribeAndPersistRealEstateVoiceover } from '@/server/services/real-estate/transcribeVoiceover.js';

export async function POST(_request, context) {
  try {
    const { projectId } = await (context?.params || {});
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
    }

    const projectRef = firestore.doc(`projects/${projectId}`);
    const variantRef = firestore.doc(`projects/${projectId}/variants/en`);
    const scriptRef = firestore.doc(`projects/${projectId}/variants/en/script/default`);
    const [projectSnap, variantSnap, scriptSnap] = await Promise.all([projectRef.get(), variantRef.get(), scriptRef.get()]);
    if (!projectSnap.exists || !variantSnap.exists || !scriptSnap.exists) {
      return NextResponse.json({ error: 'Project, variant, or script not found' }, { status: 404 });
    }

    const variant = variantSnap.data() || {};
    const script = scriptSnap.data() || {};
    const voiceoverText = String(script?.voiceoverText || '').trim();
    if (!voiceoverText) {
      return NextResponse.json({ error: 'Compose the script before generating voiceover' }, { status: 400 });
    }

    await upsertVariantStepStatus(variantRef, 'voiceover', 'generating');
    await variantRef.set({
      realEstate: {
        ...(variant?.realEstate || {}),
        status: 'generating_voiceover',
        voiceover: {
          ...(variant?.realEstate?.voiceover || {}),
          status: 'running',
          error: null,
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    const voiceover = await generatePersistedRealEstateVoiceover({
      projectId,
      lang: 'en',
      text: voiceoverText,
    });
    const alignmentSpans = Array.isArray(variant?.realEstate?.script?.data?.shots) ? variant.realEstate.script.data.shots : [];
    const transcript = await transcribeAndPersistRealEstateVoiceover({
      firestore,
      projectId,
      lang: 'en',
      audioUrl: voiceover.url,
      alignmentSpans,
    });

    await variantRef.set({
      voiceover: {
        url: voiceover.url,
        provider: voiceover.provider,
        durationSec: transcript?.totalDurationSec || null,
        voiceId: voiceover.voiceId || null,
        generatedAt: FieldValue.serverTimestamp(),
      },
      realEstate: {
        ...(variant?.realEstate || {}),
        status: 'voiceover_ready',
        voiceover: {
          status: 'ready',
          provider: voiceover.provider,
          voiceId: voiceover.voiceId || null,
          model: voiceover.modelId || null,
          audioUrl: voiceover.url,
          error: null,
          completedAt: FieldValue.serverTimestamp(),
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    await upsertVariantStepStatus(variantRef, 'voiceover', 'ready');

    return NextResponse.json({
      success: true,
      voiceover,
      transcript: {
        totalDurationSec: transcript?.totalDurationSec || null,
        alignedSpans: transcript?.alignedSpans || [],
      },
    });
  } catch (error) {
    console.error('[real-estate/projects:voiceover] error', error);
    return NextResponse.json({
      error: 'Failed to generate persisted real-estate voiceover',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}

