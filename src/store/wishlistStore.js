import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import api from '../api';

const useWishlistStore = create(
  persist(
    (set, get) => ({
      items: [],

      addItem: (product) => {
        set((state) => {
          if (state.items.find((item) => item.id === product.id)) return state;
          return { items: [...state.items, product] };
        });
        api.post('/wishlist', { brandId: product.id }).catch(() => null);
      },

      removeItem: (id) => {
        set((state) => ({
          items: state.items.filter((item) => item.id !== id),
        }));
        api.delete(`/wishlist/${id}`).catch(() => null);
      },

      // Merge server-side wishlist (by brand id) with the live catalog.
      hydrate: async (allProducts = []) => {
        try {
          const res = await api.get('/wishlist');
          const serverIds = res.data || [];
          const fromServer = allProducts.filter((p) => serverIds.includes(p.id));
          const localExtras = get().items.filter((p) => !serverIds.includes(p.id));
          set({ items: [...fromServer, ...localExtras] });
        } catch {
          // Guest / offline: local persisted wishlist still works.
        }
      },

      toggleItem: (product) => {
        const exists = get().items.find((item) => item.id === product.id);
        if (exists) {
          get().removeItem(product.id);
          return false;
        }
        get().addItem(product);
        return true;
      },

      isInWishlist: (id) => get().items.some((item) => item.id === id),

      clearWishlist: () => set({ items: [] }),
    }),
    { name: 'sipandsavor-wishlist' },
  ),
);

export default useWishlistStore;
