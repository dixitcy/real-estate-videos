export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '@/lib/firebase-admin';
import { upsertVariantStepStatus } from '@/lib/pipelineStatus.js';
import {
  finalizePreparedRealEstateShotMedia,
  persistTalkingShotPromptPlan,
  prepareRealEstateShotMedia,
} from '@/server/services/real-estate/generateShotMedia.js';
import { buildFallbackTalkingShotPromptPlan, planTalkingShotPrompts } from '@/server/services/real-estate/planTalkingShotPrompts.js';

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
    const provider = String(variant?.realEstate?.imageProvider || 'gpt-image-2/edit');
    const shotsSnap = await firestore.collection(`projects/${projectId}/variants/${lang}/shots`).orderBy('sortIndex').get();
    const shots = shotsSnap.docs
      .map((doc) => ({ id: doc.id, ...(doc.data() || {}) }))
      .filter((shot) => shot?.disabled !== true && String(shot?.plan?.sourceType || '') === 'real_estate');
    if (!shots.length) {
      return NextResponse.json({ error: 'No active real-estate shots to generate' }, { status: 400 });
    }

    await upsertVariantStepStatus(variantRef, 'images', 'generating');
    await upsertVariantStepStatus(variantRef, 'clips', 'generating');

    const preparedShots = [];
    for (const shot of shots) {
      preparedShots.push(await prepareRealEstateShotMedia({
        firestore,
        projectId,
        lang,
        shotId: shot.id,
        provider,
      }));
    }

    const talkingPreparedShots = preparedShots.filter((entry) => entry?.isTalking);
    let promptPlansByShotId = new Map();
    let promptPlannerModel = null;
    if (talkingPreparedShots.length) {
      const planned = await planTalkingShotPrompts({
        shots: talkingPreparedShots.map((entry) => ({
          shot: entry.shot,
          propertyAnalysis: entry.propertyAnalysis,
          stagedImage: entry.stagedImage,
        })),
      });
      promptPlannerModel = planned.model || null;
      promptPlansByShotId = new Map(
        (Array.isArray(planned.promptPlans) ? planned.promptPlans : []).map((entry) => [String(entry?.shotId || '').trim(), entry?.promptPlan || null])
      );
      for (const prepared of talkingPreparedShots) {
        const promptPlan = promptPlansByShotId.get(String(prepared.shot.id).trim())
          || buildFallbackTalkingShotPromptPlan({
            shot: prepared.shot,
            propertyAnalysis: prepared.propertyAnalysis,
          });
        promptPlansByShotId.set(String(prepared.shot.id).trim(), promptPlan);
        await persistTalkingShotPromptPlan({
          prepared,
          promptPlan,
          promptPlannerModel,
        });
      }
    }

    const results = [];
    for (const prepared of preparedShots) {
      results.push({
        shotId: prepared.shot.id,
        ...(await finalizePreparedRealEstateShotMedia({
          prepared,
          promptPlan: prepared.isTalking
            ? (promptPlansByShotId.get(String(prepared.shot.id).trim()) || null)
            : null,
          promptPlannerModel,
        })),
      });
    }

    await variantRef.set({
      realEstate: {
        ...(variant?.realEstate || {}),
        status: 'shot_media_ready',
        generation: {
          ...(variant?.realEstate?.generation || {}),
          shotCount: shots.length,
          generatedShotCount: results.length,
          lastGeneratedShotId: results.length ? results[results.length - 1].shotId : null,
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    await upsertVariantStepStatus(variantRef, 'images', 'ready');
    await upsertVariantStepStatus(variantRef, 'clips', 'ready');

    return NextResponse.json({
      success: true,
      generatedCount: results.length,
      results,
    });
  } catch (error) {
    console.error('[real-estate/shots:generate] error', error);
    return NextResponse.json({
      error: 'Failed to generate persisted real-estate shots',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}
