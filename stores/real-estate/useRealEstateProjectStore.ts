'use client';

import { create } from 'zustand';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { REAL_ESTATE_DEFAULT_LANG } from '@/lib/real-estate/shared.js';

type ProjectDoc = Record<string, any> | null;
type VariantDoc = Record<string, any> | null;
type ScriptDoc = Record<string, any> | null;

type StoreState = {
  projectId: string | null;
  lang: string;
  project: ProjectDoc;
  variant: VariantDoc;
  script: ScriptDoc;
  shots: Record<string, any>[];
  captions: Record<string, any> | null;
  captionsWords: Record<string, any> | null;
  captionsSegments: Record<string, any> | null;
  intentCues: Record<string, any> | null;
  isLoading: boolean;
  isInitialized: boolean;
  error: string | null;
  init: (projectId: string, lang?: string, firestoreInstance?: Firestore) => void;
  dispose: () => void;
};

let unsubscribers: Unsubscribe[] = [];

function clearSubscriptions() {
  for (const unsubscribe of unsubscribers) {
    try {
      unsubscribe();
    } catch {}
  }
  unsubscribers = [];
}

export const useRealEstateProjectStore = create<StoreState>((set, get) => ({
  projectId: null,
  lang: REAL_ESTATE_DEFAULT_LANG,
  project: null,
  variant: null,
  script: null,
  shots: [],
  captions: null,
  captionsWords: null,
  captionsSegments: null,
  intentCues: null,
  isLoading: false,
  isInitialized: false,
  error: null,

  init: (projectId, lang = REAL_ESTATE_DEFAULT_LANG, firestoreInstance = db) => {
    if (!projectId) return;

    const current = get();
    if (
      current.projectId === projectId
      && current.lang === lang
      && current.isInitialized
      && unsubscribers.length
    ) {
      return;
    }

    clearSubscriptions();
    set({
      projectId,
      lang,
      isLoading: true,
      isInitialized: false,
      error: null,
      project: null,
      variant: null,
      script: null,
      shots: [],
      captions: null,
      captionsWords: null,
      captionsSegments: null,
      intentCues: null,
    });

    const markInitialized = () => {
      set((state) => ({
        ...state,
        isLoading: false,
        isInitialized: true,
      }));
    };

    const projectRef = doc(firestoreInstance, 'projects', projectId);
    const variantRef = doc(firestoreInstance, 'projects', projectId, 'variants', lang);
    const scriptRef = doc(firestoreInstance, 'projects', projectId, 'variants', lang, 'script', 'default');
    const shotsRef = query(
      collection(firestoreInstance, 'projects', projectId, 'variants', lang, 'shots'),
      orderBy('sortIndex', 'asc')
    );
    const captionsDefaultRef = doc(firestoreInstance, 'projects', projectId, 'variants', lang, 'captions', 'default');
    const captionsWordsRef = doc(firestoreInstance, 'projects', projectId, 'variants', lang, 'captions', 'words');
    const captionsSegmentsRef = doc(firestoreInstance, 'projects', projectId, 'variants', lang, 'captions', 'segments');
    const intentCuesRef = doc(firestoreInstance, 'projects', projectId, 'variants', lang, 'captions', 'intentCues');

    unsubscribers.push(
      onSnapshot(projectRef, (snapshot) => {
        set({ project: snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() }) : null });
        markInitialized();
      }, (error) => {
        set({ error: error?.message || 'Failed to read real-estate project', isLoading: false });
      }),
      onSnapshot(variantRef, (snapshot) => {
        set({ variant: snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() }) : null });
        markInitialized();
      }, (error) => {
        set({ error: error?.message || 'Failed to read real-estate variant', isLoading: false });
      }),
      onSnapshot(scriptRef, (snapshot) => {
        set({ script: snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() }) : null });
      }),
      onSnapshot(shotsRef, (snapshot) => {
        set({
          shots: snapshot.docs.map((shot) => ({
            id: shot.id,
            ...shot.data(),
          })),
        });
      }),
      onSnapshot(captionsDefaultRef, (snapshot) => {
        set({ captions: snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() }) : null });
      }),
      onSnapshot(captionsWordsRef, (snapshot) => {
        set({ captionsWords: snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() }) : null });
      }),
      onSnapshot(captionsSegmentsRef, (snapshot) => {
        set({ captionsSegments: snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() }) : null });
      }),
      onSnapshot(intentCuesRef, (snapshot) => {
        set({ intentCues: snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() }) : null });
      }),
    );
  },

  dispose: () => {
    clearSubscriptions();
    set({
      projectId: null,
      lang: REAL_ESTATE_DEFAULT_LANG,
      project: null,
      variant: null,
      script: null,
      shots: [],
      captions: null,
      captionsWords: null,
      captionsSegments: null,
      intentCues: null,
      isLoading: false,
      isInitialized: false,
      error: null,
    });
  },
}));

