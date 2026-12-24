import React from 'react';
import styled from 'styled-components';
import { useNavigate } from 'react-router-dom';
import { FaBars } from 'react-icons/fa';
import logo from '../assets/RMK.png';
import { clearAuth } from '../utils/auth';

const Header = styled.header`
  /* In normal flow (sticky, not fixed) so no page needs a large
     top-margin just to clear the header. */
  position: sticky;
  top: 0;
  left: 0;
  width: 100%;
  padding: 10px 20px;
  background-color: #164863;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  color: aliceblue;
  z-index: 100;

  @media (max-width: 768px) {
    padding: 8px 12px;
    gap: 8px;
    flex-wrap: nowrap;
  }
`;

/* Hamburger that opens the mobile navigation drawer. Hidden on desktop,
   where the sidebar is always visible, so the > 768px navbar is unchanged. */
const MenuButton = styled.button`
  display: none;

  @media (max-width: 768px) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    width: 44px;
    height: 44px;
    min-height: 44px;
    border-radius: 8px;
    border: 2px solid rgba(255, 255, 255, 0.75);
    background: transparent;
    color: #ffffff;
    font-size: 20px;
    cursor: pointer;

    &:focus-visible {
      outline: 3px solid #ffffff;
      outline-offset: 2px;
    }
  }
`;

const Logo = styled.img`
  width: auto;
  height: 48px;

  @media (max-width: 768px) {
    height: 36px;
  }
`;

const LogoLink = styled.a`
  text-decoration: none;
  display: flex;
  align-items: center;
`;

const LogoText = styled.div`
  color: aliceblue;
  font-weight: 700;
  font-size: 22px;

  @media (max-width: 768px) {
    font-size: 16px;
    line-height: 1.25;
  }
`;

const Left = styled.nav`
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
`;

const Alig = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;

  h5 {
    font-size: 16px;
    font-weight: 600;
    color: #ffffff;
  }

  @media (max-width: 768px) {
    gap: 8px;
    flex: 0 0 auto;

    /* The signed-in name gives way to the Logout button on small screens
       so the navbar never overflows horizontally. */
    h5 {
      display: none;
    }
  }
`;

const LogoutButton = styled.button`
  /* Red is reserved for Logout. */
  background-color: #d92d20;
  color: white;
  border: none;
  border-radius: 8px;
  padding: 10px 18px;
  text-align: center;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.3s ease;

  &:hover {
    background-color: #b42318;
  }

  &:active {
    background-color: #912018;
  }

  &:focus-visible {
    outline: 3px solid #ffffff;
    outline-offset: 2px;
  }

  @media (max-width: 768px) {
    min-height: 44px;
    padding: 10px 14px;
    flex: 0 0 auto;
    font-size: 16px;
  }
`;

function NavBar({ onMenuClick, menuOpen = false }) {
  const navigate = useNavigate();

  const handleLogout = () => {
    clearAuth();
    navigate('/login', { replace: true });
  };

  return (
    <Header className="no-print">
      <Left>
        <MenuButton
          type="button"
          aria-label="Open navigation menu"
          aria-expanded={menuOpen}
          aria-controls="mobile-nav-drawer"
          onClick={onMenuClick}
        >
          <FaBars aria-hidden="true" />
        </MenuButton>
        <Logo src={logo} alt="Logo" />
        <LogoLink href="/dashboard">
          <LogoText>R.M.K. GROUP OF INSTITUTIONS</LogoText>
        </LogoLink>
      </Left>
      <Alig>
        <h5>{window.sessionStorage.getItem("uname")}</h5>
        <LogoutButton onClick={handleLogout}>Logout</LogoutButton>
      </Alig>
    </Header>
  );
}

export default NavBar;
