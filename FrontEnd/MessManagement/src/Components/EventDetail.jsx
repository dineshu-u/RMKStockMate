import { API_BASE_URL } from '../utils/apiBase';
import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import axios from 'axios';
import styled from 'styled-components';
import {
  FaCalendarAlt,
  FaSchool,
  FaPrint,
  FaUsers,
  FaUtensils,
  FaRegCalendarAlt,
} from 'react-icons/fa';
import dayjs from 'dayjs';
import {
  EVENT_MENU_SECTIONS,
  groupMealItemsBySection,
  sortMealsByTypeOrder,
} from '../utils/eventMenuSections';
import Logo from '../assets/Logo.png';
import { showUndoToast } from './UndoToast';
import { useReactToPrint } from 'react-to-print';

// --- Page & Card Layout ---

const PageWrapper = styled.div`
  width: 100%;
  max-width: 1100px;
  margin: 0 auto;
  padding: 10px 20px 40px;
  display: flex;
  flex-direction: column;

  /* In print the card fills the A4 portrait printable width exactly
     (the react-to-print clone is laid out at screen width otherwise),
     with nothing clipped by scrollport/overflow. */
  @media print {
    width: 100% !important;
    max-width: none !important;
    overflow: visible !important;
    height: auto !important;
    margin: 0;
    padding: 0;
  }
`;

const PrintButton = styled.button`
  align-self: flex-start;
  margin-bottom: 16px;
  padding: 9px 22px;
  font-size: 0.95rem;
  font-weight: 600;
  color: #ffffff;
  background-color: #0f3756;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  box-shadow: 0 2px 4px rgba(15, 55, 86, 0.2);
  transition: background-color 0.2s ease, transform 0.1s ease;

  &:hover {
    background-color: #09253b;
  }

  &:active {
    transform: translateY(1px);
  }
`;

const EventCard = styled.div`
  background: #ffffff;
  border-radius: 12px;
  box-shadow: 0 4px 20px rgba(15, 55, 86, 0.08);
  border: 1px solid #e1e8ed;
  padding: 32px 36px 36px;
  display: flex;
  flex-direction: column;
  gap: 22px;

  @media (max-width: 768px) {
    padding: 20px 18px;
  }

  /* View Event Menu prints on its own named A4 portrait page (see
     EventMenuPrintPageStyle below) — never the Dashboard's landscape
     @page, and never via Ctrl+P either. In print the card is a plain
     block filling the printable width: Chromium ignores break-inside
     avoidance on flex/grid children, so pagination happens between
     block-level meal cards instead (flex/grid survive only inside
     each meal card). Desktop format/colours are kept, tightened to
     print sizes so each meal fits comfortably on the portrait page. */
  @media print {
    page: event-menu;
    display: block !important;
    width: 100% !important;
    max-width: none !important;
    overflow: visible !important;
    height: auto !important;
    box-sizing: border-box;
    box-shadow: none;
    padding: 6px 10px !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;

    &.print-small-event {
      display: flex !important;
      flex-direction: column !important;
      min-height: 268mm !important;
    }
  }
`;

// Named A4 portrait page for the View Event Menu print only. A named
// page wins over Dashboard.css's global landscape @page (which leaks
// into the react-to-print iframe via copied styles), so this print
// stays portrait no matter how it is triggered. Rendered as a plain
// <style> so the @page rule reaches the page verbatim (CSS-in-JS
// preprocessors can drop @page) and react-to-print copies it along.
const EventMenuPrintPageStyle = () => (
  <style>{'@page event-menu { size: A4 portrait; margin: 8mm; }'}</style>
);

// --- Card Header / Title ---

const TitleSection = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;

  @media print {
    margin-bottom: 6px;
    break-after: avoid !important;
    page-break-after: avoid !important;
  }
`;

const EventTitle = styled.h1`
  font-size: 1.75rem;
  font-weight: 800;
  color: #103b5c;
  text-align: center;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin: 0;

  .title-icon {
    font-size: 1.9rem;
    color: #103b5c;
  }

  @media (max-width: 768px) {
    font-size: 1.35rem;
    .title-icon {
      font-size: 1.45rem;
    }
  }

  /* Print-tightened title (same on-screen look, smaller on paper so
     meals fit the portrait page without shrinking body text). */
  @media print {
    font-size: 20px;
    .title-icon {
      font-size: 22px;
    }
  }
