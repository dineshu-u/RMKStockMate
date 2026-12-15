import React from 'react';
import styled from 'styled-components';

const NavigationContainer = styled.div`
  /* No top margin: the sticky header above is already in flow. */
  background-color: #D0E8F0;
  display: flex;
  justify-content: center;
  align-items: center;
  text-align: center;
  padding: 10px 20px;
  color: #164863;
  font-size: 20px;
  font-weight: 600;
`;

function Navigation() {
  return (
    <NavigationContainer>
      FOOD MANAGEMENT SYSTEM
    </NavigationContainer>
  );
}

export default Navigation;
