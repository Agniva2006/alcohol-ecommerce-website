import { useEffect, useState } from 'react';
import { Bike, IndianRupee, TrendingUp } from 'lucide-react';
import api from '../../api';
import { formatCurrency, formatNumber } from '../../utils/helpers';

export default function DeliveryEarnings() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/delivery/earnings')
      .then((res) => setData(res.data))
      .catch((err) => console.error('Failed to fetch earnings:', err))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-dark-400 py-10 text-center">Loading earnings…</p>;

  const daily = data?.daily || [];
  const max = Math.max(1, ...daily.map((d) => d.earnings));

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-primary to-primary-800 rounded-2xl p-6 text-white shadow-premium">
          <p className="text-primary-100 text-sm flex items-center gap-1"><IndianRupee className="w-4 h-4" /> Total earnings</p>
          <p className="text-3xl font-display font-bold mt-1">{formatCurrency(data?.totalEarnings || 0)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-dark-200 p-6 shadow-sm">
          <p className="text-sm text-dark-500 flex items-center gap-1"><Bike className="w-4 h-4" /> Completed deliveries</p>
          <p className="text-3xl font-display font-bold text-dark mt-1">{formatNumber(data?.totalDeliveries || 0)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-dark-200 p-6 shadow-sm">
          <p className="text-sm text-dark-500 flex items-center gap-1"><TrendingUp className="w-4 h-4" /> Payout per delivery</p>
          <p className="text-3xl font-display font-bold text-dark mt-1">{formatCurrency(data?.payoutPerDelivery || 45)}</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-dark-200 p-6 shadow-sm">
        <h3 className="font-display font-bold text-dark mb-5">Earnings by day</h3>
        {daily.length === 0 ? (
          <p className="text-dark-400 text-sm">No completed deliveries yet — accepted jobs you deliver will appear here with ₹45 payouts.</p>
        ) : (
          <div className="space-y-3">
            {daily.map((d) => (
              <div key={d.day} className="flex items-center gap-3 text-sm">
                <span className="w-24 text-dark-500 font-medium">{d.day}</span>
                <div className="flex-1 h-2.5 bg-dark-100 rounded-full overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-primary to-accent rounded-full" style={{ width: `${(d.earnings / max) * 100}%` }} />
                </div>
                <span className="w-36 text-right text-dark-600">{d.deliveries} deliveries · <strong className="text-dark">{formatCurrency(d.earnings)}</strong></span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
