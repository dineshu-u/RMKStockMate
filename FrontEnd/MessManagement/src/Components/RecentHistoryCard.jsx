import { API_BASE_URL } from '../utils/apiBase';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import axios from 'axios';
import Swal from 'sweetalert2';
import { toast } from 'react-toastify';
import { Autocomplete, TextField } from '@mui/material';
import AppDatePicker from './AppDatePicker';
import { notifyStockUpdated } from '../utils/liveStock';
import { itemFilterOptions, searchItems } from '../utils/itemSearch';
import { showUndoToast, TRASH_RESTORED_EVENT } from './UndoToast';

const API_BASE = API_BASE_URL;

export default function RecentHistoryCard({ mode, items = [], refreshKey = 0, onChanged }) {
  const isPurchase = mode === 'purchase';
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const reqIdRef = useRef(0);

  // Search + date are forwarded (debounced by the effect below) to the
  // server, which filters in SQL across the full table before LIMIT, so
  // any matching row is found — not just the latest 30. The returned rows
  // are then ranked instantly client-side (see visibleRows) with the
  // shared hierarchical + Fuse helper (WeakMap-cached index).
  const trimmedSearch = search.trim();
  const fetchRecent = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: trimmedSearch || dateFilter ? '200' : '30',
      });
      if (trimmedSearch) params.set('search', trimmedSearch);
      if (dateFilter) params.set('date', dateFilter);
      const res = await axios.get(`${API_BASE}/${mode}/recent?${params.toString()}`);
      if (reqId === reqIdRef.current) {
        const data = Array.isArray(res.data) ? res.data : [];
        if (trimmedSearch && data.length === 0) {
          // Fuse fallback: the server's exact LIKE finds nothing for a
          // typo (e.g. "chiken"). Fetch the unfiltered rows (date pick
          // still applied) and let the shared helper's Fuse ranking in
          // visibleRows find the intended rows — instead of filtering
          // whatever stale rows happened to be loaded before.
          const fallbackParams = new URLSearchParams({ limit: '200' });
          if (dateFilter) fallbackParams.set('date', dateFilter);
          const fallback = await axios.get(
            `${API_BASE}/${mode}/recent?${fallbackParams.toString()}`
          );
          if (reqId === reqIdRef.current) {
            setRows(Array.isArray(fallback.data) ? fallback.data : []);
          }
        } else {
          setRows(data);
        }
      }
    } catch (err) {
      if (reqId === reqIdRef.current) {
        console.error(`Error loading recent ${mode}:`, err);
      }
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [mode, dateFilter, trimmedSearch]);

  // Empty query: full history in its original (server) order, untouched.
  // Otherwise the shared helper ranks matches like the report dropdowns:
  // item name (exact -> prefix -> contains) -> category -> other fields
  // -> Fuse fuzzy typo fallback. No composed date/campus search text:
  // matching stays focused on the item (and its category).
  const visibleRows = useMemo(() => {
    if (!search.trim()) return rows;
    return searchItems(rows, search);
  }, [rows, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchRecent();
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchRecent, refreshKey]);

  // Undo (bottom toast) or a restore on the Recently Deleted page
  // brings the row back -- reload so it reappears in history.
  useEffect(() => {
    const onRestored = (e) => {
      if (e?.detail?.type === mode) fetchRecent();
    };
    window.addEventListener(TRASH_RESTORED_EVENT, onRestored);
    return () => window.removeEventListener(TRASH_RESTORED_EVENT, onRestored);
  }, [fetchRecent, mode]);

  const handleDelete = async (row) => {
    const result = await Swal.fire({
      title: `Delete this ${isPurchase ? 'purchase' : 'dispatch'}?`,
      html: `<strong>${row.item}</strong> — Qty: <strong>${row.quantity}</strong> (${row.date})<br/><span style="font-size:0.9rem;color:#64748b">Current stock will be automatically adjusted.</span>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Yes, Delete',
      cancelButtonText: 'Cancel',
    });
    if (!result.isConfirmed) return;

    try {
      await axios.delete(`${API_BASE}/${mode}/${row.id}`);
      // Soft delete: offer 5 seconds to Undo (restores the row and its
      // stock) before it settles into Recently Deleted for 30 days.
      showUndoToast({
        type: mode,
        id: row.id,
        label: `${row.item} (${row.quantity})`,
      });
      notifyStockUpdated();
      fetchRecent();
      if (onChanged) onChanged();
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to delete record.';
      toast.error(msg);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const payload = isPurchase
        ? {
            item: editing.item,
            category: editing.category,
            quantity: Number(editing.quantity),
            amountkg: Number(editing.amountkg || 0),
            amount: Number(editing.quantity) * Number(editing.amountkg || 0),
            date: editing.date,
          }
        : {
            item: editing.item,
            category: editing.category,
            RMK: Number(editing.RMK || 0),
            RMD: Number(editing.RMD || 0),
            RMKCET: Number(editing.RMKCET || 0),
            RMKSCHOOL: Number(editing.RMKSCHOOL || 0),
            date: editing.date,
          };
      await axios.put(`${API_BASE}/${mode}/${editing.id}`, payload);
      toast.success(`${isPurchase ? 'Purchase' : 'Dispatch'} updated and stock adjusted.`);
      notifyStockUpdated();
      setEditing(null);
      fetchRecent();
      if (onChanged) onChanged();
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to update record.';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ marginTop: 28, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 18, boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <h3 style={{ margin: 0, color: '#0f4c6c' }}>
          {isPurchase ? 'Recent Purchases' : 'Recent Dispatches'}
        </h3>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative' }}>
            <input
              type="text"
              aria-label="Search recent history"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isPurchase ? 'Search item, category, date…' : 'Search item, campus, date…'}
              style={{ padding: '7px 30px 7px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.95rem' }}
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch('')}
                style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', fontSize: '1.05rem', lineHeight: 1, cursor: 'pointer', color: '#64748b', padding: 2 }}
              >
                ×
              </button>
            )}
          </div>
          <AppDatePicker
            value={dateFilter}
            onChange={(nv) => setDateFilter(nv && nv.isValid() ? nv.format('YYYY-MM-DD') : '')}
            placeholder="Filter by date"
          />
        </div>
      </div>

      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
          <thead>
            <tr style={{ background: '#0f4c6c', color: '#fff' }}>
              <th style={{ padding: '8px 10px', textAlign: 'left' }}>Date</th>
              <th style={{ padding: '8px 10px', textAlign: 'left' }}>Item</th>
              <th style={{ padding: '8px 10px', textAlign: 'left' }}>{isPurchase ? 'Category' : 'Campus'}</th>
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>Qty</th>
              {isPurchase && <th style={{ padding: '8px 10px', textAlign: 'right' }}>Rate</th>}
              {isPurchase && <th style={{ padding: '8px 10px', textAlign: 'right' }}>Total</th>}
              <th style={{ padding: '8px 10px', textAlign: 'center' }}>Actions</th>
            </tr>
          </thead>
          <tbody style={{ opacity: loading ? 0.65 : 1, transition: 'opacity 0.15s ease' }}>
            {visibleRows.length === 0 ? (
              <tr><td colSpan={isPurchase ? 7 : 5} style={{ padding: 16, textAlign: 'center', color: '#64748b' }}>{loading ? 'Loading...' : search.trim() ? 'No matching entries found' : 'No recent records found.'}</td></tr>
            ) : (
              visibleRows.map((r) => (
                <tr key={r.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td style={{ padding: '7px 10px', whiteSpace: 'nowrap' }}>{r.date}</td>
                  <td style={{ padding: '7px 10px', fontWeight: 600 }}>{r.item}</td>
                  <td style={{ padding: '7px 10px' }}>
                    {isPurchase
                      ? r.category
                      : `RMK: ${r.RMK || 0} | RMD: ${r.RMD || 0} | CET: ${r.RMKCET || 0} | SCH: ${r.RMKSCHOOL || 0}`}
                  </td>
                  <td style={{ padding: '7px 10px', textAlign: 'right' }}>{r.quantity}</td>
                  {isPurchase && <td style={{ padding: '7px 10px', textAlign: 'right' }}>₹{Number(r.amountkg || 0).toLocaleString('en-IN')}</td>}
                  {isPurchase && <td style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 600 }}>₹{Number(r.amount || 0).toLocaleString('en-IN')}</td>}
                  <td style={{ padding: '7px 10px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                    <button
                      type="button"
                      onClick={() => setEditing({ ...r })}
                      style={{ background: '#d97706', color: '#fff', border: 'none', borderRadius: 5, padding: '4px 10px', marginRight: 6, cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(r)}
                      style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: 5, padding: '4px 10px', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1400 }}>
          <form onSubmit={handleSaveEdit} style={{ background: '#fff', padding: 24, borderRadius: 12, width: 'min(460px, 92vw)', boxShadow: '0 10px 28px rgba(0,0,0,0.22)' }}>
            <h3 style={{ margin: '0 0 14px', color: '#0f4c6c' }}>
              Edit {isPurchase ? 'Purchase' : 'Dispatch'}
            </h3>
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, fontSize: '0.88rem' }}>Item</label>
              <Autocomplete
                size="small"
                fullWidth
                options={items}
                value={items.find((i) => i.item === editing.item) || { item: editing.item, category: editing.category }}
                onChange={(_e, val) => {
                  if (val) {
                    setEditing((prev) => ({ ...prev, item: val.item, category: val.category || prev.category }));
                  }
                }}
                getOptionLabel={(opt) => (opt?.category ? `${opt.item} (${opt.category})` : opt?.item || '')}
                isOptionEqualToValue={(opt, val) => opt.item === val.item}
                filterOptions={itemFilterOptions}
                renderInput={(params) => <TextField {...params} required />}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
              <div>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, fontSize: '0.88rem' }}>Date</label>
                <AppDatePicker
                  fullWidth
                  required
                  value={editing.date}
                  onChange={(nv) => setEditing((prev) => ({ ...prev, date: nv && nv.isValid() ? nv.format('YYYY-MM-DD') : '' }))}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, fontSize: '0.88rem' }}>Quantity</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={editing.quantity ?? ''}
                  onChange={(e) => setEditing((prev) => ({ ...prev, quantity: e.target.value }))}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                />
              </div>
            </div>
            {isPurchase ? (
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, fontSize: '0.88rem' }}>Rate / Unit (₹)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={editing.amountkg ?? ''}
                  onChange={(e) => setEditing((prev) => ({ ...prev, amountkg: e.target.value }))}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                />
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
                {[
                  { key: 'RMK', label: 'RMK' },
                  { key: 'RMD', label: 'RMD' },
                  { key: 'RMKCET', label: 'RMKCET' },
                  { key: 'RMKSCHOOL', label: 'Schools' },
                ].map((c) => (
                  <div key={c.key}>
                    <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, fontSize: '0.85rem' }}>{c.label}</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={editing[c.key] ?? 0}
                      onChange={(e) => setEditing((prev) => ({ ...prev, [c.key]: e.target.value }))}
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                    />
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" onClick={() => setEditing(null)} disabled={saving} style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>
                Cancel
              </button>
              <button type="submit" disabled={saving} style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#0f4c6c', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
