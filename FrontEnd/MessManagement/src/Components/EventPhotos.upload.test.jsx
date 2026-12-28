import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { readFileSync } from 'fs';
import { join } from 'path';
import { toast } from 'react-toastify';
import EventPhotos from './EventPhotos';
import { chunkFiles, PHOTO_UPLOAD_BATCH_SIZE } from '../utils/photoUpload';

vi.mock('axios');
vi.mock('react-toastify', () => {
  const toastMock = vi.fn(() => 4242);
  toastMock.success = vi.fn(() => 5050);
  toastMock.error = vi.fn(() => 6060);
  toastMock.warning = vi.fn(() => 7070);
  toastMock.dismiss = vi.fn();
  return { toast: toastMock, ToastContainer: () => null, default: toastMock };
});

const makeFiles = (n) =>
  Array.from({ length: n }, (_, i) => new File(['x'], `photo-${i + 1}.jpg`, { type: 'image/jpeg' }));

const photoFor = (file, idx) => ({
  id: 1000 + idx,
  filename: file.name,
  original_name: file.name,
  url: `/uploads/event-photos/${file.name}`,
  mime_type: 'image/jpeg',
});

let postBatches = [];

function mockPostSuccess() {
  let seq = 0;
  axios.post.mockImplementation(async (url, formData) => {
    const batch = [...formData.getAll('photo')];
    postBatches.push(batch.map((f) => f.name));
    return { data: { photos: batch.map((f) => photoFor(f, seq++)) } };
  });
}

async function renderGallery() {
  const user = userEvent.setup({ delay: null });
  render(<EventPhotos albumId={9} />);
  await screen.findByRole('button', { name: 'Upload Photos' });
  return user;
}

describe('photoUpload chunking', () => {
  afterEach(() => cleanup());

  it('batches at 5 photos per request', () => {
    expect(PHOTO_UPLOAD_BATCH_SIZE).toBe(5);
    expect(chunkFiles(makeFiles(12)).map((b) => b.length)).toEqual([5, 5, 2]);
    expect(chunkFiles([])).toEqual([]);
  });
});

describe('EventPhotos batched upload (any number of photos)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    postBatches = [];
    axios.get.mockResolvedValue({ data: [] });
    mockPostSuccess();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('Upload Photos only opens the picker; Save (12) uploads in 5/5/2 batches', async () => {
    const user = await renderGallery();

    const input = screen.getByLabelText('Choose photos');
    expect(input).not.toBeVisible();

    const clickSpy = vi.spyOn(input, 'click').mockImplementation(() => {});
    await user.click(screen.getByRole('button', { name: 'Upload Photos' }));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(axios.post).not.toHaveBeenCalled();

    await user.upload(input, makeFiles(12));
    expect(screen.getByText('12 photos selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save (12)' })).toBeInTheDocument();
    // Picking alone must not upload anything yet.
    expect(axios.post).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Save (12)' }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('12 photos uploaded successfully.'));
    expect(postBatches).toEqual([
      ['photo-1.jpg', 'photo-2.jpg', 'photo-3.jpg', 'photo-4.jpg', 'photo-5.jpg'],
      ['photo-6.jpg', 'photo-7.jpg', 'photo-8.jpg', 'photo-9.jpg', 'photo-10.jpg'],
      ['photo-11.jpg', 'photo-12.jpg'],
    ]);
    expect(axios.post).toHaveBeenCalledTimes(3);
    expect(String(axios.post.mock.calls[0][0])).toContain('/event/albums/9/photos');
    // Completion cleared the pending selection and hid Save again.
    expect(screen.queryByText('12 photos selected')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save (12)' })).not.toBeInTheDocument();
  });

  it('the × clear button drops the pending selection without uploading', async () => {
    const user = await renderGallery();

    await user.upload(screen.getByLabelText('Choose photos'), makeFiles(3));
    expect(screen.getByText('3 photos selected')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear selected photos' }));

    expect(screen.queryByText('3 photos selected')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save (3)' })).not.toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('shows "Uploading X of Y photos..." progress between batches', async () => {
    let releaseSecondBatch;
    let call = 0;
    axios.post.mockImplementation(async (url, formData) => {
      call += 1;
      const batch = [...formData.getAll('photo')];
      postBatches.push(batch.map((f) => f.name));
      if (call === 2) {
        return new Promise((resolve) => {
          releaseSecondBatch = () =>
            resolve({ data: { photos: batch.map((f, i) => photoFor(f, 100 + i)) } });
        });
      }
      return { data: { photos: batch.map((f, i) => photoFor(f, i)) } };
    });

    const user = await renderGallery();
    await user.upload(screen.getByLabelText('Choose photos'), makeFiles(12));
    fireEvent.click(screen.getByRole('button', { name: 'Save (12)' }));
    await act(async () => {});
    await act(async () => {});

    expect(screen.getByText('Uploading 5 of 12 photos...')).toBeInTheDocument();

    await act(async () => {
      releaseSecondBatch();
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('12 photos uploaded successfully.'));
  });

  it('a failed batch reports successes/failures and retries only the failed photos', async () => {
    let call = 0;
    axios.post.mockImplementation(async (url, formData) => {
      call += 1;
      const batch = [...formData.getAll('photo')];
      postBatches.push(batch.map((f) => f.name));
      if (call === 2) throw new Error('network down');
      return { data: { photos: batch.map((f, i) => photoFor(f, call * 100 + i)) } };
    });

    const user = await renderGallery();
    await user.upload(screen.getByLabelText('Choose photos'), makeFiles(7));
    await user.click(screen.getByRole('button', { name: 'Save (7)' }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
    const [warningText] = toast.warning.mock.calls[0];
    expect(warningText).toContain('Uploaded 5 of 7 photos');
    expect(warningText).toContain('photo-6.jpg');
    expect(warningText).toContain('photo-7.jpg');
    expect(toast.success).not.toHaveBeenCalled();

    // The pending selection is now just the failed photos (Save stays).
    expect(await screen.findByText('2 photos selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save (2)' })).toBeInTheDocument();

    const retryButton = await screen.findByRole('button', { name: /retry 2 failed photos/i });
    expect(screen.getByText(/Failed to upload: photo-6\.jpg, photo-7\.jpg/)).toBeInTheDocument();

    await user.click(retryButton);

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('2 photos uploaded successfully.'));
    // Only the failed batch was re-sent -- the 5 successes were not re-uploaded.
    expect(postBatches).toEqual([
      ['photo-1.jpg', 'photo-2.jpg', 'photo-3.jpg', 'photo-4.jpg', 'photo-5.jpg'],
      ['photo-6.jpg', 'photo-7.jpg'],
      ['photo-6.jpg', 'photo-7.jpg'],
    ]);
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
  });

  it('source guards: no 10-photo cap left in either upload surface', () => {
    const gallery = readFileSync(join(process.cwd(), 'src/Components/EventPhotos.jsx'), 'utf8');
    const page = readFileSync(join(process.cwd(), 'src/Components/EventPhotosPage.jsx'), 'utf8');
    expect(gallery).not.toContain('MAX_PHOTOS_PER_UPLOAD');
    expect(page).not.toContain('MAX_NEW_ALBUM_PHOTOS');
    expect(page).toContain('uploadPhotosInBatches');
    expect(gallery).toContain('uploadPhotosInBatches');
  });
});
