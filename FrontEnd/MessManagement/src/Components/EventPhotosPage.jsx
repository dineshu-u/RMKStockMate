import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import styled from 'styled-components';
import dayjs from 'dayjs';
import Swal from 'sweetalert2';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { FaCamera, FaSearch, FaPlus, FaArrowLeft, FaEdit, FaEnvelope, FaTrash } from 'react-icons/fa';
import { API_BASE_URL, resolveAssetUrl } from '../utils/apiBase';
import { uploadPhotosInBatches } from '../utils/photoUpload';
import AppDatePicker from './AppDatePicker';
import EventPhotos from './EventPhotos';
import { showUndoToast, TRASH_RESTORED_EVENT } from './UndoToast';

// Standalone Photo Albums gallery (/dashboard/gallery), Google
// Photos-style: staff create albums with ANY name and upload photos —
// no Event Menu record required. Album cards open the shared EventPhotos
// gallery scoped to that album (uploads use /event/albums/:id/photos).
// API and photo URLs go through utils/apiBase.js, so uploads and images
// keep working when opened from a phone on the same Wi-Fi.

const PageContainer = styled.div`
  width: 100%;
  max-width: 1100px;
  margin: 0 auto;
`;

const TopBar = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 18px;
`;

const PageTitle = styled.h2`
  margin: 4px 0 0;
  color: #164863;
  font-size: 1.5rem;
  display: flex;
  align-items: center;
  gap: 10px;
`;

const PageSubtitle = styled.p`
  margin: 4px 0 0;
  color: #64748b;
  font-size: 0.95rem;
`;

const TopActions = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;

  @media (max-width: 768px) {
    width: 100%;
  }
`;

const SearchWrapper = styled.div`
  position: relative;
  display: flex;
  align-items: center;

  @media (max-width: 768px) {
    flex: 1 1 100%;
  }

  svg {
    position: absolute;
    left: 10px;
    color: #94a3b8;
    pointer-events: none;
  }
`;

const SearchInput = styled.input`
  padding: 9px 12px 9px 32px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 0.92rem;
  min-width: 230px;
  box-sizing: border-box;
  background: #ffffff;

  &:focus {
    outline: none;
    border-color: #164863;
    box-shadow: 0 0 0 3px rgba(22, 72, 99, 0.15);
  }

  @media (max-width: 768px) {
    width: 100%;
    min-width: 0;
    font-size: 16px;
  }
`;

const NewAlbumButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background-color: #164863;
  color: #ffffff;
  border: none;
  border-radius: 8px;
  padding: 10px 18px;
  font-weight: 700;
  font-size: 0.92rem;
  cursor: pointer;

  &:hover {
    background-color: #0d3449;
  }

  @media (max-width: 768px) {
    flex: 1 1 100%;
    justify-content: center;
    min-height: 48px;
    font-size: 16px;
  }
`;

const AlbumsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 16px;
`;

const AlbumCard = styled.button`
  text-align: left;
  background: #ffffff;
  border: 1px solid #e1e8ed;
  border-radius: 12px;
  padding: 0;
  overflow: hidden;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  font: inherit;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;

  &:hover {
    border-color: #164863;
    box-shadow: 0 4px 14px rgba(15, 55, 86, 0.12);
  }
`;

const CoverImage = styled.img`
  width: 100%;
  height: 160px;
  object-fit: cover;
  display: block;
  background: #e2e8f0;
`;

const CoverPlaceholder = styled.div`
  width: 100%;
  height: 160px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: #eef2f7;
  color: #94a3b8;
  font-size: 0.85rem;
`;

const AlbumCardBody = styled.div`
  padding: 14px 16px 12px;
  display: flex;
  flex-direction: column;
  flex: 1;
  width: 100%;
  box-sizing: border-box;
`;

const AlbumCardName = styled.span`
  font-weight: 700;
  color: #164863;
  font-size: 1.02rem;
  overflow-wrap: anywhere;
  word-break: break-word;
`;

