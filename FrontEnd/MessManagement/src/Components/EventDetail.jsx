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
import Logo from '../assets/Logo.png';
import { useReactToPrint } from 'react-to-print';

// --- Page & Card Layout ---

const PageWrapper = styled.div`
  width: 100%;
  max-width: 1100px;
  margin: 0 auto;
  padding: 10px 20px 40px;
  display: flex;
  flex-direction: column;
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
`;

// --- Card Header / Title ---

const TitleSection = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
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
`;

const TitleDivider = styled.hr`
  width: 100%;
  border: none;
  border-top: 1px solid #eef2f5;
  margin: 20px 0 0 0;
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
`;

const VerticalDivider = styled.div`
  width: 1px;
  align-self: stretch;
  background-color: #eef2f5;

  @media (max-width: 768px) {
    display: none;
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
`;

const DateSubText = styled.span`
  font-size: 1.1rem;
  font-weight: 600;
  color: #103b5c;
  margin-top: 2px;
`;

// --- Meals & Menu Sections ---

const MealsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin-top: 4px;
`;

const MealCard = styled.div`
  background: #ffffff;
  border: 1px solid #dbe6ef;
  border-radius: 10px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(15, 55, 86, 0.04);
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

  @media print {
    display: block;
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
  const [confirmingSend, setConfirmingSend] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingEvent, setDeletingEvent] = useState(false);
  const componentRef = useRef();

  const handlePrint = useReactToPrint({
    content: () => componentRef.current,
  });

  useEffect(() => {
    if (eventId) {
      axios
        .get(`${import.meta.env.VITE_RMK_MESS_URL}/event/eventdetail`, {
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
  const nonEmptyMeals = menuData.filter((meal) => Array.isArray(meal?.items) && meal.items.length > 0);
  const { formattedDate, weekday } = parseEventDateInfo(event.event_date, event.day);

  const attachmentFileName = `RMKStockMate_event_${String(event?.event_name || 'event').replace(/[^a-z0-9]+/gi, '_')}_${String(event?.event_date || '').slice(0, 10)}.pdf`;

  const openEmailModal = () => {
    setEmailSubject(`RMKStockMate - Event Menu: ${event.event_name} (${String(event.event_date || '').slice(0, 10)})`);
    setEmailMessage(`Please find attached the event menu for ${event.event_name} on ${String(event.event_date || '').slice(0, 10)}.`);
    setConfirmingSend(false);
    setEmailModalOpen(true);
  };

  const closeEmailModal = () => {
    setEmailModalOpen(false);
    setConfirmingSend(false);
    setRecipientEmail('');
  };

  const handleSendEventMail = async (e) => {
    e.preventDefault();
    const email = recipientEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error('Please enter a valid email address, like name@example.com.');
      return;
    }
    if (!confirmingSend) {
      setConfirmingSend(true);
      return;
    }
    setSendingEmail(true);
    try {
      await axios.post(`${import.meta.env.VITE_RMK_MESS_URL}/event/send-report`, {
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
      await axios.delete(`${import.meta.env.VITE_RMK_MESS_URL}/event/${eventId}`);
      toast.success(`Event "${event.event_name}" deleted.`);
      setDeleteModalOpen(false);
      navigate('/dashboard/eventlist');
    } catch {
      toast.error('Failed to delete event. Please try again.');
    } finally {
      setDeletingEvent(false);
    }
  };

  return (
    <PageWrapper>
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
            {confirmingSend ? (
              <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 8, padding: 14, marginBottom: 16, minWidth: 0, maxWidth: '100%', overflow: 'hidden' }}>
                <h4 style={{ margin: '0 0 8px', color: '#164863' }}>Send this report email?</h4>
                <p style={{ margin: 0, color: '#334155', lineHeight: 1.6, fontSize: '0.92rem', overflowWrap: 'anywhere', wordBreak: 'break-word', minWidth: 0, maxWidth: '100%' }}>
                  To: <strong>{recipientEmail.trim()}</strong>
                  <br />
                  Report: {attachmentFileName}
                  <br />
                  Event: {event.event_name}
                </p>
              </div>
            ) : (
              <>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, color: '#164863', fontSize: '0.9rem' }}>
                    To (Recipient Email) *
                  </label>
                  <input
                    type="email"
                    value={recipientEmail}
                    onChange={(e) => { setRecipientEmail(e.target.value); setConfirmingSend(false); }}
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
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={confirmingSend ? () => setConfirmingSend(false) : closeEmailModal}
                disabled={sendingEmail}
                style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
              >
                {confirmingSend ? 'Back' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={sendingEmail}
                style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#1d4ed8', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
              >
                {sendingEmail ? 'Sending...' : confirmingSend ? 'Yes, Send Email' : 'Send Email'}
              </button>
            </div>
          </form>
        </div>
      )}

      <EventCard ref={componentRef}>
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
            const activeColumns = [
              { key: 'non_veg', label: 'Non-Veg', color: '#b91c1c', bg: '#fef2f2' },
              { key: 'common', label: 'Common', color: '#0f4c6c', bg: '#f0f9ff' },
              { key: 'veg', label: 'Veg', color: '#15803d', bg: '#f0fdf4' },
            ]
              .map((col) => ({
                ...col,
                colItems: items.filter((item) => {
                  const raw = String(item?.diet_type || item?.category || item?.type || 'common').toLowerCase();
                  if (col.key === 'non_veg') return raw.includes('non-veg') || raw.includes('non_veg') || raw.includes('non veg') || raw.includes('nonveg');
                  if (col.key === 'veg') return raw === 'veg' || (raw.includes('veg') && !raw.includes('non'));
                  return !raw.includes('veg');
                }),
              }))
              .filter((col) => col.colItems.length > 0);

            return (
              <MealCard key={index}>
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
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${activeColumns.length}, 1fr)`, gap: '12px', padding: '12px 16px' }}>
                  {activeColumns.map((col) => (
                    <div key={col.key} style={{ border: `1px solid ${col.color}33`, borderRadius: 8, overflow: 'hidden', background: '#fff' }}>
                      <div style={{ background: col.color, color: '#fff', padding: '6px 10px', fontWeight: 700, fontSize: '0.88rem', textAlign: 'center' }}>
                        {col.label}
                      </div>
                      <div style={{ padding: '8px 10px', background: col.bg }}>
                        {col.colItems.map((item, itemIdx) => (
                          <div key={itemIdx} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: itemIdx < col.colItems.length - 1 ? '1px solid #e2e8f0' : 'none', fontSize: '0.9rem' }}>
                            <span>{item.name}</span>
                            <strong style={{ marginLeft: 8 }}>{item.quantity}</strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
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
              Are you sure you want to permanently delete <strong>{event.event_name}</strong>? This action cannot be undone.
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
