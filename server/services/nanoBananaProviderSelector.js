import 'server-only';

import {
  getNanoBackendDefault,
  getNanoVariantDefault,
  NANO_BACKENDS,
  NANO_VARIANTS,
} from '@/server/services/nanoBananaConfig';
import {
  compositeHoldProduct,
  replaceProductWithProduct,
  generateProductShot,
  generateSceneShot,
  generateProductInScene,
} from '@/server/services/nanoBananaImage';
import {
  replicateCompositeHoldProduct,
  replicateReplaceProductWithProduct,
  replicateGenerateProductShot,
  replicateGenerateSceneShot,
  replicateGenerateProductInScene,
} from '@/server/services/nanoBananaReplicate';

/**
 * Get a Nano Banana provider implementation for the given backend + variant.
 * This is intentionally thin so that route code can stay unaware of model ids.
 */
export function getNanoProvider(opts = {}) {
  const backend =
    opts.backend && typeof opts.backend === 'string'
      ? opts.backend
      : getNanoBackendDefault();
  const variant =
    opts.variant && typeof opts.variant === 'string'
      ? opts.variant
      : getNanoVariantDefault();

  const v = variant === NANO_VARIANTS.PRO ? NANO_VARIANTS.PRO : NANO_VARIANTS.DEFAULT;

  // Replicate backend – always go through the dedicated Replicate adapter.
  if (backend === NANO_BACKENDS.REPLICATE) {
    return {
      backend,
      variant: v,
      composite: (args) =>
        replicateCompositeHoldProduct({ ...args, variant: v }),
      replaceProduct: (args) =>
        replicateReplaceProductWithProduct({ ...args, variant: v }),
      generate: (args) =>
        replicateGenerateProductShot({ ...args, variant: v }),
      generateScene: (args) =>
        replicateGenerateSceneShot({ ...args, variant: v }),
      // Single-step: scene prompt + product image(s) in one call
      generateSingleStep: (args) =>
        replicateGenerateProductInScene({ ...args, variant: v }),
    };
  }

  // Google backend – default vs Pro are distinguished via modelVariant.
  const modelVariant =
    v === NANO_VARIANTS.PRO ? NANO_VARIANTS.PRO : NANO_VARIANTS.DEFAULT;

  return {
    backend: NANO_BACKENDS.GOOGLE,
    variant: v,
    composite: (args) =>
      compositeHoldProduct({ ...args, modelVariant }),
    replaceProduct: (args) =>
      replaceProductWithProduct({ ...args, modelVariant }),
    generate: (args) =>
      generateProductShot({ ...args, modelVariant }),
    generateScene: (args) =>
      generateSceneShot({ ...args, modelVariant }),
    // Single-step: scene prompt + product image(s) in one call
    generateSingleStep: (args) =>
      generateProductInScene({ ...args, modelVariant }),
  };
}


