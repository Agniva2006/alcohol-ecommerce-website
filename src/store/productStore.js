import { create } from 'zustand';
import api from '../api';

const useProductStore = create((set, get) => ({
  products: [],
  isLoading: false,
  error: null,

  fetchProducts: async () => {
    set({ isLoading: true, error: null });
    try {
      const res = await api.get('/products');
      if (!Array.isArray(res.data)) throw new Error('The catalog response was invalid.');
      set({ products: res.data, isLoading: false });
    } catch (error) {
      console.error('Failed to fetch products', error);
      set({ isLoading: false, error: error.message || 'Could not load the product catalog.' });
    }
  },

  getProductById: (id) => {
    return get().products.find(p => String(p.id) === String(id));
  }
}));

export default useProductStore;
