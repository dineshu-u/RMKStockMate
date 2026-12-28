import { API_BASE_URL, resolveAssetUrl } from '../utils/apiBase';
import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import styled from 'styled-components';
import axios from 'axios';
import Swal from 'sweetalert2';
import dayjs from 'dayjs';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { FaArrowLeft, FaTrash, FaUndo, FaCamera } from 'react-icons/fa';
import { notifyStockUpdated } from '../utils/liveStock';
import { TRASH_RESTORED_EVENT } from './UndoToast';

// Category page (/dashboard/recently-deleted/:type): lists the
// soft-deleted items of one section with Restore / Delete Permanently
// actions and an "Empty Section" button.

const Page = styled.div`
  width: 100%;
  max-width: 1100px;
  margin: 0 auto;
  padding: 24px 20px 40px;
  box-sizing: border-box;
  font-size: 16px;
  color: #172b38;
`;

const BackButton = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 10px 18px;
  border-radius: 8px;
  border: 2px solid #164863;
  background: #ffffff;
  color: #164863;
  font-size: 16px;
  font-weight: 700;
  text-decoration: none;
  box-sizing: border-box;

  &:hover {
    background: #eef6fb;
  }
`;

const HeaderRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 14px;
  margin: 18px 0 6px;
`;

const Title = styled.h1`
  margin: 0;
  color: #164863;
  font-size: 1.7rem;
`;

const Note = styled.p`
  margin: 0 0 18px;
  color: #475569;
  font-size: 15px;
  line-height: 1.5;
`;

const EmptySectionButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 10px 18px;
  border-radius: 8px;
  border: 2px solid #dc2626;
  background: #ffffff;
  color: #b91c1c;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
  box-sizing: border-box;

  &:hover:not(:disabled) {
    background: #fef2f2;
  }

  &:disabled {
    border-color: #cbd5e1;
    color: #94a3b8;
    cursor: not-allowed;
  }
`;

const TableScroll = styled.div`
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  max-width: 100%;
  background: #ffffff;
  border: 1px solid #dbe7ee;
  border-radius: 12px;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
`;

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 15px;

  th {
    background: #164863;
    color: #ffffff;
    text-align: left;
    padding: 12px 14px;
    vertical-align: middle;
    white-space: normal;
    word-break: break-word;
    line-height: 1.45;
  }

  td {
    padding: 12px 14px;
    border-bottom: 1px solid #e2e8f0;
    vertical-align: middle;
    white-space: normal;
    word-break: break-word;
    overflow-wrap: anywhere;
    line-height: 1.45;
  }

  @media (max-width: 768px) {
    font-size: 16px;
  }
`;

// Per-column alignment shared by header + body cells so every column
// lines up straight down the rows: numbers right, dates/badges/
// actions centered, names/details left (wrapping cleanly).
const ALIGN_LEFT = { textAlign: 'left' };
const ALIGN_RIGHT = { textAlign: 'right' };
const ALIGN_CENTER = { textAlign: 'center' };
const ALIGN_CENTER_NOWRAP = { textAlign: 'center', whiteSpace: 'nowrap' };
const SUBTLE_TEXT = { color: '#64748b', whiteSpace: 'normal', wordBreak: 'break-word' };

const ActionsWrap = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
`;

const DaysLeftBadge = styled.span`
  display: inline-block;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
  color: ${(props) => props.$tone.color};
  background: ${(props) => props.$tone.background};
`;

const RestoreButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 44px;
  padding: 9px 16px;
  border: none;
  border-radius: 8px;
  background: #16a34a;
  color: #ffffff;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;

  &:hover:not(:disabled) {
    background: #15803d;
  }

  &:disabled {
    background: #94a3b8;
    cursor: not-allowed;
  }
`;

const PermanentButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 44px;
  padding: 9px 16px;
  border: none;
  border-radius: 8px;
  background: #dc2626;
  color: #ffffff;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;

  &:hover:not(:disabled) {
    background: #b91c1c;
  }

  &:disabled {
    background: #94a3b8;
    cursor: not-allowed;
  }
`;

const Thumb = styled.img`
  width: 84px;
  height: 64px;
  object-fit: cover;
  border-radius: 8px;
  border: 1px solid #dbe7ee;
  display: block;
`;

const NoThumb = styled.div`
  width: 84px;
  height: 64px;
  border-radius: 8px;
  border: 1px dashed #cbd5e1;
  background: #f8fafc;
  color: #94a3b8;
  display: flex;
  align-items: center;
  justify-content: center;