`;

const TitleDivider = styled.hr`
  width: 100%;
  border: none;
  border-top: 1px solid #eef2f5;
  margin: 20px 0 0 0;

  @media print {
    margin-top: 6px;
  }
`;

// --- Event Information (Left info + Right date panel) ---

const EventInfoRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;

  @media (max-width: 768px) {
    flex-direction: column;
    align-items: stretch;
  }

  /* Keep the exact on-screen row (info left, date panel right) instead
     of the stacked small-screen layout the portrait width triggers. */
  @media print {
    flex-direction: row;
    align-items: center;
    margin-bottom: 6px;
    break-after: avoid !important;
    page-break-after: avoid !important;
  }
`;

const EventInfoLeft = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  flex: 1;
`;

const InfoItem = styled.div`
  display: flex;
  align-items: center;
  gap: 14px;
  font-size: 1.28rem;
  font-weight: 700;
  color: #103b5c;

  .info-icon {
    font-size: 1.45rem;
    color: #103b5c;
    flex-shrink: 0;
  }

  @media (max-width: 768px) {
    font-size: 1.1rem;
    .info-icon {
      font-size: 1.25rem;
    }
  }

  @media print {
    font-size: 12px;
    .info-icon {
      font-size: 14px;
    }
  }
`;

const VerticalDivider = styled.div`
  width: 1px;
  align-self: stretch;
  background-color: #eef2f5;

  @media (max-width: 768px) {
    display: none;
  }

  @media print {
    display: block;
  }
`;

const DatePanel = styled.div`
  background: #eaf3fb;
  border-radius: 12px;
  padding: 16px 28px;
  display: flex;
  align-items: center;
  gap: 18px;
  min-width: 250px;
  justify-content: flex-start;

  .date-calendar-icon {
    font-size: 2.1rem;
    color: #103b5c;
    flex-shrink: 0;
  }

  @media (max-width: 768px) {
    justify-content: center;
    padding: 14px 20px;
  }

  @media print {
    justify-content: flex-start;
    padding: 6px 10px;
  }
`;

const DateTextGroup = styled.div`
  display: flex;
  flex-direction: column;
  line-height: 1.25;
`;

const DateMainText = styled.span`
  font-size: 1.35rem;
  font-weight: 800;
  color: #103b5c;
  letter-spacing: 0.02em;
  text-transform: uppercase;

  @media print {
    font-size: 16px;
  }
`;

const DateSubText = styled.span`
  font-size: 1.1rem;
  font-weight: 600;
  color: #103b5c;
  margin-top: 2px;

  @media print {
    font-size: 12px;
  }
`;

// --- Meals & Menu Sections ---

const MealsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin-top: 4px;

  /* Chromium ignores break avoidance inside flex/grid parents, so in
     print the meal list is plain block flow: each MealCard paginates
     as a block (flex/grid remain only inside each meal card). */
  @media print {
    display: block !important;

    ${EventCard}.print-small-event & {
      flex: 1 1 auto !important;
      display: flex !important;
      flex-direction: column !important;
      justify-content: space-between !important;
      gap: 14px !important;
    }
  }
`;

const MealCard = styled.div`
  background: #ffffff;
  border: 1px solid #dbe6ef;
  border-radius: 10px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(15, 55, 86, 0.04);

  /* Each individual meal block stays together on one page;
     density classes auto-scale print sizes based on item count.
     The outer event/date wrappers carry no break avoidance, so
     the header, date, and first meal still start on page 1. */
  @media print {
    break-inside: avoid !important;
    page-break-inside: avoid !important;
    width: 100% !important;
    margin-bottom: 10px;

    &:last-child {
      margin-bottom: 0;
    }

    &.density-spacious {
      margin-bottom: 14px;
    }
    &.density-medium {
      margin-bottom: 10px;
    }
    &.density-compact {
      margin-bottom: 8px;
    }

    /* Large events: put each meal type on its own page, keeping
       the first meal directly under the Event Header + Date on Page 1. */
    ${EventCard}.print-large-event &:not(:first-child) {
      break-before: page !important;
      page-break-before: always !important;
    }

    /* Small events: allow meal cards to stretch gently to fill the page. */
    ${EventCard}.print-small-event & {
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
      margin-bottom: 0;
    }
  }
`;

