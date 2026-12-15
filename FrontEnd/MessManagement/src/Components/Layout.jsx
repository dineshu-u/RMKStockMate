import React from "react";
import { Outlet } from 'react-router-dom';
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
  /* Modest, consistent padding — the content fills the space next to the
     sidebar instead of sitting inside large blank margins. */
  padding: 16px 20px;
  background-color: #f4f4f4;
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
    return (
        <LayoutContainer>
            <NavBar />
            <MainContent>
                <SidebarAside>
                    <SideBar />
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
