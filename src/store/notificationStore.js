import { create } from 'zustand';
import api from '../api';

const useNotificationStore = create((set, get) => ({
  notifications: [],
  isLoading: false,

  fetchNotifications: async () => {
    set({ isLoading: true });
    try {
      const res = await api.get('/notifications');
      set({ notifications: res.data, isLoading: false });
      return res.data;
    } catch {
      set({ notifications: [], isLoading: false });
      return [];
    }
  },

  get unreadCount() {
    return get().notifications.filter((n) => !n.read).length;
  },

  markAsRead: async (id) => {
    set((state) => ({
      notifications: state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
    await api.patch(`/notifications/${id}/read`).catch(() => null);
  },

  markAllAsRead: async () => {
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true })),
    }));
    await api.patch('/notifications/read-all').catch(() => null);
  },

  addNotification: (notification) => {
    const id = Date.now();
    set((state) => ({
      notifications: [{ ...notification, id, read: false }, ...state.notifications],
    }));
  },

  removeNotification: (id) => {
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id),
    }));
  },

  clearAll: () => set({ notifications: [] }),
}));

export default useNotificationStore;
