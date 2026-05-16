import 'server-only';

import fs from 'fs';
import path from 'path';
import {
  createEmptyAiFlowConfig,
  mergeAiFlowConfigs,
  normalizeAiFlowConfigInput,
} from '@/lib/config/aiFlowShared.js';

const AI_FLOW_ADMIN_DOC_PATH = 'admin/aiFlowConfig';
const REMOTE_CACHE_TTL_MS = 30_000;

let localMemo = null;
let localMemoMtimeMs = 0;

let remoteDocCache = null;
let remoteDocCacheFetchedAt = 0;
let remoteDocLoadPromise = null;

function loadLocalConfig() {
  const configPath = path.resolve(process.cwd(), 'config', 'ai-flow.json');
  try {
    const stat = fs.statSync(configPath);
    const nextMtimeMs = Number(stat?.mtimeMs || 0);
    if (localMemo && localMemoMtimeMs === nextMtimeMs) return localMemo;
    const raw = fs.readFileSync(configPath, 'utf8');
    localMemo = normalizeAiFlowConfigInput(JSON.parse(raw));
    localMemoMtimeMs = nextMtimeMs;
  } catch {
    localMemo = createEmptyAiFlowConfig();
    localMemoMtimeMs = 0;
  }
  return localMemo;
}

function isCacheFresh() {
  return !!remoteDocCache && (Date.now() - remoteDocCacheFetchedAt) < REMOTE_CACHE_TTL_MS;
}

function normalizeRemoteConfigDoc(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') {
    return {
      enabled: false,
      config: createEmptyAiFlowConfig(),
      source: null,
      updatedBy: null,
      updatedAt: null,
      syncedAt: null,
    };
  }
  return {
    enabled: snapshot.enabled !== false,
    config: normalizeAiFlowConfigInput(snapshot.config),
    source: snapshot.source ? String(snapshot.source) : null,
    updatedBy: snapshot.updatedBy ? String(snapshot.updatedBy) : null,
    updatedAt: snapshot.updatedAt ?? null,
    syncedAt: snapshot.syncedAt ?? null,
  };
}

async function readRemoteConfigDoc() {
  try {
    const { firestore } = await import('@/lib/firebase-admin');
    const snap = await firestore.doc(AI_FLOW_ADMIN_DOC_PATH).get();
    if (!snap.exists) return normalizeRemoteConfigDoc(null);
    return normalizeRemoteConfigDoc(snap.data() || {});
  } catch {
    return normalizeRemoteConfigDoc(null);
  }
}

async function refreshRemoteConfigDoc(force = false) {
  if (!force && isCacheFresh()) return remoteDocCache;
  if (!force && remoteDocLoadPromise) return remoteDocLoadPromise;
  remoteDocLoadPromise = readRemoteConfigDoc()
    .then((doc) => {
      const normalized = normalizeRemoteConfigDoc(doc);
      remoteDocCache = normalized;
      remoteDocCacheFetchedAt = Date.now();
      return normalized;
    })
    .finally(() => {
      remoteDocLoadPromise = null;
    });
  return remoteDocLoadPromise;
}

function refreshRemoteConfigDocInBackground() {
  if (isCacheFresh() || remoteDocLoadPromise) return;
  refreshRemoteConfigDoc(false).catch(() => {});
}

function getMergedConfigSync() {
  const localConfig = loadLocalConfig();
  refreshRemoteConfigDocInBackground();
  if (!remoteDocCache?.enabled) return localConfig;
  return mergeAiFlowConfigs(localConfig, remoteDocCache.config);
}

function parseProvModel(value) {
  if (!value || typeof value !== 'string') return null;
  const separatorIndex = value.indexOf(':');
  if (separatorIndex === -1) return { provider: value.trim(), model: '' };
  return {
    provider: value.slice(0, separatorIndex).trim(),
    model: value.slice(separatorIndex + 1).trim(),
  };
}

function normalizeTimestamp(value) {
  try {
    if (!value) return null;
    if (typeof value?.toDate === 'function') return value.toDate().toISOString();
    if (value instanceof Date) return value.toISOString();
    return String(value);
  } catch {
    return null;
  }
}

export function getAiFlowLocalConfig() {
  return loadLocalConfig();
}

export function getAiFlowConfig() {
  return getMergedConfigSync();
}

export function getFlowConfig(flow) {
  const config = getMergedConfigSync();
  return config?.flows?.[flow] || null;
}

export function isUserProviderOverrideAllowed(flow) {
  const config = getMergedConfigSync();
  return !!config?.overrides?.allowUserProviderOverride?.[flow];
}

export function isUserModelOverrideAllowed(flow) {
  const config = getMergedConfigSync();
  return !!config?.overrides?.allowUserModelOverride?.[flow];
}

export function getShotsExecuteDefaultConcurrency() {
  const config = getMergedConfigSync();
  return Number(config?.limits?.shots_execute_concurrency_default || 20);
}

