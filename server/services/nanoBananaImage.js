// server/services/nanoBananaImage.js
import 'server-only';
import { GoogleGenAI } from '@google/genai';
import { USE_NANOBANANA_REPLICATE } from '@/lib/prompts/nanoBananaPromptJSON';
import { getNanoGoogleModel, getNanoReplicateModel, NANO_VARIANTS } from '@/server/services/nanoBananaConfig';

// Verbose provider logging toggle (silence for clearer planner debugging)
const LOG_NANO_VERBOSE = true;
const NANO_SAFETY_SETTINGS_RELAXED = [
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
];

// Diagnostics helpers (avoid throwing inside logs)
function safeJson(obj, max = 2000) {
  try {
    const s = JSON.stringify(obj);
    return s.length > max ? s.slice(0, max) + `…(+${s.length - max} bytes)` : s;
  } catch {
    return '[unserializable]';
  }
}

function partType(p) {
  if (!p || typeof p !== 'object') return 'unknown';
  if (p.inlineData) return 'inlineData';
  if (p.fileData) return 'fileData';
  if (typeof p.text === 'string') return 'text';
  const k = Object.keys(p)[0];
  return k || 'unknown';
}

function getImageConfig(aspectRatio, modelVariant, resolution) {
  const ar = aspectRatio || '9:16';
  const cfg = { aspectRatio: ar };
  const res = typeof resolution === 'string' ? resolution.trim() : '';
  // Honor explicit resolution first, otherwise fall back to the Pro default.
  if (res) cfg.imageSize = res;
  else if (modelVariant === NANO_VARIANTS.PRO) {
    cfg.imageSize = '1K';
  }
  return cfg;
}

function logGeminiResponse(label, result) {
  if (!LOG_NANO_VERBOSE) return;
  try {
    // Support both return shapes: { response:{ candidates:[] }} and { candidates:[] }
    const hasWrapper = !!(result && typeof result === 'object' && result.response && Array.isArray(result.response.candidates));
    const resp = hasWrapper ? result.response : result;
    const pf = resp?.promptFeedback;
    const cands = Array.isArray(resp?.candidates) ? resp.candidates : [];
    console.log(`🍌 [nanoBananaImage.${label}] promptFeedback`, pf ? {
      blockReason: pf.blockReason,
      safetyRatings: pf.safetyRatings,
    } : 'none');
    console.log(`🍌 [nanoBananaImage.${label}] candidates`, { count: cands.length });
    cands.slice(0, 3).forEach((cand, i) => {
      const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
      const types = parts.map(partType);
      const first = parts[0];
      const inline = first?.inlineData ? { mimeType: first.inlineData.mimeType, b64Len: (first.inlineData.data || '').length } : undefined;
      const file = first?.fileData ? { fileUri: first.fileData.fileUri } : undefined;
      const textPreview = typeof first?.text === 'string' ? first.text.slice(0, 200) : undefined;
      console.log(`🍌 [nanoBananaImage.${label}] cand#${i}`, {
        finishReason: cand?.finishReason,
        safety: cand?.safetyRatings,
        parts: { count: parts.length, types },
        firstPart: inline || file || (textPreview ? { textPreview } : undefined) || partType(first),
      });
    });
    // Raw payload logging (truncated)
    try {
      const resultKeys = result && typeof result === 'object' ? Object.keys(result) : [];
      const rawResp = safeJson(resp, 8000);
      console.log(`🍌 [nanoBananaImage.${label}] raw_result_keys`, resultKeys, { hasWrapper });
      // console.log(`🍌 [nanoBananaImage.${label}] raw_response`, rawResp);
    } catch (e2) {
      console.warn(`🍌 [nanoBananaImage.${label}] raw-log-failed`, e2?.message || e2);
    }
  } catch (e) {
    try { console.warn(`🍌 [nanoBananaImage.${label}] response-log-failed`, e?.message || e); } catch {}
  }
}

/**
 * Helper: convert URL or data URL into Gemini inlineData part
 */
