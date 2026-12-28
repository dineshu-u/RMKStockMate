import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import styled from 'styled-components';
import Swal from 'sweetalert2';
import { toast } from 'react-toastify';
import { FaCamera, FaTimes, FaTrash, FaChevronLeft, FaChevronRight } from 'react-icons/fa';
import { API_BASE_URL, resolveAssetUrl } from '../utils/apiBase';
import { uploadPhotosInBatches } from '../utils/photoUpload';
import { showUndoToast, TRASH_RESTORED_EVENT } from './UndoToast';

// Photo gallery for one event OR one standalone album, shown on the
// dedicated Gallery page (EventPhotosPage.jsx). Photos are served by the
// backend from /uploads/event-photos/<filename>; resolveAssetUrl prefixes
// them with the LAN-aware API base so they also load from phones.

const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024; // mirrors BackEnd/utils/eventPhotos.js
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];

const GallerySection = styled.section`
  margin-top: 24px;
  background: #ffffff;
  border: 1px solid #e1e8ed;
  border-radius: 12px;
  padding: 20px 22px;

  @media (max-width: 768px) {
    padding: 14px 12px;
  }
`;

const GalleryHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
`;

const GalleryTitle = styled.h3`
  margin: 0;
  color: #164863;
  font-size: 1.05rem;
  display: flex;
  align-items: center;
  gap: 8px;
`;

const UploadControls = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;

  @media (max-width: 768px) {
    width: 100%;
  }
`;

const CaptionInput = styled.input`
  padding: 8px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 0.9rem;
  min-width: 180px;
  box-sizing: border-box;

  &:focus {
    outline: none;
    border-color: #164863;
  }

  @media (max-width: 768px) {
    flex: 1 1 100%;
    width: 100%;
    min-width: 0;
    font-size: 16px;
  }
`;

const UploadButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background-color: #164863;
  color: #ffffff;
  border: none;
  border-radius: 8px;
  padding: 9px 16px;
  font-weight: 600;
  font-size: 0.9rem;
  cursor: pointer;

  &:hover:not(:disabled) {
    background-color: #0d3449;
  }

  &:disabled {
    background-color: #94a3b8;
    cursor: not-allowed;
  }

  @media (max-width: 768px) {
    flex: 1 1 100%;
    justify-content: center;
    min-height: 48px;
    font-size: 16px;
  }
`;

const UploadStatus = styled.div`
  margin: 0 0 10px;
  color: #164863;
  font-size: 0.95rem;
  font-weight: 600;
`;

const UploadResult = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin: 0 0 12px;
  padding: 10px 12px;
  background: #fff7ed;
  border: 1px solid #fed7aa;
  border-radius: 8px;
  color: #7c2d12;
  font-size: 0.95rem;
  overflow-wrap: anywhere;
  word-break: break-word;
`;

const RetryUploadButton = styled.button`
  min-height: 44px;
  padding: 8px 16px;
  border: none;
  border-radius: 8px;
  background: #164863;
  color: #ffffff;
  font-size: 0.95rem;
  font-weight: 700;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: #0d3449;
  }

  &:disabled {
    background: #94a3b8;
    cursor: not-allowed;
  }
`;

const PhotoGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 12px;

  /* Phones: a clean two-column thumbnail grid. */
  @media (max-width: 768px) {
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
  }
`;

const PhotoCard = styled.figure`
  margin: 0;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  overflow: hidden;
  background: #f8fafc;
`;

const PhotoThumb = styled.img`
  width: 100%;
  height: 120px;
  object-fit: cover;
  display: block;
  cursor: pointer;
  background: #e2e8f0;
`;

const PhotoCaption = styled.figcaption`
  padding: 6px 8px;
  font-size: 0.8rem;
  color: #334155;
  overflow-wrap: anywhere;
  word-break: break-word;
`;

const PhotoMeta = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 8px 8px;
  font-size: 0.75rem;
  color: #64748b;
`;

const DeletePhotoButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: none;
  border: none;
  color: #b91c1c;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  padding: 2px 4px;

  &:hover:not(:disabled) {
    color: #7f1d1d;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const EmptyText = styled.p`
  margin: 0;
  color: #64748b;
  font-size: 0.9rem;
`;

const LightboxOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.85);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  z-index: 1500;
  padding: 20px;
  box-sizing: border-box;

  @media (max-width: 768px) {
    padding: 10px;
  }
`;

const LightboxImage = styled.img`
  max-width: 100%;
  max-height: 78vh;
  object-fit: contain;
  border-radius: 8px;
  background: #ffffff;
`;

const LightboxCaption = styled.div`
  color: #ffffff;
  font-size: 0.95rem;
  text-align: center;
  overflow-wrap: anywhere;
  word-break: break-word;
  max-width: 720px;
`;

const LightboxNavButton = styled.button`
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  left: ${(props) => (props.$side === 'left' ? '14px' : 'auto')};
  right: ${(props) => (props.$side === 'right' ? '14px' : 'auto')};
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
  border: 1px solid rgba(255, 255, 255, 0.4);
  border-radius: 999px;
  width: 42px;
  height: 42px;
  display: inline-flex;

  @media (max-width: 768px) {
    width: 44px;
    height: 44px;
  }
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 2;

  &:hover {
    background: rgba(255, 255, 255, 0.25);
  }

  &:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }
`;

const LightboxCounter = styled.div`
  color: #cbd5e1;
  font-size: 0.85rem;
`;

const LightboxClose = styled.button`
  position: absolute;
  top: 16px;
  right: 16px;
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
  border: 1px solid rgba(255, 255, 255, 0.4);
  border-radius: 8px;
  width: 38px;
  height: 38px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.25);
  }
`;

function photoSrc(photo) {
  return resolveAssetUrl(photo?.url || photo?.absoluteUrl || '');
}

function EventPhotos({ eventId, albumId }) {
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [failedPhotoFiles, setFailedPhotoFiles] = useState([]);
  const [deletingId, setDeletingId] = useState(null);
  const [selectedIndex, setSelectedIndex] = useState(null);
  const fileInputRef = useRef(null);

  const isAlbum = albumId !== undefined && albumId !== null && albumId !== '';
  const baseEndpoint = isAlbum
    ? `${API_BASE_URL}/event/albums/${albumId}`
    : `${API_BASE_URL}/event/${eventId}`;
  const selectedPhoto = selectedIndex !== null ? photos[selectedIndex] || null : null;

  const fetchPhotos = useCallback(async () => {
    if (!eventId && !albumId) return;
    setLoading(true);
    try {
      const res = await axios.get(`${baseEndpoint}/photos`);
      const list = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.photos)
          ? res.data.photos
          : [];
      setPhotos(list);
      setLoadError('');
    } catch (error) {
      console.error('Error fetching photos:', error);
      setLoadError('Could not load photos. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [baseEndpoint, eventId, albumId]);

  useEffect(() => {
    fetchPhotos();
  }, [fetchPhotos]);

  // Undo (bottom toast) restores the photo -- reload so it reappears.
  useEffect(() => {
    const onRestored = (e) => {
      if (e?.detail?.type === 'gallery') fetchPhotos();
    };
    window.addEventListener(TRASH_RESTORED_EVENT, onRestored);
    return () => window.removeEventListener(TRASH_RESTORED_EVENT, onRestored);
  }, [fetchPhotos]);

  const showPrevious = useCallback(() => {
    setSelectedIndex((prev) =>
      prev === null || photos.length === 0 ? prev : (prev - 1 + photos.length) % photos.length
    );
  }, [photos.length]);

  const showNext = useCallback(() => {
    setSelectedIndex((prev) =>
      prev === null || photos.length === 0 ? prev : (prev + 1) % photos.length
    );
  }, [photos.length]);

  useEffect(() => {
    if (selectedIndex === null) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedIndex(null);
      else if (e.key === 'ArrowLeft') showPrevious();
      else if (e.key === 'ArrowRight') showNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedIndex, showPrevious, showNext]);

  // Best-effort: put the failed files back into the file input so they
  // stay selectable for a retry (the Retry button below always works
  // even where programmatic file assignment is unavailable).
  const reseedFileInput = (files) => {
    try {
      if (!fileInputRef.current || typeof DataTransfer === 'undefined') return;
      const transfer = new DataTransfer();
      files.forEach((file) => transfer.items.add(file));
      fileInputRef.current.files = transfer.files;
    } catch {
      // Ignore: the Retry button re-uploads from state regardless.
    }
  };

  // Upload any number of photos in sequential batches of 5 behind the
  // scenes (photoUpload.js), reporting progress as "Uploading X of Y
  // photos...". A failed batch fails only its own photos: successes
  // are shown, failures are named and kept for a one-click retry.
  const uploadFiles = async (filesToUpload) => {
    setUploading(true);
    setFailedPhotoFiles([]);
    try {
      const { uploaded, failed } = await uploadPhotosInBatches({
        url: `${baseEndpoint}/photos`,
        files: filesToUpload,
        caption: caption.trim(),
        onProgress: ({ done, total }) =>
          setUploadStatus(`Uploading ${done} of ${total} photos...`),
      });

      if (uploaded.length) {
        setPhotos((prev) => [...uploaded, ...prev]);
      }

      if (failed.length) {
        const failedFiles = failed.map((entry) => entry.file);
        setFailedPhotoFiles(failedFiles);
        reseedFileInput(failedFiles);
        console.error('Some photos failed to upload:', failed);
        toast.warning(
          `Uploaded ${uploaded.length} of ${filesToUpload.length} photos. Failed: ${failedFiles
            .map((file) => file.name)
            .join(', ')}`
        );
      } else {
        setCaption('');
        if (fileInputRef.current) fileInputRef.current.value = '';
        toast.success(
          uploaded.length === 1
            ? 'Photo uploaded successfully.'
            : `${uploaded.length} photos uploaded successfully.`
        );
      }

      if (uploaded.length) {
        // Re-fetch so order/metadata exactly match the server.
        fetchPhotos();
      }
    } finally {
      setUploading(false);
      setUploadStatus('');
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    const picked = Array.from(fileInputRef.current?.files || []);
    if (!picked.length) {
      toast.error('Please choose at least one photo first.');
      return;
    }
    // No limit on how many photos can be selected -- only the
    // per-photo type/size rules. Invalid picks are skipped and named,
    // the rest upload in batches.
    const valid = [];
    const rejected = [];
    picked.forEach((file) => {
      if (!ALLOWED_IMAGE_TYPES.includes(String(file.type || '').toLowerCase())) {
        rejected.push(file.name);
      } else if (file.size > MAX_PHOTO_SIZE_BYTES) {
        rejected.push(file.name);
      } else {
        valid.push(file);
      }
    });
    if (rejected.length) {
      toast.warning(
        `${rejected.length} photo${rejected.length === 1 ? '' : 's'} skipped (only JPEG, PNG, GIF or WEBP up to 10 MB each): ${rejected.join(', ')}`
      );
    }
    if (!valid.length) return;
    await uploadFiles(valid);
  };

  const handleDelete = async (photo) => {
    const label = photo.caption || photo.original_name || 'this photo';
    const result = await Swal.fire({
      title: 'Delete Photo?',
      text: `Delete "${label}"? You can undo this right away, or restore it from Recently Deleted within 30 days.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Delete',
      confirmButtonColor: '#dc2626',
      cancelButtonText: 'Cancel',
      cancelButtonColor: '#64748b',
      focusConfirm: true,
      allowEnterKey: true,
      allowEscapeKey: true,
      reverseButtons: true,
    });
    if (!result.isConfirmed) return;
    setDeletingId(photo.id);
    try {
      await axios.delete(`${baseEndpoint}/photos/${photo.id}`);
      const deletedIndex = photos.findIndex((p) => p.id === photo.id);
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      setSelectedIndex((prev) => {
        if (prev === null || deletedIndex === -1) return prev;
        if (deletedIndex === prev) return null;
        return deletedIndex < prev ? prev - 1 : prev;
      });
      showUndoToast({ type: 'gallery', kind: 'photo', id: photo.id, label });
    } catch (error) {
      console.error('Error deleting event photo:', error);
      toast.error(error.response?.data?.message || 'Sorry, the photo could not be deleted. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  if (!eventId && !albumId) return null;

  return (
    <GallerySection className="no-print">
      <GalleryHeader>
        <GalleryTitle>
          <FaCamera /> Photos ({photos.length})
        </GalleryTitle>
        <UploadControls>
          <form onSubmit={handleUpload} style={{ display: 'contents' }}>
            <CaptionInput
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Caption (optional)"
              aria-label="Photo caption"
              maxLength={255}
              disabled={uploading}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              multiple
              aria-label="Choose photos"
              disabled={uploading}
            />
            <UploadButton type="submit" disabled={uploading}>
              {uploading ? 'Uploading...' : 'Upload Photos'}
            </UploadButton>
          </form>
        </UploadControls>
      </GalleryHeader>

      {uploadStatus && (
        <UploadStatus role="status" aria-live="polite">
          {uploadStatus}
        </UploadStatus>
      )}

      {failedPhotoFiles.length > 0 && !uploading && (
        <UploadResult role="alert">
          <span>
            Failed to upload: {failedPhotoFiles.map((file) => file.name).join(', ')}
          </span>
          <RetryUploadButton
            type="button"
            onClick={() => uploadFiles(failedPhotoFiles)}
            disabled={uploading}
          >
            Retry {failedPhotoFiles.length} failed photo{failedPhotoFiles.length === 1 ? '' : 's'}
          </RetryUploadButton>
        </UploadResult>
      )}

      {loading ? (
        <EmptyText>Loading photos...</EmptyText>
      ) : loadError ? (
        <EmptyText>
          {loadError}{' '}
          <button type="button" onClick={fetchPhotos} style={{ color: '#164863', fontWeight: 600, cursor: 'pointer', background: 'none', border: 'none', padding: 0 }}>
            Retry
          </button>
        </EmptyText>
      ) : photos.length === 0 ? (
        <EmptyText>No photos uploaded yet.</EmptyText>
      ) : (
        <PhotoGrid>
          {photos.map((photo, index) => (
            <PhotoCard key={photo.id}>
              <PhotoThumb
                src={photoSrc(photo)}
                alt={photo.caption || photo.original_name || 'Photo'}
                loading="lazy"
                onClick={() => setSelectedIndex(index)}
              />
              {/* Caption line only for a distinct custom caption; otherwise
                  the filename appears once, in the muted meta row below. */}
              {photo.caption && photo.caption !== photo.original_name && (
                <PhotoCaption>{photo.caption}</PhotoCaption>
              )}
              <PhotoMeta>
                <span>{photo.original_name || ''}</span>
                <DeletePhotoButton
                  type="button"
                  onClick={() => handleDelete(photo)}
                  disabled={deletingId === photo.id}
                  aria-label={`Delete photo ${photo.original_name || photo.id}`}
                >
                  <FaTrash /> {deletingId === photo.id ? 'Deleting...' : 'Delete'}
                </DeletePhotoButton>
              </PhotoMeta>
            </PhotoCard>
          ))}
        </PhotoGrid>
      )}

      {selectedPhoto && (
        <LightboxOverlay className="no-print" onClick={() => setSelectedIndex(null)} role="dialog" aria-modal="true">
          <LightboxClose
            type="button"
            aria-label="Close photo viewer"
            onClick={(e) => { e.stopPropagation(); setSelectedIndex(null); }}
          >
            <FaTimes />
          </LightboxClose>
          {photos.length > 1 && (
            <>
              <LightboxNavButton
                type="button"
                $side="left"
                aria-label="Previous photo"
                onClick={(e) => { e.stopPropagation(); showPrevious(); }}
              >
                <FaChevronLeft />
              </LightboxNavButton>
              <LightboxNavButton
                type="button"
                $side="right"
                aria-label="Next photo"
                onClick={(e) => { e.stopPropagation(); showNext(); }}
              >
                <FaChevronRight />
              </LightboxNavButton>
            </>
          )}
          <LightboxImage
            src={photoSrc(selectedPhoto)}
            alt={selectedPhoto.caption || selectedPhoto.original_name || 'Photo'}
            onClick={(e) => e.stopPropagation()}
          />
          <LightboxCaption>{selectedPhoto.caption || selectedPhoto.original_name || ''}</LightboxCaption>
          {photos.length > 1 && (
            <LightboxCounter>{`Photo ${selectedIndex + 1} of ${photos.length}`}</LightboxCounter>
          )}
        </LightboxOverlay>
      )}
    </GallerySection>
  );
}

export default EventPhotos;
