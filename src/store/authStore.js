import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import api from '../api';

const TOKEN_KEY = 'auth_token';

function applySession(set, data) {
  if (data?.token) localStorage.setItem(TOKEN_KEY, data.token);
  set({
    user: data?.user || null,
    isAuthenticated: Boolean(data?.user),
    loginStep: 'done',
    isLoading: false,
  });
}

const useAuthStore = create(
  persist(
    (set, get) => ({
      user: null,
      isAuthenticated: false,
      isAgeVerified: false,
      loginStep: 'phone',
      isLoading: false,

      verifyAge: () => set({ isAgeVerified: true }),
      resetAgeVerification: () => set({ isAgeVerified: false }),

      setSession: (user, token) => applySession(set, { user, token }),

      sendOtp: async (phone) => {
        set({ isLoading: true });
        try {
          const res = await api.post('/auth/send-otp', { phone });
          set({ loginStep: 'otp', isLoading: false });
          return res.data;
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      verifyOtp: async (otp, phone) => {
        set({ isLoading: true });
        try {
          const res = await api.post('/auth/verify-otp', { phone, otp });
          applySession(set, res.data);
          return res.data;
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      loginWithPassword: async ({ phone, email, password }) => {
        set({ isLoading: true });
        try {
          const res = await api.post('/auth/login', { phone, email, password });
          applySession(set, res.data);
          return res.data;
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      register: async (userData) => {
        set({ isLoading: true });
        try {
          const res = await api.post('/auth/register', userData);
          if (res.data?.token) applySession(set, res.data);
          set({ isLoading: false });
          return res.data;
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      fetchProfile: async () => {
        try {
          const res = await api.get('/auth/profile');
          set({ user: res.data, isAuthenticated: true });
          return res.data;
        } catch {
          return null;
        }
      },

      logout: () => {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem('retailerToken');
        localStorage.removeItem('adminToken');
        localStorage.removeItem('deliveryToken');
        set({ user: null, isAuthenticated: false, loginStep: 'phone' });
      },

      resetLoginStep: () => set({ loginStep: 'phone' }),

      updateProfile: async (data) => {
        try {
          const res = await api.put('/auth/profile', data);
          set({ user: res.data.user });
          return res.data.user;
        } catch {
          set((state) => ({ user: state.user ? { ...state.user, ...data } : null }));
          return get().user;
        }
      },

      addAddress: async (address) => {
        try {
          const res = await api.post('/auth/addresses', address);
          await get().fetchProfile();
          return res.data;
        } catch (error) {
          set((state) => {
            if (!state.user) return state;
            return { user: { ...state.user, addresses: [...(state.user.addresses || []), { ...address, id: `local-${Date.now()}` }] } };
          });
          throw error;
        }
      },

      removeAddress: async (id) => {
        try {
          await api.delete(`/auth/addresses/${id}`);
          await get().fetchProfile();
        } catch {
          set((state) => {
            if (!state.user) return state;
            return { user: { ...state.user, addresses: (state.user.addresses || []).filter((a) => a.id !== id) } };
          });
        }
      },
    }),
    {
      name: 'sipandsavor-auth',
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
        isAgeVerified: state.isAgeVerified,
      }),
    },
  ),
);

export default useAuthStore;