async function toInlineData(src) {
  if (typeof src !== 'string') throw new Error('Invalid image source');
  if (LOG_NANO_VERBOSE) console.log('🍌 [nanoBananaImage.toInlineData] src', typeof src === 'string' ? src.slice(0, 140) : typeof src);
  if (src.startsWith('data:')) {
    const m = src.match(/^data:(.*?);base64,(.*)$/);
    if (!m) throw new Error('Invalid data URL');
    return { inlineData: { mimeType: m[1] || 'image/png', data: m[2] || '' } };
  }
  const res = await fetch(src);
  if (LOG_NANO_VERBOSE) console.log('🍌 [nanoBananaImage.toInlineData] fetch', { ok: res.ok, status: res.status, ct: res.headers.get('content-type'), len: res.headers.get('content-length') });
  if (!res.ok) throw new Error(`fetch ${res.status}`);
  const contentType = res.headers.get('content-type') || 'image/png';
  if (LOG_NANO_VERBOSE) console.log('🍌 [nanoBananaImage.toInlineData] fetched content-type', contentType);
  const ab = await res.arrayBuffer();
  const b64 = Buffer.from(ab).toString('base64');
  return { inlineData: { data: b64, mimeType: contentType } };
}

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not set');
  if (LOG_NANO_VERBOSE) console.log('🍌 [nanoBananaImage.getClient] GEMINI_API_KEY present:', !!apiKey);
  return new GoogleGenAI({ apiKey });
}

/**
 * Composite: person/model holds product (two-image input)
 * @param {{ baseImageUrl: string, productImageUrl: string, aspectRatio?: string, promptJson?: any, modelVariant?: string }} args
 * @returns {Promise<{ dataUrl?: string, b64?: string, mime?: string }>}
 */
export async function compositeHoldProduct({
  baseImageUrl,
  productImageUrl,
  aspectRatio,
  promptJson,
  resolution,
  modelVariant = NANO_VARIANTS.DEFAULT,
}) {
  // Optional Replicate-based path
  if (USE_NANOBANANA_REPLICATE) {
    const promptText = typeof promptJson === 'string' ? promptJson : JSON.stringify(promptJson || {});
    const { output } = await runNanoBananaReplicate({ baseImageUrl, productImageUrl, promptText, aspectRatio, outputFormat: 'png', resolution });
    return { url: output, provider: 'nano-banana' };
  }
  if (LOG_NANO_VERBOSE) {
    console.log('🍌 [nanoBananaImage.compositeHoldProduct] called', {
      aspectRatio,
      promptJsonLen: typeof promptJson === 'string' ? promptJson.length : JSON.stringify(promptJson || {}).length,
      baseImageUrl: baseImageUrl?.slice?.(0, 120),
      productImageUrl: productImageUrl?.slice?.(0, 120),
    });
  }
  if (!baseImageUrl || !productImageUrl) throw new Error('baseImageUrl and productImageUrl are required');
  const client = getClient();
  const baseInline = await toInlineData(baseImageUrl);
  const productInline = await toInlineData(productImageUrl);
  const promptText = typeof promptJson === 'string' ? promptJson : JSON.stringify(promptJson || {});
  if (LOG_NANO_VERBOSE) console.log('🍌 [nanoBananaImage.compositeHoldProduct] prompt', promptText.slice(0, 2000));

  const _model = getNanoGoogleModel(modelVariant);
  const parts = [ baseInline, productInline, { text: promptText } ];
  const req = {
    model: _model,
    contents: [{ role: 'user', parts }],
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: getImageConfig(aspectRatio, modelVariant, resolution),
      safetySettings: NANO_SAFETY_SETTINGS_RELAXED,
    }
  };
  if (LOG_NANO_VERBOSE) console.log('🍌 [nanoBananaImage.compositeHoldProduct] request', { model: _model, parts: parts.length, aspectRatio, config: req.config });
  const result = await client.models.generateContent(req);
  logGeminiResponse('compositeHoldProduct', result);
  const resp = (result && result.response && Array.isArray(result.response.candidates)) ? result.response : result;
  const cand = resp?.candidates?.[0];
  const imagePart = cand?.content?.parts?.find(p => p.inlineData);
  if (!imagePart) throw new Error('Gemini returned no image data');
  const b64 = imagePart.inlineData.data;
  const mime = imagePart.inlineData.mimeType || 'image/png';
  return { b64, mime, dataUrl: `data:${mime};base64,${b64}` };
}

