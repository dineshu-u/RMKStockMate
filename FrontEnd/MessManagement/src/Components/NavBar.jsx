import React from 'react';
import styled from 'styled-components';
import { useNavigate } from 'react-router-dom';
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
`;

const Logo = styled.img`
  width: auto;
  height: 48px;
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
`;

function NavBar() {
  const navigate = useNavigate();

  const handleLogout = () => {
    clearAuth();
    navigate('/login', { replace: true });
  };

  return (
    <Header className="no-print">
      <Left>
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
