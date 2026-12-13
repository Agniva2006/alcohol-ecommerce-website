import { useEffect, useState } from 'react';
import { BadgePercent, Loader2, Save, Tag, X } from 'lucide-react';
import RetailerLayout from '../../components/layout/RetailerLayout';
import api from '../../api';
import useToastStore from '../../store/toastStore';
import { formatCurrency } from '../../utils/helpers';

/**
 * Offers & Discounts — retailer sets an offer price (customPrice) per product.
 * Excise rule enforced in UI: offer price must be > 0 and ≤ MRP.
 * Clearing the offer restores full MRP.
 */
export default function Offers() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState(null);
  const toast = useToastStore();

  const fetchProducts = async () => {
    try {
      const res = await api.get('/retailer/inventory');
      setProducts(res.data);
      const initial = {};
      for (const p of res.data) initial[p.id] = p.customPrice ?? '';
      setDrafts(initial);
    } catch (error) {
      toast.error(error.message || 'Failed to load inventory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const saveOffer = async (product, rawValue) => {
    const value = rawValue === '' || rawValue === null ? null : Number(rawValue);
    if (value !== null && (!Number.isFinite(value) || value <= 0 || value > product.mrp)) {
      toast.error(`Offer price for ${product.name} must be between ₹1 and MRP ${formatCurrency(product.mrp)}`);
      return;
    }
    setSavingId(product.id);
    try {
      await api.post('/retailer/inventory/update', { brandId: product.id, customPrice: value });
      toast.success(value === null ? `Offer removed — ${product.name} back at MRP` : `Offer live: ${product.name} at ${formatCurrency(value)}`);
      await fetchProducts();
    } catch (error) {
      toast.error(error.message || 'Failed to save offer');
    } finally {
      setSavingId(null);
    }
  };

  const liveOffers = products.filter((p) => p.discount > 0);

  return (
    <RetailerLayout title="Offers & Discounts">
      <div className="animate-fade-in">
        <div className="bg-gradient-to-r from-primary-900 to-primary-700 rounded-2xl p-6 text-white shadow-premium mb-6">
          <p className="text-primary-200 text-sm font-medium flex items-center gap-1.5"><BadgePercent className="w-4 h-4" /> Live offers</p>
          <h2 className="text-3xl font-display font-bold mt-1">{liveOffers.length} product{liveOffers.length === 1 ? '' : 's'} on offer</h2>
          <p className="text-primary-200 text-sm mt-1">Offer prices apply instantly storefront-wide. Excise MRP is the ceiling — offers can only go below it.</p>
        </div>

        {loading ? (
          <p className="flex items-center gap-2 text-dark-400 py-10 justify-center"><Loader2 className="w-5 h-5 animate-spin" /> Loading inventory…</p>
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
            {products.map((p) => (
              <div key={p.id} className="bg-white rounded-2xl border border-dark-100 shadow-card p-4">
                <div className="flex gap-3 mb-3">
                  <img src={p.image} alt={p.name} className="w-14 h-14 rounded-xl object-cover bg-dark-50" onError={(e) => { e.currentTarget.src = '/images/placeholder.svg'; }} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-dark-900 text-sm truncate">{p.name}</p>
                    <p className="text-xs text-dark-400">{p.category} · {p.volume}</p>
                    <p className="text-xs mt-0.5">
                      <span className="text-dark-400">MRP </span>
                      <span className="font-medium text-dark-700">{formatCurrency(p.mrp)}</span>
                      {p.discount > 0 && (
                        <span className="ml-2 inline-flex items-center gap-0.5 bg-green-50 text-green-700 font-bold px-1.5 py-0.5 rounded text-[11px]">
                          <Tag className="w-3 h-3" /> {p.discount}% OFF · {formatCurrency(p.price)}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-400 text-sm">₹</span>
                    <input
                      type="number"
                      min="1"
                      max={p.mrp}
                      value={drafts[p.id] ?? ''}
                      onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                      placeholder={`Offer ≤ ${p.mrp}`}
                      className="w-full pl-7 pr-3 py-2.5 border border-dark-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                    />
                  </div>
                  <button
                    onClick={() => saveOffer(p, drafts[p.id])}
                    disabled={savingId === p.id}
                    className="inline-flex items-center gap-1.5 bg-primary text-white px-3.5 py-2.5 rounded-xl text-sm font-medium hover:bg-primary-800 transition disabled:opacity-50"
                  >
                    {savingId === p.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Save
                  </button>
                  {p.discount > 0 && (
                    <button
                      onClick={() => saveOffer(p, '')}
                      disabled={savingId === p.id}
                      title="Remove offer (back to MRP)"
                      className="inline-flex items-center px-3 py-2.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 transition disabled:opacity-50"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </RetailerLayout>
  );
}
