export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '@/lib/firebase-admin';
import { generateProjectTitle } from '@/lib/project-utils';
import { getInitialSteps } from '@/lib/pipelineStatus.js';
import {
  buildEmptyRealEstateProjectData,
  createEmptyRealEstateState,
  normalizeRealEstateAspectRatio,
  normalizeRealEstateImageProvider,
  normalizeRealEstateMaxShots,
  REAL_ESTATE_DEFAULT_LANG,
} from '@/lib/real-estate/shared.js';

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const userId = String(body?.userId || body?.user_id || '').trim();
    const brief = String(body?.brief || '').trim();
    const aspectRatio = normalizeRealEstateAspectRatio(body?.aspectRatio);
    const imageProvider = normalizeRealEstateImageProvider(body?.imageProvider);
    const maxShots = normalizeRealEstateMaxShots(body?.maxShots);
    const title = String(body?.title || '').trim() || generateProjectTitle(brief || 'Real estate video', {});

    if (!userId) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 });
    }

    const projectRef = firestore.collection('projects').doc();
    const variantRef = projectRef.collection('variants').doc(REAL_ESTATE_DEFAULT_LANG);
    const scriptRef = variantRef.collection('script').doc('default');
    const captionsRef = variantRef.collection('captions');
    const now = FieldValue.serverTimestamp();

    const batch = firestore.batch();
    batch.set(projectRef, {
      userId,
      title,
      type: 'agentic',
      status: 'draft',
      briefPrompt: brief,
      aspectRatio,
      totalDurationSec: 0,
      defaultLanguage: REAL_ESTATE_DEFAULT_LANG,
      activeLanguage: REAL_ESTATE_DEFAULT_LANG,
      videoKind: 'real_estate',
      realEstate: buildEmptyRealEstateProjectData({
        brief,
        aspectRatio,
        maxShots,
      }),
      createdAt: now,
      updatedAt: now,
    }, { merge: true });

    batch.set(variantRef, {
      lang: REAL_ESTATE_DEFAULT_LANG,
      steps: getInitialSteps(),
      finalVideo: {
        status: 'pending',
        compiledAt: null,
        error: null,
      },
      realEstate: createEmptyRealEstateState({ imageProvider }),
      createdAt: now,
      updatedAt: now,
    }, { merge: true });

    batch.set(scriptRef, {
      voiceoverText: '',
      createdAt: now,
      updatedAt: now,
    }, { merge: true });

    batch.set(captionsRef.doc('default'), {
      language: REAL_ESTATE_DEFAULT_LANG,
      cues: [],
      createdAt: now,
      updatedAt: now,
    }, { merge: true });
    batch.set(captionsRef.doc('words'), {
      language: REAL_ESTATE_DEFAULT_LANG,
      words: [],
      createdAt: now,
      updatedAt: now,
    }, { merge: true });
    batch.set(captionsRef.doc('segments'), {
      language: REAL_ESTATE_DEFAULT_LANG,
      segments: [],
      createdAt: now,
      updatedAt: now,
    }, { merge: true });
    batch.set(captionsRef.doc('intentCues'), {
      language: REAL_ESTATE_DEFAULT_LANG,
      cues: [],
      createdAt: now,
      updatedAt: now,
    }, { merge: true });

    await batch.commit();

    return NextResponse.json({
      success: true,
      projectId: projectRef.id,
      lang: REAL_ESTATE_DEFAULT_LANG,
    });
  } catch (error) {
    console.error('[real-estate/projects:create] error', error);
    return NextResponse.json({
      error: 'Failed to create real-estate project',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}
