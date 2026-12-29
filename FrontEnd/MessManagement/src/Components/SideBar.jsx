import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import styled from 'styled-components';
import purchase from '../assets/purchase.png';
import dispatch from '../assets/dispatch.png';
import Available from '../assets/Available.png';
import reports from '../assets/reports.png';
import menu from '../assets/menu.png';
import view from '../assets/view.png';
import dashboard from '../assets/dashboard.png';
import { FaUserCheck, FaClipboardList, FaListAlt, FaStore, FaCamera, FaTrash } from 'react-icons/fa';
const SidebarContainer = styled.div`
  background-color: white;
  /* Sticky below the navbar: stays put while the main page scrolls as the
     single vertical scroll container (own scroll only if the list is long). */
  position: sticky;
  top: 68px;
  height: calc(100vh - 68px);
  align-self: flex-start;
  flex: 1;
  width: 220px;
  display: flex;
  flex-direction: column;
  padding: 12px 10px;
  box-sizing: border-box;
  overflow-y: auto;

  /* Mobile (<= 768px): the sidebar leaves the page flow and becomes a
     slide-in drawer, parked off-canvas until Layout adds .mobile-open.
     Desktop (> 768px) keeps the sticky sidebar exactly as before. */
  @media (max-width: 768px) {
    position: fixed;
    top: 0;
    left: 0;
    height: 100dvh;
    width: min(300px, 85vw);
    z-index: 200;
    transform: translateX(-105%);
    transition: transform 0.25s ease;
    box-shadow: none;

    &.mobile-open {
      transform: translateX(0);
      box-shadow: 6px 0 24px rgba(15, 23, 42, 0.35);
    }
  }
`;

const SidebarList = styled.ul`
  list-style: none;
  padding: 0px;
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const SidebarItem = styled.li`
  &.active a {
    background-color: #164863;
    color: #ffffff;
    font-weight: 700;
    border-left-color: #164863;
  }

  &.active a img {
    filter: brightness(0) invert(1);
  }

  a {
    font-size: 14px;
    line-height: 1.35;
    text-align: left;
    display: flex;
    justify-content: flex-start;
    align-items: center;
    gap: 8px;
    /* Labels (e.g. "View Event menu", "Attendance Report") stay on one
       line instead of wrapping mid-phrase under the icon. */
    white-space: nowrap;
    min-width: 0;
    padding: 10px;
    border-radius: 8px;
    border-left: 5px solid transparent;
    text-decoration: none;
    color: #172b38;
    font-weight: 600;
    transition: background-color 0.3s ease-in-out;

    &:hover {
      background-color: #D0E8F0;
    }
  }

  a img {
    width: 32px;
    height: 32px;
    object-fit: contain;
    flex-shrink: 0;
  }

  a svg {
    flex-shrink: 0;
  }

  /* Icon shrinks a touch on the narrow sidebar so long labels still fit. */
  @media (max-width: 1100px) {
    a img {
      width: 24px;
      height: 24px;
    }

    a svg {
      width: 24px;
      height: 24px;
    }
  }

  @media (max-width: 768px) {
    a {
      font-size: 16px;
      min-height: 48px;
      padding: 12px 10px;
      box-sizing: border-box;
    }
  }
`;

const SideBar = ({ mobileOpen = false, onClose }) => {
  const location = useLocation();
  const isActive = (path) => {
    if (location.pathname === path) return 'active';
    // Keep the parent item highlighted on its sub-pages.
    if (path === '/dashboard/reports' && location.pathname.startsWith('/dashboard/reports/')) return 'active';
    if (path === '/dashboard/eventlist' && location.pathname.startsWith('/dashboard/eventlist/')) return 'active';
    if (path === '/dashboard/recently-deleted' && location.pathname.startsWith('/dashboard/recently-deleted')) return 'active';
    return '';
  };
  const role=window.sessionStorage.getItem("role");
  return (
    <SidebarContainer
      id="mobile-nav-drawer"
      className={`no-print${mobileOpen ? ' mobile-open' : ''}`}
    >
      {/* Tapping any navigation link closes the mobile drawer (clicks
          bubble up from the links); Layout also closes it on backdrop
          tap, Escape, and route changes. */}
      <SidebarList onClick={onClose}>
        <SidebarItem className={isActive('/dashboard')}>
          <Link to="/dashboard">
            <img src={dashboard} alt="dashboard" />
            Dashboard
          </Link>
        </SidebarItem>
        {role!=="Viewer" && (<SidebarItem className={isActive('/dashboard/purchase')}>
          <Link to="./purchase">
            <img src={purchase} alt="Purchase" />
            Purchase
          </Link>
        </SidebarItem>)}
        {role!=="Viewer" && (<SidebarItem className={isActive('/dashboard/dispatch')}>
          <Link to="./dispatch">
            <img src={dispatch} alt="Dispatch" />
            Dispatch
          </Link>
        </SidebarItem>)}
        <SidebarItem className={isActive('/dashboard/available')}>
          <Link to="available">
            <img src={Available} alt="Available Stock" />
            Available Stock
          </Link>
        </SidebarItem>
        {role!=="Viewer" && (<SidebarItem className={isActive('/dashboard/attendance')}>
          <Link to="attendance">
            <FaUserCheck size={30} color="currentColor" />
            Attendance
          </Link>
        </SidebarItem>)}
        <SidebarItem className={isActive('/dashboard/attendance-report')}>
          <Link to="attendance-report">
            <FaClipboardList size={30} color="currentColor" />
            Attendance Report
          </Link>
        </SidebarItem>
        <SidebarItem className={isActive('/dashboard/reports')}>
          <Link to="reports">
            <img src={reports} alt="Reports" />
            Reports
          </Link>
        </SidebarItem>
        {role !== "Viewer" && (<SidebarItem className={isActive('/dashboard/order-lists')}>
          <Link to="order-lists">
            <FaListAlt size={30} color="currentColor" />
            Order Lists
          </Link>
        </SidebarItem>)}
        {role!=="Viewer" &&  (<SidebarItem className={isActive('/dashboard/addevents')}>
          <Link to="addevents">
            <img src={menu} alt="Add Event menu" />
            Add Event menu
          </Link>
        </SidebarItem>)}
        <SidebarItem className={isActive('/dashboard/eventlist')}>
          <Link to="eventlist">
            <img src={view} alt="View Event menu" />
            View Event menu
          </Link>
        </SidebarItem>
        <SidebarItem className={isActive('/dashboard/gallery')}>
          <Link to="/dashboard/gallery">
            <FaCamera size={30} color="currentColor" />
            Gallery
          </Link>
        </SidebarItem>
        <SidebarItem className={isActive('/dashboard/vendors')}>
          <Link to="vendors">
            <FaStore size={30} color="currentColor" />
           Vendor Details
          </Link>
        </SidebarItem>
        <SidebarItem className={isActive('/dashboard/recently-deleted')}>
          <Link to="/dashboard/recently-deleted">
            <FaTrash size={30} color="currentColor" />
            Recently Deleted
          </Link>
        </SidebarItem>
        {role==="Admin" &&  (<SidebarItem className={isActive('/adminsignup')}>
          <Link to="/adminsignup">
            <img src={menu} alt="Add Event menu" />
            Create users
          </Link>
        </SidebarItem>)}
      </SidebarList>
    </SidebarContainer>
  );
}

export default SideBar;
