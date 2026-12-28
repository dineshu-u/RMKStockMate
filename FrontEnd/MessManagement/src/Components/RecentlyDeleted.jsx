import { API_BASE_URL } from '../utils/apiBase';
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import styled from 'styled-components';
import axios from 'axios';
import { FaShoppingCart, FaTruck, FaCalendarAlt, FaCamera, FaTrash, FaStore } from 'react-icons/fa';

// Landing page for the 30-day Recently Deleted (Trash) system:
// five large category cards with counts, arranged as a centered
// 3-over-2 grid on desktop (equal widths/heights).

const Page = styled.div`
  width: 100%;
  max-width: 900px;
  margin: 0 auto;
  padding: 24px 20px 40px;
  box-sizing: border-box;
  font-size: 16px;
  color: #172b38;
`;

const Title = styled.h1`
  margin: 0 0 8px;
  color: #164863;
  font-size: 1.8rem;
  display: flex;
  align-items: center;
  gap: 12px;
`;

const Subtitle = styled.p`
  margin: 0 0 28px;
  color: #475569;
  font-size: 16px;
  line-height: 1.5;
`;

const CardsGrid = styled.div`
  display: grid;
  /* Six tracks, each card spanning two: the first row holds three
     cards and the second row (cards 4-5) is offset by one track so
     those two cards sit centered under the row above. */
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 20px;
  justify-items: stretch;

  & > * {
    grid-column: span 2;
  }

  & > *:nth-child(4) {
    grid-column: 2 / span 2;
  }

  & > *:nth-child(5) {
    grid-column: 4 / span 2;
  }

  @media (max-width: 768px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;

    & > *,
    & > *:nth-child(4) {
      grid-column: auto;
    }

    /* Odd fifth card takes the full row, centered and full-width. */
    & > *:nth-child(5) {
      grid-column: 1 / -1;
    }
  }

  @media (max-width: 420px) {
    grid-template-columns: 1fr;

    & > * {
      grid-column: auto !important;
    }
  }
`;

const CategoryCard = styled(Link)`
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 168px;
  padding: 28px 18px;
  box-sizing: border-box;
  background: #ffffff;
  border: 2px solid #dbe7ee;
  border-radius: 16px;
  color: #164863;
  text-decoration: none;
  text-align: center;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.07);
  transition: border-color 0.15s ease, background-color 0.15s ease;

  &:hover,
  &:focus-visible {
    border-color: #164863;
    background: #eef6fb;
    outline: none;
  }

  @media (max-width: 768px) {
    min-height: 144px;
    padding: 22px 12px;
  }
`;

const Badge = styled.span`
  position: absolute;
  top: 12px;
  right: 12px;
  min-width: 34px;
  height: 34px;
  padding: 0 9px;
  border-radius: 999px;
  background: #dc2626;
  color: #ffffff;
  font-size: 16px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;

  &[data-empty='true'] {
    background: #e2e8f0;
    color: #64748b;
  }
`;

const CardIcon = styled.span`
  display: inline-flex;
  color: #164863;
`;

const CardTitle = styled.span`
  font-size: 1.35rem;
  font-weight: 700;
  color: #172b38;
`;

const CardHint = styled.span`
  font-size: 15px;
  color: #64748b;
  line-height: 1.4;
`;

const Message = styled.p`
  color: #475569;
  font-size: 16px;
  text-align: center;
  margin: 24px 0;
`;

const RetryButton = styled.button`
  min-height: 44px;
  padding: 10px 20px;
  font-size: 16px;
  font-weight: 600;
  border-radius: 8px;
  border: 2px solid #164863;
  background: #ffffff;
  color: #164863;
  cursor: pointer;
`;

const CATEGORIES = [
  {
    type: 'purchase',
    title: 'Purchase',
    hint: 'Deleted purchase entries',
    icon: <FaShoppingCart size={44} aria-hidden="true" />,
  },
  {
    type: 'dispatch',
    title: 'Dispatch',
    hint: 'Deleted dispatch entries',
    icon: <FaTruck size={44} aria-hidden="true" />,
  },
  {
    type: 'events',
    title: 'Events',
    hint: 'Deleted event menus',
    icon: <FaCalendarAlt size={44} aria-hidden="true" />,
  },
  {
    type: 'gallery',
    title: 'Gallery',
    hint: 'Deleted albums & photos',
    icon: <FaCamera size={44} aria-hidden="true" />,
  },
  {
    type: 'vendors',
    title: 'Vendors',
    hint: 'Deleted vendors',
    icon: <FaStore size={44} aria-hidden="true" />,
  },
];

function RecentlyDeleted() {
  const [counts, setCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const fetchCounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE_URL}/recently-deleted/counts`);
      setCounts(res.data && typeof res.data === 'object' ? res.data : {});
      setLoadError('');
    } catch (error) {
      console.error('Error fetching Recently Deleted counts:', error);
      setLoadError('Could not load Recently Deleted counts. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCounts();
  }, [fetchCounts]);

  return (
    <Page>
      <Title>
        <FaTrash aria-hidden="true" /> Recently Deleted
      </Title>
      <Subtitle>
        Items you delete are kept here for 30 days. You can restore them, or delete them
        permanently yourself. Items are automatically deleted permanently after 30 days.
      </Subtitle>

      {loading ? (
        <Message>Loading…</Message>
      ) : loadError ? (
        <Message>
          {loadError}{' '}
          <RetryButton type="button" onClick={fetchCounts}>
            Retry
          </RetryButton>
        </Message>
      ) : (
        <CardsGrid>
          {CATEGORIES.map((category) => {
            const count = Number(counts?.[category.type] || 0);
            return (
              <CategoryCard
                key={category.type}
                to={`/dashboard/recently-deleted/${category.type}`}
                aria-label={`${category.title}: ${count} deleted item${count === 1 ? '' : 's'}`}
              >
                <Badge data-empty={count === 0 ? 'true' : 'false'} aria-label={`${count} deleted`}>
                  {count}
                </Badge>
                <CardIcon>{category.icon}</CardIcon>
                <CardTitle>{category.title}</CardTitle>
                <CardHint>{category.hint}</CardHint>
              </CategoryCard>
            );
          })}
        </CardsGrid>
      )}
    </Page>
  );
}

export default RecentlyDeleted;
