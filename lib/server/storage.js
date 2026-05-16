import AWS from '@/lib/aws-v3-compat';

const region = process.env.AWS_REGION || process.env.S3_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1';
const s3 = new AWS.S3({ region, signatureVersion: 'v4' });

function getPublicBase(bucket) {
  const base = process.env.S3_UPLOADS_PUBLIC_BASE_URL || `https://${bucket}.s3.${region}.amazonaws.com`;
  return base.replace(/\/$/, '');
}

/**
 * Copy an owner asset object into a project-local original path.
 *
 * @param {{ bucketName?: string, assetStoragePath: string, projectDestPath: string }} opts
 * @returns {Promise<{ url: string, bucket: string, key: string }>}
 */
export async function copyAssetToProjectOriginal(opts) {
  const bucket = opts.bucketName || process.env.BUCKET_NAME;
  if (!bucket) throw new Error('BUCKET_NAME env not set');
  const sourceKey = String(opts.assetStoragePath || '').replace(/^\//, '');
  const destKey = String(opts.projectDestPath || '').replace(/^\//, '');
  if (!sourceKey || !destKey) throw new Error('assetStoragePath and projectDestPath are required');
  const sourceBucket = opts.assetBucketName || process.env.S3_ASSETS_BUCKET || bucket;

  try {
    console.log('[storage.copyAssetToProjectOriginal] start', {
      bucket,
      region,
      sourceBucket,
      sourceKey,
      destKey,
    });
  } catch {}

  // Optional: check that the source exists to improve error diagnostics
  try {
    await s3.headObject({ Bucket: sourceBucket, Key: sourceKey }).promise();
    try { console.log('[storage.copyAssetToProjectOriginal] source exists'); } catch {}
  } catch (headErr) {
    try { console.error('[storage.copyAssetToProjectOriginal] headObject failed', { code: headErr?.code, message: headErr?.message, bucket: sourceBucket, sourceKey }); } catch {}
  }

  // S3 requires CopySource with leading slash
  try {
    await s3.copyObject({
      Bucket: bucket,
      Key: destKey,
      CopySource: `/${sourceBucket}/${sourceKey}`,
      MetadataDirective: 'COPY',
    }).promise();
    try { console.log('[storage.copyAssetToProjectOriginal] copyObject ok'); } catch {}
  } catch (err) {
    try { console.error('[storage.copyAssetToProjectOriginal] copyObject error', { code: err?.code, message: err?.message, bucket, sourceBucket, sourceKey, destKey }); } catch {}
    throw err;
  }

  const url = `${getPublicBase(bucket)}/${encodeURI(destKey)}`;
  return { url, bucket, key: destKey };
}

/**
 * Upload a Buffer to S3 and return its public URL.
 * @param {{ bucketName?: string, key: string, buffer: Buffer, contentType?: string, cacheControl?: string }} opts
 */
export async function uploadBufferToS3(opts) {
  const bucket = opts.bucketName || process.env.BUCKET_NAME;
  if (!bucket) throw new Error('BUCKET_NAME env not set');
  const key = String(opts.key || '').replace(/^\//, '');
  if (!key) throw new Error('key is required');
  const contentType = opts.contentType || 'image/png';
  const cacheControl = opts.cacheControl || 'public, max-age=31536000, immutable';

  await s3.upload({
    Bucket: bucket,
    Key: key,
    Body: opts.buffer,
    ContentType: contentType,
    CacheControl: cacheControl,
    ACL: undefined, // bucket should be ACL-less and served via public base
    ContentDisposition: 'inline',
  }).promise();

  const url = `${getPublicBase(bucket)}/${encodeURI(key)}`;
  return { url, bucket, key };
}
