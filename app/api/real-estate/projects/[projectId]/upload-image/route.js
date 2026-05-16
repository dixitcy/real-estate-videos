export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import AWS from '@/lib/aws-v3-compat';
import { firestore } from '@/lib/firebase-admin';
import {
  buildEmptyRealEstateProjectData,
  normalizeRealEstateAspectRatio,
  slugify,
} from '@/lib/real-estate/shared.js';

const s3 = new AWS.S3({
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  region: process.env.AWS_REGION || process.env.S3_REGION,
});

function buildPublicUrl(bucket, region, key) {
  return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
}

export async function POST(request, context) {
  try {
    const { projectId } = await (context?.params || {});
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
    }

    const projectRef = firestore.doc(`projects/${projectId}`);
    const projectSnap = await projectRef.get();
    if (!projectSnap.exists) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get('image');
    const kind = slugify(formData.get('kind'), 'property');

    if (!file) {
      return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
    }
    if (!file.type?.startsWith('image/')) {
      return NextResponse.json({ error: 'Only image files are allowed' }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    if (buffer.length > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'File too large. Maximum size is 10MB.' }, { status: 413 });
    }

    const bucket = process.env.S3_BUCKET || process.env.BUCKET_NAME;
    const region = process.env.S3_REGION || process.env.AWS_REGION;
    if (!bucket || !region) {
      return NextResponse.json({ error: 'S3 is not configured' }, { status: 500 });
    }

    const extension = String(file.name || 'image.png').split('.').pop() || 'png';
    const safeName = slugify(String(file.name || '').replace(/\.[^.]+$/, ''), 'image');
    const key = [
      'projects',
      projectId,
      'real-estate',
      'inputs',
      kind,
      `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${safeName}.${extension}`,
    ].join('/');

    await s3.upload({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: file.type,
      ContentDisposition: 'inline',
      CacheControl: 'max-age=86400',
    }).promise();

    const image = {
      id: `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: String(file.name || 'image').trim(),
      kind,
      key,
      url: buildPublicUrl(bucket, region, key),
    };

    const project = projectSnap.data() || {};
    const existingRealEstate = project?.realEstate && typeof project.realEstate === 'object'
      ? project.realEstate
      : buildEmptyRealEstateProjectData({
          brief: project?.briefPrompt || '',
          aspectRatio: normalizeRealEstateAspectRatio(project?.aspectRatio),
        });
    const propertyImages = Array.isArray(existingRealEstate?.propertyImages) ? existingRealEstate.propertyImages : [];

    const patch = {
      updatedAt: FieldValue.serverTimestamp(),
      realEstate: {
        ...existingRealEstate,
        avatarImage: kind === 'avatar' ? image : (existingRealEstate?.avatarImage || null),
        propertyImages: kind === 'property'
          ? [...propertyImages, image].slice(0, 6)
          : propertyImages,
      },
    };
    if (kind === 'avatar') {
      patch.avatar = {
        source: 'upload',
        url: image.url,
      };
    }
    await projectRef.set(patch, { merge: true });

    return NextResponse.json({
      success: true,
      image,
    });
  } catch (error) {
    console.error('[real-estate/projects:upload-image] error', error);
    return NextResponse.json({
      error: 'Failed to upload real-estate image',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}