const AlbumCardDate = styled.span`
  color: #64748b;
  font-size: 0.85rem;
  margin-top: 3px;
`;

const AlbumCardCount = styled.span`
  margin-top: auto;
  padding-top: 10px;
  color: #0f766e;
  font-size: 0.85rem;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
`;

const EmptyState = styled.div`
  background: #ffffff;
  border: 1px dashed #cbd5e1;
  border-radius: 12px;
  padding: 44px 20px;
  text-align: center;
  color: #64748b;
  font-size: 0.98rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;

  svg {
    color: #94a3b8;
  }
`;

const StatusText = styled.p`
  margin: 0;
  color: #64748b;
  font-size: 0.95rem;
`;

const ErrorBanner = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: 10px;
  padding: 12px 16px;
  color: #991b1b;
  font-size: 0.92rem;
  margin-bottom: 16px;
`;

const RetryButton = styled.button`
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 6px 14px;
  font-weight: 600;
  cursor: pointer;
  color: #164863;

  &:hover {
    background: #f1f5f9;
  }
`;

const AlbumHeaderRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 6px;
`;

const BackButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 9px 16px;
  font-weight: 600;
  font-size: 0.92rem;
  color: #164863;
  cursor: pointer;

  &:hover {
    background: #f1f5f9;
  }
`;

const AlbumActionButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  border: none;
  border-radius: 8px;
  padding: 9px 16px;
  font-weight: 600;
  font-size: 0.92rem;
  cursor: pointer;
  background-color: ${(props) =>
    props.$send ? '#16a34a' : props.$danger ? '#dc2626' : '#d97706'};
  color: #ffffff;

  &:hover:not(:disabled) {
    background-color: ${(props) =>
      props.$send ? '#15803d' : props.$danger ? '#b91c1c' : '#b45309'};
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`;

const AlbumTitle = styled.h2`
  margin: 8px 0 3px;
  color: #164863;
  font-size: 1.45rem;
  overflow-wrap: anywhere;
`;

const AlbumMeta = styled.p`
  margin: 0 0 4px;
  color: #64748b;
  font-size: 0.92rem;
  overflow-wrap: anywhere;
`;

const ModalOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  /* Below AppDatePicker's popper (z-index 10000) so the calendar opens above this modal. */
  z-index: 1200;
  padding: 16px;
  box-sizing: border-box;
`;

const ModalCard = styled.div`
  background: #ffffff;
  border-radius: 12px;
  padding: 24px;
  width: min(480px, 92vw);
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22);
  box-sizing: border-box;

  @media (max-width: 768px) {
    width: 95vw;
    max-width: 95vw;
    max-height: 90vh;
    padding: 18px 14px;
  }
`;

const ModalTitle = styled.h3`
  margin: 0 0 16px;
  color: #164863;
  font-size: 1.2rem;
`;

const FieldLabel = styled.label`
  display: block;
  margin-bottom: 6px;
  font-weight: 600;
  color: #334155;
  font-size: 0.9rem;
`;

const FieldInput = styled.input`
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  box-sizing: border-box;
  font-size: 0.95rem;
  margin-bottom: 14px;

  &:focus {
    outline: none;
    border-color: #164863;
  }
`;

const FieldTextArea = styled.textarea`
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  box-sizing: border-box;
  font-size: 0.95rem;
  font-family: inherit;
  resize: vertical;
  margin-bottom: 14px;

  &:focus {
    outline: none;
    border-color: #164863;
  }
`;

const PhotoPickerButton = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 9px 16px;
  font-weight: 600;
  font-size: 0.92rem;
  color: #164863;
  cursor: pointer;

  &:hover {
    background: #f1f5f9;
  }
`;

const PhotoPickerHint = styled.span`
  color: #64748b;
  font-size: 0.82rem;
  margin-left: 10px;
`;

