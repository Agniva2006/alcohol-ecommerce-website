import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';

import useAuthStore from './store/authStore';
import useProductStore from './store/productStore';
import Navbar from './components/layout/Navbar';
import Footer from './components/layout/Footer';
import DeliveryLayout from './components/layout/DeliveryLayout';
import AdminLayout from './components/layout/AdminLayout';
import AgeGateModal from './components/common/AgeGateModal';
import ProtectedRoute from './components/common/ProtectedRoute';
import ErrorBoundary from './components/common/ErrorBoundary';
import Toast from './components/common/Toast';
import LoadingSpinner from './components/common/LoadingSpinner';

const Home = lazy(() => import('./pages/Home'));
const ProductDetails = lazy(() => import('./pages/ProductDetails'));
const Cart = lazy(() => import('./pages/Cart'));
const Checkout = lazy(() => import('./pages/Checkout'));
const OrderTracking = lazy(() => import('./pages/OrderTracking'));
const OrderHistory = lazy(() => import('./pages/OrderHistory'));
const Wishlist = lazy(() => import('./pages/Wishlist'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Profile = lazy(() => import('./pages/Profile'));
const Search = lazy(() => import('./pages/Search'));
const Sommelier = lazy(() => import('./pages/Sommelier'));
const NotFound = lazy(() => import('./pages/NotFound'));
const Policies = lazy(() => import('./pages/Policies'));
const Login = lazy(() => import('./pages/auth/Login'));
const Register = lazy(() => import('./pages/auth/Register'));

const RetailerLogin = lazy(() => import('./pages/retailer/RetailerLogin'));
const Dashboard = lazy(() => import('./pages/retailer/Dashboard'));
const ManageInventory = lazy(() => import('./pages/retailer/ManageInventory'));
const ManageOrders = lazy(() => import('./pages/retailer/ManageOrders'));
const Analytics = lazy(() => import('./pages/retailer/Analytics'));
const Offers = lazy(() => import('./pages/retailer/Offers'));
const RetailerNotifications = lazy(() => import('./pages/retailer/RetailerNotifications'));

const DeliveryLogin = lazy(() => import('./pages/delivery/DeliveryLogin'));
const DeliveryDashboard = lazy(() => import('./pages/delivery/DeliveryDashboard'));
const DeliveryHistory = lazy(() => import('./pages/delivery/DeliveryHistory'));
const DeliveryEarnings = lazy(() => import('./pages/delivery/DeliveryEarnings'));

const AdminLogin = lazy(() => import('./pages/admin/AdminLogin'));
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const ManageRetailers = lazy(() => import('./pages/admin/ManageRetailers'));
const ManageDeliveries = lazy(() => import('./pages/admin/ManageDeliveries'));
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers'));
const AdminReports = lazy(() => import('./pages/admin/AdminReports'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}

function PageLoader() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <LoadingSpinner size="lg" text="Loading..." />
    </div>
  );
}

function CustomerLayout({ children }) {
  return (
    <div className="min-h-screen flex flex-col bg-dark-100">
      {import.meta.env.VITE_DEMO_MODE === 'true' && (
        <div role="status" className="bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-950">
          Portfolio demo only. Payments use Razorpay test mode; no real alcohol orders are accepted.
        </div>
      )}
      <Navbar />
      <main className="flex-grow">{children}</main>
      <Footer />
    </div>
  );
}

const L = (node) => <Suspense fallback={<PageLoader />}>{node}</Suspense>;
const cust = (node) => <CustomerLayout>{L(node)}</CustomerLayout>;
const guard = (roles, node, loginPath) => (
  <ProtectedRoute roles={roles} loginPath={loginPath}>{node}</ProtectedRoute>
);

function App() {
  const isAgeVerified = useAuthStore((s) => s.isAgeVerified);
  const verifyAge = useAuthStore((s) => s.verifyAge);
  const fetchProducts = useProductStore((s) => s.fetchProducts);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  if (!isAgeVerified) {
    return (
      <>
        <AgeGateModal onVerify={verifyAge} />
        <Toast />
      </>
    );
  }

  return (
    <Router>
      <ScrollToTop />
      <Toast />
      <ErrorBoundary>
        <Routes>
          {/* ── Customer (public browsing) ── */}
          <Route path="/" element={cust(<Home />)} />
          <Route path="/product/:id" element={cust(<ProductDetails />)} />
          <Route path="/search" element={cust(<Search />)} />
          <Route path="/ai-sommelier" element={cust(<Sommelier />)} />
          <Route path="/auth/login" element={cust(<Login />)} />
          <Route path="/auth/register" element={cust(<Register />)} />
          <Route path="/terms" element={cust(<Policies />)} />
          <Route path="/privacy" element={cust(<Policies />)} />
          <Route path="/refund-policy" element={cust(<Policies />)} />

          {/* ── Customer (authenticated) ── */}
          <Route path="/cart" element={cust(<Cart />)} />
          <Route path="/checkout" element={cust(guard(undefined, <Checkout />))} />
          <Route path="/order-tracking" element={cust(guard(undefined, <OrderTracking />))} />
          <Route path="/order-history" element={cust(guard(undefined, <OrderHistory />))} />
          <Route path="/wishlist" element={cust(guard(undefined, <Wishlist />))} />
          <Route path="/notifications" element={cust(guard(undefined, <Notifications />))} />
          <Route path="/profile" element={cust(guard(undefined, <Profile />))} />

          {/* ── Retailer ── */}
          <Route path="/retailer/login" element={L(<RetailerLogin />)} />
          <Route path="/retailer/dashboard" element={guard(['RETAILER', 'ADMIN'], L(<Dashboard />))} />
          <Route path="/retailer/inventory" element={guard(['RETAILER', 'ADMIN'], L(<ManageInventory />))} />
          <Route path="/retailer/orders" element={guard(['RETAILER', 'ADMIN'], L(<ManageOrders />))} />
          <Route path="/retailer/analytics" element={guard(['RETAILER', 'ADMIN'], L(<Analytics />))} />
          <Route path="/retailer/offers" element={guard(['RETAILER', 'ADMIN'], L(<Offers />))} />
          <Route path="/retailer/notifications" element={guard(['RETAILER', 'ADMIN'], L(<RetailerNotifications />))} />

          {/* ── Delivery ── */}
          <Route path="/delivery/login" element={L(<DeliveryLogin />)} />
          <Route path="/delivery/dashboard" element={guard(['RIDER', 'ADMIN'], <DeliveryLayout title="Dashboard">{L(<DeliveryDashboard />)}</DeliveryLayout>)} />
          <Route path="/delivery/active" element={guard(['RIDER', 'ADMIN'], <DeliveryLayout title="Active Deliveries">{L(<DeliveryDashboard />)}</DeliveryLayout>)} />
          <Route path="/delivery/history" element={guard(['RIDER', 'ADMIN'], <DeliveryLayout title="History">{L(<DeliveryHistory />)}</DeliveryLayout>)} />
          <Route path="/delivery/earnings" element={guard(['RIDER', 'ADMIN'], <DeliveryLayout title="Earnings">{L(<DeliveryEarnings />)}</DeliveryLayout>)} />

          {/* ── Admin ── */}
          <Route path="/admin/login" element={L(<AdminLogin />)} />
          <Route path="/admin/dashboard" element={guard(['ADMIN'], <AdminLayout title="Dashboard">{L(<AdminDashboard />)}</AdminLayout>)} />
          <Route path="/admin/retailers" element={guard(['ADMIN'], <AdminLayout title="Retailers">{L(<ManageRetailers />)}</AdminLayout>)} />
          <Route path="/admin/deliveries" element={guard(['ADMIN'], <AdminLayout title="Deliveries">{L(<ManageDeliveries />)}</AdminLayout>)} />
          <Route path="/admin/users" element={guard(['ADMIN'], <AdminLayout title="Users">{L(<AdminUsers />)}</AdminLayout>)} />
          <Route path="/admin/reports" element={guard(['ADMIN'], <AdminLayout title="Reports">{L(<AdminReports />)}</AdminLayout>)} />

          <Route path="*" element={cust(<NotFound />)} />
        </Routes>
      </ErrorBoundary>
    </Router>
  );
}

export default App;