/**
 * Replace product with product (two-image input)
 * @param {{ baseImageUrl: string, productImageUrl: string, aspectRatio?: string, promptText?: string, modelVariant?: string }} args
 */
export async function replaceProductWithProduct({
  baseImageUrl,
  productImageUrl,
  aspectRatio,
  promptText,
  resolution,
  modelVariant = NANO_VARIANTS.DEFAULT,
}) {
  // Optional Replicate-based path
  if (USE_NANOBANANA_REPLICATE) {
    const { output } = await runNanoBananaReplicate({ baseImageUrl, productImageUrl, promptText, aspectRatio, outputFormat: 'png', resolution });
    return { url: output, provider: 'nano-banana' };
  }
  if (LOG_NANO_VERBOSE) {
    console.log('🍌 [nanoBananaImage.replaceProductWithProduct] called', {
      aspectRatio,
      promptTextLen: (promptText || '').length,
      baseImageUrl: baseImageUrl?.slice?.(0, 120),
      productImageUrl: productImageUrl?.slice?.(0, 120),
    });
  }
  if (!baseImageUrl || !productImageUrl) throw new Error('baseImageUrl and productImageUrl are required');
  const client = getClient();
  const baseInline = await toInlineData(baseImageUrl);
  const productInline = await toInlineData(productImageUrl);
  const prompt = String(promptText || 'Replace product in first image with product from second image; preserve geometry and branding.');

  const _model = getNanoGoogleModel(modelVariant);
  const parts = [ baseInline, productInline, { text: prompt } ];
  const imageConfig = getImageConfig(aspectRatio, modelVariant, resolution);
  const req = {
    model: _model,
    contents: [{ role: 'user', parts }],
    config: {
      responseModalities: ['IMAGE'],
      imageConfig,
      safetySettings: NANO_SAFETY_SETTINGS_RELAXED,
    }
  };
  try {
    console.log('🍌 [nanoBananaImage.replaceProductWithProduct] config', {
      model: _model,
      aspectRatio: imageConfig?.aspectRatio,
      imageSize: imageConfig?.imageSize,
    });
  } catch {}
  if (LOG_NANO_VERBOSE) console.log('🍌 [nanoBananaImage.replaceProductWithProduct] request',  req);
  let result;
  try {
    result = await client.models.generateContent(req);
  } catch (e) {
    try {
      console.error('🍌 [nanoBananaImage.replaceProductWithProduct] generateContent failed', {
        message: e?.message,
        name: e?.name,
        // Helpful context for debugging format-related failures (e.g. webp inputs)
        baseMimeType: baseInline?.inlineData?.mimeType,
        productMimeType: productInline?.inlineData?.mimeType,
        aspectRatio: imageConfig?.aspectRatio,
        imageSize: imageConfig?.imageSize,
        outputMimeType: imageConfig?.outputMimeType,
        model: _model,
      });
      if (e?.stack) console.error('🍌 [nanoBananaImage.replaceProductWithProduct] stack', String(e.stack).split('\n').slice(0, 8).join('\n'));
      const keys = e && typeof e === 'object' ? Object.keys(e) : [];
      if (keys.length) console.error('🍌 [nanoBananaImage.replaceProductWithProduct] error keys', keys);
      // Some SDK errors carry nested causes or server payloads
      const cause = e?.cause;
      if (cause) console.error('🍌 [nanoBananaImage.replaceProductWithProduct] cause', {
        message: cause?.message,
        name: cause?.name,
      });
    } catch {}
    throw e;
  }
  logGeminiResponse('replaceProductWithProduct', result);
  const resp = (result && result.response && Array.isArray(result.response.candidates)) ? result.response : result;
  const cand = resp?.candidates?.[0];
  const imagePart = cand?.content?.parts?.find(p => p.inlineData);
  if (!imagePart) throw new Error('Gemini returned no image data');
  const b64 = imagePart.inlineData.data;
  const mime = imagePart.inlineData.mimeType || 'image/png';
  try {
    const sharp = (await import('sharp')).default;
    const buf = Buffer.from(b64, 'base64');
    const meta = await sharp(buf).metadata();
    console.log('🍌 [nanoBananaImage.replaceProductWithProduct] output dimensions', { width: meta.width, height: meta.height, mime });
  } catch (e) {
    try { console.warn('🍌 [nanoBananaImage.replaceProductWithProduct] dimension log failed', e?.message || e); } catch {}
  }
  return { b64, mime, dataUrl: `data:${mime};base64,${b64}` };
}

