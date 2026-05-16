import 'server-only';
import { getFlowConfig } from '@/lib/config/aiFlow';

// Centralized config + helpers for Nano Banana (Google + Replicate, default + Pro variants)
// This keeps model ids and backend/variant defaults in one place so adapters stay simple.

const BACKEND_GOOGLE = 'google';
const BACKEND_REPLICATE = 'replicate';

const VARIANT_DEFAULT = 'default';
const VARIANT_PRO = 'pro';

const GOOGLE_MODEL_NANO_BANANA_PRO = 'nano_banana_pro';
const GOOGLE_MODEL_NANO_BANANA_2 = 'nano_banana_2';

function resolveAdminNbpProGoogleModel() {
  const flowModel = String(getFlowConfig('contact_sheet_image')?.model || '').trim();
  return (
    process.env.NANO_GEMINI_PRO_MODEL ||
    flowModel ||
    'gemini-3-pro-image-preview'
  );
}

function resolveAdminNbpNano2GoogleModel() {
  return (
    process.env.NANO_GEMINI_MODEL ||
    process.env.GEMINI_IMAGE_MODEL ||
    'gemini-3.1-flash-image-preview'
  );
}

export function getNanoBackendDefault() {
  const raw = String(process.env.NANO_BANANA_BACKEND || '').toLowerCase().trim();
  if (raw === BACKEND_REPLICATE) return BACKEND_REPLICATE;
  return BACKEND_GOOGLE;
}

export function getNanoVariantDefault() {
  const raw = String(process.env.NANO_BANANA_VARIANT_DEFAULT || '').toLowerCase().trim();
  if (raw === VARIANT_PRO) return VARIANT_PRO;
  return VARIANT_DEFAULT;
}

export function getNanoGoogleModel(variant = VARIANT_DEFAULT) {
  const v = (variant === VARIANT_PRO) ? VARIANT_PRO : VARIANT_DEFAULT;

  if (v === VARIANT_PRO) {
    // Prefer explicit Pro override; otherwise fall back to the existing model envs.
    return (
      process.env.NANO_GEMINI_PRO_MODEL ||
      process.env.NANO_GEMINI_MODEL ||
      process.env.GEMINI_IMAGE_MODEL ||
      'gemini-3.1-flash-image-preview'
    );
  }

  // Existing behavior: use NANO_GEMINI_MODEL when present, then GEMINI_IMAGE_MODEL, then default.
  return (
    process.env.NANO_GEMINI_MODEL ||
    process.env.GEMINI_IMAGE_MODEL ||
    'gemini-3.1-flash-image-preview'
  );
}

export function getNanoReplicateModel(variant = VARIANT_DEFAULT) {
  const v = (variant === VARIANT_PRO) ? VARIANT_PRO : VARIANT_DEFAULT;

  if (v === VARIANT_PRO) {
    // Allow an explicit Pro model id while falling back cleanly to the existing default.
    return (
      process.env.NANO_BANANA_PRO_MODEL_ID_REPLICATE ||
      process.env.NANO_BANANA_MODEL_ID_REPLICATE ||
      'google/nano-banana'
    );
  }

  // Default Nano Banana model on Replicate; can be overridden if needed.
  return (
    process.env.NANO_BANANA_MODEL_ID_REPLICATE ||
    'google/nano-banana'
  );
}

export function getNanoGoogleModelOptions() {
  return [
    {
      key: GOOGLE_MODEL_NANO_BANANA_PRO,
      label: 'Nano Banana Pro',
      modelId: resolveAdminNbpProGoogleModel(),
      variant: VARIANT_PRO,
    },
    {
      key: GOOGLE_MODEL_NANO_BANANA_2,
      label: 'Nano Banana 2 (Gemini 3.1 Flash)',
      modelId: resolveAdminNbpNano2GoogleModel(),
      variant: VARIANT_DEFAULT,
    },
  ];
}

export function getNanoGoogleModelDefaultSelection() {
  const options = getNanoGoogleModelOptions();
  const configuredDefault = String(
    getFlowConfig('contact_sheet_image')?.model ||
    process.env.NANO_GEMINI_PRO_MODEL ||
    ''
  ).trim().toLowerCase();
  return (
    options.find((option) => String(option?.modelId || '').trim().toLowerCase() === configuredDefault) ||
    options[0]
  );
}

export function getNanoGoogleModelSelection(value) {
  const requested = String(value || '').trim().toLowerCase();
  const options = getNanoGoogleModelOptions();
  if (!requested) return getNanoGoogleModelDefaultSelection();
  return (
    options.find((option) => (
      option.key === requested ||
      String(option?.modelId || '').trim().toLowerCase() === requested
    )) ||
    getNanoGoogleModelDefaultSelection()
  );
}

export const NANO_BACKENDS = {
  GOOGLE: BACKEND_GOOGLE,
  REPLICATE: BACKEND_REPLICATE,
};

export const NANO_VARIANTS = {
  DEFAULT: VARIANT_DEFAULT,
  PRO: VARIANT_PRO,
};

export const NANO_GOOGLE_MODELS = {
  PRO: GOOGLE_MODEL_NANO_BANANA_PRO,
  NANO_2: GOOGLE_MODEL_NANO_BANANA_2,
};