const MealHeader = styled.div`
  background: #eaf3fb;
  padding: 12px 20px;
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 1.22rem;
  font-weight: 700;
  color: #103b5c;

  .meal-header-icon {
    font-size: 1.25rem;
    color: #103b5c;
  }

  /* The meal heading (e.g. "Lunch") is never stranded at a page bottom:
     it always stays on the same page as the content that follows it. */
  @media print {
    font-size: 14px;
    padding: 6px 10px;
    break-after: avoid !important;
    page-break-after: avoid !important;

    ${MealCard}.density-spacious & {
      font-size: 19px;
      padding: 10px 16px;
    }
    ${EventCard}.print-small-event & {
      font-size: 21px;
      padding: 12px 18px;
    }
    ${MealCard}.density-medium & {
      font-size: 16px;
      padding: 8px 12px;
    }
    ${MealCard}.density-compact & {
      font-size: 14px;
      padding: 6px 10px;
    }
  }
`;

const ItemTable = styled.div`
  display: flex;
  flex-direction: column;
`;

const ItemRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 20px;
  border-bottom: 1px solid #edf2f7;

  &:last-child {
    border-bottom: none;
  }
`;

const ItemName = styled.span`
  font-size: 1.05rem;
  font-weight: 500;
  color: #1f2937;
  display: flex;
  align-items: center;
  gap: 8px;
`;

const ItemQuantity = styled.span`
  font-size: 1.05rem;
  font-weight: 600;
  color: #103b5c;
  text-align: right;
  min-width: 60px;
`;

const EmptyItemsNotice = styled.div`
  padding: 16px 20px;
  color: #6b7280;
  font-size: 0.95rem;
  font-style: italic;
`;

// Event Menu sections inside one meal, in the canonical order:
// Sweets (top, centered) -> Non-Veg | Veg (middle row) ->
// Common Items (centered) -> Desserts (bottom, centered).
const MenuRows = styled.div`
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 16px 20px 20px;

  /* Block flow in print (see MealsList) with tightened padding/gaps;
     the grid middle row inside stays side-by-side. */
  @media print {
    display: block !important;
    padding: 6px 10px;

    ${MealCard}.density-spacious & {
      padding: 12px 16px;
    }
    ${MealCard}.density-medium & {
      padding: 9px 12px;
    }
    ${MealCard}.density-compact & {
      padding: 6px 8px;
    }
  }
`;

const MenuSection = styled.div`
  border: 1px solid #dbe6ef;
  border-radius: 10px;
  overflow: hidden;
  background: #ffffff;

  @media print {
    break-inside: avoid !important;
    page-break-inside: avoid !important;
    margin-bottom: 6px;

    ${MealCard}.density-spacious & {
      margin-bottom: 12px;
    }
    ${MealCard}.density-medium & {
      margin-bottom: 9px;
    }
    ${MealCard}.density-compact & {
      margin-bottom: 6px;
    }

    &:last-child {
      margin-bottom: 0;
    }
  }
`;

const MenuSectionHeader = styled.div`
  background: ${(p) => p.$color || '#0f4c6c'};
  color: #ffffff;
  padding: 8px 14px;
  font-weight: 700;
  font-size: 1rem;
  text-align: center;

  @media print {
    font-size: 12px;
    padding: 6px 10px;
    break-after: avoid !important;
    page-break-after: avoid !important;

    ${MealCard}.density-spacious & {
      font-size: 15.5px;
      padding: 9px 14px;
    }
    ${EventCard}.print-small-event & {
      font-size: 17px;
      padding: 10px 16px;
    }
    ${MealCard}.density-medium & {
      font-size: 13.5px;
      padding: 7px 12px;
    }
    ${MealCard}.density-compact & {
      font-size: 12px;
      padding: 5px 8px;
    }
  }
