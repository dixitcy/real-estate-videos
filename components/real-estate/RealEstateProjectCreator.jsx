'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { userId } from '@/lib/firebase';
import { REAL_ESTATE_DEFAULT_MAX_SHOTS } from '@/lib/real-estate/shared.js';

function PreviewCard({ file }) {
  const previewUrl = useMemo(() => URL.createObjectURL(file), [file]);
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={previewUrl} alt={file.name} className="h-36 w-full object-cover" />
      <div className="border-t border-zinc-100 px-3 py-2 text-xs text-zinc-600">{file.name}</div>
    </div>
  );
}

export default function RealEstateProjectCreator() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [brief, setBrief] = useState('');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [imageProvider, setImageProvider] = useState('gpt-image-2/edit');
  const [maxShots, setMaxShots] = useState(REAL_ESTATE_DEFAULT_MAX_SHOTS);
  const [avatarFile, setAvatarFile] = useState(null);
  const [propertyFiles, setPropertyFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function uploadToProject(projectId, file, kind) {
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

  async function handleCreate() {
    if (!avatarFile) {
      setError('Upload one avatar image.');
      return;
    }
    if (!propertyFiles.length) {
      setError('Upload at least one property image.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const uid = await userId();
      const createResponse = await fetch('/api/real-estate/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: uid,
          title,
          brief,
          aspectRatio,
          imageProvider,
          maxShots,
        }),
      });
      const createPayload = await createResponse.json().catch(() => ({}));
      if (!createResponse.ok) {
        throw new Error(createPayload?.details || createPayload?.error || 'Failed to create project');
      }

      const projectId = createPayload?.projectId;
      if (!projectId) {
        throw new Error('Project creation returned no projectId');
      }

      await uploadToProject(projectId, avatarFile, 'avatar');
      for (const file of propertyFiles.slice(0, 6)) {
        await uploadToProject(projectId, file, 'property');
      }

      router.push(`/real-estate/projects/${projectId}/edit`);
    } catch (nextError) {
      setError(nextError?.message || 'Failed to create real-estate project');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div className="mb-10 flex items-end justify-between gap-6">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.24em] text-zinc-500">Persisted Real Estate V2</p>
          <h1 className="text-4xl font-semibold tracking-tight text-zinc-950">Create a real-estate project</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-zinc-600">
            This creates a normalized Firestore project and keeps the current session-only
            <code className="mx-1 rounded bg-zinc-100 px-1.5 py-0.5 text-xs">/real-estate</code>
            flow untouched.
          </p>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="space-y-6 rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
          <div>
            <label className="mb-2 block text-sm font-medium text-zinc-900">Project title</label>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Optional"
              className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-400 outline-none transition focus:border-zinc-950"
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-zinc-900">Brief</label>
            <textarea
              value={brief}
              onChange={(event) => setBrief(event.target.value)}
              rows={6}
              placeholder="Optional positioning, neighborhood details, must-mention selling points, target channel, or tone."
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
            <p className="mt-2 text-xs text-zinc-500">Default is 3 for testing. This caps the mixed real-estate sequence.</p>
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-zinc-900">Avatar image</label>
            <input
              type="file"
              accept="image/*"
              onChange={(event) => setAvatarFile(event.target.files?.[0] || null)}
              className="block w-full rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-900 file:text-zinc-900"
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-zinc-900">Property images</label>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(event) => setPropertyFiles(Array.from(event.target.files || []).slice(0, 6))}
              className="block w-full rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-900 file:text-zinc-900"
            />
            <p className="mt-2 text-xs text-zinc-500">Up to 6 images. Order matters and will be preserved.</p>
          </div>
          {error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
          ) : null}
          <button
            type="button"
            onClick={handleCreate}
            disabled={busy}
            className="inline-flex rounded-xl bg-zinc-950 px-5 py-3 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Creating project…' : 'Create persisted project'}
          </button>
        </div>

        <div className="space-y-6">
          <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-zinc-950">Avatar preview</h2>
            <div className="mt-4">
              {avatarFile ? (
                <PreviewCard file={avatarFile} />
              ) : (
                <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-10 text-center text-sm text-zinc-500">
                  Upload the realtor/avatar image here.
                </div>
              )}
            </div>
          </div>

          <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-zinc-950">Property image order</h2>
              <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-600">
                {propertyFiles.length} / 6
              </span>
            </div>
            {propertyFiles.length ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {propertyFiles.map((file) => (
                  <PreviewCard key={`${file.name}-${file.size}`} file={file} />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-10 text-center text-sm text-zinc-500">
                Upload the property images in the order you want the walkthrough to consider them.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
