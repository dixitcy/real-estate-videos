export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { firestore } from '@/lib/firebase-admin';
import { REAL_ESTATE_DEFAULT_LANG } from '@/lib/real-estate/shared.js';

export async function GET(request, context) {
  try {
    const { projectId } = await (context?.params || {});
    const lang = String(new URL(request.url).searchParams.get('lang') || REAL_ESTATE_DEFAULT_LANG).trim() || REAL_ESTATE_DEFAULT_LANG;
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
    }

    const projectRef = firestore.doc(`projects/${projectId}`);
    const variantRef = firestore.doc(`projects/${projectId}/variants/${lang}`);
    const [projectSnap, variantSnap] = await Promise.all([projectRef.get(), variantRef.get()]);
    if (!projectSnap.exists) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }
    return NextResponse.json({
      success: true,
      project: {
        id: projectSnap.id,
        ...(projectSnap.data() || {}),
      },
      variant: variantSnap.exists ? {
        id: variantSnap.id,
        ...(variantSnap.data() || {}),
      } : null,
    });
  } catch (error) {
    console.error('[real-estate/projects:get] error', error);
    return NextResponse.json({
      error: 'Failed to read real-estate project',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}

