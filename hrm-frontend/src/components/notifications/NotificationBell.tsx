import { useCallback, useEffect, useState } from 'react';
import { Bell, BellRing, Check } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  notificationsApi,
  type InAppNotification,
} from '../../api/notifications';
import { useAuth } from '../../context/AuthContext';
import { enableBrowserPush } from '../../utils/push';

export function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<InAppNotification[]>([]);
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await notificationsApi.getInAppNotifications(1, 10, false);
      setItems(res.data.items);
    } catch {
      // Non-blocking
    }
  }, [user]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const unreadCount = items.filter((n) => !n.isRead).length;

  const handleClickNotification = async (n: InAppNotification) => {
    if (!n.isRead) {
      await notificationsApi.markAsRead(n.id);
      setItems((prev) =>
        prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)),
      );
    }
    setOpen(false);
    if (n.targetUrl) {
      navigate(n.targetUrl);
    } else {
      navigate('/leave');
    }
  };

  const handleEnablePush = async () => {
    const res = await enableBrowserPush();
    if (res.ok) {
      setPushStatus('Desktop alerts enabled');
    } else if (res.reason === 'VAPID_NOT_CONFIGURED') {
      setPushStatus('Push not configured on server');
    } else if (res.reason === 'DENIED') {
      setPushStatus('Browser permission denied');
    } else {
      setPushStatus('Push unavailable');
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative inline-flex items-center justify-center rounded-lg p-2.5 min-h-[44px] min-w-[44px] text-slate-600 hover:bg-slate-100"
        aria-label="Notifications"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-lg z-50">
          <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
            <span className="text-sm font-semibold text-slate-900">
              Notifications
            </span>
            <button
              type="button"
              onClick={() => void handleEnablePush()}
              className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
            >
              <BellRing className="h-3.5 w-3.5" />
              Enable Alerts
            </button>
          </div>
          {pushStatus && (
            <p className="mb-2 text-xs text-slate-600">{pushStatus}</p>
          )}
          {items.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500">
              No notifications yet
            </p>
          ) : (
            <ul className="max-h-64 space-y-1.5 overflow-y-auto">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => void handleClickNotification(n)}
                    className={`w-full rounded-lg p-2.5 text-left text-sm transition ${
                      n.isRead
                        ? 'bg-white text-slate-600 hover:bg-slate-50'
                        : 'bg-blue-50/70 font-medium text-slate-900 hover:bg-blue-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>{n.title}</span>
                      {n.isRead && <Check className="h-3.5 w-3.5 text-green-600" />}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">{n.body}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
