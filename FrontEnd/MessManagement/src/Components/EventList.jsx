import { API_BASE_URL } from '../utils/apiBase';
import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import styled from 'styled-components';
import { FaSearch } from 'react-icons/fa';
import dayjs from 'dayjs';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { createFuzzyFilter } from '../utils/itemSearch';
import { showUndoToast } from './UndoToast';
const Container = styled.div`
  max-width: 800px;
  margin: 20px auto;
  padding: 20px;
  background: #ffffff;
  border-radius: 8px;
  box-shadow: 0 0 10px rgba(0, 0, 0, 0.1);

  @media (max-width: 768px) {
    margin: 10px auto;
    padding: 12px;
  }
`;

const TableScroll = styled.div`
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
`;

const Title = styled.h1`
  text-align: center;
  margin-bottom: 20px;
  color: #164863;
`;

const SearchContainer = styled.div`
  display: flex;
  align-items: center;
  margin-bottom: 20px;
  background: #fff;
  padding: 10px;
  border-radius: 4px;
  box-shadow: 0 0 10px rgba(0, 0, 0, 0.1);
`;

const SearchInput = styled.input`
  flex-grow: 1;
  padding: 10px;
  border: none;
  outline: none;
  font-size: 1rem;
`;

const EventTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  background: #fff;
  border-radius: 6px;
  overflow: hidden;
  box-shadow: 0 0 10px rgba(0, 0, 0, 0.08);

  th, td {
    padding: 12px 14px;
    text-align: left;
    border-bottom: 1px solid #e2e8f0;
  }

  th {
    background: #164863;
    color: #fff;
    font-weight: 600;
  }

  tr:hover td {
    background: #eaf3fb;
  }
`;

// The entire event row is clickable (and keyboard-focusable): pointer
// cursor + light-blue hover/focus tint make that obvious at a glance.
const EventRow = styled.tr`
  cursor: pointer;
  transition: background-color 0.15s ease;

  &:hover td {
    background: #eaf3fb;
  }

  &:focus-visible {
    outline: 3px solid #164863;
    outline-offset: -3px;

    td {
      background: #eaf3fb;
    }
  }
`;

function countDietCategories(mealDetails) {
  let meals = mealDetails;
  if (typeof meals === 'string') {
    try {
      meals = JSON.parse(meals);
    } catch {
      meals = [];
    }
  }
  const counts = { nonVeg: 0, common: 0, veg: 0 };
  if (!Array.isArray(meals)) return counts;
  for (const meal of meals) {
    const items = Array.isArray(meal?.items) ? meal.items : [];
    for (const item of items) {
      const cat = String(item?.category || item?.type || '').toLowerCase();
      if (cat.includes('non-veg') || cat.includes('non veg') || cat.includes('nonveg')) {
        counts.nonVeg += 1;
      } else if (cat.includes('veg')) {
        counts.veg += 1;
      } else {
        counts.common += 1;
      }
    }
  }
  return counts;
}

const EventList = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [events, setEvents] = useState([]);
  const navigate = useNavigate();
  const location = useLocation();
  const undoShownRef = useRef(false);

  // EventDetail hands its Undo toast over via router state: its own
  // ToastContainer unmounts on navigation, so re-show the same undo
  // toast here (in this page's container) exactly once.
  useEffect(() => {
    const undoToast = location.state?.undoToast;
    if (!undoToast || undoShownRef.current) return;
    undoShownRef.current = true;
    navigate(location.pathname, { replace: true, state: null });
    showUndoToast(undoToast);
  }, [location.state, location.pathname, navigate]);

  const openEvent = (id) => navigate(`/dashboard/eventlist/${id}`);

  // Keyboard: Enter/Space on the focused row opens the event. When
  // focus is on the inner name link, Enter is left to the link itself
  // (it fires its own click) so the event never opens twice.
  const handleRowKeyDown = (e, id) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.key === 'Enter' && e.target.closest('a, button, input, select, textarea')) return;
    e.preventDefault();
    openEvent(id);
  };

  useEffect(() => {
    axios.get(`${API_BASE_URL}/event/events`)
      .then(response => {
        setEvents(response.data);
      })
      .catch(error => {
        console.error('Error fetching events:', error);
      });
  }, []);

  const filteredEvents = createFuzzyFilter(events, [
    { name: 'event_name', weight: 1 },
  ])(searchTerm);

  return (
    <>
      <ToastContainer position="top-right" autoClose={4000} />
      <Container>
      <Title>Events</Title>
      <SearchContainer>
        <FaSearch />
        <SearchInput
          type="text"
          placeholder="Search events..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </SearchContainer>
      <TableScroll>
      <EventTable>
        <thead>
          <tr>
            <th>Event</th>
            <th>Date</th>
            <th>Non-Veg</th>
            <th>Common</th>
            <th>Veg</th>
          </tr>
        </thead>
        <tbody>
          {filteredEvents.map((event) => {
            const counts = countDietCategories(event.meal_details);
            return (
              <EventRow
                key={event.id}
                tabIndex={0}
                onClick={() => openEvent(event.id)}
                onKeyDown={(e) => handleRowKeyDown(e, event.id)}
              >
                <td>
                  {/* stopPropagation: the link navigates itself, so the
                      row handler must not also fire for the same click. */}
                  <Link
                    to={`/dashboard/eventlist/${event.id}`}
                    style={{ color: '#164863', fontWeight: 600, textDecoration: 'none' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {event.event_name}
                  </Link>
                </td>
                <td>{dayjs(event.event_date).format("DD-MM-YYYY")}</td>
                <td>{counts.nonVeg}</td>
                <td>{counts.common}</td>
                <td>{counts.veg}</td>
              </EventRow>
            );
          })}
        </tbody>
      </EventTable>
      </TableScroll>
      </Container>
    </>
  );
};

export default EventList;
