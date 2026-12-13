import { useEffect, useState } from 'react';
import { Download, IndianRupee, Landmark, ShoppingCart, Sparkles, TrendingUp } from 'lucide-react';
import api from '../../api';
import { formatCurrency, formatNumber } from '../../utils/helpers';

export default function AdminReports() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/admin/reports')
      .then((res) => setReport(res.data))
      .catch((err) => console.error('Failed to fetch reports:', err))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-dark-400 py-10 text-center"> crunching the numbers…</p>;
  if (!report) return <p className="text-red-500 py-10 text-center">Could not load reports. Please refresh.</p>;

  const maxRevenue = Math.max(1, ...report.revenueByDay.map((d) => d.revenue));
  const forecast = report.forecast || {};

  const exportCsv = () => {
    const rows = [['day', 'revenue', 'orders'], ...report.revenueByDay.map((d) => [d.day, Math.round(d.revenue), d.orders])];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sip-and-savor-revenue.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-dark-200">
        <div>
          <h2 className="text-xl font-bold text-dark">Excise & Revenue Reports</h2>
          <p className="text-dark-500 text-sm">Live GMV, state excise collected, and category mix.</p>
        </div>
        <button onClick={exportCsv} className="inline-flex items-center gap-2 bg-primary text-white px-4 py-2.5 rounded-xl font-medium hover:bg-primary-800 transition">
          <Download className="w-4 h-4" /> Export CSV
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-dark-200 p-5 shadow-sm">
          <p className="text-sm text-dark-500 flex items-center gap-1"><IndianRupee className="w-4 h-4" /> Total GMV</p>
          <p className="text-2xl font-display font-bold text-dark mt-1">{formatCurrency(report.totalGMV)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-dark-200 p-5 shadow-sm">
          <p className="text-sm text-dark-500 flex items-center gap-1"><Landmark className="w-4 h-4" /> State Excise Collected</p>
          <p className="text-2xl font-display font-bold text-dark mt-1">{formatCurrency(report.exciseCollected)}</p>
        </div>
        <div className="bg-gradient-to-br from-primary to-primary-800 rounded-2xl p-5 shadow-premium text-white">
          <p className="text-sm text-primary-100 flex items-center gap-1"><Sparkles className="w-4 h-4" /> AI Forecast · next 7 days</p>
          <p className="text-2xl font-display font-bold mt-1">
            {forecast.horizon?.length ? formatCurrency(forecast.horizon.reduce((s, h) => s + h.predictedSales, 0)) : '—'}
          </p>
          <p className="text-primary-100 text-xs mt-1">
            {forecast.confidence ? `${forecast.confidence} confidence${forecast.trendPerDay ? ` · trend ${forecast.trendPerDay > 0 ? '+' : ''}${formatCurrency(forecast.trendPerDay)}/day` : ''}` : forecast.note || ''}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white rounded-2xl border border-dark-200 p-6 shadow-sm">
          <h3 className="font-display font-bold text-dark mb-5 flex items-center gap-2"><TrendingUp className="w-4 h-4 text-primary" /> Revenue by day</h3>
          {report.revenueByDay.length === 0 ? <p className="text-dark-400 text-sm">No orders yet.</p> : (
            <div className="flex items-end gap-2 h-44 overflow-x-auto pb-1">
              {report.revenueByDay.slice(-21).map((d) => (
                <div key={d.day} className="flex flex-col items-center gap-1 min-w-[34px] group">
                  <span className="text-[10px] text-dark-400 opacity-0 group-hover:opacity-100 transition">{formatCurrency(d.revenue)}</span>
                  <div className="w-6 rounded-t-md bg-gradient-to-t from-primary to-primary-400 group-hover:from-primary-800 group-hover:to-primary-500 transition-all" style={{ height: `${Math.max(4, (d.revenue / maxRevenue) * 130)}px` }} />
                  <span className="text-[10px] text-dark-400">{d.day.slice(5)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-dark-200 p-6 shadow-sm">
          <h3 className="font-display font-bold text-dark mb-4 flex items-center gap-2"><ShoppingCart className="w-4 h-4 text-primary" /> Orders by status</h3>
          <div className="space-y-3">
            {report.ordersByStatus.map((s) => (
              <div key={s.status} className="flex items-center justify-between text-sm">
                <span className="font-medium text-dark-700">{s.status}</span>
                <span className="font-bold text-dark">{formatNumber(s.count)}</span>
              </div>
            ))}
            {report.ordersByStatus.length === 0 && <p className="text-dark-400 text-sm">No orders yet.</p>}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-dark-200 overflow-hidden shadow-sm">
          <h3 className="font-display font-bold text-dark px-6 pt-5 pb-3">Revenue by category</h3>
          <table className="w-full text-sm">
            <thead className="bg-dark-50 border-y border-dark-100"><tr><th className="text-left py-2.5 px-6 font-semibold text-dark-600">Category</th><th className="text-right py-2.5 px-6 font-semibold text-dark-600">Bottles</th><th className="text-right py-2.5 px-6 font-semibold text-dark-600">Revenue</th></tr></thead>
            <tbody className="divide-y divide-dark-100">
              {report.revenueByCategory.map((c) => (
                <tr key={c.category}><td className="py-3 px-6 capitalize font-medium text-dark">{c.category}</td><td className="py-3 px-6 text-right">{formatNumber(c.quantity)}</td><td className="py-3 px-6 text-right font-semibold">{formatCurrency(c.revenue)}</td></tr>
              ))}
              {report.revenueByCategory.length === 0 && <tr><td colSpan={3} className="py-6 px-6 text-center text-dark-400">No sales yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="bg-white rounded-2xl border border-dark-200 overflow-hidden shadow-sm">
          <h3 className="font-display font-bold text-dark px-6 pt-5 pb-3">Revenue by shop</h3>
          <table className="w-full text-sm">
            <thead className="bg-dark-50 border-y border-dark-100"><tr><th className="text-left py-2.5 px-6 font-semibold text-dark-600">Shop</th><th className="text-right py-2.5 px-6 font-semibold text-dark-600">Orders</th><th className="text-right py-2.5 px-6 font-semibold text-dark-600">Revenue</th></tr></thead>
            <tbody className="divide-y divide-dark-100">
              {report.revenueByShop.map((s) => (
                <tr key={s.shopId}><td className="py-3 px-6 font-medium text-dark">{s.name}</td><td className="py-3 px-6 text-right">{formatNumber(s.orders)}</td><td className="py-3 px-6 text-right font-semibold">{formatCurrency(s.revenue)}</td></tr>
              ))}
              {report.revenueByShop.length === 0 && <tr><td colSpan={3} className="py-6 px-6 text-center text-dark-400">No sales yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