export function getLLMAttemptsForFlow(flow, req = {}) {
  const base = getFlowConfig(flow) || {};
  const attempts = [];
  const temperature = Number.isFinite(base.temperature) ? base.temperature : undefined;
  const maxTokens = Number.isFinite(base.maxTokens) ? base.maxTokens : undefined;

  if (req && typeof req === 'object') {
    const reqProvider = String(req.reqProvider || req.llmProvider || '').trim();
    const reqModel = String(req.reqModel || req.llmModel || '').trim();
    if (reqProvider && isUserProviderOverrideAllowed(flow)) {
      attempts.push({
        provider: reqProvider.toLowerCase(),
        model: reqModel || base.model || '',
        llmTemperature: req.llmTemperature,
        llmMaxTokens: req.llmMaxTokens,
      });
    } else if (reqModel && isUserModelOverrideAllowed(flow)) {
      attempts.push({
        provider: base.provider || 'openai',
        model: reqModel,
        llmTemperature: req.llmTemperature,
        llmMaxTokens: req.llmMaxTokens,
      });
    }
  }

  attempts.push({
    provider: String(base.provider || 'openai').toLowerCase(),
    model: base.model || '',
    llmTemperature: temperature,
    llmMaxTokens: maxTokens,
  });

  const fallback = Array.isArray(base.fallback) ? base.fallback : [];
  for (const item of fallback) {
    const parsed = parseProvModel(item);
    if (!parsed) continue;
    attempts.push({
      provider: parsed.provider.toLowerCase(),
      model: parsed.model,
      llmTemperature: temperature,
      llmMaxTokens: maxTokens,
    });
  }

  return attempts;
}

export function getVideoModelOverride() {
  const flow = getFlowConfig('video_generate') || {};
  const model = typeof flow.model_override === 'string' ? flow.model_override.trim() : '';
  return model || null;
}

export function getSingleStepImageConfig() {
  const flow = getFlowConfig('image_generate_single_step') || {};
  return {
    enabled: flow.enabled !== false,
    provider: String(flow.provider || 'google').toLowerCase(),
    model: flow.model || 'gemini-3-pro-image-preview',
    variant: flow.variant || 'pro',
    fallback: Array.isArray(flow.fallback) ? flow.fallback : [],
    fallbackToTwoStep: flow.fallback_to_two_step !== false,
  };
}

export function getProductImageEnhanceConfig() {
  const flow = getFlowConfig('product_image_enhance') || {};
  const googleApi = String(flow.google_api || '').trim().toLowerCase();
  return {
    provider: String(flow.provider || 'google').toLowerCase(),
    model: flow.model || 'gemini-3-pro-image-preview',
    googleApi: googleApi === 'gemini' || googleApi === 'vertex' ? googleApi : 'vertex',
    variant: flow.variant || 'pro',
    fallback: Array.isArray(flow.fallback) ? flow.fallback : [],
  };
}

export function isSingleStepGenerationEnabled() {
  return !!getSingleStepImageConfig().enabled;
}

export function getSingleStepProvider() {
  const config = getSingleStepImageConfig();
  if (!config.enabled) return null;
  if (config.provider === 'google' && config.variant === 'pro') return 'nano_pro_google';
  if (config.provider === 'replicate' && config.variant === 'pro') return 'nano_pro_replicate';
  if (config.provider === 'replicate') return 'nano_pro_replicate';
  return 'nano_pro_google';
}

export async function getAiFlowConfigSnapshot({ forceRefresh = false } = {}) {
  const localConfig = loadLocalConfig();
  const remoteConfig = await refreshRemoteConfigDoc(forceRefresh);
  const effectiveConfig = remoteConfig?.enabled
    ? mergeAiFlowConfigs(localConfig, remoteConfig.config)
    : localConfig;

  return {
    localConfig,
    remoteConfig,
    effectiveConfig,
    meta: {
      remoteDocPath: AI_FLOW_ADMIN_DOC_PATH,
      cacheTtlMs: REMOTE_CACHE_TTL_MS,
      remoteEnabled: !!remoteConfig?.enabled,
      remoteUpdatedAt: normalizeTimestamp(remoteConfig?.updatedAt),
      remoteSyncedAt: normalizeTimestamp(remoteConfig?.syncedAt),
    },
  };
}

export async function saveAiFlowRemoteConfig({ config, enabled = true, updatedBy = null, source = 'edited', syncedAt = null }) {
  const [{ firestore }, { FieldValue }] = await Promise.all([
    import('@/lib/firebase-admin'),
    import('firebase-admin/firestore'),
  ]);

  const normalizedConfig = normalizeAiFlowConfigInput(config);
  const nextDoc = {
    enabled: enabled !== false,
    config: normalizedConfig,
    source: String(source || 'edited'),
    updatedBy: updatedBy ? String(updatedBy) : null,
    updatedAt: FieldValue.serverTimestamp(),
    syncedAt: syncedAt ? FieldValue.serverTimestamp() : null,
  };

  await firestore.doc(AI_FLOW_ADMIN_DOC_PATH).set(nextDoc, { merge: true });

  const nextCacheDoc = normalizeRemoteConfigDoc({
    enabled: nextDoc.enabled,
    config: normalizedConfig,
    source: nextDoc.source,
    updatedBy: nextDoc.updatedBy,
    updatedAt: new Date(),
    syncedAt: syncedAt ? new Date() : null,
  });
  remoteDocCache = nextCacheDoc;
  remoteDocCacheFetchedAt = Date.now();

  return nextCacheDoc;
}

export async function syncAiFlowRemoteConfigToLocal({ updatedBy = null, preserveEnabled = true } = {}) {
  const localConfig = loadLocalConfig();
  const currentRemote = await refreshRemoteConfigDoc(true);
  const nextEnabled = preserveEnabled ? (currentRemote?.enabled !== false) : true;
  return saveAiFlowRemoteConfig({
    config: localConfig,
    enabled: nextEnabled,
    updatedBy,
    source: 'synced_local',
    syncedAt: true,
  });
}
