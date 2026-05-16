import 'server-only';

import { FieldValue } from 'firebase-admin/firestore';
import { uploadBufferToS3 } from '@/lib/server/storage.js';
import { renderRealEstateHyperframesPng } from '@/server/services/real-estate/hyperframesRenderer.js';

export async function renderRealEstateShotOverlay({
  firestore,
  projectId,
  lang,
  shotId,
} = {}) {
  if (!firestore) throw new Error('firestore is required');
  if (!projectId || !lang || !shotId) throw new Error('projectId, lang, and shotId are required');

  const shotRef = firestore.doc(`projects/${projectId}/variants/${lang}/shots/${shotId}`);
  const shotSnap = await shotRef.get();
  if (!shotSnap.exists) throw new Error('Shot not found');
  const shot = { id: shotSnap.id, ...(shotSnap.data() || {}) };
  const overlayScene = shot?.overlayScene && typeof shot.overlayScene === 'object' ? shot.overlayScene : null;
  const overlayMeta = overlayScene?.layers?.[0]?.editableMeta?.hyperframeOverlay || shot?.realEstate?.overlayIntent || null;
  if (!overlayScene || !overlayMeta) {
    throw new Error('Shot has no overlayScene or real-estate overlay metadata');
  }

  await shotRef.set({
    realEstate: {
      ...(shot?.realEstate || {}),
      overlayRender: {
        ...(shot?.realEstate?.overlayRender || {}),
        status: 'running',
        error: null,
        startedAt: FieldValue.serverTimestamp(),
      },
    },
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  try {
    const width = Number(overlayScene?.canvas?.width || 1080);
    const height = Number(overlayScene?.canvas?.height || 1920);
    const pngBuffer = await renderRealEstateHyperframesPng({
      width,
      height,
      title: overlayMeta?.title || shot?.realEstate?.roomImage?.name || 'Property highlight',
      lines: Array.isArray(overlayMeta?.lines) ? overlayMeta.lines : [],
      badge: overlayMeta?.badge || null,
      position: overlayMeta?.position || 'bottom_left',
    });
    const uploaded = await uploadBufferToS3({
      key: `projects/${projectId}/variants/${lang}/shots/${shotId}/overlays/${Date.now()}-real-estate-card.png`,
      buffer: pngBuffer,
      contentType: 'image/png',
    });

    const nextOverlayScene = {
      ...overlayScene,
      layers: Array.isArray(overlayScene?.layers) && overlayScene.layers[0]
        ? [{
            ...overlayScene.layers[0],
            asset: {
              ...(overlayScene.layers[0]?.asset || {}),
              imageUrl: uploaded.url,
              mimeType: 'image/png',
              width,
              height,
            },
          }]
        : overlayScene?.layers,
      scene: {
        ...(overlayScene?.scene || {}),
        updatedAt: Date.now(),
        renderer: 'hyperframes_real_estate_png_v1',
      },
    };

    await shotRef.set({
      overlayScene: nextOverlayScene,
      realEstate: {
        ...(shot?.realEstate || {}),
        overlayRender: {
          ...(shot?.realEstate?.overlayRender || {}),
          status: 'ready',
          error: null,
          imageUrl: uploaded.url,
          key: uploaded.key,
          completedAt: FieldValue.serverTimestamp(),
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    return {
      imageUrl: uploaded.url,
      key: uploaded.key,
      width,
      height,
      overlayScene: nextOverlayScene,
    };
  } catch (error) {
    await shotRef.set({
      realEstate: {
        ...(shot?.realEstate || {}),
        overlayRender: {
          ...(shot?.realEstate?.overlayRender || {}),
          status: 'error',
          error: error?.message || 'Overlay render failed',
          failedAt: FieldValue.serverTimestamp(),
        },
      },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    throw error;
  }
}
