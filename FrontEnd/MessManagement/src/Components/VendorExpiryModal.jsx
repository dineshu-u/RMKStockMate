import { API_BASE_URL } from '../utils/apiBase';
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

// Shown once per browser session (sessionStorage) when any vendor licence
// is already expired or expires within the next 3 days. Dismissing it sets
// the session flag so it does not pop up again until the next session/login.

const DISMISSED_KEY = 'vendorExpiryDismissed';

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1300;
  padding: 16px;
  box-sizing: border-box;
`;

const Panel = styled.div`
  background: #ffffff;
  border-radius: 14px;
  border: 2px solid #164863;
  width: min(560px, 100%);
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.35);
  overflow: hidden;

  @media (max-width: 768px) {
    width: 95vw;
    max-width: 95vw;
    max-height: 90vh;
  }
`;

const PanelHeader = styled.div`
  padding: 18px 20px 10px;

  h2 {
    margin: 0 0 6px;
    font-size: 24px;
    color: #164863;
  }

  p {
    margin: 0;
    font-size: 16px;
    color: #334155;
  }
`;

const VendorList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 6px 20px;
  overflow-y: auto;
`;

const VendorRow = styled.li`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 0;
  border-bottom: 1px solid #e2e8f0;

  &:last-child {
    border-bottom: none;
  }
`;

const VendorMain = styled.div`
  min-width: 0;

  .vendor-name {
    font-size: 16px;
    font-weight: 700;
    color: #172b38;
    overflow-wrap: anywhere;
  }

  .vendor-expiry {
    font-size: 15px;
    color: #475569;
  }
`;

const Badge = styled.span`
  flex-shrink: 0;
  font-size: 15px;
  font-weight: 700;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid ${(props) => (props.$expired ? '#b42318' : '#b54708')};
  background: ${(props) => (props.$expired ? '#fee4e2' : '#fef0c7')};
  color: ${(props) => (props.$expired ? '#b42318' : '#93370d')};
  white-space: nowrap;
`;

const PanelActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 12px;
  padding: 14px 20px 20px;
  border-top: 1px solid #e2e8f0;
`;

const ViewVendorsButton = styled.button`
  background-color: #164863;
  color: #ffffff;
  border: none;
  border-radius: 8px;
  padding: 12px 22px;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
  min-height: 44px;

  &:hover {
    background-color: #0d3449;
  }
`;

const DismissButton = styled.button`
  background-color: #ffffff;
  color: #164863;
  border: 2px solid #164863;
  border-radius: 8px;
  padding: 12px 22px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  min-height: 44px;

  &:hover {
    background-color: #e6f0f5;
  }
`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// 'YYYY-MM-DD' -> '18 Dec 2026' without timezone shifting.
function formatExpiryDate(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || ''));
  if (!match) return String(isoDate || '');
  return `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}`;
}

function badgeText(vendor) {
  const days = vendor.daysRemaining;
  if (vendor.status === 'expired' || days < 0) {
    if (days === -1) return 'Expired yesterday';
    if (days < 0) return `Expired ${Math.abs(days)} days ago`;
    return 'Expired';
  }
  if (days === 0) return 'Expires today';
  if (days === 1) return 'Expires tomorrow';
  if (days > 1) return `Expires in ${days} days`;
  return 'Expiring Soon';
}

function VendorExpiryModal() {
  const navigate = useNavigate();
  const [vendors, setVendors] = useState([]);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    try {
      if (window.sessionStorage.getItem(DISMISSED_KEY)) return;
    } catch (_) {
      // sessionStorage unavailable (private mode) — still show the alert once.
    }

    axios
      .get(`${API_BASE_URL}/event/vendors/expiring?days=3`)
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res.data)
          ? res.data
          : res.data?.vendors || [];
        if (list.length > 0) {
          setVendors(list);
          setIsOpen(true);
        }
      })
      .catch((error) => {
        console.error('Error checking expiring vendors:', error);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (!isOpen) return null;

  const dismiss = () => {
    try {
      window.sessionStorage.setItem(DISMISSED_KEY, '1');
    } catch (_) {
      // Ignore storage errors — closing is enough for this view.
    }
    setIsOpen(false);
  };

  const handleViewVendors = () => {
    dismiss();
    navigate('/dashboard/vendors');
  };

  const expiredCount = vendors.filter((v) => v.status === 'expired').length;
  const expiringSoonCount = vendors.length - expiredCount;
  const summaryParts = [];
  if (expiredCount > 0) {
    summaryParts.push(`${expiredCount} vendor${expiredCount === 1 ? '' : 's'} expired`);
  }
  if (expiringSoonCount > 0) {
    summaryParts.push(
      `${expiringSoonCount} expiring within 3 days`
    );
  }

  return (
    <Overlay onClick={dismiss}>
      <Panel
        role="dialog"
        aria-modal="true"
        aria-label="Vendor Contract Alert"
        onClick={(e) => e.stopPropagation()}
      >
        <PanelHeader>
          <h2>Vendor Contract Alert</h2>
          <p>{summaryParts.join(' and ')}</p>
        </PanelHeader>

        <VendorList>
          {vendors.map((vendor) => {
            const expired = vendor.status === 'expired';
            return (
              <VendorRow key={vendor.id || vendor.name}>
                <VendorMain>
                  <div className="vendor-name">{vendor.name}</div>
                  <div className="vendor-expiry">
                    Licence expiry: {formatExpiryDate(vendor.expiryDate)}
                  </div>
                </VendorMain>
                <Badge $expired={expired}>{badgeText(vendor)}</Badge>
              </VendorRow>
            );
          })}
        </VendorList>

        <PanelActions>
          <DismissButton type="button" onClick={dismiss}>
            Dismiss
          </DismissButton>
          <ViewVendorsButton type="button" onClick={handleViewVendors}>
            View Vendors
          </ViewVendorsButton>
        </PanelActions>
      </Panel>
    </Overlay>
  );
}

export default VendorExpiryModal;
