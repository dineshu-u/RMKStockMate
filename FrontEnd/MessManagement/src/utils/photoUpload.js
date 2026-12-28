import axios from 'axios';

// ---------------------------------------------------------------------
// Batched photo uploads: the user picks any number of photos at once
// (30, 50, 100+) and they are sent sequentially in small batches of
// PHOTO_UPLOAD_BATCH_SIZE behind the scenes -- one request in flight
// at a time, so large selections don't hit request timeouts or spike
// memory -- with zero extra clicks from the user.
//
// A failed batch only fails its own photos: the caller gets the
// uploaded photo objects plus the failed files (with their errors) so
// it can report exactly which succeeded/failed and offer a retry of
// just the failed ones.
// ---------------------------------------------------------------------

export const PHOTO_UPLOAD_BATCH_SIZE = 5;

export function chunkFiles(files, batchSize = PHOTO_UPLOAD_BATCH_SIZE) {
  const list = Array.from(files || []);
  const size = Math.max(1, Number(batchSize) || PHOTO_UPLOAD_BATCH_SIZE);
  const chunks = [];
  for (let i = 0; i < list.length; i += size) {
    chunks.push(list.slice(i, i + size));
  }
  return chunks;
}

// Upload `files` sequentially, `batchSize` per POST, to `url` as
// multipart form data (field name "photo", plus optional caption).
// `post(url, formData)` is injectable for tests; defaults to axios.
// `onProgress({ done, total, uploaded, failed })` fires before the
// first batch and after every batch settles.
export async function uploadPhotosInBatches({
  url,
  files,
  caption = '',
  batchSize = PHOTO_UPLOAD_BATCH_SIZE,
  post = (u, formData) => axios.post(u, formData),
  onProgress,
} = {}) {
  const list = Array.from(files || []);
  const uploaded = [];
  const failed = [];

  onProgress?.({ done: 0, total: list.length, uploaded: 0, failed: 0 });

  for (const batch of chunkFiles(list, batchSize)) {
    const formData = new FormData();
    batch.forEach((file) => formData.append('photo', file));
    if (caption) formData.append('caption', caption);
    try {
      const res = await post(url, formData);
      const photos = Array.isArray(res.data?.photos)
        ? res.data.photos
        : res.data?.photo
          ? [res.data.photo]
          : [];
      uploaded.push(...photos);
    } catch (error) {
      batch.forEach((file) => failed.push({ file, error }));
    }
    onProgress?.({
      done: uploaded.length + failed.length,
      total: list.length,
      uploaded: uploaded.length,
      failed: failed.length,
    });
  }

  return { uploaded, failed, total: list.length };
}
