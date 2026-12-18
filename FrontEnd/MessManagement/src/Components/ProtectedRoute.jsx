import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { isTokenValid, clearAuth } from '../utils/auth';

// Gate for authenticated pages: without a present, unexpired JWT the user
// is sent straight to /login (typing /dashboard directly cannot bypass it).
function ProtectedRoute({ children }) {
  const location = useLocation();
  const valid = isTokenValid();

  useEffect(() => {
    if (!valid) clearAuth();
  }, [valid]);

  if (!valid) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children;
}

export default ProtectedRoute;
