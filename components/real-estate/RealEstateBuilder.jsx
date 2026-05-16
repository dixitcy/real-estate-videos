'use client';

import { useEffect, useRef, useState } from 'react';
import { useRealEstateStore } from '@/stores/real-estate/useRealEstateStore';

export default function RealEstateBuilder() {
  const sessionId = useRealEstateStore((state) => state.sessionId);
  const avatarImage = useRealEstateStore((state) => state.avatarImage);
  const propertyImages = useRealEstateStore((state) => state.propertyImages);
  const brief = useRealEstateStore((state) => state.brief);
  const aspectRatio = useRealEstateStore((state) => state.aspectRatio);
  const imageProvider = useRealEstateStore((state) => state.imageProvider);
  const script = useRealEstateStore((state) => state.script);
  const shots = useRealEstateStore((state) => state.shots);
  const stagedImages = useRealEstateStore((state) => state.stagedImages);
  const voiceover = useRealEstateStore((state) => state.voiceover);
  const seedancePrompt = useRealEstateStore((state) => state.seedancePrompt);
  const finalVideo = useRealEstateStore((state) => state.finalVideo);
  const uploadStatus = useRealEstateStore((state) => state.statusByStep.upload);
  const analyzeStatus = useRealEstateStore((state) => state.statusByStep.analyze);
  const composeStatus = useRealEstateStore((state) => state.statusByStep.compose);
  const stageImagesStatus = useRealEstateStore((state) => state.statusByStep.stageImages);
  const voiceoverStatus = useRealEstateStore((state) => state.statusByStep.voiceover);
  const seedanceStatus = useRealEstateStore((state) => state.statusByStep.seedance);
  const analyses = useRealEstateStore((state) => state.analyses);
  const lastError = useRealEstateStore((state) => state.lastError);
  const ensureSession = useRealEstateStore((state) => state.ensureSession);
  const setAvatarImage = useRealEstateStore((state) => state.setAvatarImage);
  const addPropertyImages = useRealEstateStore((state) => state.addPropertyImages);
  const removePropertyImage = useRealEstateStore((state) => state.removePropertyImage);
  const setAnalyses = useRealEstateStore((state) => state.setAnalyses);
  const setScript = useRealEstateStore((state) => state.setScript);
  const setShots = useRealEstateStore((state) => state.setShots);
  const setStagedImages = useRealEstateStore((state) => state.setStagedImages);
  const setVoiceover = useRealEstateStore((state) => state.setVoiceover);
  const setSeedancePrompt = useRealEstateStore((state) => state.setSeedancePrompt);
  const setFinalVideo = useRealEstateStore((state) => state.setFinalVideo);
  const setBrief = useRealEstateStore((state) => state.setBrief);
  const setAspectRatio = useRealEstateStore((state) => state.setAspectRatio);
  const setImageProvider = useRealEstateStore((state) => state.setImageProvider);
  const setStepStatus = useRealEstateStore((state) => state.setStepStatus);
  const setLastError = useRealEstateStore((state) => state.setLastError);
  const avatarInputRef = useRef(null);
  const propertyInputRef = useRef(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isUploadingProperties, setIsUploadingProperties] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isComposing, setIsComposing] = useState(false);
  const [isStagingImages, setIsStagingImages] = useState(false);
  const [isGeneratingVoiceover, setIsGeneratingVoiceover] = useState(false);
  const [isGeneratingFinalVideo, setIsGeneratingFinalVideo] = useState(false);
  const [isOrchestrating, setIsOrchestrating] = useState(false);

  useEffect(() => {
    ensureSession();
  }, [ensureSession]);

  async function uploadOneImage(file, kind) {
    const formData = new FormData();
    formData.append('image', file);
    formData.append('sessionId', sessionId);
    formData.append('kind', kind);

    const response = await fetch('/api/real-estate/upload-image', {
      method: 'POST',
      body: formData,
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload?.error || 'Upload failed');
    }

    return {
      id: payload.id,
      name: payload.name || file.name,
      url: payload.url,
      key: payload.key || null,
    };
  }

  async function handleAvatarUpload(event) {
    const file = event.target.files?.[0];
    if (!file || !sessionId) return;

    setIsUploadingAvatar(true);
    setLastError(null);
    setStepStatus('upload', 'running');

    try {
      const uploaded = await uploadOneImage(file, 'avatar');
      setAvatarImage(uploaded);
      setStepStatus('upload', 'done');
    } catch (error) {
      setLastError(error.message || 'Failed to upload avatar image');
      setStepStatus('upload', 'error');
    } finally {
      setIsUploadingAvatar(false);
      if (avatarInputRef.current) {
        avatarInputRef.current.value = '';
      }
    }
  }

  async function handlePropertyUpload(event) {
    const files = Array.from(event.target.files || []);
    if (!files.length || !sessionId) return;

    const remainingSlots = Math.max(0, 6 - propertyImages.length);
    const selectedFiles = files.slice(0, remainingSlots);
    if (!selectedFiles.length) {
      setLastError('Property image limit reached. Remove one before uploading another.');
      setStepStatus('upload', 'error');
      if (propertyInputRef.current) {
        propertyInputRef.current.value = '';
      }
      return;
    }

    setIsUploadingProperties(true);
    setLastError(null);
    setStepStatus('upload', 'running');

    try {
      const uploaded = [];
      for (const file of selectedFiles) {
        uploaded.push(await uploadOneImage(file, 'property'));
      }
      addPropertyImages(uploaded);
      setStepStatus('upload', 'done');
    } catch (error) {
      setLastError(error.message || 'Failed to upload property images');
      setStepStatus('upload', 'error');
    } finally {
      setIsUploadingProperties(false);
      if (propertyInputRef.current) {
        propertyInputRef.current.value = '';
      }
    }
  }

  async function executeAnalyze() {
    if (!avatarImage || !propertyImages.length) {
      const error = new Error('Upload one avatar image and at least one property image before analysis.');
      setLastError(error.message);
      setStepStatus('analyze', 'error');
      throw error;
    }

    setIsAnalyzing(true);
    setLastError(null);
    setStepStatus('analyze', 'running');

    try {
      const response = await fetch('/api/real-estate/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          avatarImage,
          propertyImages,
          brief,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.details || payload?.error || 'Analysis failed');
      }

      const analysis = payload.analysis || {};
      setAnalyses(analysis);
      setStepStatus('analyze', 'done');
      return analysis;
    } catch (error) {
      setLastError(error.message || 'Failed to analyze uploaded images');
      setStepStatus('analyze', 'error');
      throw error;
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleAnalyze() {
    try {
      await executeAnalyze();
    } catch {}
  }

  async function executeCompose(analysisOverride = analyses) {
    const effectiveAnalysis = analysisOverride || {};
    const effectivePropertyAnalysisList = Array.isArray(effectiveAnalysis?.properties)
      ? effectiveAnalysis.properties
      : [];
    if (!effectiveAnalysis?.avatar || !effectivePropertyAnalysisList.length) {
      const error = new Error('Run analysis before composing the script.');
      setLastError(error.message);
      setStepStatus('compose', 'error');
      throw error;
    }

    setIsComposing(true);
    setLastError(null);
    setStepStatus('compose', 'running');

    try {
      const response = await fetch('/api/real-estate/compose', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          analysis: effectiveAnalysis,
          propertyImages,
          brief,
          aspectRatio,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.details || payload?.error || 'Composition failed');
      }

      const composition = payload?.composition || {};
      setScript(composition.script || null);
      setShots(Array.isArray(composition.shots) ? composition.shots : []);
      setSeedancePrompt(composition.seedancePromptOutline || '');
      setFinalVideo(null);
      setStepStatus('compose', 'done');
      return composition;
    } catch (error) {
      setLastError(error.message || 'Failed to compose the script');
      setStepStatus('compose', 'error');
      throw error;
    } finally {
      setIsComposing(false);
    }
  }

  async function handleCompose() {
    try {
      await executeCompose();
    } catch {}
  }

  async function executeStageImages({
    analysisOverride = analyses,
    shotsOverride = shots,
  } = {}) {
    const effectiveAnalysis = analysisOverride || {};
    const effectiveShots = Array.isArray(shotsOverride) ? shotsOverride : [];
    if (!effectiveShots.length || !effectiveAnalysis?.avatar) {
      const error = new Error('Compose the script before staging room images.');
      setLastError(error.message);
      setStepStatus('stageImages', 'error');
      throw error;
    }

    setIsStagingImages(true);
    setLastError(null);
    setStepStatus('stageImages', 'running');
    setStepStatus('seedance', 'idle');
    setFinalVideo(null);
    setStagedImages([]);

    try {
      const nextStagedImages = [];

      for (const shot of effectiveShots) {
        const response = await fetch('/api/real-estate/stage-images', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            sessionId,
            provider: imageProvider,
            aspectRatio,
            avatarImage,
            propertyImages,
            analysis: effectiveAnalysis,
            shots: [shot],
          }),
        });

        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload?.details || payload?.error || `Image staging failed for ${shot.roomLabel || shot.imageName || shot.id}`);
        }

        const generatedForShot = Array.isArray(payload?.stagedImages) ? payload.stagedImages : [];
        nextStagedImages.push(...generatedForShot);
        setStagedImages([...nextStagedImages]);
      }
      setStepStatus('stageImages', 'done');
      return nextStagedImages;
    } catch (error) {
      setLastError(error.message || 'Failed to stage room images');
      setStepStatus('stageImages', 'error');
      throw error;
    } finally {
      setIsStagingImages(false);
    }
  }

  async function handleStageImages() {
    try {
      await executeStageImages();
    } catch {}
  }

  async function executeGenerateVoiceover(scriptOverride = script) {
    const effectiveScript = scriptOverride || null;
    if (!effectiveScript?.text) {
      const error = new Error('Compose the script before generating the voiceover.');
      setLastError(error.message);
      setStepStatus('voiceover', 'error');
      throw error;
    }

    setIsGeneratingVoiceover(true);
    setLastError(null);
    setStepStatus('voiceover', 'running');

    try {
      const response = await fetch('/api/real-estate/voiceover', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sessionId,
          text: effectiveScript.text,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.details || payload?.error || 'Voiceover generation failed');
      }

      const nextVoiceover = payload?.voiceover || null;
      setVoiceover(nextVoiceover);
      setFinalVideo(null);
      setStepStatus('voiceover', 'done');
      return nextVoiceover;
    } catch (error) {
      setLastError(error.message || 'Failed to generate voiceover');
      setStepStatus('voiceover', 'error');
      throw error;
    } finally {
      setIsGeneratingVoiceover(false);
    }
  }

  async function handleGenerateVoiceover() {
    try {
      await executeGenerateVoiceover();
    } catch {}
  }

  async function executeGenerateFinalVideo({
    analysisOverride = analyses,
    scriptOverride = script,
    shotsOverride = shots,
    stagedImagesOverride = stagedImages,
    voiceoverOverride = voiceover,
  } = {}) {
    const effectiveScript = scriptOverride || null;
    const effectiveShots = Array.isArray(shotsOverride) ? shotsOverride : [];
    const effectiveStagedImages = Array.isArray(stagedImagesOverride) ? stagedImagesOverride : [];
    const effectiveVoiceover = voiceoverOverride || null;
    if (!effectiveScript?.text || !effectiveStagedImages.length || !effectiveVoiceover?.url) {
      const error = new Error('Stage the room images and generate the voiceover before creating the final video.');
      setLastError(error.message);
      setStepStatus('seedance', 'error');
      throw error;
    }

    setIsGeneratingFinalVideo(true);
    setLastError(null);
    setStepStatus('seedance', 'running');

    try {
      const response = await fetch('/api/real-estate/seedance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          script: effectiveScript,
          shots: effectiveShots,
          stagedImages: effectiveStagedImages,
          analysis: analysisOverride,
          voiceover: effectiveVoiceover,
          aspectRatio,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.details || payload?.error || 'Final video generation failed');
      }

      if (typeof payload?.prompt === 'string') {
        setSeedancePrompt(payload.prompt);
      }
      const nextFinalVideo = payload?.finalVideo || null;
      setFinalVideo(nextFinalVideo);
      setStepStatus('seedance', 'done');
      return nextFinalVideo;
    } catch (error) {
      setLastError(error.message || 'Failed to generate the final video');
      setStepStatus('seedance', 'error');
      throw error;
    } finally {
      setIsGeneratingFinalVideo(false);
    }
  }

  async function handleGenerateFinalVideo() {
    try {
      await executeGenerateFinalVideo();
    } catch {}
  }

  async function handleGenerateAll() {
    if (!sessionId) {
      setLastError('Session is still initializing.');
      return;
    }
    if (!avatarImage || !propertyImages.length) {
      setLastError('Upload one avatar image and at least one property image before running the full flow.');
      return;
    }

    setIsOrchestrating(true);
    setLastError(null);

    try {
      const analysis = await executeAnalyze();
      const composition = await executeCompose(analysis);
      const nextShots = Array.isArray(composition?.shots) ? composition.shots : [];
      const nextScript = composition?.script || null;
      const nextStagedImages = await executeStageImages({
        analysisOverride: analysis,
        shotsOverride: nextShots,
      });
      const nextVoiceover = await executeGenerateVoiceover(nextScript);
      await executeGenerateFinalVideo({
        analysisOverride: analysis,
        scriptOverride: nextScript,
        shotsOverride: nextShots,
        stagedImagesOverride: nextStagedImages,
        voiceoverOverride: nextVoiceover,
      });
    } catch {}
    finally {
      setIsOrchestrating(false);
    }
  }

  const propertyAnalysisList = Array.isArray(analyses?.properties) ? analyses.properties : [];
  const stagedImagesReady = shots.length > 0 && stagedImages.length === shots.length;
  const isAnyStepRunning =
    isUploadingAvatar ||
    isUploadingProperties ||
    isAnalyzing ||
    isComposing ||
    isStagingImages ||
    isGeneratingVoiceover ||
    isGeneratingFinalVideo ||
    isOrchestrating;

  return (
    <main className='min-h-screen bg-stone-950 px-6 py-10 text-stone-50'>
      <div className='mx-auto flex w-full max-w-5xl flex-col gap-8'>
        <header className='flex flex-col gap-3'>
          <p className='text-xs font-medium uppercase tracking-[0.3em] text-amber-300/80'>
            Real Estate
          </p>
          <div className='flex flex-col gap-2'>
            <h1 className='text-4xl font-semibold tracking-tight text-white'>
              Realtor Reference Video
            </h1>
            <p className='max-w-3xl text-sm leading-6 text-stone-300'>
              This standalone flow will take one avatar image, up to six
              property images, an optional brief, then stage the realtor inside
              each room before generating a 15 second Seedance 2 reference video.
            </p>
          </div>
        </header>

        <section className='grid gap-6 lg:grid-cols-[1.2fr_0.8fr]'>
          <div className='rounded-3xl border border-white/10 bg-white/5 p-6 shadow-2xl shadow-black/20'>
            <div className='flex flex-col gap-6'>
              <div>
                <h2 className='text-lg font-medium text-white'>Inputs</h2>
                <p className='mt-1 text-sm text-stone-300'>
                  Upload one realtor image and up to six property images. These
                  uploads stay inside the isolated real-estate flow.
                </p>
              </div>

              <div className='grid gap-4 md:grid-cols-2'>
                <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                  <div className='flex items-center justify-between gap-3'>
                    <div>
                      <h3 className='text-sm font-medium text-white'>Avatar Image</h3>
                      <p className='mt-1 text-xs leading-5 text-stone-400'>
                        One presenter image used for room staging.
                      </p>
                    </div>
                    <label className='inline-flex cursor-pointer items-center rounded-full border border-amber-300/40 bg-amber-300/10 px-3 py-1.5 text-xs font-medium text-amber-100 transition hover:bg-amber-300/20'>
                      {isUploadingAvatar ? 'Uploading...' : 'Upload Avatar'}
                      <input
                        ref={avatarInputRef}
                        type='file'
                        accept='image/*'
                        className='hidden'
                        onChange={handleAvatarUpload}
                        disabled={isUploadingAvatar || !sessionId}
                      />
                    </label>
                  </div>

                  {avatarImage ? (
                    <div className='mt-4 overflow-hidden rounded-2xl border border-white/10 bg-stone-900'>
                      <img
                        src={avatarImage.url}
                        alt={avatarImage.name}
                        className='h-56 w-full object-cover'
                      />
                      <div className='border-t border-white/10 px-4 py-3'>
                        <p className='truncate text-sm text-stone-100'>{avatarImage.name}</p>
                      </div>
                    </div>
                  ) : (
                    <div className='mt-4 rounded-2xl border border-dashed border-white/10 bg-stone-900/60 px-4 py-12 text-center text-sm text-stone-500'>
                      No avatar uploaded yet.
                    </div>
                  )}
                </div>

                <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                  <div className='flex items-center justify-between gap-3'>
                    <div>
                      <h3 className='text-sm font-medium text-white'>Property Images</h3>
                      <p className='mt-1 text-xs leading-5 text-stone-400'>
                        Upload up to 6 room or property photos.
                      </p>
                    </div>
                    <label className='inline-flex cursor-pointer items-center rounded-full border border-sky-300/40 bg-sky-300/10 px-3 py-1.5 text-xs font-medium text-sky-100 transition hover:bg-sky-300/20'>
                      {isUploadingProperties ? 'Uploading...' : 'Upload Rooms'}
                      <input
                        ref={propertyInputRef}
                        type='file'
                        accept='image/*'
                        multiple
                        className='hidden'
                        onChange={handlePropertyUpload}
                        disabled={isUploadingProperties || !sessionId || propertyImages.length >= 6}
                      />
                    </label>
                  </div>

                  <div className='mt-4 flex items-center justify-between text-xs text-stone-400'>
                    <span>{propertyImages.length} / 6 uploaded</span>
                    <span>{propertyImages.length >= 6 ? 'Limit reached' : 'More images can be added'}</span>
                  </div>

                  {propertyImages.length ? (
                    <div className='mt-4 grid gap-3 sm:grid-cols-2'>
                      {propertyImages.map((image) => (
                        <div
                          key={image.id}
                          className='overflow-hidden rounded-2xl border border-white/10 bg-stone-900'
                        >
                          <img
                            src={image.url}
                            alt={image.name}
                            className='h-32 w-full object-cover'
                          />
                          <div className='flex items-center justify-between gap-3 border-t border-white/10 px-3 py-2'>
                            <p className='truncate text-xs text-stone-200'>{image.name}</p>
                            <button
                              type='button'
                              className='rounded-full border border-white/10 px-2 py-1 text-[11px] text-stone-300 transition hover:border-white/20 hover:text-white'
                              onClick={() => removePropertyImage(image.id)}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className='mt-4 rounded-2xl border border-dashed border-white/10 bg-stone-900/60 px-4 py-12 text-center text-sm text-stone-500'>
                      No property images uploaded yet.
                    </div>
                  )}
                </div>
              </div>

              <div className='grid gap-4 md:grid-cols-3'>
                <label className='flex flex-col gap-2 rounded-2xl border border-white/10 bg-black/20 p-4'>
                  <span className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                    Aspect Ratio
                  </span>
                  <select
                    className='rounded-xl border border-white/10 bg-stone-950 px-3 py-2 text-sm text-stone-100 outline-none'
                    value={aspectRatio}
                    onChange={(event) => setAspectRatio(event.target.value)}
                  >
                    <option value='16:9'>16:9</option>
                    <option value='9:16'>9:16</option>
                    <option value='1:1'>1:1</option>
                  </select>
                </label>

                <label className='flex flex-col gap-2 rounded-2xl border border-white/10 bg-black/20 p-4 md:col-span-2'>
                  <span className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                    Image Provider
                  </span>
                  <select
                    className='rounded-xl border border-white/10 bg-stone-950 px-3 py-2 text-sm text-stone-100 outline-none'
                    value={imageProvider}
                    onChange={(event) => setImageProvider(event.target.value)}
                  >
                    <option value='gpt-image-2/edit'>GPT Image 2 Edit</option>
                    <option value='nano_pro_google'>NBP Pro Google</option>
                    <option value='nano_pro_replicate'>NBP Pro Replicate</option>
                  </select>
                </label>
              </div>

              <label className='flex flex-col gap-2 rounded-2xl border border-white/10 bg-black/20 p-4'>
                <span className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                  Optional Brief
                </span>
                <textarea
                  value={brief}
                  onChange={(event) => setBrief(event.target.value)}
                  rows={5}
                  placeholder='Example: focus on modern kitchen, natural light in living room, and end with the outdoor patio.'
                  className='resize-none rounded-2xl border border-white/10 bg-stone-950 px-4 py-3 text-sm leading-6 text-stone-100 outline-none placeholder:text-stone-500'
                />
              </label>

              <div className='rounded-2xl border border-cyan-300/20 bg-cyan-300/10 p-4'>
                <div className='flex items-center justify-between gap-4'>
                  <div>
                    <p className='text-sm font-medium text-white'>Run Full Pipeline</p>
                    <p className='mt-1 text-xs leading-5 text-stone-300'>
                      This reruns analysis, script composition, room staging, voiceover, and Seedance generation in sequence from the current inputs.
                    </p>
                  </div>
                  <button
                    type='button'
                    className='inline-flex items-center rounded-full border border-cyan-300/40 bg-cyan-300/20 px-4 py-2 text-sm font-medium text-cyan-50 transition hover:bg-cyan-300/30 disabled:cursor-not-allowed disabled:opacity-50'
                    onClick={handleGenerateAll}
                    disabled={isAnyStepRunning || !sessionId || !avatarImage || !propertyImages.length}
                  >
                    {isOrchestrating ? 'Running Full Flow...' : 'Generate Video'}
                  </button>
                </div>
              </div>

              <div className='flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/20 p-4'>
                <div>
                  <p className='text-sm font-medium text-white'>Step 3: Analyze uploaded inputs</p>
                  <p className='mt-1 text-xs leading-5 text-stone-400'>
                    This produces structured room and avatar analysis tied to each image name.
                  </p>
                </div>
                <button
                  type='button'
                  className='inline-flex items-center rounded-full border border-emerald-300/40 bg-emerald-300/10 px-4 py-2 text-sm font-medium text-emerald-100 transition hover:bg-emerald-300/20 disabled:cursor-not-allowed disabled:opacity-50'
                  onClick={handleAnalyze}
                  disabled={isAnalyzing || !avatarImage || !propertyImages.length}
                >
                  {isAnalyzing ? 'Analyzing...' : 'Analyze Inputs'}
                </button>
              </div>

              <div className='flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/20 p-4'>
                <div>
                  <p className='text-sm font-medium text-white'>Step 4: Compose script and timed shots</p>
                  <p className='mt-1 text-xs leading-5 text-stone-400'>
                    This turns the analysis into a 15 second realtor script and room-by-room shot timings.
                  </p>
                </div>
                <button
                  type='button'
                  className='inline-flex items-center rounded-full border border-indigo-300/40 bg-indigo-300/10 px-4 py-2 text-sm font-medium text-indigo-100 transition hover:bg-indigo-300/20 disabled:cursor-not-allowed disabled:opacity-50'
                  onClick={handleCompose}
                  disabled={isComposing || !analyses?.avatar || !propertyAnalysisList.length}
                >
                  {isComposing ? 'Composing...' : 'Compose Script'}
                </button>
              </div>

              <div className='flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/20 p-4'>
                <div>
                  <p className='text-sm font-medium text-white'>Step 5: Stage the realtor into each selected room</p>
                  <p className='mt-1 text-xs leading-5 text-stone-400'>
                    This generates room composites using GPT Image 2 edit by default, with NBP Pro as an alternate path.
                  </p>
                </div>
                <button
                  type='button'
                  className='inline-flex items-center rounded-full border border-fuchsia-300/40 bg-fuchsia-300/10 px-4 py-2 text-sm font-medium text-fuchsia-100 transition hover:bg-fuchsia-300/20 disabled:cursor-not-allowed disabled:opacity-50'
                  onClick={handleStageImages}
                  disabled={isStagingImages || !shots.length || !analyses?.avatar}
                >
                  {isStagingImages ? 'Staging...' : 'Stage Room Images'}
                </button>
              </div>

              <div className='flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/20 p-4'>
                <div>
                  <p className='text-sm font-medium text-white'>Step 6: Generate ElevenLabs voiceover</p>
                  <p className='mt-1 text-xs leading-5 text-stone-400'>
                    This creates the narration track from the composed script and stores it under the isolated real-estate session.
                  </p>
                </div>
                <button
                  type='button'
                  className='inline-flex items-center rounded-full border border-amber-300/40 bg-amber-300/10 px-4 py-2 text-sm font-medium text-amber-100 transition hover:bg-amber-300/20 disabled:cursor-not-allowed disabled:opacity-50'
                  onClick={handleGenerateVoiceover}
                  disabled={isGeneratingVoiceover || !script?.text}
                >
                  {isGeneratingVoiceover ? 'Generating...' : 'Generate Voiceover'}
                </button>
              </div>

              <div className='flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/20 p-4'>
                <div>
                  <p className='text-sm font-medium text-white'>Step 7: Generate final Seedance 2 video</p>
                  <p className='mt-1 text-xs leading-5 text-stone-400'>
                    This sends the staged room images plus the ElevenLabs audio to Seedance 2 reference-to-video and prioritizes tighter lip-sync.
                  </p>
                </div>
                <button
                  type='button'
                  className='inline-flex items-center rounded-full border border-cyan-300/40 bg-cyan-300/10 px-4 py-2 text-sm font-medium text-cyan-100 transition hover:bg-cyan-300/20 disabled:cursor-not-allowed disabled:opacity-50'
                  onClick={handleGenerateFinalVideo}
                  disabled={isGeneratingFinalVideo || !script?.text || !stagedImagesReady || !voiceover?.url}
                >
                  {isGeneratingFinalVideo ? 'Generating...' : 'Generate Final Video'}
                </button>
              </div>
            </div>
          </div>

          <aside className='flex flex-col gap-6'>
            <section className='rounded-3xl border border-white/10 bg-white/5 p-6 shadow-2xl shadow-black/20'>
              <h2 className='text-lg font-medium text-white'>Session</h2>
              <dl className='mt-4 space-y-4'>
                <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                  <dt className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                    Session ID
                  </dt>
                  <dd className='mt-2 break-all font-mono text-sm text-stone-100'>
                    {sessionId || 'Initializing...'}
                  </dd>
                </div>

                <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                  <dt className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                    Upload Step
                  </dt>
                  <dd className='mt-2 text-sm capitalize text-stone-100'>
                    {uploadStatus}
                  </dd>
                </div>

                <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                  <dt className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                    Analyze Step
                  </dt>
                  <dd className='mt-2 text-sm capitalize text-stone-100'>
                    {analyzeStatus}
                  </dd>
                </div>

                <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                  <dt className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                    Compose Step
                  </dt>
                  <dd className='mt-2 text-sm capitalize text-stone-100'>
                    {composeStatus}
                  </dd>
                </div>

                <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                  <dt className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                    Stage Images Step
                  </dt>
                  <dd className='mt-2 text-sm capitalize text-stone-100'>
                    {stageImagesStatus}
                  </dd>
                </div>

                <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                  <dt className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                    Voiceover Step
                  </dt>
                  <dd className='mt-2 text-sm capitalize text-stone-100'>
                    {voiceoverStatus}
                  </dd>
                </div>

                <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                  <dt className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                    Seedance Step
                  </dt>
                  <dd className='mt-2 text-sm capitalize text-stone-100'>
                    {seedanceStatus}
                  </dd>
                </div>
              </dl>
            </section>

            <section className='rounded-3xl border border-white/10 bg-white/5 p-6 shadow-2xl shadow-black/20'>
              <h2 className='text-lg font-medium text-white'>Analysis Output</h2>
              {analyses?.avatar ? (
                <div className='mt-4 space-y-4'>
                  <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                    <p className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                      Avatar
                    </p>
                    <p className='mt-2 text-sm text-stone-100'>
                      {analyses.avatar.appearanceSummary}
                    </p>
                    <p className='mt-2 text-sm text-stone-300'>
                      {analyses.avatar.presenterStyle}
                    </p>
                  </div>

                  {analyses?.brief ? (
                    <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                      <p className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                        Brief
                      </p>
                      <p className='mt-2 text-sm text-stone-100'>
                        {analyses.brief.summary}
                      </p>
                    </div>
                  ) : null}

                  <div className='space-y-3'>
                    {propertyAnalysisList.map((item) => (
                      <div
                        key={item.imageName}
                        className='rounded-2xl border border-white/10 bg-black/20 p-4'
                      >
                        <p className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                          {item.imageName}
                        </p>
                        <p className='mt-2 text-sm font-medium text-stone-100'>
                          {item.roomType}
                        </p>
                        <p className='mt-1 text-sm leading-6 text-stone-300'>
                          {item.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className='mt-2 text-sm leading-6 text-stone-300'>
                  Step 4 will use this analysis output to generate the 15 second
                  script and room-by-room shot plan.
                </p>
              )}

              {script ? (
                <div className='mt-6 space-y-4'>
                  <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                    <p className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                      Script
                    </p>
                    <p className='mt-2 text-sm leading-6 text-stone-100'>
                      {script.text}
                    </p>
                  </div>

                  <div className='space-y-3'>
                    {shots.map((shot) => (
                      <div
                        key={shot.id}
                        className='rounded-2xl border border-white/10 bg-black/20 p-4'
                      >
                        <div className='flex items-center justify-between gap-3'>
                          <p className='text-sm font-medium text-stone-100'>
                            {shot.roomLabel}
                          </p>
                          <p className='text-xs text-stone-400'>
                            {shot.startSec}s - {shot.endSec}s
                          </p>
                        </div>
                        <p className='mt-1 text-xs uppercase tracking-[0.2em] text-stone-500'>
                          {shot.imageName}
                        </p>
                        <p className='mt-3 text-sm leading-6 text-stone-300'>
                          {shot.spokenText}
                        </p>
                      </div>
                    ))}
                  </div>

                  {seedancePrompt ? (
                    <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                      <p className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                        Seedance Prompt Outline
                      </p>
                      <pre className='mt-2 whitespace-pre-wrap text-sm leading-6 text-stone-300'>
                        {seedancePrompt}
                      </pre>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {stagedImages.length ? (
                <div className='mt-6 space-y-4'>
                  <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                    <p className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                      Staged Room Images
                    </p>
                    <p className='mt-2 text-sm leading-6 text-stone-300'>
                      These are the generated composites that will be used as Seedance references in the next step.
                    </p>
                    <p className='mt-2 text-xs text-stone-400'>
                      {stagedImages.length} of {shots.length || stagedImages.length} ready
                    </p>
                  </div>

                  <div className='grid gap-4 sm:grid-cols-2'>
                    {stagedImages.map((image) => (
                      <div
                        key={image.id}
                        className='overflow-hidden rounded-2xl border border-white/10 bg-black/20'
                      >
                        <img
                          src={image.url}
                          alt={image.roomLabel || image.name}
                          className='h-48 w-full object-cover'
                        />
                        <div className='space-y-2 border-t border-white/10 px-4 py-3'>
                          <p className='text-sm font-medium text-stone-100'>
                            {image.roomLabel || image.name}
                          </p>
                          <p className='text-xs text-stone-400'>
                            {image.provider || 'staged-image'}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {voiceover?.url ? (
                <div className='mt-6 space-y-4'>
                  <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                    <p className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                      Voiceover
                    </p>
                    <p className='mt-2 text-sm text-stone-300'>
                      Provider: {voiceover.provider || 'elevenlabs'}
                    </p>
                    <audio
                      controls
                      className='mt-4 w-full'
                      src={voiceover.url}
                    />
                  </div>
                </div>
              ) : null}

              {finalVideo?.url ? (
                <div className='mt-6 space-y-4'>
                  <div className='rounded-2xl border border-white/10 bg-black/20 p-4'>
                    <p className='text-xs uppercase tracking-[0.2em] text-stone-400'>
                      Final Video
                    </p>
                    <p className='mt-2 text-sm text-stone-300'>
                      Provider: {finalVideo.provider || 'fal:seedance-2-reference'}
                    </p>
                    <video
                      controls
                      className='mt-4 w-full rounded-2xl bg-black'
                      src={finalVideo.url}
                    />
                  </div>
                </div>
              ) : null}

              {lastError ? (
                <div className='mt-4 rounded-2xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm text-red-100'>
                  {lastError}
                </div>
              ) : null}
            </section>
          </aside>
        </section>
      </div>
    </main>
  );
}