/**
 * Generate product shot (prompt only)
 * @param {{ promptJson: any, aspectRatio?: string, productImageUrl?: string, baseImageUrl?: string, modelVariant?: string }} args
 */
export async function generateProductShot({
  promptJson,
  aspectRatio,
  productImageUrl,
  baseImageUrl,
  resolution,
  modelVariant = NANO_VARIANTS.DEFAULT,
}) {
  // Optional Replicate-based path – supports prompt-only or prompt + product image conditioning
  if (USE_NANOBANANA_REPLICATE) {
    const promptText = (typeof promptJson === 'string') ? String(promptJson) : JSON.stringify(promptJson || {});
    const { output } = await runNanoBananaReplicate({ baseImageUrl, productImageUrl, promptText, aspectRatio, outputFormat: 'png', resolution });
    return { url: output, provider: 'nano-banana' };
  }
  if (LOG_NANO_VERBOSE) {
    console.log('🍌 [nanoBananaImage.generateProductShot] called', {
      aspectRatio,
      promptLen: typeof promptJson === 'string' ? promptJson.length : JSON.stringify(promptJson || {}).length,
      hasProductImage: !!productImageUrl,
      hasBaseImage: !!baseImageUrl,
    });
  }
  if (!promptJson) throw new Error('promptJson required');
  const client = getClient();
  const prompt = (typeof promptJson === 'string') ? String(promptJson) : JSON.stringify(promptJson || {});
  if (LOG_NANO_VERBOSE) console.log('🍌 [nanoBananaImage.generateProductShot] prompt', prompt.slice(0, 2000));
  const parts = [ { text: prompt } ];
  if (productImageUrl) {
    const prodInline = await toInlineData(productImageUrl);
    parts.push(prodInline);
  }
  const _model = getNanoGoogleModel(modelVariant);
  const orderedParts = [];
  // Put any image conditioning first, then the text prompt (matches official sample)
  for (const p of parts) { if (p?.inlineData) orderedParts.push(p); }
  orderedParts.push({ text: prompt });
  const req = {
    model: _model,
    contents: [{ role: 'user', parts: orderedParts }],
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: getImageConfig(aspectRatio, modelVariant, resolution),
      safetySettings: NANO_SAFETY_SETTINGS_RELAXED,
    }
  };
  if (LOG_NANO_VERBOSE) console.log('🍌 [nanoBananaImage.generateProductShot] request', { model: _model, parts: orderedParts.length, aspectRatio, config: req.config });
  let result;
  try {
    result = await client.models.generateContent(req);
  } catch (e) {
    if (LOG_NANO_VERBOSE) console.error('🍌 [nanoBananaImage.generateProductShot] API error', { message: e?.message, name: e?.name, stack: e?.stack?.split('\n').slice(0, 3).join(' \u2192 ') });
    throw e;
  }
  logGeminiResponse('generateProductShot', result);
  const resp = (result && result.response && Array.isArray(result.response.candidates)) ? result.response : result;
  const cand = resp?.candidates?.[0];
  const imagePart = cand?.content?.parts?.find(p => p.inlineData);
  if (!imagePart) throw new Error('Gemini returned no image data');
  const b64 = imagePart.inlineData.data;
  const mime = imagePart.inlineData.mimeType || 'image/png';
  return { b64, mime, dataUrl: `data:${mime};base64,${b64}` };
}

/**
 * Generate an image from a prompt with optional multi-image conditioning.
 * @param {{ promptText: string, imageUrls?: string[], aspectRatio?: string, resolution?: string, modelVariant?: string }} args
 */
