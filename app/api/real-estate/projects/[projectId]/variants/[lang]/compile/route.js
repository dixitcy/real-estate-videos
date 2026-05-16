export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '@/lib/firebase-admin';
import { upsertVariantStepStatus } from '@/lib/pipelineStatus.js';

export async function POST(_request, context) {
  try {
    const { projectId, lang } = await (context?.params || {});
    if (!projectId || !lang) {
      return NextResponse.json({ error: 'projectId and lang are required' }, { status: 400 });
    }

    const projectRef = firestore.doc(`projects/${projectId}`);
    const variantRef = firestore.doc(`projects/${projectId}/variants/${lang}`);
    const [projectSnap, variantSnap] = await Promise.all([projectRef.get(), variantRef.get()]);
    if (!projectSnap.exists || !variantSnap.exists) {
      return NextResponse.json({ error: 'Project or variant not found' }, { status: 404 });
    }

    const project = projectSnap.data() || {};
    const variant = variantSnap.data() || {};
    await upsertVariantStepStatus(variantRef, 'final', 'compiling');
    await variantRef.set({
      finalVideo: {
        ...(variant?.finalVideo || {}),
        status: 'queued',
        error: null,
        compiledAt: null,
      },
      realEstate: {
        ...(variant?.realEstate || {}),
        compile: {
          ...(variant?.realEstate?.compile || {}),
          status: 'queued',
          workflowId: null,
          startedAt: FieldValue.serverTimestamp(),
          error: null,
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    const orchestratorUrl = process.env.ORCHESTRATOR_API_URL || 'http://localhost:8000';
    const response = await fetch(`${orchestratorUrl}/video/real-estate/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.ORCHESTRATOR_API_KEY || 'dev-key'}`,
      },
      body: JSON.stringify({
        projectId,
        lang,
        aspectRatio: String(project?.realEstate?.aspectRatio || project?.aspectRatio || '16:9'),
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      await upsertVariantStepStatus(
        variantRef,
        'final',
        'error',
        { errorMessage: payload?.error || response.statusText || 'Failed to start real-estate compile workflow' }
      );
      await variantRef.set({
        finalVideo: {
          ...(variant?.finalVideo || {}),
          status: 'failed',
          error: payload?.error || response.statusText || 'Failed to start real-estate compile workflow',
        },
        realEstate: {
          ...(variant?.realEstate || {}),
          compile: {
            ...(variant?.realEstate?.compile || {}),
            status: 'error',
            error: payload?.error || response.statusText || 'Failed to start real-estate compile workflow',
          },
        },
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      return NextResponse.json({
        error: payload?.error || 'Failed to start real-estate compile workflow',
      }, { status: 500 });
    }

    await variantRef.set({
      realEstate: {
        ...(variant?.realEstate || {}),
        compile: {
          ...(variant?.realEstate?.compile || {}),
          status: 'started',
          workflowId: payload?.workflow_id || null,
          startedAt: FieldValue.serverTimestamp(),
          error: null,
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    return NextResponse.json({
      success: true,
      workflowId: payload?.workflow_id || null,
      status: payload?.status || 'started',
    });
  } catch (error) {
    console.error('[real-estate/compile] error', error);
    return NextResponse.json({
      error: 'Failed to start persisted real-estate compile',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}

