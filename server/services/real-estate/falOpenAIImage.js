import 'server-only';

import { fal } from '@fal-ai/client';

const DEFAULT_FAL_GPT_IMAGE_MODEL = 'openai/gpt-image-2';
const DEFAULT_FAL_GPT_IMAGE_EDIT_MODEL = 'openai/gpt-image-2/edit';

function resolveFalCredentials(env = process.env) {
  return String(env?.FAL_API_KEY || env?.FAL_KEY || process.env.FAL_API_KEY || process.env.FAL_KEY || '').trim();
}

function serializeForLog(value, depth = 0) {
  if (depth > 5) return '[MaxDepth]';
  if (value == null) return value;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map((entry) => serializeForLog(entry, depth + 1));
  if (value instanceof Error) return serializeErrorForLog(value, depth + 1);
  if (typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) {
      out[key] = serializeForLog(value[key], depth + 1);
    }
    return out;
  }
  return String(value);
}

function serializeErrorForLog(error, depth = 0) {
  if (!error || typeof error !== 'object') {
    return {
      message: String(error || ''),
    };
  }
  const ownKeys = Array.from(new Set([
    ...Object.keys(error),
    ...Object.getOwnPropertyNames(error),
  ]));
  const out = {};
  ownKeys.forEach((key) => {
    try {
      out[key] = serializeForLog(error[key], depth + 1);
    } catch {
      out[key] = '[Unreadable]';
    }
  });
  if (!out.message && error?.message) out.message = String(error.message);
  if (!out.name && error?.name) out.name = String(error.name);
  return out;
}

function safeJsonStringify(value) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

async function probeImageUrl(url) {
  const normalizedUrl = String(url || '').trim();
  if (!normalizedUrl) return null;
  const base = { url: normalizedUrl };
  try {
    const response = await fetch(normalizedUrl, { method: 'HEAD' });
    return {
      ...base,
      method: 'HEAD',
      ok: response.ok,
      status: response.status,
      contentType: response.headers.get('content-type') || null,
      contentLength: response.headers.get('content-length') || null,
      cacheControl: response.headers.get('cache-control') || null,
      contentDisposition: response.headers.get('content-disposition') || null,
    };
  } catch (headError) {
    try {
      const response = await fetch(normalizedUrl, { method: 'GET' });
      return {
        ...base,
        method: 'GET',
        ok: response.ok,
        status: response.status,
        contentType: response.headers.get('content-type') || null,
        contentLength: response.headers.get('content-length') || null,
        cacheControl: response.headers.get('cache-control') || null,
        contentDisposition: response.headers.get('content-disposition') || null,
        headError: serializeErrorForLog(headError),
      };
    } catch (getError) {
      return {
        ...base,
        method: 'HEAD',
        ok: false,
        status: null,
        contentType: null,
        contentLength: null,
        headError: serializeErrorForLog(headError),
        getError: serializeErrorForLog(getError),
      };
    }
  }
}

function resolveFalImageUrl(result) {
  try {
    const data = result?.data || result;
    if (Array.isArray(data?.images) && data.images[0]?.url) return data.images[0].url;
    if (data?.image?.url) return data.image.url;
    if (data?.url) return data.url;
  } catch {}
  return null;
}

function resolveFalImageModel({
  model = '',
  textModel = '',
  imageUrls = [],
}) {
  const hasRefs = Array.isArray(imageUrls) && imageUrls.length > 0;
  const requestedModel = String(model || '').trim();
  const requestedTextModel = String(textModel || '').trim();

  if (hasRefs) {
    if (requestedModel) return requestedModel;
    if (requestedTextModel) return requestedTextModel.endsWith('/edit') ? requestedTextModel : `${requestedTextModel}/edit`;
    return DEFAULT_FAL_GPT_IMAGE_EDIT_MODEL;
  }

  if (requestedTextModel) return requestedTextModel;
  if (requestedModel) return requestedModel.endsWith('/edit')
    ? requestedModel.replace(/\/edit$/i, '')
    : requestedModel;
  return DEFAULT_FAL_GPT_IMAGE_MODEL;
}

export async function generateRealEstateFalOpenAIImage({
  promptText,
  imageUrls = [],
  model = '',
  textModel = '',
  imageSize = 'auto',
  quality = 'high',
  outputFormat = 'png',
  env,
} = {}) {
  const prompt = String(promptText || '').trim();
  if (!prompt) throw new Error('promptText required');

  const falKey = resolveFalCredentials(env || process.env);
  if (!falKey) throw new Error('FAL_API_KEY or FAL_KEY is not set');

  fal.config({ credentials: falKey });

  const effectiveImageUrls = Array.isArray(imageUrls)
    ? imageUrls.map((url) => String(url || '').trim()).filter(Boolean)
    : [];
  const resolvedModel = resolveFalImageModel({
    model,
    textModel,
    imageUrls: effectiveImageUrls,
  });

  const input = {
    prompt,
    image_size: imageSize || 'auto',
    quality: quality || 'high',
    num_images: 1,
    output_format: outputFormat || 'png',
  };

  if (effectiveImageUrls.length) {
    input.image_urls = effectiveImageUrls;
  }

  const imageUrlProbes = effectiveImageUrls.length
    ? await Promise.all(effectiveImageUrls.map((url) => probeImageUrl(url)))
    : [];

  try {
    console.log('[real-estate/fal-openai-image] request', {
      model: resolvedModel,
      input: serializeForLog(input),
      imageUrlProbes: serializeForLog(imageUrlProbes),
      imageUrlProbesJson: safeJsonStringify(imageUrlProbes),
    });
  } catch {}

  let result;
  try {
    result = await fal.subscribe(resolvedModel, {
      input,
      logs: true,
      onQueueUpdate: (update) => {
        if (update?.status !== 'IN_PROGRESS') return;
        const messages = Array.isArray(update?.logs)
          ? update.logs.map((log) => String(log?.message || '').trim()).filter(Boolean)
          : [];
        if (messages.length) {
          console.log('[real-estate/fal-openai-image] queue', {
            model: resolvedModel,
            messages,
          });
        }
      },
    });
  } catch (error) {
    const message = String(error?.message || 'FAL GPT Image request failed');
    const detailsExpanded = serializeForLog(error?.body || error?.fieldErrors || null);
    const detail0Expanded = serializeForLog(error?.body?.detail?.[0] || null);
    try {
      console.error('[real-estate/fal-openai-image] error', {
        model: resolvedModel,
        input: serializeForLog(input),
        imageUrlProbes: serializeForLog(imageUrlProbes),
        message,
        status: error?.status || null,
        details: detailsExpanded,
        detail0: detail0Expanded,
        detailsJson: safeJsonStringify(detailsExpanded),
        detail0Json: safeJsonStringify(detail0Expanded),
        error: serializeErrorForLog(error),
      });
    } catch {}
    throw new Error(message);
  }

  const imageUrl = resolveFalImageUrl(result);
  if (!imageUrl) throw new Error('FAL GPT Image returned no image URL');

  try {
    console.log('[real-estate/fal-openai-image] response', {
      model: resolvedModel,
      requestId: result?.requestId || null,
      data: serializeForLog(result?.data || result),
      resolvedImageUrl: imageUrl,
    });
  } catch {}

  return {
    url: imageUrl,
    imageUrl,
    provider: 'fal',
    model: resolvedModel,
    requestId: result?.requestId || null,
  };
}
