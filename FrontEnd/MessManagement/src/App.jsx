import React, { useEffect } from "react";
import { BrowserRouter as Router, Route, Routes, Navigate, useLocation } from 'react-router-dom';
import LoginPage from './Components/LoginPage'
import Layout from "./Components/Layout";
import Dispatch from "./Components/Dispatch";
import Purchase from "./Components/Purchase.jsx";
import AvailableStock from "./Components/AvailableStock.jsx";
import Reports from "./Components/Reports.jsx";
import PrintMonthlyReport from "./Components/PrintMonthlyReport.jsx";
import PrintCategoryReport from "./Components/PrintCategoryReport.jsx";
import PrintItemReport from "./Components/PrintItemReport.jsx";
import PrintComparisonReport from "./Components/PrintComparisonReport.jsx";
import AddEvent from "./Components/AddEvent.jsx";
import EventList from "./Components/EventList.jsx";
import EventDetail from "./Components/EventDetail.jsx";
import EventPhotosPage from "./Components/EventPhotosPage.jsx";
import DashBoard from "./Components/Dashboard.jsx";
import SignupPage from "./Components/SignUp.jsx";
import PrintCategoryComparison from "./Components/PrintCategoryComparison.jsx";
import VendorList from "./Components/VendorList.jsx";
import Attendance from "./Components/Attendance.jsx";
import PrintAttendanceReport from "./Components/PrintAttendanceReport.jsx";
import AgentDrawer from "./Components/AgentDrawer.jsx";
import UndoToast from "./Components/UndoToast.jsx";
import RecentlyDeleted from "./Components/RecentlyDeleted.jsx";
import RecentlyDeletedDetail from "./Components/RecentlyDeletedDetail.jsx";
import OrderLists from "./Components/OrderLists.jsx";

// AI Assistant is kept in the codebase but hidden from client screens
// for now. To bring it back: flip this to true (one-line change) — the
// backend /ai routes must also be re-mounted in BackEnd/server.js.
const SHOW_AI_ASSISTANT = false;
import ProtectedRoute from "./Components/ProtectedRoute.jsx";
function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

function App() {
  return (
    <div className='app'>
      <Router>
        <ScrollToTop />
        <Routes>
          <Route path='/' element={<LoginPage />} />
          <Route path='/login' element={<LoginPage />} />
          <Route path='/adminsignUp' element={<SignupPage/>} />
          <Route path="/dashboard/*" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
            <Route index element={<DashBoard/>} />
            <Route path="dispatch" element={<Dispatch />} />
            <Route path="purchase" element={<Purchase/>} />
            <Route path="available" element={<AvailableStock />} />
            <Route path="stocks" element={<AvailableStock />} />
            <Route path="reports" element={<Reports />} />
            <Route path="reports/monthly" element={<PrintMonthlyReport />} />
            <Route path="reports/category-wise" element={<PrintCategoryReport />} />
            <Route path="reports/item-wise" element={<PrintItemReport />} />
            <Route path="reports/comparison" element={<PrintComparisonReport />} />
            <Route path="reports/categorycomparison" element={<PrintCategoryComparison/>} />
            <Route path="addevents" element={<AddEvent />} />
            <Route path="event/edit/:id" element={<AddEvent />} />
            <Route path="eventlist" element={<EventList />} />
            <Route path="eventlist/:eventId" element={<EventDetail/>} /> 
            <Route path="gallery" element={<EventPhotosPage/>} />
            <Route path="event-photos" element={<Navigate to="/dashboard/gallery" replace />} />
            <Route path="vendors" element={<VendorList/>}/>
            <Route path="recently-deleted" element={<RecentlyDeleted/>} />
            <Route path="recently-deleted/:type" element={<RecentlyDeletedDetail/>} />
            <Route path="attendance" element={<Attendance />} />
            <Route path="attendance-report" element={<PrintAttendanceReport />} />
            <Route path="order-lists" element={<OrderLists />} />
          </Route>
        </Routes>
        {/* "Ask Assistant" drawer — only renders on /dashboard pages.
            Hidden while SHOW_AI_ASSISTANT is false (see top of file). */}
        {SHOW_AI_ASSISTANT && <AgentDrawer />}
        {/* Headless Undo-toast trigger for deletes (Purchase, Dispatch,
            View Event, Gallery): renders no overlay and no container of
            its own -- toasts render into each page's existing
            <ToastContainer />; this only forwards legacy
            show-undo-toast events / undo props to showUndoToast. */}
        <UndoToast />
      </Router>
    </div>
  );
}

export default App;
