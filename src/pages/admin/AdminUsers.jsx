import { useEffect, useMemo, useState } from 'react';
import { Search, ShieldCheck, ShieldAlert, Users } from 'lucide-react';
import api from '../../api';
import { formatDate } from '../../utils/helpers';
import { cn } from '../../utils/helpers';

const ROLE_STYLES = {
  CUSTOMER: 'bg-blue-100 text-blue-700',
  RETAILER: 'bg-amber-100 text-amber-700',
  RIDER: 'bg-purple-100 text-purple-700',
  ADMIN: 'bg-red-100 text-red-700',
};

export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  useEffect(() => {
    api.get('/admin/users')
      .then((res) => setUsers(res.data))
      .catch((err) => console.error('Failed to fetch users:', err))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => users.filter((u) => {
    const q = query.toLowerCase();
    const matchesQ = !q || (u.name || '').toLowerCase().includes(q) || (u.phone || '').includes(q) || (u.email || '').toLowerCase().includes(q);
    const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
    return matchesQ && matchesRole;
  }), [users, query, roleFilter]);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-dark-200">
        <div>
          <h2 className="text-xl font-bold text-dark flex items-center gap-2"><Users className="w-5 h-5 text-primary" /> Platform Users</h2>
          <p className="text-dark-500 text-sm">{filtered.length} of {users.length} registered accounts</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, phone, email…"
              className="pl-10 pr-4 py-2 border border-dark-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary outline-none w-full sm:w-64"
            />
          </div>
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="px-3 py-2 border border-dark-300 rounded-lg focus:ring-2 focus:ring-primary outline-none">
            <option value="ALL">All roles</option>
            <option value="CUSTOMER">Customers</option>
            <option value="RETAILER">Retailers</option>
            <option value="RIDER">Riders</option>
            <option value="ADMIN">Admins</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-dark-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left min-w-[720px]">
            <thead className="bg-dark-50 border-b border-dark-200">
              <tr>{['User', 'Contact', 'Role', '21+ KYC', 'Orders', 'Joined'].map((h) => <th key={h} className="py-4 px-6 text-sm font-semibold text-dark-600">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-dark-100">
              {loading ? (
                <tr><td colSpan={6} className="py-10 text-center text-dark-400">Loading users…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="py-10 text-center text-dark-400">No users match your filters.</td></tr>
              ) : filtered.map((u) => (
                <tr key={u.id} className="hover:bg-dark-50/50 transition-colors">
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm">
                        {(u.name || '?').charAt(0).toUpperCase()}
                      </div>
                      <span className="font-medium text-dark">{u.name || 'Unnamed'}</span>
                    </div>
                  </td>
                  <td className="py-4 px-6 text-sm text-dark-500">+91 {u.phone}{u.email && <span className="block text-xs">{u.email}</span>}</td>
                  <td className="py-4 px-6"><span className={cn('px-2.5 py-1 rounded-full text-xs font-semibold', ROLE_STYLES[u.role] || 'bg-dark-100 text-dark-700')}>{u.role}</span></td>
                  <td className="py-4 px-6">
                    {u.isKycVerified
                      ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-700 bg-green-50 px-2.5 py-1 rounded-full"><ShieldCheck className="w-3.5 h-3.5" /> Verified {u.maskedAadhaar || ''}</span>
                      : <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 bg-red-50 px-2.5 py-1 rounded-full"><ShieldAlert className="w-3.5 h-3.5" /> Pending</span>}
                  </td>
                  <td className="py-4 px-6 text-sm text-dark-700">{u.orders}</td>
                  <td className="py-4 px-6 text-sm text-dark-500">{formatDate(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