`;

const MenuSectionBody = styled.div`
  background: ${(p) => p.$bg || '#ffffff'};
  padding: 8px 16px 12px;

  @media print {
    padding: 6px 10px;

    ${MealCard}.density-spacious & {
      padding: 12px 16px;
    }
    ${MealCard}.density-medium & {
      padding: 9px 12px;
    }
    ${MealCard}.density-compact & {
      padding: 6px 8px;
    }
  }
`;

const MenuMiddleRow = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
  align-items: start;

  @media (max-width: 860px) {
    grid-template-columns: 1fr;
  }

  /* Exact on-screen side-by-side columns in print, not the stacked
     small-screen layout the portrait width would otherwise trigger. */
  @media print {
    grid-template-columns: ${(p) => (p.$single ? '1fr' : '1fr 1fr')};
    gap: 8px;
    margin-bottom: 6px;
    break-inside: avoid !important;
    page-break-inside: avoid !important;

    ${MealCard}.density-spacious & {
      gap: 12px;
      margin-bottom: 12px;
    }
    ${MealCard}.density-medium & {
      gap: 9px;
      margin-bottom: 9px;
    }
    ${MealCard}.density-compact & {
      gap: 6px;
      margin-bottom: 6px;
    }
  }
`;

const MenuItemRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 7px 0;
  border-bottom: 1px solid #e2e8f0;
  font-size: 0.98rem;
  color: #1f2937;

  &:last-child {
    border-bottom: none;
  }

  @media print {
    font-size: 11px;
    line-height: 1.2;
    padding: 2px 0;
    break-inside: avoid !important;
    page-break-inside: avoid !important;

    ${MealCard}.density-spacious & {
      font-size: 14px;
      line-height: 1.4;
      padding: 5px 0;
    }
    ${EventCard}.print-small-event & {
      font-size: 15px;
      line-height: 1.45;
      padding: 6px 0;
    }
    ${MealCard}.density-medium & {
      font-size: 12.5px;
      line-height: 1.3;
      padding: 3.5px 0;
    }
    ${MealCard}.density-compact & {
      font-size: 11px;
      line-height: 1.2;
      padding: 2px 0;
    }
  }

  strong {
    color: #103b5c;
    font-weight: 600;
    text-align: right;
    white-space: nowrap;
  }
`;

// Centered sections (Sweets / Common Items / Desserts) sit in the middle
// of the card at a balanced width instead of stretching edge to edge.
const centeredSectionStyle = { margin: '0 auto', width: '100%', maxWidth: 640 };

// --- Print Header & Styling ---

const PrintHeader = styled.div`
  display: none;
  margin-bottom: 20px;
  padding-bottom: 15px;
  border-bottom: 2px solid #103b5c;

  .logo-title-row {
    display: flex;
    align-items: center;
    gap: 20px;
  }

  img {
    width: 90px;
    height: auto;
  }

  h1 {
    font-size: 22px;
    font-weight: 700;
    color: #103b5c;
    margin: 0;
  }

  /* Tightened in print so the title/date/first meal share page 1. */
  @media print {
    display: block;
    margin-bottom: 6px;
    padding-bottom: 6px;
  }
