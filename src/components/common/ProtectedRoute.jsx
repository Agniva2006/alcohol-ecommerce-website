import { Navigate, useLocation } from 'react-router-dom';
import useAuthStore from '../../store/authStore';

const LOGIN_BY_ROLE = {
  CUSTOMER: '/auth/login',
  RETAILER: '/retailer/login',
  RIDER: '/delivery/login',
  ADMIN: '/admin/login',
};

/**
 * Guards a route subtree.
 * @param {string[]} [roles] - allowed roles; omit for "any authenticated user".
 * @param {string} [loginPath] - where to send unauthenticated/wrong-role users.
 */
function ProtectedRoute({ children, roles, loginPath }) {
  const { isAuthenticated, user } = useAuthStore();
  const location = useLocation();

  const fallback = loginPath || (roles && roles.length === 1 ? LOGIN_BY_ROLE[roles[0]] : '/auth/login');

  if (!isAuthenticated || !user) {
    return <Navigate to={fallback} state={{ from: location.pathname }} replace />;
  }
  if (roles && roles.length && !roles.includes(user.role)) {
    const target = LOGIN_BY_ROLE[user.role] || '/';
    return <Navigate to={target} state={{ from: location.pathname }} replace />;
  }
  return children;
}

export default ProtectedRoute;
