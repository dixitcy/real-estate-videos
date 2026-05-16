import 'server-only';

import { getNanoReplicateModel, NANO_VARIANTS } from '@/server/services/nanoBananaConfig';
import { runNanoBananaReplicate } from '@/server/services/nanoBananaImage';

/**
 * Replicate-backed Nano Banana composite:
 * person/model holds product (two-image input)
 */
export async function replicateCompositeHoldProduct({
  baseImageUrl,
  productImageUrl,
  aspectRatio,
  promptJson,
  resolution,
  variant = NANO_VARIANTS.DEFAULT,
}) {
  const promptText =
    typeof promptJson === 'string'
      ? promptJson
      : JSON.stringify(promptJson || {});

  const modelId = getNanoReplicateModel(variant);
  const { output } = await runNanoBananaReplicate({
    baseImageUrl,
    productImageUrl,
    promptText,
    aspectRatio,
    outputFormat: 'png',
    modelId,
    resolution,
  });
  return { url: output, provider: 'nano-banana' };
}

/**
 * Replicate-backed Nano Banana replace-in-scene (two-image input)
 */
export async function replicateReplaceProductWithProduct({
  baseImageUrl,
  productImageUrl,
  aspectRatio,
  promptText,
  resolution,
  variant = NANO_VARIANTS.DEFAULT,
}) {
  const modelId = getNanoReplicateModel(variant);
  const { output } = await runNanoBananaReplicate({
    baseImageUrl,
    productImageUrl,
    promptText,
    aspectRatio,
    outputFormat: 'png',
    modelId,
    resolution,
  });
  return { url: output, provider: 'nano-banana' };
}

/**
 * Replicate-backed Nano Banana product shot generation
 */
export async function replicateGenerateProductShot({
  promptJson,
  aspectRatio,
  productImageUrl,
  baseImageUrl,
  resolution,
  variant = NANO_VARIANTS.DEFAULT,
}) {
  const promptText =
    typeof promptJson === 'string'
      ? String(promptJson)
      : JSON.stringify(promptJson || {});

  const modelId = getNanoReplicateModel(variant);
  const { output } = await runNanoBananaReplicate({
    baseImageUrl,
    productImageUrl,
    promptText,
    aspectRatio,
    outputFormat: 'png',
    modelId,
    resolution,
  });
  return { url: output, provider: 'nano-banana' };
}

/**
 * Replicate-backed Nano Banana pure scene shot generation (no product conditioning)
 */
export async function replicateGenerateSceneShot({
  promptJson,
  aspectRatio,
  baseImageUrl,
  resolution,
  variant = NANO_VARIANTS.DEFAULT,
}) {
  const promptText =
    typeof promptJson === 'string'
      ? String(promptJson)
      : JSON.stringify(promptJson || {});

  const modelId = getNanoReplicateModel(variant);
  const { output } = await runNanoBananaReplicate({
    baseImageUrl,
    productImageUrl: undefined,
    promptText,
    aspectRatio,
    outputFormat: 'png',
    modelId,
    resolution,
  });
  return { url: output, provider: 'nano-banana' };
}

/**
 * Replicate-backed Nano Banana single-step product-in-scene generation
 * Takes a scene prompt and product image(s), generates the scene WITH the product placed naturally.
 * This is the single-step alternative to the two-step flow.
 */
export async function replicateGenerateProductInScene({
  promptJson,
  productImageUrls = [],
  aspectRatio,
  resolution,
  variant = NANO_VARIANTS.PRO, // Default to Pro for single-step
}) {
  const productImages = Array.isArray(productImageUrls)
    ? productImageUrls.filter(Boolean)
    : (productImageUrls ? [productImageUrls] : []);

  if (productImages.length === 0) {
    throw new Error('At least one productImageUrl is required for single-step generation');
  }

  const scenePrompt =
    typeof promptJson === 'string'
      ? String(promptJson)
      : JSON.stringify(promptJson || {});

  // Build enhanced prompt for single-step product placement
  const enhancedPrompt = buildReplicateSingleStepPrompt(scenePrompt, productImages.length);

  console.log('🍌 [nanoBananaReplicate.generateProductInScene] single-step generation', {
    aspectRatio,
    promptLen: enhancedPrompt.length,
    productCount: productImages.length,
    variant,
  });

  const modelId = getNanoReplicateModel(variant);
  // For Replicate, we pass the first product image; multi-product support can be extended
  const { output } = await runNanoBananaReplicate({
    baseImageUrl: undefined,
    productImageUrl: productImages[0],
    promptText: enhancedPrompt,
    aspectRatio,
    outputFormat: 'png',
    modelId,
    resolution,
  });

  return { url: output, provider: 'nano-banana-single-step' };
}

/**
 * Build an enhanced prompt for single-step product-in-scene generation (Replicate)
 */
function buildReplicateSingleStepPrompt(scenePrompt, productCount = 1) {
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