export async function generatePromptedImage({
  promptText,
  imageUrls = [],
  aspectRatio,
  resolution,
  modelVariant = NANO_VARIANTS.PRO,
}) {
  if (!promptText) throw new Error('promptText required');
  const images = Array.isArray(imageUrls) ? imageUrls.filter(Boolean) : [];

  if (USE_NANOBANANA_REPLICATE) {
    const { output } = await runNanoBananaReplicate({
      imageUrls: images,
      promptText,
      aspectRatio,
      outputFormat: 'png',
      resolution,
      modelId: getNanoReplicateModel(modelVariant),
    });
    return { url: output, provider: 'nano-banana' };
  }

  if (LOG_NANO_VERBOSE) {
    console.log('🍌 [nanoBananaImage.generatePromptedImage] called', {
      aspectRatio,
      promptLen: String(promptText || '').length,
      imageCount: images.length,
    });
  }

  const client = getClient();
  const parts = [];
  for (const url of images) {
    const inline = await toInlineData(url);
    parts.push(inline);
  }
  parts.push({ text: String(promptText) });

  const _model = getNanoGoogleModel(modelVariant);
  const req = {
    model: _model,
    contents: [{ role: 'user', parts }],
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: getImageConfig(aspectRatio, modelVariant, resolution),
      safetySettings: NANO_SAFETY_SETTINGS_RELAXED,
    }
  };
  if (LOG_NANO_VERBOSE) {
    console.log('🍌 [nanoBananaImage.generatePromptedImage] request', {
      model: _model,
      parts: parts.length,
      aspectRatio,
      imageSize: req.config?.imageConfig?.imageSize,
    });
  }

  const result = await client.models.generateContent(req);
  logGeminiResponse('generatePromptedImage', result);
  const resp = (result && result.response && Array.isArray(result.response.candidates)) ? result.response : result;
  const cand = resp?.candidates?.[0];
  const imagePart = cand?.content?.parts?.find(p => p.inlineData);
  if (!imagePart) throw new Error('Gemini returned no image data');
  const b64 = imagePart.inlineData.data;
  const mime = imagePart.inlineData.mimeType || 'image/png';
  return { b64, mime, dataUrl: `data:${mime};base64,${b64}` };
}

/**
 * Single-step product-in-scene generation
 * Takes a scene prompt and product image(s), generates the scene WITH the product placed naturally.
 * This is the single-step alternative to the two-step flow (generateSceneShot → replaceProductWithProduct).
 *
 * @param {{ promptJson: any, productImageUrls: string[], aspectRatio?: string, resolution?: string, modelVariant?: string }} args
 * @returns {Promise<{ dataUrl?: string, b64?: string, mime?: string }>}
 */
