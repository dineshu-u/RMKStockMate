import React, { useEffect, useState } from "react";
import { Outlet, useLocation } from 'react-router-dom';
import NavBar from "./NavBar";
import styled from 'styled-components';
import Navigation from "./Navigation";
import SideBar from "./SideBar";
import BackToTopButton from "./BackToTopButton";

const LayoutContainer = styled.div`
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  width: 100%;
`;

const MainContent = styled.div`
  display: flex;
  flex: 1;
  min-height: 0;
  width: 100%;
  align-items: stretch;
`;

const SidebarAside = styled.aside`
  flex-shrink: 0;
  display: flex;
`;

const ContentArea = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  width: 100%;
`;

const MainFrame = styled.main`
  flex: 1;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  /* Modest padding, plus 84px at the bottom so the floating
     "Ask Assistant" button never covers the last rows/actions. */
  padding: 16px 20px 84px;
  background-color: #f4f4f4;

  @media (max-width: 768px) {
    padding: 12px 12px 84px;
  }
`;

/* Dark backdrop behind the mobile navigation drawer (<= 768px only;
   never rendered on desktop, where the sidebar is always visible). */
const MobileNavBackdrop = styled.div`
  display: none;

  @media (max-width: 768px) {
    display: block;
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.55);
    z-index: 150;
  }
`;

const Footer = styled.footer`
  text-align: center;
  padding: 12px 20px;
  background-color: #164863;
  color: white;
  font-size: 15px;
  margin-top: auto;
`;

const Layout = () => {
    const [mobileNavOpen, setMobileNavOpen] = useState(false);
    const location = useLocation();

    const closeMobileNav = () => setMobileNavOpen(false);

    // The drawer closes itself whenever the route changes (link taps
    // also close it via SideBar), on Escape, and locks body scroll
    // while it is open on small screens.
    useEffect(() => {
        setMobileNavOpen(false);
    }, [location.pathname]);

    useEffect(() => {
        if (!mobileNavOpen) return undefined;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') closeMobileNav();
        };
        document.addEventListener('keydown', onKeyDown);
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.body.style.overflow = previousOverflow;
        };
    }, [mobileNavOpen]);

    return (
        <LayoutContainer>
            <NavBar
                menuOpen={mobileNavOpen}
                onMenuClick={() => setMobileNavOpen(true)}
            />
            {mobileNavOpen && (
                <MobileNavBackdrop
                    className="no-print"
                    data-testid="mobile-nav-backdrop"
                    aria-hidden="true"
                    onClick={closeMobileNav}
                />
            )}
            <MainContent>
                <SidebarAside>
                    <SideBar mobileOpen={mobileNavOpen} onClose={closeMobileNav} />
                </SidebarAside>
                <ContentArea>
                    <Navigation />
                    <MainFrame>
                        <Outlet />
                        <BackToTopButton />
                    </MainFrame>
                </ContentArea>
            </MainContent>
            <Footer>
                Copyright © 2024. All rights reserved to DEPARTMENT of INFORMATION TECHNOLOGY - RMKEC
            </Footer>
        </LayoutContainer>
    );
}

export default Layout;
