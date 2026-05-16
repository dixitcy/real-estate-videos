import localAiFlowConfig from '@/config/ai-flow.json';

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cloneValue(value) {
  if (Array.isArray(value)) return value.map((item) => cloneValue(item));
  if (isPlainObject(value)) {
    return Object.entries(value).reduce((acc, [key, child]) => {
      acc[key] = cloneValue(child);
      return acc;
    }, {});
  }
  return value;
}

export function createEmptyAiFlowConfig() {
  return {
    meta: { version: 0 },
    overrides: {
      allowUserProviderOverride: {},
      allowUserModelOverride: {},
    },
    flows: {},
    limits: {},
  };
}

export function normalizeAiFlowConfigInput(value) {
  const base = createEmptyAiFlowConfig();
  if (!isPlainObject(value)) return base;
  const next = cloneValue(value);
  next.meta = isPlainObject(next.meta) ? next.meta : { ...base.meta };
  next.overrides = isPlainObject(next.overrides) ? next.overrides : {};
  next.overrides.allowUserProviderOverride = isPlainObject(next.overrides.allowUserProviderOverride)
    ? next.overrides.allowUserProviderOverride
    : {};
  next.overrides.allowUserModelOverride = isPlainObject(next.overrides.allowUserModelOverride)
    ? next.overrides.allowUserModelOverride
    : {};
  next.flows = isPlainObject(next.flows) ? next.flows : {};
  next.limits = isPlainObject(next.limits) ? next.limits : {};
  return mergeAiFlowConfigs(base, next);
}

export function mergeAiFlowConfigs(baseValue, overrideValue) {
  const base = normalizeAiFlowBase(baseValue);
  if (!isPlainObject(overrideValue)) return cloneValue(base);
  return mergeValues(base, overrideValue);
}

function normalizeAiFlowBase(value) {
  return isPlainObject(value) ? cloneValue(value) : createEmptyAiFlowConfig();
}

function mergeValues(baseValue, overrideValue) {
  if (Array.isArray(overrideValue)) return cloneValue(overrideValue);
  if (!isPlainObject(overrideValue)) {
    return typeof overrideValue === 'undefined' ? cloneValue(baseValue) : overrideValue;
  }
  const base = isPlainObject(baseValue) ? baseValue : {};
  const out = { ...cloneValue(base) };
  for (const [key, overrideChild] of Object.entries(overrideValue)) {
    const baseChild = base[key];
    if (isPlainObject(overrideChild) && isPlainObject(baseChild)) {
      out[key] = mergeValues(baseChild, overrideChild);
      continue;
    }
    out[key] = cloneValue(overrideChild);
  }
  return out;
}

export function getDefaultAiFlowClientConfig() {
  return normalizeAiFlowConfigInput(localAiFlowConfig);
}

function normalizeProviderModel(provider, model) {
  const rawProvider = String(provider || '').trim().toLowerCase();
  const rawModel = String(model || '').trim();
  if (rawProvider === 'google' && rawModel) return rawModel.startsWith('google/') ? rawModel : `google/${rawModel}`;
  if (rawProvider && rawModel) return `${rawProvider}:${rawModel}`;
  return rawModel;
}

export function resolveVideoDefaultModelFromAiFlow(configValue) {
  const config = normalizeAiFlowConfigInput(configValue);
  const flow = config?.flows?.video_generate || {};
  return normalizeProviderModel(flow.provider, flow.model) || 'google/veo-3.1-fast';
}

export function resolveImageDefaultProviderFromAiFlow(configValue) {
  const config = normalizeAiFlowConfigInput(configValue);
  const flow = config?.flows?.image_generate || {};
  const provider = String(flow.provider || '').trim().toLowerCase();
  if (provider === 'google') return 'nano_pro_google';
  if (provider === 'replicate') return 'nano_pro_replicate';
  if (provider === 'openai') return 'openai';
  return provider || 'nano_pro_google';
}

function normalizeContactSheetClipModel(modelValue) {
  const raw = String(modelValue || '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (lower === 'kling' || lower.includes('kling-2.6-pro')) return 'kling-2.6-pro';
  if (lower === 'veo-3.1-fast-generate-001' || lower === 'google/veo-3.1-fast-generate-001' || lower === 'veo-3.1-fast-generate-preview' || lower === 'google/veo-3.1-fast-generate-preview') {
    return 'google/veo-3.1-fast';
  }
  if (lower === 'veo-3.1-generate-001' || lower === 'google/veo-3.1-generate-001' || lower === 'veo-3.1-generate-preview' || lower === 'google/veo-3.1-generate-preview') {
    return 'google/veo-3.1';
  }
  if (lower === 'fal:seedance-1.5-pro' || lower === 'seedance-1.5-pro' || lower === 'seedance-1.5' || lower.includes('seedance/v1.5/pro')) {
    return 'fal:seedance-1.5-pro';
  }
  return raw;
}

export function resolveContactSheetClipDefaultsFromAiFlow(configValue) {
  const config = normalizeAiFlowConfigInput(configValue);
  const flow = config?.flows?.contact_sheet_clips || {};
  const provider = String(flow.provider || '').trim().toLowerCase();
  const model = String(flow.model || '').trim();
  const imageSource = String(flow.image_source || 'keyframes').trim().toLowerCase() === 'tiles' ? 'tiles' : 'keyframes';
  if (model) {
    if (provider === 'google') {
      return { model: normalizeContactSheetClipModel(`google/${model.replace(/^google\//i, '')}`), imageSource };
    }
    return { model: normalizeContactSheetClipModel(model), imageSource };
  }
  if (provider === 'google') return { model: 'google/veo-3.1-fast', imageSource };
  return { model: 'kling-2.6-pro', imageSource };
}

export function getStoryGridDefaultEnabledFromAiFlow(configValue) {
  const config = normalizeAiFlowConfigInput(configValue);
  return !!config?.flows?.story_grid?.enabled;
}