export async function generateProductInScene({
  promptJson,
  productImageUrls = [],
  aspectRatio,
  resolution,
  modelVariant = NANO_VARIANTS.PRO, // Default to Pro for single-step since it's the recommended path
}) {
  // Ensure we have at least one product image
  const productImages = Array.isArray(productImageUrls)
    ? productImageUrls.filter(Boolean)
    : (productImageUrls ? [productImageUrls] : []);

  if (!promptJson) throw new Error('promptJson (scene prompt) is required for single-step generation');
  if (productImages.length === 0) throw new Error('At least one productImageUrl is required for single-step generation');

  // Optional Replicate-based path
  if (USE_NANOBANANA_REPLICATE) {
    const promptText = typeof promptJson === 'string' ? promptJson : JSON.stringify(promptJson || {});
    // Enhance prompt for product placement
    const enhancedPrompt = buildSingleStepPrompt(promptText, productImages.length);
    const { output } = await runNanoBananaReplicate({
      baseImageUrl: undefined,
      productImageUrl: productImages[0], // First product for now; multi-product support can be extended
      promptText: enhancedPrompt,
      aspectRatio,
      outputFormat: 'png',
      resolution,
      modelId: getNanoReplicateModel(modelVariant),
    });
    return { url: output, provider: 'nano-banana-single-step' };
  }

  const client = getClient();
  const scenePrompt = typeof promptJson === 'string' ? promptJson : JSON.stringify(promptJson || {});

  // Build enhanced prompt for single-step product placement
  const enhancedPrompt = buildSingleStepPrompt(scenePrompt, productImages.length);

  console.log('🍌 [nanoBananaImage.generateProductInScene] single-step generation', {
    aspectRatio,
    promptLen: enhancedPrompt.length,
    productCount: productImages.length,
    modelVariant,
    promptPreview: enhancedPrompt.slice(0, 300),
  });

  // Build parts: product images first, then prompt (matches official sample ordering)
  const parts = [];
  for (const imgUrl of productImages) {
    const inline = await toInlineData(imgUrl);
    parts.push(inline);
  }
  parts.push({ text: enhancedPrompt });

  const _model = getNanoGoogleModel(modelVariant);
  const req = {
    model: _model,
    contents: [{ role: 'user', parts }],
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: getImageConfig(aspectRatio, modelVariant, resolution),
      safetySettings: NANO_SAFETY_SETTINGS_RELAXED,
    }
  };

  console.log('🍌 [nanoBananaImage.generateProductInScene] request', {
    model: _model,
    partsCount: parts.length,
    aspectRatio,
    imageSize: req.config?.imageConfig?.imageSize,
  });

  let result;
  try {
    result = await client.models.generateContent(req);
  } catch (e) {
    console.error('🍌 [nanoBananaImage.generateProductInScene] API error', {
      message: e?.message,
      name: e?.name,
    });
    throw e;
  }

  logGeminiResponse('generateProductInScene', result);
  const resp = (result && result.response && Array.isArray(result.response.candidates)) ? result.response : result;
  const cand = resp?.candidates?.[0];
  const imagePart = cand?.content?.parts?.find(p => p.inlineData);
  if (!imagePart) throw new Error('Gemini returned no image data for single-step generation');

  const b64 = imagePart.inlineData.data;
  const mime = imagePart.inlineData.mimeType || 'image/png';

  // Log output dimensions for debugging
  try {
    const sharp = (await import('sharp')).default;
    const buf = Buffer.from(b64, 'base64');
    const meta = await sharp(buf).metadata();
    console.log('🍌 [nanoBananaImage.generateProductInScene] output dimensions', {
      width: meta.width,
      height: meta.height,
      mime,
    });
  } catch {}

  return { b64, mime, dataUrl: `data:${mime};base64,${b64}` };
}

/**
 * Build an enhanced prompt for single-step product-in-scene generation
 * Instructs the model to naturally place the product(s) in the described scene
 */
function buildSingleStepPrompt(scenePrompt, productCount = 1) {
  const productRef = productCount > 1 ? 'the attached products' : 'the attached product';
  const placement = productCount > 1
    ? 'Place each product naturally and prominently in the scene.'
    : 'Place the product naturally and prominently in the scene.';

  return `Generate an image based on this scene description: ${scenePrompt}

IMPORTANT: Use ${productRef} from the attached image(s) as the source of truth. ${placement}
- Preserve the exact product shape, colors, logo, and branding
- Do not alter, distort, or reimagine the product design
- The product should look like it naturally belongs in the scene
- Ensure the product is clearly visible and not obscured
- Maintain proper scale and perspective relative to the scene elements`;
}

/**
 * Generate pure scene shot (prompt only; no product conditioning)
 * @param {{ promptJson: any, aspectRatio?: string, baseImageUrl?: string, modelVariant?: string }} args
 */
