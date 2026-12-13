import axios from 'axios';

const TOKEN_KEY = 'auth_token';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
export const BACKEND_ORIGIN = import.meta.env.VITE_BACKEND_URL || API_BASE_URL.replace(/\/api\/?$/, '');

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const message = error.response?.data?.error || error.response?.data?.message || error.message || 'Something went wrong';
    if (status === 401 && !window.location.pathname.includes('/login')) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem('sipandsavor-auth');
    }
    return Promise.reject(Object.assign(new Error(message), { status, response: error.response }));
  },
);

export default api;
