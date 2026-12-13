import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import api from '../api';

const useOrderStore = create(
  persist(
    (set, get) => ({
      orders: [],
      activeOrder: null,
      trackingStep: 1,

      fetchOrders: async () => {
        try {
          const res = await api.get('/orders');
          const formatted = res.data.map(o => ({
            id: o.id,
            orderNumber: o.orderNumber,
            date: new Date(o.createdAt).toISOString().split('T')[0],
            status: o.status === 'DELIVERED' ? 'delivered' : o.status === 'CANCELLED' ? 'cancelled' : o.status === 'PENDING_PAYMENT' ? 'pending' : 'confirmed',
            rawStatus: o.status,
            total: o.totalAmount,
            deliveryFee: o.deliveryFee ?? 40,
            platformFee: o.platformFee ?? 20,
            paymentMethod: o.paymentMethod || 'Online Payment (Razorpay)',
            address: o.deliveryAddress,
            items: (o.items || []).map(i => ({
              productId: i.brandId,
              name: i.brand?.name || `Product ${i.brandId}`,
              quantity: i.quantity,
              price: i.unitPrice ?? i.price,
              volume: i.brand?.size,
              image: i.brand?.imageUrl,
            }))
          }));
          set({ orders: formatted });
        } catch (error) {
          console.error('Failed to fetch orders:', error);
        }
      },

      // ─── Place a new order ─────────────────────────────────────
      placeOrder: async ({ items, address, paymentMethod, summary, customerId, deliveryLat, deliveryLng }) => {
        const orderPayload = {
          customerId: customerId || undefined,
          shopId: items[0]?.storeId || 'SH-JPG-001',
          items: items.map(item => ({
            brandId: item.id,
            quantity: item.quantity,
            price: item.price
          })),
          deliveryAddress: typeof address === 'string' ? address : address?.address || '',
          deliveryLat: deliveryLat ?? (typeof address === 'object' ? address?.lat : undefined) ?? 26.5520,
          deliveryLng: deliveryLng ?? (typeof address === 'object' ? address?.lng : undefined) ?? 88.7230,
          paymentMethod,
        };

        try {
          const res = await api.post('/orders', orderPayload);
          
          const newOrder = {
            id: res.data.id || res.data.order?.id || Math.random().toString(36).substring(7),
            orderNumber: res.data.order?.orderNumber,
            deliveryOtp: res.data.deliveryOtp || null,
            date: new Date().toISOString().split('T')[0],
            status: 'pending',
            total: summary.total,
            deliveryFee: summary.deliveryFee,
            platformFee: summary.platformFee,
            paymentMethod,
            address,
            items: items.map((item) => ({
              productId: item.id,
              name: item.name,
              quantity: item.quantity,
              price: item.price,
              volume: item.volume,
            })),
          };

          set((state) => ({
            orders: [newOrder, ...state.orders],
            activeOrder: newOrder,
            trackingStep: 1,
          }));

          return newOrder.id;
        } catch (error) {
          console.error('Failed to place order:', error);
          throw error;
        }
      },

      // ─── Update tracking ───────────────────────────────────────
      markOrderPaid: (orderId) => set((state) => ({
        orders: state.orders.map((order) => order.id === orderId ? { ...order, status: 'confirmed' } : order),
        activeOrder: state.activeOrder?.id === orderId ? { ...state.activeOrder, status: 'confirmed' } : state.activeOrder,
      })),

      advanceTracking: () => {
        set((state) => ({
          trackingStep: Math.min(state.trackingStep + 1, 4),
        }));
      },

      setTrackingStep: (step) => set({ trackingStep: step }),

      // ─── Cancel order ──────────────────────────────────────────
      cancelOrder: async (orderId) => {
        set((state) => ({
          orders: state.orders.map((o) =>
            o.id === orderId ? { ...o, status: 'cancelled' } : o
          ),
          activeOrder:
            state.activeOrder?.id === orderId
              ? { ...state.activeOrder, status: 'cancelled' }
              : state.activeOrder,
        }));
        await api.put(`/orders/${orderId}/cancel`).catch(() => null);
      },

      // ─── Get orders by status ──────────────────────────────────
      getOrdersByStatus: (status) => {
        if (!status || status === 'all') return get().orders;
        return get().orders.filter((o) => o.status === status);
      },

      // ─── Clear active order ────────────────────────────────────
      clearActiveOrder: () => set({ activeOrder: null, trackingStep: 0 }),
    }),
    {
      name: 'sipandsavor-orders',
      partialize: (state) => ({ orders: state.orders }),
    }
  )
);

export default useOrderStore;
