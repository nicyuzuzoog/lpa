import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import { Spinner } from './components/ui.jsx';
import PointerAtmosphere from './components/PointerAtmosphere.jsx';

import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Students from './pages/Students.jsx';
import StudentDetail from './pages/StudentDetail.jsx';
import Classes from './pages/Classes.jsx';
import AcademicYears from './pages/AcademicYears.jsx';
import Fees from './pages/Fees.jsx';
import Payments from './pages/Payments.jsx';
import Transport from './pages/Transport.jsx';
import Balances from './pages/Balances.jsx';
import LowPayers from './pages/LowPayers.jsx';
import HighDebt from './pages/HighDebt.jsx';
import Receipt from './pages/Receipt.jsx';
import UniformReceipt from './pages/UniformReceipt.jsx';
import Uniforms from './pages/Uniforms.jsx';
import UniformVerify from './pages/UniformVerify.jsx';
import Inventory from './pages/Inventory.jsx';
import InventoryPurchaseReceipt from './pages/InventoryPurchaseReceipt.jsx';
import Reports from './pages/Reports.jsx';
import Notifications from './pages/Notifications.jsx';
import AuditLog from './pages/AuditLog.jsx';
import Users from './pages/Users.jsx';
import Settings from './pages/Settings.jsx';
import Profile from './pages/Profile.jsx';


function Protected({ children, perm }) {
  const { user, loading, can } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 dark:bg-gray-950">
        <Spinner />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (perm && !can(perm)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-gray-50 p-6 text-center dark:bg-gray-950">
        <p className="text-3xl text-gray-300 dark:text-gray-600"><i className="bi bi-shield-lock" /></p>
        <h1 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Access denied</h1>
        <p className="max-w-sm text-sm text-gray-500 dark:text-gray-400">
          You do not have permission to view this page. Contact the Super Admin if you believe this is a mistake.
        </p>
        <a href="/app" className="mt-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700">
          Back to Dashboard
        </a>
      </div>
    );
  }
  return children;
}

export default function App() {
  const location = useLocation();

  return (
    <>
    <PointerAtmosphere pathname={location.pathname} />
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />

      <Route
        path="/app"
        element={
          <Protected>
            <Layout />
          </Protected>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="students" element={<Protected perm="students:read"><Students /></Protected>} />
        <Route path="students/:id" element={<Protected perm="students:read"><StudentDetail /></Protected>} />
        <Route path="classes" element={<Protected perm="classes:read"><Classes /></Protected>} />
        <Route path="academic-years" element={<Protected perm="academicYears:read"><AcademicYears /></Protected>} />

        <Route path="fees" element={<Protected perm="fees:read"><Fees /></Protected>} />
        <Route path="payments" element={<Protected perm="payments:read"><Payments /></Protected>} />
        <Route path="transport" element={<Protected perm="transport:read"><Transport /></Protected>} />
        <Route path="payments/balances" element={<Protected perm="payments:read"><Balances /></Protected>} />
        <Route path="payments/ranking" element={<Protected perm="payments:read"><LowPayers /></Protected>} />
        <Route path="payments/high-debt" element={<Protected perm="payments:read"><HighDebt /></Protected>} />
        <Route path="payments/:id/receipt" element={<Protected perm="payments:read"><Receipt /></Protected>} />
        <Route path="uniforms" element={<Protected perm="uniforms:read"><Uniforms /></Protected>} />
        <Route path="uniforms/receipts" element={<Protected perm="uniforms:read"><Uniforms receiptsOnly /></Protected>} />
        <Route path="uniforms/issuances/:id/receipt" element={<Protected perm="uniforms:read"><UniformReceipt /></Protected>} />
        <Route path="uniforms/verify/:id" element={<Protected perm="uniforms:read"><UniformVerify /></Protected>} />
        <Route path="inventory" element={<Protected perm="inventory:read"><Inventory /></Protected>} />
        <Route path="inventory/purchases/:id/receipt" element={<Protected perm="inventory:read"><InventoryPurchaseReceipt /></Protected>} />
        <Route path="reports" element={<Protected perm="reports:read"><Reports /></Protected>} />
        <Route path="notifications" element={<Protected perm="notifications:read"><Notifications /></Protected>} />
        <Route path="audit" element={<Protected perm="audit:read"><AuditLog /></Protected>} />
        <Route path="users" element={<Protected perm="users:read"><Users /></Protected>} />
        <Route path="settings" element={<Protected perm="settings:read"><Settings /></Protected>} />
        <Route path="profile" element={<Profile />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
