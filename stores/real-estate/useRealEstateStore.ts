import { create } from 'zustand';

export type RealEstateImage = {
  id: string;
  name: string;
  url: string;
  key?: string | null;
  shotId?: string;
  sourceImageId?: string;
  roomLabel?: string;
  provider?: string;
  revisedPrompt?: string | null;
};

export type RealEstateShot = {
  id: string;
  imageId: string;
  imageName: string;
  roomLabel: string;
  startSec: number;
  endSec: number;
  spokenText: string;
  visualDirection?: string;
  gestureDirection?: string;
};

export type RealEstateStore = {
  sessionId: string;
  avatarImage: RealEstateImage | null;
  propertyImages: RealEstateImage[];
  brief: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  imageProvider: 'gpt-image-2/edit' | 'nano_pro_google' | 'nano_pro_replicate';
  analyses: Record<string, any>;
  script: {
    text: string;
    durationSec: number;
  } | null;
  shots: RealEstateShot[];
  stagedImages: RealEstateImage[];
  voiceover: {
    url: string;
    provider?: string;
    voiceId?: string | null;
  } | null;
  seedancePrompt: string;
  finalVideo: {
    url: string;
    provider?: string;
    model?: string;
    requestId?: string | null;
  } | null;
  statusByStep: Record<string, 'idle' | 'running' | 'done' | 'error'>;
  lastError: string | null;
  ensureSession: () => void;
  setAvatarImage: (image: RealEstateImage | null) => void;
  addPropertyImages: (images: RealEstateImage[]) => void;
  removePropertyImage: (id: string) => void;
  setAnalyses: (analyses: Record<string, any>) => void;
  setScript: (script: { text: string; durationSec: number } | null) => void;
  setShots: (shots: RealEstateShot[]) => void;
  setStagedImages: (images: RealEstateImage[]) => void;
  setVoiceover: (voiceover: { url: string; provider?: string; voiceId?: string | null } | null) => void;
  setSeedancePrompt: (prompt: string) => void;
  setFinalVideo: (video: { url: string; provider?: string; model?: string; requestId?: string | null } | null) => void;
  setBrief: (brief: string) => void;
  setAspectRatio: (aspectRatio: '16:9' | '9:16' | '1:1') => void;
  setImageProvider: (provider: 'gpt-image-2/edit' | 'nano_pro_google' | 'nano_pro_replicate') => void;
  setStepStatus: (step: string, status: 'idle' | 'running' | 'done' | 'error') => void;
  setLastError: (message: string | null) => void;
  invalidateFromAnalysis: () => void;
  invalidateFromCompose: () => void;
  invalidateFromStageImages: () => void;
};

function makeSessionId() {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return `re-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function resetStatusesFrom(state, steps) {
  const next = { ...state.statusByStep };
  steps.forEach((step) => {
    next[step] = 'idle';
  });
  return next;
}

function getAnalysisResetPatch(state) {
  return {
    analyses: {},
    script: null,
    shots: [],
    stagedImages: [],
    voiceover: null,
    seedancePrompt: '',
    finalVideo: null,
    lastError: null,
    statusByStep: resetStatusesFrom(state, ['analyze', 'compose', 'stageImages', 'voiceover', 'seedance']),
  };
}

function getComposeResetPatch(state) {
  return {
    script: null,
    shots: [],
    stagedImages: [],
    voiceover: null,
    seedancePrompt: '',
    finalVideo: null,
    lastError: null,
    statusByStep: resetStatusesFrom(state, ['compose', 'stageImages', 'voiceover', 'seedance']),
  };
}

function getStageImagesResetPatch(state) {
  return {
    stagedImages: [],
    finalVideo: null,
    lastError: null,
    statusByStep: resetStatusesFrom(state, ['stageImages', 'seedance']),
  };
}

export const useRealEstateStore = create<RealEstateStore>((set) => ({
  sessionId: '',
  avatarImage: null,
  propertyImages: [],
  brief: '',
  aspectRatio: '16:9',
  imageProvider: 'gpt-image-2/edit',
  analyses: {},
  script: null,
  shots: [],
  stagedImages: [],
  voiceover: null,
  seedancePrompt: '',
  finalVideo: null,
  statusByStep: {
    upload: 'idle',
    analyze: 'idle',
    compose: 'idle',
    stageImages: 'idle',
    voiceover: 'idle',
    seedance: 'idle',
  },
  lastError: null,
  ensureSession: () => set((state) => (
    state.sessionId
      ? state
      : { sessionId: makeSessionId() }
  )),
  setAvatarImage: (avatarImage) => set((state) => ({
    avatarImage,
    ...getAnalysisResetPatch(state),
  })),
  addPropertyImages: (images) => set((state) => ({
    propertyImages: [...state.propertyImages, ...images].slice(0, 6),
    ...getAnalysisResetPatch(state),
  })),
  removePropertyImage: (id) => set((state) => ({
    propertyImages: state.propertyImages.filter((image) => image.id !== id),
    ...getAnalysisResetPatch(state),
  })),
  setAnalyses: (analyses) => set({ analyses }),
  setScript: (script) => set({ script }),
  setShots: (shots) => set({ shots }),
  setStagedImages: (stagedImages) => set({ stagedImages }),
  setVoiceover: (voiceover) => set({ voiceover }),
  setSeedancePrompt: (seedancePrompt) => set({ seedancePrompt }),
  setFinalVideo: (finalVideo) => set({ finalVideo }),
  setBrief: (brief) => set((state) => ({
    brief,
    ...getAnalysisResetPatch(state),
  })),
  setAspectRatio: (aspectRatio) => set((state) => ({
    aspectRatio,
    ...getComposeResetPatch(state),
  })),
  setImageProvider: (imageProvider) => set((state) => ({
    imageProvider,
    ...getStageImagesResetPatch(state),
  })),
  setStepStatus: (step, status) => set((state) => ({
    statusByStep: {
      ...state.statusByStep,
      [step]: status,
    },
  })),
  setLastError: (lastError) => set({ lastError }),
  invalidateFromAnalysis: () => set((state) => ({
    ...getAnalysisResetPatch(state),
  })),
  invalidateFromCompose: () => set((state) => ({
    ...getComposeResetPatch(state),
  })),
  invalidateFromStageImages: () => set((state) => ({
    ...getStageImagesResetPatch(state),
  })),
}));
