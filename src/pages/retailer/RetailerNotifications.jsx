import { useEffect } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import RetailerLayout from '../../components/layout/RetailerLayout';
import useNotificationStore from '../../store/notificationStore';

export default function RetailerNotifications() {
  const notifications = useNotificationStore((s) => s.notifications);
  const markAsRead = useNotificationStore((s) => s.markAsRead);
  const markAllAsRead = useNotificationStore((s) => s.markAllAsRead);
  const fetchNotifications = useNotificationStore((s) => s.fetchNotifications);
  const unreadCount = useNotificationStore((s) => s.unreadCount);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  return (
    <RetailerLayout title="Notifications">
      <div className="max-w-2xl mx-auto animate-fade-in">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-xl font-display font-bold text-dark-900">Notifications</h2>
            {unreadCount > 0 && <p className="text-dark-500 text-sm mt-0.5">{unreadCount} unread</p>}
          </div>
          {unreadCount > 0 && (
            <button onClick={markAllAsRead} className="inline-flex items-center gap-1.5 text-primary font-medium text-sm hover:underline">
              <CheckCheck className="w-4 h-4" /> Mark all read
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dark-100 shadow-card p-10 text-center">
            <div className="w-20 h-20 bg-primary-50 rounded-full flex items-center justify-center mx-auto mb-4">
              <Bell className="w-9 h-9 text-primary-300" />
            </div>
            <h3 className="font-display font-bold text-dark-900 mb-1">All caught up</h3>
            <p className="text-dark-500 text-sm">New-order alerts and excise updates for your shop will appear here.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {notifications.map((notif) => (
              <button
                key={notif.id}
                onClick={() => markAsRead(notif.id)}
                className={`w-full text-left p-4 rounded-xl transition-all ${
                  !notif.read
                    ? 'bg-primary-50 border-l-4 border-l-primary shadow-card'
                    : 'bg-white border border-dark-200/50 hover:bg-dark-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className={`text-sm ${!notif.read ? 'font-bold text-dark-900' : 'font-medium text-dark-700'}`}>{notif.title}</h3>
                  <span className="text-xs text-dark-400 flex-shrink-0">
                    {notif.createdAt ? new Date(notif.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}
                  </span>
                </div>
                <p className="text-sm text-dark-500 mt-1">{notif.message}</p>
                {!notif.read && <div className="w-2 h-2 bg-primary rounded-full mt-2" />}
              </button>
            ))}
          </div>
        )}
      </div>
    </RetailerLayout>
  );
}
