export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '@/lib/firebase-admin';
import { analyzeRealEstateInputs } from '@/server/services/real-estate/analyzeInputs.js';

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
    const realEstateProject = project?.realEstate || {};
    const avatarImage = realEstateProject?.avatarImage || null;
    const propertyImages = Array.isArray(realEstateProject?.propertyImages) ? realEstateProject.propertyImages : [];
    const brief = String(realEstateProject?.brief || project?.briefPrompt || '').trim();

    await variantRef.set({
      realEstate: {
        ...(variant?.realEstate || {}),
        status: 'analyzing',
        analysis: {
          ...(variant?.realEstate?.analysis || {}),
          status: 'running',
          error: null,
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    const analysis = await analyzeRealEstateInputs({
      avatarImage,
      propertyImages,
      brief,
    });

    await variantRef.set({
      realEstate: {
        ...(variant?.realEstate || {}),
        status: 'analysis_ready',
        analysis: {
          status: 'ready',
          data: analysis,
          model: analysis?.model || null,
          error: null,
          completedAt: FieldValue.serverTimestamp(),
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    return NextResponse.json({
      success: true,
      analysis,
    });
  } catch (error) {
    console.error('[real-estate/projects:analyze] error', error);
    return NextResponse.json({
      error: 'Failed to analyze persisted real-estate project',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}

