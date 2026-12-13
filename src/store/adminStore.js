import { create } from 'zustand';
import api from '../api';

const useAdminStore = create((set, get) => ({
  retailers: [],
  metrics: {
    totalRevenue: 0,
    activeDeliveries: 0,
    totalOrders: 0,
    activeRetailers: 0,
  },

  fetchAdminData: async () => {
    try {
      const [mRes, sRes] = await Promise.all([
        api.get('/admin/metrics'),
        api.get('/admin/shops')
      ]);
      set({
        metrics: mRes.data,
        retailers: sRes.data
      });
    } catch (error) {
      console.error('Failed to fetch admin data:', error);
    }
  },
  
  updateRetailerStatus: async (retailerId, newStatus) => {
    try {
      await api.patch(`/admin/shops/${retailerId}`, { status: newStatus });
      get().fetchAdminData();
    } catch (error) {
      console.error('Failed to update shop status:', error);
    }
  },
}));

export default useAdminStore;