const SelectedPhotosList = styled.ul`
  list-style: none;
  margin: 10px 0 14px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 180px;
  overflow-y: auto;
`;

const SelectedPhotoRow = styled.li`
  display: flex;
  align-items: center;
  gap: 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 5px 8px;
`;

const SelectedPhotoThumb = styled.img`
  width: 42px;
  height: 42px;
  object-fit: cover;
  border-radius: 6px;
  background: #e2e8f0;
  flex-shrink: 0;
`;

const SelectedPhotoName = styled.span`
  flex: 1;
  min-width: 0;
  font-size: 0.85rem;
  color: #334155;
  overflow-wrap: anywhere;
  word-break: break-word;
`;

const SelectedPhotoSize = styled.span`
  color: #94a3b8;
  font-size: 0.78rem;
  white-space: nowrap;
`;

const RemovePhotoButton = styled.button`
  background: none;
  border: none;
  color: #b91c1c;
  font-size: 1rem;
  font-weight: 700;
  cursor: pointer;
  padding: 2px 6px;
  flex-shrink: 0;

  &:hover:not(:disabled) {
    color: #7f1d1d;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const ModalActions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 6px;
`;

const CancelButton = styled.button`
  padding: 9px 18px;
  border-radius: 6px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  font-weight: 600;
  cursor: pointer;
  color: #334155;

  &:hover:not(:disabled) {
    background: #f1f5f9;
  }
`;

const SaveButton = styled.button`
  padding: 9px 18px;
  border-radius: 6px;
  border: none;
  background: #164863;
  color: #ffffff;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: #0d3449;
  }

  &:disabled {
    background: #94a3b8;
    cursor: not-allowed;
  }
`;

// No limit on how many photos can be picked at once -- they upload in
// sequential batches of 5 (utils/photoUpload.js). Only the per-photo
// size limit below applies.
const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024; // mirrors BackEnd/utils/eventPhotos.js
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];

