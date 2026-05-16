'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRealEstateProjectStore } from '@/stores/real-estate/useRealEstateProjectStore';
import {
  REAL_ESTATE_DEFAULT_LANG,
  REAL_ESTATE_DEFAULT_MAX_SHOTS,
} from '@/lib/real-estate/shared.js';

const REAL_ESTATE_TEST_COMPILE_PREVIEW_ENABLED = process.env.NEXT_PUBLIC_REAL_ESTATE_TEST_COMPILE_PREVIEW === '1';
const REAL_ESTATE_TEST_COMPILE_PREVIEW_SRC = process.env.NEXT_PUBLIC_REAL_ESTATE_TEST_COMPILE_PREVIEW_SRC || '/bv-videos/castro-home.mp4';

function StepPill({ label, status }) {
  const tone = (
    status === 'ready' || status === 'done'
      ? 'bg-emerald-100 text-emerald-700'
      : status === 'generating' || status === 'running' || status === 'queued' || status === 'compiling'
        ? 'bg-amber-100 text-amber-700'
        : status === 'error' || status === 'failed'
          ? 'bg-rose-100 text-rose-700'
          : 'bg-zinc-100 text-zinc-600'
  );
  return (
    <div className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${tone}`}>
      {label}: {status || 'idle'}
    </div>
  );
}

function ImageCard({ image, onRemove = null }) {
  if (!image?.url) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image.url} alt={image.name || 'image'} className="h-36 w-full object-cover" />
      <div className="flex items-center justify-between gap-3 border-t border-zinc-100 px-3 py-2">
        <div className="min-w-0 text-xs text-zinc-600">
          <div className="truncate font-medium text-zinc-900">{image.name || 'image'}</div>
          <div className="truncate">{image.kind || image.roomLabel || 'asset'}</div>
        </div>
        {onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-50"
          >
            Remove
          </button>
        ) : null}
      </div>
    </div>
  );
}

export default function PersistedRealEstateBuilder({ projectId }) {
  const storeProjectId = useRealEstateProjectStore((state) => state.projectId);
  const project = useRealEstateProjectStore((state) => state.project);
  const variant = useRealEstateProjectStore((state) => state.variant);
  const script = useRealEstateProjectStore((state) => state.script);
  const shots = useRealEstateProjectStore((state) => state.shots);
  const captionsWords = useRealEstateProjectStore((state) => state.captionsWords);
  const isLoading = useRealEstateProjectStore((state) => state.isLoading);
  const isInitialized = useRealEstateProjectStore((state) => state.isInitialized);
  const storeError = useRealEstateProjectStore((state) => state.error);
  const init = useRealEstateProjectStore((state) => state.init);
  const dispose = useRealEstateProjectStore((state) => state.dispose);

  const [busyKey, setBusyKey] = useState(null);
  const [busyShotId, setBusyShotId] = useState(null);
  const [error, setError] = useState(null);
  const [brief, setBrief] = useState('');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [imageProvider, setImageProvider] = useState('gpt-image-2/edit');
  const [maxShots, setMaxShots] = useState(REAL_ESTATE_DEFAULT_MAX_SHOTS);
  const [previewVideoOpen, setPreviewVideoOpen] = useState(false);
  const [testCompileStage, setTestCompileStage] = useState('idle');

  const lang = variant?.lang || REAL_ESTATE_DEFAULT_LANG;
  const realEstateProject = project?.realEstate || {};
  const realEstateVariant = variant?.realEstate || {};
  const avatarImage = realEstateProject?.avatarImage || null;
  const propertyImages = Array.isArray(realEstateProject?.propertyImages) ? realEstateProject.propertyImages : [];
  const steps = variant?.steps || {};
  const talkingBlocks = Array.isArray(realEstateVariant?.talkingBlocks) ? realEstateVariant.talkingBlocks : [];
  const sequenceItems = Array.isArray(realEstateVariant?.sequence?.items) ? realEstateVariant.sequence.items : [];
  const sequenceTimingItems = Array.isArray(realEstateVariant?.sequenceTiming?.items) ? realEstateVariant.sequenceTiming.items : [];

  useEffect(() => {
    if (projectId) {
      init(projectId, REAL_ESTATE_DEFAULT_LANG);
    }
    return () => {
      dispose();
    };
  }, [dispose, init, projectId]);

  useEffect(() => {
    setBrief(String(realEstateProject?.brief || project?.briefPrompt || ''));
    setAspectRatio(String(realEstateProject?.aspectRatio || project?.aspectRatio || '16:9'));
    setImageProvider(String(realEstateVariant?.imageProvider || 'gpt-image-2/edit'));
    setMaxShots(Number(realEstateProject?.maxShots || REAL_ESTATE_DEFAULT_MAX_SHOTS));
  }, [
    project?.aspectRatio,
    project?.briefPrompt,
    realEstateProject?.aspectRatio,
    realEstateProject?.brief,
    realEstateProject?.maxShots,
    realEstateVariant?.imageProvider,
  ]);

  useEffect(() => {
    if (!REAL_ESTATE_TEST_COMPILE_PREVIEW_ENABLED || testCompileStage !== 'simulating') {
      return undefined;
    }
    const timeoutId = window.setTimeout(() => {
      setBusyKey((current) => (current === 'compile' ? null : current));
      setTestCompileStage('ready');
    }, 60_000);
    return () => window.clearTimeout(timeoutId);
  }, [testCompileStage]);

  async function postJson(url, body = {}) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload?.details || payload?.error || 'Request failed');
    }
    return payload;
  }

  async function uploadImage(file, kind) {
    const form = new FormData();
    form.set('image', file);
    form.set('kind', kind);
    const response = await fetch(`/api/real-estate/projects/${encodeURIComponent(String(projectId))}/upload-image`, {
      method: 'POST',
      body: form,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload?.details || payload?.error || 'Upload failed');
    }
    return payload?.image || null;
  }

  async function saveInputs(nextPatch = {}) {
    setBusyKey('inputs');
    setError(null);
    try {
      await postJson(`/api/real-estate/projects/${encodeURIComponent(String(projectId))}/inputs`, {
        brief,
        aspectRatio,
        imageProvider,
        maxShots,
        avatarImage,
        propertyImages,
        ...nextPatch,
      });
    } catch (nextError) {
      setError(nextError?.message || 'Failed to save inputs');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAvatarUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusyKey('avatar-upload');
    setError(null);
    try {
      await uploadImage(file, 'avatar');
    } catch (nextError) {
      setError(nextError?.message || 'Failed to upload avatar image');
    } finally {
      setBusyKey(null);
      event.target.value = '';
    }
  }

  async function handlePropertyUpload(event) {
    const files = Array.from(event.target.files || []).slice(0, Math.max(0, 6 - propertyImages.length));
    if (!files.length) return;
    setBusyKey('property-upload');
    setError(null);
    try {
      for (const file of files) {
        await uploadImage(file, 'property');
      }
    } catch (nextError) {
      setError(nextError?.message || 'Failed to upload property images');
    } finally {
      setBusyKey(null);
      event.target.value = '';
    }
  }

  async function handleRemoveProperty(imageId) {
    setBusyKey(`remove-${imageId}`);
    setError(null);
    try {
      await postJson(`/api/real-estate/projects/${encodeURIComponent(String(projectId))}/inputs`, {
        brief,
        aspectRatio,
        avatarImage,
        propertyImages: propertyImages.filter((image) => image.id !== imageId),
      });
    } catch (nextError) {
      setError(nextError?.message || 'Failed to remove property image');
    } finally {
      setBusyKey(null);
    }
  }

  async function runOperation(key, path, body = {}) {
    setBusyKey(key);
    setError(null);
    try {
      await postJson(path, body);
    } catch (nextError) {
      setError(nextError?.message || 'Operation failed');
      throw nextError;
    } finally {
      setBusyKey(null);
    }
  }

  async function handleGenerateAll() {
    try {
      await runOperation('analyze', `/api/real-estate/projects/${projectId}/analyze`);
      await runOperation('compose', `/api/real-estate/projects/${projectId}/compose`);
      await runOperation('voiceover', `/api/real-estate/projects/${projectId}/voiceover:generate`);
      await runOperation('plan', `/api/real-estate/projects/${projectId}/plan-sequence`);
      await runOperation('timing', `/api/real-estate/projects/${projectId}/resolve-timing`);
      await runOperation('materialize', `/api/real-estate/projects/${projectId}/materialize-shots`);
      await runOperation('generate-shots', `/api/real-estate/projects/${projectId}/variants/${lang}/shots:generate`);
      await runOperation('render-overlays', `/api/real-estate/projects/${projectId}/variants/${lang}/shots:render-overlays`);
      await handleCompileFinalVideo();
    } catch {}
  }

  async function handleCompileFinalVideo() {
    if (REAL_ESTATE_TEST_COMPILE_PREVIEW_ENABLED) {
      if (testCompileStage === 'simulating') return;
      if (testCompileStage === 'ready') {
        setPreviewVideoOpen(true);
        return;
      }
      setError(null);
      setPreviewVideoOpen(false);
      setBusyKey('compile');
      setTestCompileStage('simulating');
      return;
    }
    await runOperation('compile', `/api/real-estate/projects/${projectId}/variants/${lang}/compile`);
  }

  async function handleGenerateShot(shotId) {
    setBusyShotId(shotId);
    setError(null);
    try {
      await postJson(`/api/real-estate/projects/${projectId}/variants/${lang}/shots/${encodeURIComponent(String(shotId))}/generate`);
    } catch (nextError) {
      setError(nextError?.message || 'Failed to generate shot');
    } finally {
      setBusyShotId(null);
    }
  }

  async function handleRenderOverlay(shotId) {
    setBusyShotId(`overlay-${shotId}`);
    setError(null);
    try {
      await postJson(`/api/real-estate/projects/${projectId}/variants/${lang}/shots/${encodeURIComponent(String(shotId))}/overlay:render`);
    } catch (nextError) {
      setError(nextError?.message || 'Failed to render shot overlay');
    } finally {
      setBusyShotId(null);
    }
  }

  const sequenceSummary = useMemo(() => {
    return sequenceItems.map((item) => {
      const timing = sequenceTimingItems.find((entry) => String(entry?.sequenceItemId || '') === String(item?.id || '')) || null;
      return {
        ...item,
        timing,
      };
    });
  }, [sequenceItems, sequenceTimingItems]);
  const compileButtonLabel = REAL_ESTATE_TEST_COMPILE_PREVIEW_ENABLED && testCompileStage === 'simulating'
    ? 'Compiling…'
    : 'Compile final video';

  if (isLoading && !isInitialized && !storeProjectId) {
    return (
      <div className="min-h-[60vh] px-6 py-12 text-center text-sm text-zinc-500">Loading persisted real-estate project…</div>
    );
  }

  if (storeError) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-12">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">{storeError}</div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.24em] text-zinc-500">Persisted Real Estate V2</p>
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-950">{project?.title || 'Real-estate project'}</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-zinc-600">
            This editor writes directly into normalized Firestore docs under
            <code className="mx-1 rounded bg-zinc-100 px-1.5 py-0.5 text-xs">projects/{projectId}</code>
            and its
            <code className="mx-1 rounded bg-zinc-100 px-1.5 py-0.5 text-xs">variants/{lang}</code>
            branch.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StepPill label="script" status={steps?.script?.status || realEstateVariant?.script?.status} />
          <StepPill label="voiceover" status={steps?.voiceover?.status || realEstateVariant?.voiceover?.status} />
          <StepPill label="planning" status={steps?.planning?.status || realEstateVariant?.sequence?.status} />
          <StepPill label="clips" status={steps?.clips?.status} />
          <StepPill label="final" status={steps?.final?.status || project?.finalVideoStatus} />
        </div>
      </div>

      {error ? (
        <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">{error}</div>
      ) : null}

      <div className="grid gap-8 xl:grid-cols-[1.05fr_0.95fr]">
        <div className="space-y-8">
          <section className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-zinc-950">Inputs</h2>
                <p className="mt-1 text-sm text-zinc-500">Avatar, property images, and project-level brief live on the project doc.</p>
              </div>
              <button
                type="button"
                onClick={() => saveInputs()}
                disabled={busyKey === 'inputs'}
                className="rounded-xl border border-zinc-200 px-4 py-2 text-sm text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-60"
              >
                {busyKey === 'inputs' ? 'Saving…' : 'Save inputs'}
              </button>
            </div>

            <div className="grid gap-6 lg:grid-cols-[0.75fr_1.25fr]">
              <div className="space-y-4">
                <div>
                  <label className="mb-2 block text-sm font-medium text-zinc-900">Brief</label>
                  <textarea
                    value={brief}
                    onChange={(event) => setBrief(event.target.value)}
                    rows={6}
                    className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-400 outline-none transition focus:border-zinc-950"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-zinc-900">Aspect ratio</label>
                  <select
                    value={aspectRatio}
                    onChange={(event) => setAspectRatio(event.target.value)}
                    className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 outline-none transition focus:border-zinc-950"
                  >
                    <option value="16:9">16:9</option>
                    <option value="9:16">9:16</option>
                    <option value="1:1">1:1</option>
                  </select>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-zinc-900">Shot image provider</label>
                  <select
                    value={imageProvider}
                    onChange={(event) => setImageProvider(event.target.value)}
                    className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 outline-none transition focus:border-zinc-950"
                  >
                    <option value="gpt-image-2/edit">GPT Image 2 Edit (Fal)</option>
                    <option value="nano_pro_google">NBP Pro Google</option>
                    <option value="nano_pro_replicate">NBP Pro Replicate</option>
                  </select>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-zinc-900">Max shots</label>
                  <input
                    type="number"
                    min="1"
                    max="6"
                    value={maxShots}
                    onChange={(event) => setMaxShots(event.target.value)}
                    className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-400 outline-none transition focus:border-zinc-950"
                  />
                  <p className="mt-2 text-xs text-zinc-500">Default is 3 for testing. Re-plan after saving to apply the new cap.</p>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-zinc-900">Replace avatar</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="block w-full rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-900 file:text-zinc-900"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-zinc-900">Add property images</label>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handlePropertyUpload}
                    className="block w-full rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-900 file:text-zinc-900"
                  />
                </div>
              </div>

              <div className="space-y-6">
                <div>
                  <h3 className="mb-3 text-sm font-semibold text-zinc-900">Avatar</h3>
                  {avatarImage?.url ? (
                    <div className="max-w-xs">
                      <ImageCard image={avatarImage} />
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-10 text-center text-sm text-zinc-500">
                      Upload one avatar image.
                    </div>
                  )}
                </div>
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-zinc-900">Property images</h3>
                    <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-600">
                      {propertyImages.length} / 6
                    </span>
                  </div>
                  {propertyImages.length ? (
                    <div className="grid gap-4 sm:grid-cols-2">
                      {propertyImages.map((image) => (
                        <ImageCard
                          key={image.id}
                          image={image}
                          onRemove={() => handleRemoveProperty(image.id)}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-10 text-center text-sm text-zinc-500">
                      Upload at least one property image.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-zinc-950">Pipeline</h2>
                <p className="mt-1 text-sm text-zinc-500">Runs the persisted real-estate planning and shot generation steps against Firestore docs.</p>
              </div>
              <button
                type="button"
                onClick={handleGenerateAll}
                disabled={!!busyKey}
                className="rounded-xl bg-zinc-950 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-60"
              >
                {busyKey ? `Running ${busyKey}…` : 'Generate all'}
              </button>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <button type="button" onClick={() => runOperation('analyze', `/api/real-estate/projects/${projectId}/analyze`)} className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left text-sm text-zinc-900 transition hover:border-zinc-300 hover:bg-zinc-50">Analyze inputs</button>
              <button type="button" onClick={() => runOperation('compose', `/api/real-estate/projects/${projectId}/compose`)} className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left text-sm text-zinc-900 transition hover:border-zinc-300 hover:bg-zinc-50">Compose script</button>
              <button type="button" onClick={() => runOperation('voiceover', `/api/real-estate/projects/${projectId}/voiceover:generate`)} className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left text-sm text-zinc-900 transition hover:border-zinc-300 hover:bg-zinc-50">Generate voiceover</button>
              <button type="button" onClick={() => runOperation('plan', `/api/real-estate/projects/${projectId}/plan-sequence`)} className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left text-sm text-zinc-900 transition hover:border-zinc-300 hover:bg-zinc-50">Plan sequence</button>
              <button type="button" onClick={() => runOperation('timing', `/api/real-estate/projects/${projectId}/resolve-timing`)} className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left text-sm text-zinc-900 transition hover:border-zinc-300 hover:bg-zinc-50">Resolve timing</button>
              <button type="button" onClick={() => runOperation('materialize', `/api/real-estate/projects/${projectId}/materialize-shots`)} className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left text-sm text-zinc-900 transition hover:border-zinc-300 hover:bg-zinc-50">Materialize shots</button>
              <button type="button" onClick={() => runOperation('generate-shots', `/api/real-estate/projects/${projectId}/variants/${lang}/shots:generate`)} className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left text-sm text-zinc-900 transition hover:border-zinc-300 hover:bg-zinc-50">Generate shot media</button>
              <button type="button" onClick={() => runOperation('render-overlays', `/api/real-estate/projects/${projectId}/variants/${lang}/shots:render-overlays`)} className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left text-sm text-zinc-900 transition hover:border-zinc-300 hover:bg-zinc-50">Render overlays</button>
              <button
                type="button"
                onClick={handleCompileFinalVideo}
                disabled={busyKey === 'compile'}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left text-sm text-zinc-900 transition hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-60"
              >
                {compileButtonLabel}
              </button>
            </div>
          </section>

          <section className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-zinc-950">Script and timing</h2>
            <div className="mt-5 grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-zinc-100 bg-zinc-50 p-4">
                <div className="mb-2 text-sm font-medium text-zinc-900">Voiceover text</div>
                <p className="whitespace-pre-wrap text-sm leading-6 text-zinc-700">{script?.voiceoverText || realEstateVariant?.script?.data?.script?.text || 'No script yet.'}</p>
              </div>
              <div className="rounded-2xl border border-zinc-100 bg-zinc-50 p-4">
                <div className="mb-2 text-sm font-medium text-zinc-900">Voiceover timing</div>
                <p className="text-sm text-zinc-700">
                  {Array.isArray(captionsWords?.words) && captionsWords.words.length
                    ? `${captionsWords.words.length} aligned words`
                    : 'No aligned word timings yet.'}
                </p>
                <p className="mt-3 text-sm text-zinc-700">
                  {talkingBlocks.length
                    ? `${talkingBlocks.length} talking block anchors`
                    : 'No talking blocks planned yet.'}
                </p>
              </div>
            </div>
          </section>
        </div>

        <div className="space-y-8">
          <section className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-zinc-950">Sequence</h2>
            <div className="mt-4 space-y-3">
              {sequenceSummary.length ? sequenceSummary.map((item) => (
                <div key={item.id} className="rounded-2xl border border-zinc-100 px-4 py-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium text-zinc-900">{item.shotType}</div>
                      <div className="mt-1 text-xs text-zinc-500">{item.roomLabel || item.label || item.roomImageName || 'Untitled beat'}</div>
                    </div>
                    <div className="text-right text-xs text-zinc-500">
                      {item.timing?.startSec != null && item.timing?.endSec != null
                        ? `${Number(item.timing.startSec).toFixed(2)}s → ${Number(item.timing.endSec).toFixed(2)}s`
                        : 'unresolved'}
                    </div>
                  </div>
                  {item.spokenText ? (
                    <p className="mt-3 text-sm leading-6 text-zinc-700">{item.spokenText}</p>
                  ) : null}
                </div>
              )) : (
                <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-10 text-center text-sm text-zinc-500">
                  Plan the sequence after generating the voiceover.
                </div>
              )}
            </div>
          </section>

          <section className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-zinc-950">Materialized shots</h2>
              <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-600">{shots.length} shots</span>
            </div>
            <div className="space-y-4">
              {shots.length ? shots.map((shot) => {
                const shotVideo = shot?.media?.video?.url || shot?.realEstate?.lipsync?.finalVideoUrl || shot?.realEstate?.seedance?.baseVideoUrl || null;
                const shotImage = shot?.media?.image?.url || shot?.realEstate?.stagedImage?.url || null;
                return (
                  <div key={shot.id} className="rounded-2xl border border-zinc-100 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-zinc-900">{shot?.realEstate?.shotType || shot?.type || shot.id}</div>
                        <div className="mt-1 text-xs text-zinc-500">
                          {Number(shot?.startSec || 0).toFixed(2)}s → {Number(shot?.endSec || 0).toFixed(2)}s
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleGenerateShot(shot.id)}
                          disabled={busyShotId === shot.id}
                          className="rounded-xl border border-zinc-200 px-3 py-2 text-xs text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-60"
                        >
                          {busyShotId === shot.id ? 'Generating…' : 'Generate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRenderOverlay(shot.id)}
                          disabled={busyShotId === `overlay-${shot.id}`}
                          className="rounded-xl border border-zinc-200 px-3 py-2 text-xs text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-60"
                        >
                          {busyShotId === `overlay-${shot.id}` ? 'Rendering…' : 'Overlay'}
                        </button>
                      </div>
                    </div>
                    {shot?.realEstate?.spokenText || shot?.plan?.text ? (
                      <p className="mt-3 text-sm leading-6 text-zinc-700">{shot?.realEstate?.spokenText || shot?.plan?.text}</p>
                    ) : null}
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-zinc-100 bg-zinc-50 p-3">
                        <div className="mb-2 text-xs font-medium uppercase tracking-[0.18em] text-zinc-500">Image</div>
                        {shotImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={shotImage} alt={shot?.id} className="h-32 w-full rounded-lg object-cover" />
                        ) : (
                          <div className="rounded-lg border border-dashed border-zinc-300 px-4 py-8 text-center text-xs text-zinc-500">No staged image yet.</div>
                        )}
                      </div>
                      <div className="rounded-xl border border-zinc-100 bg-zinc-50 p-3">
                        <div className="mb-2 text-xs font-medium uppercase tracking-[0.18em] text-zinc-500">Video</div>
                        {shotVideo ? (
                          <video src={shotVideo} controls className="h-32 w-full rounded-lg bg-black object-cover" />
                        ) : (
                          <div className="rounded-lg border border-dashed border-zinc-300 px-4 py-8 text-center text-xs text-zinc-500">No generated clip yet.</div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }) : (
                <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-10 text-center text-sm text-zinc-500">
                  Materialize the normalized shots after resolving timing.
                </div>
              )}
            </div>
          </section>

          <section className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-zinc-950">Final output</h2>
            <div className="mt-4 space-y-4">
              {variant?.voiceover?.url ? (
                <audio controls src={variant.voiceover.url} className="w-full" />
              ) : null}
              {variant?.finalVideo?.url ? (
                <video controls src={variant.finalVideo.url} className="w-full rounded-2xl bg-black" />
              ) : (
                <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-10 text-center text-sm text-zinc-500">
                  Compile the real-estate workflow to generate the final video.
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
      {previewVideoOpen ? (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/95 p-4">
          <button
            type="button"
            onClick={() => setPreviewVideoOpen(false)}
            className="absolute right-4 top-4 rounded-full border border-white/20 bg-black/40 px-4 py-2 text-sm font-medium text-white transition hover:bg-black/60"
          >
            Close
          </button>
          <div className="flex h-full w-full items-center justify-center">
            <video
              src={REAL_ESTATE_TEST_COMPILE_PREVIEW_SRC}
              controls
              autoPlay
              playsInline
              className="max-h-full max-w-full rounded-2xl bg-black shadow-2xl"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
