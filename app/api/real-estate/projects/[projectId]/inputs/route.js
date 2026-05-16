export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '@/lib/firebase-admin';
import {
  buildEmptyRealEstateProjectData,
  normalizeRealEstateAspectRatio,
  normalizeRealEstateImageProvider,
  normalizeRealEstateMaxShots,
  REAL_ESTATE_SCHEMA_VERSION,
} from '@/lib/real-estate/shared.js';

function normalizeImage(image = {}) {
  return {
    id: String(image?.id || '').trim(),
    name: String(image?.name || '').trim(),
    url: String(image?.url || '').trim(),
    key: String(image?.key || '').trim() || null,
    kind: String(image?.kind || '').trim() || null,
  };
}

export async function POST(request, context) {
  try {
    const { projectId } = await (context?.params || {});
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const projectRef = firestore.doc(`projects/${projectId}`);
    const variantRef = firestore.doc(`projects/${projectId}/variants/en`);
    const [projectSnap, variantSnap] = await Promise.all([projectRef.get(), variantRef.get()]);
    if (!projectSnap.exists || !variantSnap.exists) {
      return NextResponse.json({ error: 'Project or variant not found' }, { status: 404 });
    }

    const existingProject = projectSnap.data() || {};
    const existingVariant = variantSnap.data() || {};
    const existingRealEstate = existingProject?.realEstate && typeof existingProject.realEstate === 'object'
      ? existingProject.realEstate
      : buildEmptyRealEstateProjectData({});
    const nextImageProvider = body?.imageProvider
      ? normalizeRealEstateImageProvider(body.imageProvider)
      : normalizeRealEstateImageProvider(existingVariant?.realEstate?.imageProvider);
    const nextMaxShots = body?.maxShots != null
      ? normalizeRealEstateMaxShots(body.maxShots)
      : normalizeRealEstateMaxShots(existingRealEstate?.maxShots);

    const nextBrief = typeof body?.brief === 'string' ? body.brief.trim() : existingRealEstate?.brief || '';
    const nextAspectRatio = body?.aspectRatio
      ? normalizeRealEstateAspectRatio(body.aspectRatio)
      : normalizeRealEstateAspectRatio(existingRealEstate?.aspectRatio || existingProject?.aspectRatio);
    const nextAvatarImage = body?.avatarImage === null
      ? null
      : (body?.avatarImage ? normalizeImage(body.avatarImage) : (existingRealEstate?.avatarImage || null));
    const nextPropertyImages = Array.isArray(body?.propertyImages)
      ? body.propertyImages.map((image) => normalizeImage(image)).filter((image) => image.id && image.url).slice(0, 6)
      : (Array.isArray(existingRealEstate?.propertyImages) ? existingRealEstate.propertyImages : []);

    const patch = {
      briefPrompt: nextBrief,
      aspectRatio: nextAspectRatio,
      realEstate: {
        schemaVersion: REAL_ESTATE_SCHEMA_VERSION,
        ...existingRealEstate,
        brief: nextBrief,
        aspectRatio: nextAspectRatio,
        maxShots: nextMaxShots,
        avatarImage: nextAvatarImage,
        propertyImages: nextPropertyImages,
      },
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (nextAvatarImage?.url) {
      patch.avatar = {
        source: 'upload',
        url: nextAvatarImage.url,
      };
    }

    const batch = firestore.batch();
    batch.set(projectRef, patch, { merge: true });
    batch.set(variantRef, {
      realEstate: {
        ...(existingVariant?.realEstate || {}),
        imageProvider: nextImageProvider,
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    await batch.commit();

    return NextResponse.json({
      success: true,
      projectId,
      realEstate: patch.realEstate,
      imageProvider: nextImageProvider,
      maxShots: nextMaxShots,
    });
  } catch (error) {
    console.error('[real-estate/projects:inputs] error', error);
    return NextResponse.json({
      error: 'Failed to update real-estate inputs',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}