export async function generateSceneShot({
  promptJson,
  aspectRatio,
  baseImageUrl,
  resolution,
  modelVariant = NANO_VARIANTS.DEFAULT,
}) {
  // Optional Replicate-based path – prompt-only, no product image
  console.log('🎛️ [nanoBananaImage.generateSceneShot] called', { promptJson, aspectRatio, baseImageUrl, resolution, modelVariant });
  console.log('🎛️ [nanoBananaImage.generateSceneShot] USE_NANOBANANA_REPLICATE', USE_NANOBANANA_REPLICATE);
  if (USE_NANOBANANA_REPLICATE) {
    const promptText = (typeof promptJson === 'string') ? String(promptJson) : JSON.stringify(promptJson || {});
    const { output } = await runNanoBananaReplicate({ baseImageUrl, productImageUrl: undefined, promptText, aspectRatio, outputFormat: 'png', resolution });
    return { url: output, provider: 'nano-banana' };
  }
  if (!promptJson) throw new Error('promptJson required');
  const client = getClient();
  const rawPrompt = (typeof promptJson === 'string') ? String(promptJson) : JSON.stringify(promptJson || {});
  const prompt = baseImageUrl
    ? `Use the attached image as the base composition and preserve the core subject.\nApply this visual edit request:\n${rawPrompt}`
    : rawPrompt;
  if (LOG_NANO_VERBOSE) console.log('🍌 [nanoBananaImage.generateSceneShot] prompt', prompt.slice(0, 2000));
  const parts = [];
  if (baseImageUrl) {
    try {
      const baseInline = await toInlineData(baseImageUrl);
      parts.push(baseInline);
    } catch (e) {
      if (LOG_NANO_VERBOSE) console.warn('🍌 [nanoBananaImage.generateSceneShot] base image read failed', e?.message || e);
    }
  }
  parts.push({ text: prompt });
  const _model = getNanoGoogleModel(modelVariant);
  const req = {
    model: _model,
    contents: [{ role: 'user', parts }],
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: getImageConfig(aspectRatio, modelVariant, resolution),
      safetySettings: NANO_SAFETY_SETTINGS_RELAXED,
    }
  };
  if (LOG_NANO_VERBOSE) console.log('🍌 [nanoBananaImage.generateSceneShot] request', { req });
  if (LOG_NANO_VERBOSE) console.log('🍌 [nanoBananaImage.generateSceneShot] request', { imageConfig: req.config.imageConfig });
  let result;
  try { result = await client.models.generateContent(req); } catch (e) {
    if (LOG_NANO_VERBOSE) console.error('🍌 [nanoBananaImage.generateSceneShot] API error', { message: e?.message });
    throw e;
  }
  console.log('generateSceneShot', result);
  const resp = (result && result.response && Array.isArray(result.response.candidates)) ? result.response : result;
  const cand = resp?.candidates?.[0];
  const imagePart = cand?.content?.parts?.find(p => p.inlineData);
  if (!imagePart) throw new Error('Gemini returned no image data');
  const b64 = imagePart.inlineData.data;
  const mime = imagePart.inlineData.mimeType || 'image/png';
  return { b64, mime, dataUrl: `data:${mime};base64,${b64}` };
}

// Minimal helper to run nano-banana on Replicate and normalize output
// Usage: runNanoBananaReplicate({ baseImageUrl?, productImageUrl?, promptText?, aspectRatio?, outputFormat?, modelId? })
export async function runNanoBananaReplicate({
  baseImageUrl,
  productImageUrl,
  imageUrls,
  promptText = 'replace product in first image with a product in second image',
  aspectRatio = '9:16',
  outputFormat = 'png',
  modelId,
  resolution,
}) {
  const Replicate = (await import('replicate')).default;
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) throw new Error('REPLICATE_API_TOKEN is not set');
  const replicate = new Replicate({ auth: token });

  const orderedImages = Array.isArray(imageUrls) && imageUrls.length
    ? imageUrls
    : [baseImageUrl, productImageUrl].filter(Boolean);
  const input = {
    prompt: String(promptText || ''),
    // Include only provided images; model should handle 0, 1, or 2 images depending on operation
    image_input: orderedImages.filter(Boolean).map(String),
    aspect_ratio: String(aspectRatio || '9:16'),
    output_format: String(outputFormat || 'png'),
  };
  if (resolution) input.resolution = String(resolution);

  let raw;
  try {
    const resolvedModelId = modelId || getNanoReplicateModel(NANO_VARIANTS.DEFAULT);
    raw = await replicate.run(resolvedModelId, { input });
  } catch (e) {
    if (LOG_NANO_VERBOSE) console.error('🍌 [nanoBananaReplicate] error', { message: e?.message });
    throw e;
  }

  let url = null;
  if (raw && typeof raw === 'object' && typeof raw.output === 'string') {
    url = raw.output;
  } else if (typeof raw === 'string') {
    url = raw;
  } else if (raw && typeof raw.url === 'function') {
    const u = raw.url();
    url = typeof u === 'string' ? u : (u?.href || String(u));
  }
  if (!url) throw new Error('Replicate nano-banana returned no URL');
  return { output: url, b64: undefined, provider: 'nano-banana' };
}