`;

// --- Reliable Date / Weekday Helper ---
// Formats '2026-11-30' or ISO timestamp without timezone drift
export const parseEventDateInfo = (rawDate, fallbackDay) => {
  if (!rawDate) {
    return {
      formattedDate: '',
      weekday: fallbackDay || '',
    };
  }

  let d;
  if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawDate)) {
    const [year, month, day] = rawDate.slice(0, 10).split('-').map(Number);
    d = dayjs(new Date(year, month - 1, day));
  } else {
    d = dayjs(rawDate);
  }

  if (!d.isValid()) {
    return {
      formattedDate: String(rawDate),
      weekday: fallbackDay || '',
    };
  }

  return {
    formattedDate: d.format('DD MMM YYYY').toUpperCase(),
    weekday: d.format('dddd'),
  };
};

const EventDetail = () => {
  const [event, setEvent] = useState(null);
  const { eventId } = useParams();
  const navigate = useNavigate();
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingEvent, setDeletingEvent] = useState(false);
  const componentRef = useRef();

  const handlePrint = useReactToPrint({
    content: () => componentRef.current,
    // View Event Menu always prints A4 portrait with 10mm margins
    // (the named `event-menu` page above enforces the same in the
    // copied-styles iframe and for Ctrl+P).
    pageStyle: `
      @page { size: A4 portrait; margin: 8mm; }
      @media print {
        body {
          -webkit-print-color-adjust: exact;
          color-adjust: exact;
        }
      }
    `,
  });

  useEffect(() => {
    if (eventId) {
      axios
        .get(`${API_BASE_URL}/event/eventdetail`, {
          params: { eventId },
        })
        .then((response) => {
          setEvent(response.data);
        })
        .catch((error) => {
          console.error('There was an error fetching the event data!', error);
        });
    }
  }, [eventId]);

  if (!event) {
    return (
      <PageWrapper>
        <p style={{ color: '#103b5c', fontWeight: 600 }}>Loading event details...</p>
      </PageWrapper>
    );
  }

  const menuData = Array.isArray(event.meal_details) ? event.meal_details : [];
  // Standard meal types in their usual order; custom types after them.
  const nonEmptyMeals = sortMealsByTypeOrder(
    menuData.filter((meal) => Array.isArray(meal?.items) && meal.items.length > 0)
  );
  const totalEventItems = nonEmptyMeals.reduce(
    (sum, meal) => sum + (Array.isArray(meal?.items) ? meal.items.length : 0),
    0
  );
  const isSmallEvent = nonEmptyMeals.length <= 2 && totalEventItems <= 14;
  const eventPrintClass = isSmallEvent ? 'print-small-event' : 'print-large-event';
  const { formattedDate, weekday } = parseEventDateInfo(event.event_date, event.day);

  const attachmentFileName = `RMKStockMate_event_${String(event?.event_name || 'event').replace(/[^a-z0-9]+/gi, '_')}_${String(event?.event_date || '').slice(0, 10)}.pdf`;

  const openEmailModal = () => {
    setEmailSubject(`RMKStockMate - Event Menu: ${event.event_name} (${String(event.event_date || '').slice(0, 10)})`);
    setEmailMessage(`Please find attached the event menu for ${event.event_name} on ${String(event.event_date || '').slice(0, 10)}.`);
    setEmailModalOpen(true);
  };

  const closeEmailModal = () => {
    setEmailModalOpen(false);
    setRecipientEmail('');
  };

  const handleSendEventMail = async (e) => {
    e.preventDefault();
    const email = recipientEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error('Please enter a valid email address, like name@example.com.');
      return;
    }
    setSendingEmail(true);
    try {
      await axios.post(`${API_BASE_URL}/event/send-report`, {
        eventId,
        recipientEmail: email,
        subject: emailSubject.trim(),
        message: emailMessage.trim(),
      });
      toast.success(`The report email was sent to ${email}.`);
      closeEmailModal();
    } catch {
      toast.error('Sorry, the email could not be sent. Please check the email address and try again.');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleDeleteEvent = async () => {
    setDeletingEvent(true);
    try {
      await axios.delete(`${API_BASE_URL}/event/${eventId}`);
      // Soft delete: Undo (10s Toastify toast) or Recently Deleted
      // restores it for 30 days. Toastify renders into this page's
      // ToastContainer, which unmounts on navigation -- so the same
      // undo detail also travels in router state and EventList
      // re-shows it in its own container after the navigation.
      const undoDetail = { type: 'events', id: eventId, label: event.event_name };
      showUndoToast(undoDetail);
      setDeleteModalOpen(false);
      navigate('/dashboard/eventlist', { state: { undoToast: undoDetail } });
    } catch {
      toast.error('Failed to delete event. Please try again.');
    } finally {
      setDeletingEvent(false);
    }
  };

  return (
    <PageWrapper>
      <EventMenuPrintPageStyle />
      <ToastContainer position="top-right" autoClose={3000} />
      <div className="no-print" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
        <PrintButton onClick={handlePrint} style={{ position: 'static', margin: 0, backgroundColor: '#0f4c6c' }}>
          <FaPrint /> Print
        </PrintButton>
        <button
          type="button"
          onClick={() => navigate(`/dashboard/event/edit/${eventId}`, { state: { eventData: event } })}
          style={{
            backgroundColor: '#d97706',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            padding: '10px 18px',
            fontWeight: 600,
            cursor: 'pointer',
            fontSize: '0.95rem',
          }}
        >
          Edit Event
        </button>
        <button
          type="button"
          onClick={openEmailModal}
          style={{
            backgroundColor: '#1d4ed8',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            padding: '10px 18px',
            fontWeight: 600,
            cursor: 'pointer',
            fontSize: '0.95rem',
          }}
        >
          Send Mail
        </button>
      </div>

      {emailModalOpen && (
        <div className="no-print" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1400 }}>
          <form onSubmit={handleSendEventMail} style={{ background: '#fff', padding: 24, borderRadius: 12, width: 'min(500px, 92vw)', overflow: 'hidden', boxShadow: '0 10px 28px rgba(0,0,0,0.22)' }}>
            <h3 style={{ margin: '0 0 14px', color: '#164863' }}>Send Event Menu Report</h3>
            <>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, color: '#164863', fontSize: '0.9rem' }}>
                    To (Recipient Email) *
                  </label>
                  <input
                    type="email"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    placeholder="name@example.com"
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                    autoFocus
                  />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, color: '#164863', fontSize: '0.9rem' }}>
                    Subject
                  </label>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                  />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, color: '#164863', fontSize: '0.9rem' }}>
                    Message (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={emailMessage}
                    onChange={(e) => setEmailMessage(e.target.value)}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box', resize: 'vertical' }}
                  />
                </div>
                <div style={{ fontSize: '0.82rem', color: '#475569', background: '#f1f5f9', padding: '8px 10px', borderRadius: 6, marginBottom: 14 }}>
                  Attachment: <strong>{attachmentFileName}</strong>
                </div>
              </>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={closeEmailModal}
                disabled={sendingEmail}
                style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingEmail}
                style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#1d4ed8', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
              >
                {sendingEmail ? 'Sending...' : 'Send Email'}
              </button>
            </div>
          </form>
        </div>
      )}

      <EventCard ref={componentRef} className={eventPrintClass}>
        <PrintHeader>
          <div className="logo-title-row">
            <img src={Logo} alt="RMK Logo" />
            <div>
              <h1>R.M.K. GROUP OF INSTITUTIONS</h1>
              <p style={{ margin: '4px 0 0 0', color: '#4b5563', fontSize: '13px' }}>
                FOOD MANAGEMENT SYSTEM
              </p>
            </div>
          </div>
        </PrintHeader>

        {/* 1. Event title & calendar icon centered */}
        <TitleSection>
          <EventTitle>
            <FaCalendarAlt className="title-icon" />
            <span>{event.event_name}</span>
          </EventTitle>
          <TitleDivider />
        </TitleSection>

        {/* 2. Event info (Left: Institution, People count | Right: Light-blue Date Panel) */}
        <EventInfoRow>
          <EventInfoLeft>
            <InfoItem>
              <FaSchool className="info-icon" />
              <span>{event.institution || 'RMK'}</span>
            </InfoItem>
            <InfoItem>
              <FaUsers className="info-icon" />
              <span>
                {event.no_of_people ? `${event.no_of_people} people` : '—'}
              </span>
            </InfoItem>
          </EventInfoLeft>

          <VerticalDivider />

          <DatePanel>
            <FaRegCalendarAlt className="date-calendar-icon" />
            <DateTextGroup>
              <DateMainText>{formattedDate}</DateMainText>
              <DateSubText>{weekday}</DateSubText>
            </DateTextGroup>
          </DatePanel>
        </EventInfoRow>

        {/* 3. Meal and menu section */}
        <MealsList>
          {nonEmptyMeals.map((meal, index) => {
            const items = meal.items;
            const groups = groupMealItemsBySection(items);
            const sectionByKey = Object.fromEntries(EVENT_MENU_SECTIONS.map((s) => [s.key, s]));
            const has = (key) => groups[key].length > 0;
            const visibleItemCount = EVENT_MENU_SECTIONS.reduce(
              (sum, s) => sum + (groups[s.key]?.length || 0),
              0
            );
            const densityClass =
              visibleItemCount <= 8
                ? 'density-spacious'
                : visibleItemCount <= 15
                  ? 'density-medium'
                  : 'density-compact';
            const onlyOneMiddle = has('non_veg') !== has('veg');
            const renderSection = (section, style) => (
              <MenuSection key={section.key} style={{ borderColor: `${section.color}33`, ...style }}>
                <MenuSectionHeader $color={section.color}>{section.label}</MenuSectionHeader>
                <MenuSectionBody $bg={section.bg}>
                  {groups[section.key].map((item, itemIdx) => (
                    <MenuItemRow key={itemIdx}>
                      <span>{item.name}</span>
                      <strong>{item.quantity}</strong>
                    </MenuItemRow>
                  ))}
                </MenuSectionBody>
              </MenuSection>
            );

            return (
              <MealCard key={index} className={densityClass}>
                <MealHeader>
                  <FaUtensils className="meal-header-icon" />
                  <span>{meal.mealType || 'Meal'}</span>
                  {meal.meal_time && (
                    <span
                      style={{
                        marginLeft: 10,
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        background: 'rgba(255,255,255,0.2)',
                        padding: '2px 9px',
                        borderRadius: 999,
                      }}
                    >
                      {(() => {
                        const raw = String(meal.meal_time || '').trim();
                        const m = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
                        if (!m) return raw;
                        const h = Number(m[1]);
                        const suffix = h >= 12 ? 'PM' : 'AM';
                        const h12 = h % 12 === 0 ? 12 : h % 12;
                        return `${h12}:${m[2]} ${suffix}`;
                      })()}
                    </span>
                  )}
                </MealHeader>
                <MenuRows>
                  {has('sweets') && renderSection(sectionByKey.sweets, centeredSectionStyle)}
                  {(has('non_veg') || has('veg')) && (
                    <MenuMiddleRow $single={onlyOneMiddle}>
                      {has('non_veg') && renderSection(sectionByKey.non_veg)}
                      {has('veg') && renderSection(sectionByKey.veg)}
                    </MenuMiddleRow>
                  )}
                  {has('common') && renderSection(sectionByKey.common, centeredSectionStyle)}
                  {has('desserts') && renderSection(sectionByKey.desserts, centeredSectionStyle)}
                </MenuRows>
              </MealCard>
            );
          })}
        </MealsList>
      </EventCard>

      <div
        className="no-print"
        style={{
          marginTop: 24,
          padding: '18px 22px',
          background: '#fef2f2',
          border: '1px solid #fecaca',
          borderRadius: 10,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h3 style={{ margin: '0 0 4px', color: '#991b1b', fontSize: '1.05rem' }}>Danger Zone</h3>
          <p style={{ margin: 0, color: '#7f1d1d', fontSize: '0.9rem' }}>
            Deleting this event permanently removes it and cannot be undone.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDeleteModalOpen(true)}
          style={{
            backgroundColor: '#dc2626',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            padding: '10px 18px',
            fontWeight: 700,
            cursor: 'pointer',
            fontSize: '0.95rem',
          }}
        >
          Delete Event
        </button>
      </div>

      {deleteModalOpen && (
        <div
          className="no-print"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1400,
          }}
        >
          <div
            style={{
              background: '#fff',
              padding: 24,
              borderRadius: 10,
              width: 'min(420px, 92vw)',
              boxShadow: '0 10px 28px rgba(0,0,0,0.2)',
            }}
          >
            <h3 style={{ margin: '0 0 10px', color: '#991b1b' }}>Delete Event?</h3>
            <p style={{ margin: '0 0 18px', color: '#334155', lineHeight: 1.5 }}>
              Are you sure you want to delete <strong>{event.event_name}</strong>? You can undo this right away, or restore it from Recently Deleted within 30 days.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                disabled={deletingEvent}
                style={{
                  padding: '8px 14px',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteEvent}
                disabled={deletingEvent}
                style={{
                  padding: '8px 16px',
                  borderRadius: 6,
                  border: 'none',
                  background: '#dc2626',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {deletingEvent ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </PageWrapper>
  );
};

export default EventDetail;
