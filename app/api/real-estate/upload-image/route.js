export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import AWS from '@/lib/aws-v3-compat';

const s3 = new AWS.S3({
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  region: process.env.AWS_REGION,
});

function sanitizePathSegment(value, fallback) {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || fallback;
}

function buildPublicUrl(bucket, region, key) {
  return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
}

export async function POST(request) {
  try {
    const formData = await request.formData();
    const file = formData.get('image');
    const sessionId = sanitizePathSegment(formData.get('sessionId'), 'session');
    const kind = sanitizePathSegment(formData.get('kind'), 'property');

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
    const safeName = sanitizePathSegment(file.name?.replace(/\.[^.]+$/, ''), 'image');
    const key = [
      'temp-uploads',
      'real-estate',
      sessionId,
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

    return NextResponse.json({
      success: true,
      id: `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      kind,
      key,
      url: buildPublicUrl(bucket, region, key),
    });
  } catch (error) {
    console.error('[real-estate/upload-image] error', error);
    return NextResponse.json({
      error: 'Failed to upload image',
      details: error?.message || 'Unknown error',
    }, { status: 500 });
  }
}