function formatFileSize(bytes) {
  const size = Number(bytes || 0);
  if (!Number.isFinite(size) || size <= 0) return '0 KB';
  if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

function formatAlbumDate(dateValue) {
  const raw = String(dateValue || '').slice(0, 10);
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
}

function albumDateSearchText(album) {
  return `${formatAlbumDate(album?.album_date)} ${String(album?.album_date || '').slice(0, 10)}`;
}

function EventPhotosPage() {
  const [albums, setAlbums] = useState([]);
  const [loadingAlbums, setLoadingAlbums] = useState(true);
  const [albumsError, setAlbumsError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedAlbum, setSelectedAlbum] = useState(null);

  const [albumModalOpen, setAlbumModalOpen] = useState(false);
  const [editingAlbumId, setEditingAlbumId] = useState(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDate, setFormDate] = useState(null);
  const [formDescription, setFormDescription] = useState('');
  // Initial photos picked inside the New Album modal: [{ key, file, previewUrl }]
  const [newAlbumPhotos, setNewAlbumPhotos] = useState([]);
  const [savingAlbum, setSavingAlbum] = useState(false);
  const [albumUploadStatus, setAlbumUploadStatus] = useState('');
  const [deletingAlbum, setDeletingAlbum] = useState(false);
  // Number of photos currently selected in the open album gallery; drives
  // the "Send Photos (N)" button in the album header row.
  const [selectedPhotoCount, setSelectedPhotoCount] = useState(0);
  const eventPhotosRef = useRef(null);

  const fetchAlbums = useCallback(async () => {
    setLoadingAlbums(true);
    try {
      const res = await axios.get(`${API_BASE_URL}/event/albums`);
      const list = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.albums)
          ? res.data.albums
          : [];
      setAlbums(list);
      setAlbumsError('');
      return list;
    } catch (error) {
      console.error('Error fetching photo albums:', error);
      setAlbums([]);
      setAlbumsError('Could not load albums. Please try again.');
      return [];
    } finally {
      setLoadingAlbums(false);
    }
  }, []);

  useEffect(() => {
    fetchAlbums();
  }, [fetchAlbums]);

  // Undo (bottom toast) restores a deleted album/photo -- reload the
  // album grid so the restored album reappears.
  useEffect(() => {
    const onRestored = (e) => {
      if (e?.detail?.type === 'gallery') fetchAlbums();
    };
    window.addEventListener(TRASH_RESTORED_EVENT, onRestored);
    return () => window.removeEventListener(TRASH_RESTORED_EVENT, onRestored);
  }, [fetchAlbums]);

  const filteredAlbums = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return albums;
    return albums.filter((album) => {
      const haystack = `${album.title || ''} ${albumDateSearchText(album)}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [albums, searchTerm]);

  const clearNewAlbumPhotos = useCallback(() => {
    setNewAlbumPhotos((prev) => {
      prev.forEach((entry) => URL.revokeObjectURL(entry.previewUrl));
      return [];
    });
  }, []);

  const handleNewAlbumPhotoSelection = (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = ''; // allow re-picking the same file after removal
    if (!picked.length) return;

    const valid = [];
    let rejected = 0;
    picked.forEach((file) => {
      if (!ALLOWED_PHOTO_TYPES.includes(String(file.type || '').toLowerCase()) || file.size > MAX_PHOTO_SIZE_BYTES) {
        rejected += 1;
      } else {
        valid.push(file);
      }
    });
    if (rejected > 0) {
      toast.warning(`${rejected} photo${rejected === 1 ? '' : 's'} skipped: only JPEG, PNG, GIF or WEBP up to 10 MB each.`);
    }

    setNewAlbumPhotos((prev) => {
      const entries = valid.map((file, idx) => ({
        key: `${Date.now()}-${prev.length}-${idx}-${file.name}-${file.size}`,
        file,
        previewUrl: URL.createObjectURL(file),
      }));
      return [...prev, ...entries];
    });
  };

  const removeNewAlbumPhoto = (key) => {
    setNewAlbumPhotos((prev) => {
      const removed = prev.find((entry) => entry.key === key);
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      return prev.filter((entry) => entry.key !== key);
    });
  };

  const openCreateAlbumModal = () => {
    setEditingAlbumId(null);
    setFormTitle('');
    setFormDate(null);
    setFormDescription('');
    clearNewAlbumPhotos();
    setAlbumModalOpen(true);
  };

  const openRenameAlbumModal = () => {
    if (!selectedAlbum) return;
    setEditingAlbumId(selectedAlbum.id);
    setFormTitle(selectedAlbum.title || '');
    const rawDate = String(selectedAlbum.album_date || '').slice(0, 10);
    setFormDate(rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? dayjs(rawDate) : null);
    setFormDescription(selectedAlbum.description || '');
    setAlbumModalOpen(true);
  };

  // Open the photo email modal inside the album gallery for the currently
  // selected photos (triggered from the header's "Send Photos (N)" button).
  const handleSendSelectedPhotos = () => {
    eventPhotosRef.current?.openEmailModal();
  };

  const closeAlbumModal = () => {
    if (savingAlbum) return;
    setAlbumModalOpen(false);
    setEditingAlbumId(null);
    clearNewAlbumPhotos();
  };

  const handleSaveAlbum = async (e) => {
    e.preventDefault();
    const title = formTitle.trim();
    if (!title) {
      toast.error('Please enter an album name.');
      return;
    }
    const payload = {
      title,
      album_date: formDate ? formDate.format('YYYY-MM-DD') : null,
      description: formDescription.trim() || null,
    };
    setSavingAlbum(true);
    try {
      if (editingAlbumId) {
        const res = await axios.put(`${API_BASE_URL}/event/albums/${editingAlbumId}`, payload);
        const updated = res.data?.album || { ...selectedAlbum, ...payload };
        setSelectedAlbum(updated);
        toast.success('Album updated successfully.');
        fetchAlbums();
      } else {
        // One-step flow: create the album first, then upload any photos
        // picked in the modal straight into it.
        const res = await axios.post(`${API_BASE_URL}/albums`, payload);
        const created = res.data?.album || res.data;
        let uploadResult = null;
        if (created?.id && newAlbumPhotos.length > 0) {
          // Any number of photos: sequential batches of 5, with progress.
          uploadResult = await uploadPhotosInBatches({
            url: `${API_BASE_URL}/albums/${created.id}/photos`,
            files: newAlbumPhotos.map((entry) => entry.file),
            onProgress: ({ done, total }) =>
              setAlbumUploadStatus(`Uploading ${done} of ${total} photos...`),
          });
          if (uploadResult.failed.length) {
            console.error('Some initial album photos failed to upload:', uploadResult.failed);
          }
        }
        const uploadedCount = uploadResult?.uploaded.length || 0;
        const failedNames = (uploadResult?.failed || []).map((entry) => entry.file.name);
        clearNewAlbumPhotos();
        await fetchAlbums();
        if (uploadResult && uploadResult.failed.length) {
          // The album itself was created — keep it, warn with the exact
          // counts/names, and stay on the grid (refreshed) so the user
          // can open it and upload the rest.
          toast.warning(
            `Album created. ${uploadedCount} of ${uploadResult.total} photos uploaded. Failed: ${failedNames.join(', ')}. Open the album to upload the rest.`
          );
        } else {
          toast.success(
            uploadedCount > 0
              ? `Album created with ${uploadedCount} photo${uploadedCount === 1 ? '' : 's'} uploaded successfully.`
              : 'Album created successfully.'
          );
          if (created?.id) setSelectedAlbum(created);
        }
      }
      setAlbumModalOpen(false);
      setEditingAlbumId(null);
    } catch (error) {
      console.error('Error saving photo album:', error);
      toast.error(error.response?.data?.message || 'Sorry, the album could not be saved. Please try again.');
    } finally {
      setSavingAlbum(false);
      setAlbumUploadStatus('');
    }
  };

  const handleDeleteAlbum = async () => {
    if (!selectedAlbum) return;
    const result = await Swal.fire({
      title: 'Delete Album?',
      text: `Delete "${selectedAlbum.title}" and all its photos? You can undo this right away, or restore the album from Recently Deleted within 30 days.`,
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
    setDeletingAlbum(true);
    try {
      await axios.delete(`${API_BASE_URL}/event/albums/${selectedAlbum.id}`);
      showUndoToast({
        type: 'gallery',
        kind: 'album',
        id: selectedAlbum.id,
        label: selectedAlbum.title,
      });
      setSelectedAlbum(null);
      fetchAlbums();
    } catch (error) {
      console.error('Error deleting photo album:', error);
      toast.error(error.response?.data?.message || 'Sorry, the album could not be deleted. Please try again.');
    } finally {
      setDeletingAlbum(false);
    }
  };

  const handleBackToAlbums = () => {
    setSelectedAlbum(null);
    fetchAlbums();
  };

  if (selectedAlbum) {
    return (
      <PageContainer>
        <ToastContainer position="top-right" autoClose={4000} />
        <AlbumHeaderRow>
          <BackButton type="button" onClick={handleBackToAlbums}>
            <FaArrowLeft /> Back to Albums
          </BackButton>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <AlbumActionButton type="button" onClick={openRenameAlbumModal} disabled={deletingAlbum}>
              <FaEdit /> Rename Album
            </AlbumActionButton>
            {selectedPhotoCount > 0 && (
              <AlbumActionButton
                type="button"
                $send
                onClick={handleSendSelectedPhotos}
                disabled={deletingAlbum}
                aria-label={`Send ${selectedPhotoCount} selected photo${selectedPhotoCount === 1 ? '' : 's'} by email`}
              >
                <FaEnvelope /> Send Photos ({selectedPhotoCount})
              </AlbumActionButton>
            )}
            <AlbumActionButton type="button" $danger onClick={handleDeleteAlbum} disabled={deletingAlbum}>
              <FaTrash /> {deletingAlbum ? 'Deleting...' : 'Delete Album'}
            </AlbumActionButton>
          </div>
        </AlbumHeaderRow>

        <AlbumTitle>{selectedAlbum.title}</AlbumTitle>
        <AlbumMeta>
          {[formatAlbumDate(selectedAlbum.album_date), selectedAlbum.description]
            .filter(Boolean)
            .join(' · ') || 'No date'}
        </AlbumMeta>

        <EventPhotos
          key={selectedAlbum.id}
          ref={eventPhotosRef}
          albumId={selectedAlbum.id}
          albumName={selectedAlbum.title}
          onSelectionCountChange={setSelectedPhotoCount}
        />

        {albumModalOpen && (
          <ModalOverlay onClick={closeAlbumModal}>
            <ModalCard onClick={(e) => e.stopPropagation()}>
              <form onSubmit={handleSaveAlbum}>
                <ModalTitle>Rename Album</ModalTitle>
                <FieldLabel htmlFor="album-title">Album Name *</FieldLabel>
                <FieldInput
                  id="album-title"
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Pongal Celebrations"
                  maxLength={150}
                  autoFocus
                />
                <FieldLabel>Album Date (optional)</FieldLabel>
                <div style={{ marginBottom: 14 }}>
                  <AppDatePicker value={formDate} onChange={(d) => setFormDate(d || null)} fullWidth />
                </div>
                <FieldLabel htmlFor="album-description">Description (optional)</FieldLabel>
                <FieldTextArea
                  id="album-description"
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Optional note about this album..."
                  maxLength={255}
                />
                <ModalActions>
                  <CancelButton type="button" onClick={closeAlbumModal} disabled={savingAlbum}>
                    Cancel
                  </CancelButton>
                  <SaveButton type="submit" disabled={savingAlbum}>
                    {savingAlbum ? 'Saving...' : 'Save Album'}
                  </SaveButton>
                </ModalActions>
              </form>
            </ModalCard>
          </ModalOverlay>
        )}
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <ToastContainer position="top-right" autoClose={4000} />
      <TopBar>
        <div>
          <PageTitle>
            <FaCamera /> Gallery
          </PageTitle>
          <PageSubtitle>Upload, organize, and view photos in albums.</PageSubtitle>
        </div>
        <TopActions>
          <SearchWrapper>
            <FaSearch />
            <SearchInput
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search albums by name or date..."
              aria-label="Search albums"
            />
          </SearchWrapper>
          <NewAlbumButton type="button" onClick={openCreateAlbumModal}>
            <FaPlus /> New Album
          </NewAlbumButton>
        </TopActions>
      </TopBar>

      {albumsError && (
        <ErrorBanner>
          <span>{albumsError}</span>
          <RetryButton type="button" onClick={fetchAlbums}>
            Retry
          </RetryButton>
        </ErrorBanner>
      )}

      {loadingAlbums ? (
        <StatusText>Loading albums...</StatusText>
      ) : albums.length === 0 ? (
        <EmptyState>
          <FaCamera size={40} />
          <span>No albums yet — click + New Album to upload photos.</span>
        </EmptyState>
      ) : filteredAlbums.length === 0 ? (
        <EmptyState>
          <FaSearch size={32} />
          <span>No albums match your search.</span>
        </EmptyState>
      ) : (
        <AlbumsGrid>
          {filteredAlbums.map((album) => (
            <AlbumCard
              key={album.id}
              type="button"
              onClick={() => setSelectedAlbum(album)}
              aria-label={`Open album ${album.title || ''}`}
            >
              {album.cover_photo_url ? (
                <CoverImage
                  src={resolveAssetUrl(album.cover_photo_url)}
                  alt={album.title || 'Album cover'}
                  loading="lazy"
                />
              ) : (
                <CoverPlaceholder>
                  <FaCamera size={38} />
                  <span>No photos yet</span>
                </CoverPlaceholder>
              )}
              <AlbumCardBody>
                <AlbumCardName>{album.title || 'Untitled Album'}</AlbumCardName>
                <AlbumCardDate>{formatAlbumDate(album.album_date) || 'No date'}</AlbumCardDate>
                <AlbumCardCount>
                  <FaCamera />
                  {Number(album.photo_count || 0)} photo{Number(album.photo_count || 0) === 1 ? '' : 's'}
                </AlbumCardCount>
              </AlbumCardBody>
            </AlbumCard>
          ))}
        </AlbumsGrid>
      )}

      {albumModalOpen && (
        <ModalOverlay onClick={closeAlbumModal}>
          <ModalCard onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleSaveAlbum}>
              <ModalTitle>New Album</ModalTitle>
              <FieldLabel htmlFor="album-title">Album Name *</FieldLabel>
              <FieldInput
                id="album-title"
                type="text"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g. Pongal Celebrations"
                maxLength={150}
                autoFocus
              />
              <FieldLabel>Album Date (optional)</FieldLabel>
              <div style={{ marginBottom: 14 }}>
                <AppDatePicker value={formDate} onChange={(d) => setFormDate(d || null)} fullWidth />
              </div>
              <FieldLabel htmlFor="album-description">Description (optional)</FieldLabel>
              <FieldTextArea
                id="album-description"
                rows={3}
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Optional note about this album..."
                maxLength={255}
              />
              <FieldLabel htmlFor="new-album-photos">Photos (optional)</FieldLabel>
              <div>
                <input
                  id="new-album-photos"
                  type="file"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  multiple
                  onChange={handleNewAlbumPhotoSelection}
                  disabled={savingAlbum}
                  style={{ display: 'none' }}
                />
                <PhotoPickerButton htmlFor="new-album-photos">
                  <FaCamera /> Choose Photos
                </PhotoPickerButton>
                <PhotoPickerHint>
                  {newAlbumPhotos.length > 0
                    ? `${newAlbumPhotos.length} photo${newAlbumPhotos.length === 1 ? '' : 's'} selected`
                    : 'Up to 10 photos, 10 MB each'}
                </PhotoPickerHint>
              </div>
              {newAlbumPhotos.length > 0 && (
                <SelectedPhotosList>
                  {newAlbumPhotos.map((entry) => (
                    <SelectedPhotoRow key={entry.key}>
                      <SelectedPhotoThumb src={entry.previewUrl} alt={entry.file.name} />
                      <SelectedPhotoName>{entry.file.name}</SelectedPhotoName>
                      <SelectedPhotoSize>{formatFileSize(entry.file.size)}</SelectedPhotoSize>
                      <RemovePhotoButton
                        type="button"
                        onClick={() => removeNewAlbumPhoto(entry.key)}
                        disabled={savingAlbum}
                        aria-label={`Remove ${entry.file.name}`}
                        title={`Remove ${entry.file.name}`}
                      >
                        ×
                      </RemovePhotoButton>
                    </SelectedPhotoRow>
                  ))}
                </SelectedPhotosList>
              )}
              {albumUploadStatus && (
                <div role="status" aria-live="polite" style={{ margin: '0 0 12px', color: '#164863', fontWeight: 600 }}>
                  {albumUploadStatus}
                </div>
              )}
              <ModalActions>
                <CancelButton type="button" onClick={closeAlbumModal} disabled={savingAlbum}>
                  Cancel
                </CancelButton>
                <SaveButton type="submit" disabled={savingAlbum}>
                  {savingAlbum
                    ? newAlbumPhotos.length > 0
                      ? 'Creating & uploading...'
                      : 'Creating...'
                    : 'Create Album'}
                </SaveButton>
              </ModalActions>
            </form>
          </ModalCard>
        </ModalOverlay>
      )}
    </PageContainer>
  );
}

export default EventPhotosPage;