`;

const KindBadge = styled.span`
  display: inline-block;
  padding: 3px 10px;
  border-radius: 999px;
  background: #e0f2fe;
  color: #075985;
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
`;

const Message = styled.p`
  color: #475569;
  font-size: 16px;
  text-align: center;
  margin: 28px 0;
`;

const TITLES = {
  purchase: 'Purchase',
  dispatch: 'Dispatch',
  events: 'Events',
  gallery: 'Gallery',
  vendors: 'Vendors',
};

function formatWhen(value) {
  if (!value) return '—';
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('DD MMM YYYY, hh:mm A') : String(value);
}

function formatDate(value) {
  if (!value) return '—';
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('DD MMM YYYY') : String(value);
}

function formatMoney(value) {
  const amount = Number(value || 0);
  return `₹${amount.toLocaleString('en-IN')}`;
}

function daysTone(daysLeft) {
  if (daysLeft <= 2) return { color: '#991b1b', background: '#fee2e2' };
  if (daysLeft <= 7) return { color: '#92400e', background: '#fef3c7' };
  return { color: '#166534', background: '#dcfce7' };
}

// Fallback when the API row has no computed daysLeft.
function fallbackDaysLeft(row) {
  if (row.daysLeft != null && Number.isFinite(Number(row.daysLeft))) return Number(row.daysLeft);
  if (!row.deleted_at) return 30;
  const expiry = new Date(row.deleted_at).getTime() + 30 * 24 * 60 * 60 * 1000;
  return Math.min(30, Math.max(0, Math.ceil((expiry - Date.now()) / (24 * 60 * 60 * 1000))));
}

function trashUrl(type, id, kind, action) {
  const kindQuery = type === 'gallery' && kind ? `?kind=${encodeURIComponent(kind)}` : '';
  return `${API_BASE_URL}/recently-deleted/${type}/${id}/${action}${kindQuery}`;
}

function confirmDialog({ title, text, confirmText }) {
  return Swal.fire({
    title,
    text,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: 'Cancel',
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#64748b',
    reverseButtons: true,
  });
}

function RecentlyDeletedDetail() {
  const { type } = useParams();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [emptying, setEmptying] = useState(false);

  const title = TITLES[type] || 'Recently Deleted';
  const isValidType = Boolean(TITLES[type]);

  const fetchItems = useCallback(async () => {
    if (!isValidType) return;
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE_URL}/recently-deleted/${type}`);
      const rows = Array.isArray(res.data) ? res.data : res.data?.items || res.data?.rows || [];
      setItems(Array.isArray(rows) ? rows : []);
      setLoadError('');
    } catch (error) {
      console.error(`Error fetching deleted ${type} items:`, error);
      setLoadError('Could not load deleted items. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [type, isValidType]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const handleRestore = async (row) => {
    const key = `${type}:${row.kind || ''}:${row.id}`;
    setBusyKey(key);
    try {
      await axios.post(trashUrl(type, row.id, row.kind, 'restore'));
      toast.success('Restored', {
        position: 'top-right',
        autoClose: 2000,
        pauseOnHover: false,
        hideProgressBar: false,
      });
      if (type === 'purchase' || type === 'dispatch') notifyStockUpdated();
      window.dispatchEvent(new CustomEvent(TRASH_RESTORED_EVENT, { detail: { type, id: row.id, kind: row.kind } }));
      fetchItems();
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Sorry, this item could not be restored.');
    } finally {
      setBusyKey('');
    }
  };

  const handlePermanentDelete = async (row) => {
    const label =
      type === 'gallery'
        ? row.title || row.name || 'this item'
        : type === 'events'
          ? row.event_name || 'this event'
          : type === 'vendors'
            ? row.name || 'this vendor'
            : row.item || 'this item';
    const result = await confirmDialog({
      title: 'Delete Permanently?',
      text: `Delete "${label}" permanently? This cannot be undone.`,
      confirmText: 'Delete Permanently',
    });
    if (!result.isConfirmed) return;
    const key = `${type}:${row.kind || ''}:${row.id}`;
    setBusyKey(key);
    try {
      await axios.delete(trashUrl(type, row.id, row.kind, 'permanent'));
      toast.success('Deleted permanently.');
      fetchItems();
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Sorry, this item could not be deleted permanently.');
    } finally {
      setBusyKey('');
    }
  };

  const handleEmptySection = async () => {
    const result = await confirmDialog({
      title: `Empty ${title}?`,
      text: `Permanently delete all ${items.length} deleted ${title.toLowerCase()} item${items.length === 1 ? '' : 's'}? This cannot be undone.`,
      confirmText: 'Empty Section',
    });
    if (!result.isConfirmed) return;
    setEmptying(true);
    try {
      await axios.delete(`${API_BASE_URL}/recently-deleted/${type}/empty`);
      toast.success('Section emptied.');
      if (type === 'purchase' || type === 'dispatch') notifyStockUpdated();
      fetchItems();
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Sorry, the section could not be emptied.');
    } finally {
      setEmptying(false);
    }
  };

  const renderDaysLeft = (row) => {
    const days = fallbackDaysLeft(row);
    return (
      <DaysLeftBadge $tone={daysTone(days)}>
        {days} day{days === 1 ? '' : 's'} left
      </DaysLeftBadge>
    );
  };

  const renderActions = (row) => {
    const key = `${type}:${row.kind || ''}:${row.id}`;
    const busy = busyKey === key;
    return (
      <ActionsWrap>
        <RestoreButton type="button" onClick={() => handleRestore(row)} disabled={busy || emptying}>
          <FaUndo aria-hidden="true" /> {busy ? 'Working…' : 'Restore'}
        </RestoreButton>
        <PermanentButton type="button" onClick={() => handlePermanentDelete(row)} disabled={busy || emptying}>
          <FaTrash aria-hidden="true" /> Delete Permanently
        </PermanentButton>
      </ActionsWrap>
    );
  };

  const renderRowCells = (row) => {
    if (type === 'purchase') {
      return (
        <>
          <td style={ALIGN_LEFT}><strong>{row.item}</strong></td>
          <td style={ALIGN_LEFT}>{row.category || '—'}</td>
          <td style={ALIGN_RIGHT}>{row.quantity}</td>
          <td style={ALIGN_RIGHT}>{formatMoney(row.amountkg)}</td>
          <td style={ALIGN_RIGHT}>{formatMoney(row.amount)}</td>
          <td style={ALIGN_CENTER_NOWRAP}>{formatDate(row.date)}</td>
        </>
      );
    }
    if (type === 'dispatch') {
      return (
        <>
          <td style={ALIGN_LEFT}><strong>{row.item}</strong></td>
          <td style={ALIGN_LEFT}>{`RMK: ${row.RMK || 0} | RMD: ${row.RMD || 0} | CET: ${row.RMKCET || 0} | SCH: ${row.RMKSCHOOL || 0}`}</td>
          <td style={ALIGN_RIGHT}><strong>{row.quantity}</strong></td>
          <td style={ALIGN_CENTER_NOWRAP}>{formatDate(row.date)}</td>
        </>
      );
    }
    if (type === 'events') {
      return (
        <>
          <td style={ALIGN_LEFT}><strong>{row.event_name}</strong></td>
          <td style={ALIGN_LEFT}>{row.institution || '—'}</td>
          <td style={ALIGN_CENTER_NOWRAP}>{formatDate(row.event_date)}</td>
          <td style={ALIGN_RIGHT}>{row.no_of_people || '—'}</td>
        </>
      );
    }
    if (type === 'vendors') {
      const contact =
        row.phone || row.contact || row.contact_no || row.mobile || row.email || null;
      return (
        <>
          <td style={ALIGN_LEFT}>
            <strong>{row.name || '—'}</strong>
            {row.license_no ? <div style={SUBTLE_TEXT}>License: {row.license_no}</div> : null}
            {row.address ? <div style={SUBTLE_TEXT}>{row.address}</div> : null}
          </td>
          <td style={ALIGN_LEFT}>{contact || '—'}</td>
          <td style={ALIGN_CENTER_NOWRAP}>
            {formatDate(row.expiryDate || row.validity)}
            {row.validity && row.expiryDate && row.validity !== row.expiryDate ? (
              <div style={SUBTLE_TEXT}>{row.validity}</div>
            ) : null}
          </td>
        </>
      );
    }
    // gallery
    const src =
      row.kind === 'album'
        ? resolveAssetUrl(row.cover_photo_url || row.cover_photo_absolute_url || '')
        : resolveAssetUrl(row.absoluteUrl || row.url || '');
    return (
      <>
        <td style={ALIGN_CENTER}>{src ? <Thumb src={src} alt={row.name || row.title || 'Deleted gallery item'} loading="lazy" /> : <NoThumb><FaCamera aria-hidden="true" /></NoThumb>}</td>
        <td style={ALIGN_LEFT}>
          <strong>{row.name || row.title || row.original_name || 'Untitled'}</strong>
          {row.caption && row.caption !== row.name ? <div style={SUBTLE_TEXT}>{row.caption}</div> : null}
          {row.kind === 'album' ? (
            <div style={SUBTLE_TEXT}>{Number(row.photo_count || 0)} photo{Number(row.photo_count || 0) === 1 ? '' : 's'}{row.album_date ? ` · ${formatDate(row.album_date)}` : ''}</div>
          ) : null}
        </td>
        <td style={ALIGN_CENTER}><KindBadge>{row.kind === 'album' ? 'Album' : 'Photo'}</KindBadge></td>
      </>
    );
  };

  const headers = {
    purchase: [
      { label: 'Item', align: ALIGN_LEFT },
      { label: 'Category', align: ALIGN_LEFT },
      { label: 'Qty', align: ALIGN_RIGHT },
      { label: 'Rate', align: ALIGN_RIGHT },
      { label: 'Amount', align: ALIGN_RIGHT },
      { label: 'Date', align: ALIGN_CENTER },
    ],
    dispatch: [
      { label: 'Item', align: ALIGN_LEFT },
      { label: 'Campus Qty', align: ALIGN_LEFT },
      { label: 'Total Qty', align: ALIGN_RIGHT },
      { label: 'Date', align: ALIGN_CENTER },
    ],
    events: [
      { label: 'Event Name', align: ALIGN_LEFT },
      { label: 'Institution', align: ALIGN_LEFT },
      { label: 'Event Date', align: ALIGN_CENTER },
      { label: 'People', align: ALIGN_RIGHT },
    ],
    gallery: [
      { label: 'Preview', align: ALIGN_CENTER },
      { label: 'Name', align: ALIGN_LEFT },
      { label: 'Type', align: ALIGN_CENTER },
    ],
    vendors: [
      { label: 'Vendor Name', align: ALIGN_LEFT },
      { label: 'Contact / Phone', align: ALIGN_LEFT },
      { label: 'Expiry Date', align: ALIGN_CENTER },
    ],
  }[type] || [];

  return (
    <Page>
      <ToastContainer position="top-right" autoClose={3000} />
      <BackButton to="/dashboard/recently-deleted">
        <FaArrowLeft aria-hidden="true" /> Back to Recently Deleted
      </BackButton>

      <HeaderRow>
        <Title>{title} — Recently Deleted</Title>
        <EmptySectionButton
          type="button"
          onClick={handleEmptySection}
          disabled={loading || emptying || items.length === 0}
        >
          <FaTrash aria-hidden="true" /> {emptying ? 'Emptying…' : 'Empty Section'}
        </EmptySectionButton>
      </HeaderRow>
      <Note>Items are automatically deleted permanently after 30 days</Note>

      {!isValidType ? (
        <Message>Unknown section. Please go back and choose Purchase, Dispatch, Events, Gallery or Vendors.</Message>
      ) : loading ? (
        <Message>Loading…</Message>
      ) : loadError ? (
        <Message>
          {loadError}{' '}
          <button
            type="button"
            onClick={fetchItems}
            style={{ color: '#164863', fontWeight: 700, background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, textDecoration: 'underline' }}
          >
            Retry
          </button>
        </Message>
      ) : items.length === 0 ? (
        <Message>Nothing here yet — deleted {title.toLowerCase()} items will appear here for 30 days.</Message>
      ) : (
        <TableScroll>
          <Table>
            <thead>
              <tr>
                {headers.map((header) => (
                  <th key={header.label} style={header.align}>{header.label}</th>
                ))}
                <th style={ALIGN_CENTER}>Deleted On</th>
                <th style={ALIGN_CENTER}>Time Left</th>
                <th style={ALIGN_CENTER}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={`${row.kind || type}-${row.id}`}>
                  {renderRowCells(row)}
                  <td style={ALIGN_CENTER_NOWRAP}>{formatWhen(row.deleted_at)}</td>
                  <td style={ALIGN_CENTER}>{renderDaysLeft(row)}</td>
                  <td style={ALIGN_CENTER}>{renderActions(row)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </Page>
  );
}

export default RecentlyDeletedDetail;
