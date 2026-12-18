import { apiClient } from './client';

export interface InAppNotification {
  id: string;
  eventType: string;
  title: string;
  body: string;
  targetUrl: string;
  isRead: boolean;
  createdAt: string;
}

export const notificationsApi = {
  getVapidPublicKey: () =>
    apiClient.get<{ publicKey: string | null }>(
      '/notifications/push/vapid-public-key',
    ),

  subscribePush: (payload: {
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent?: string;
  }) => apiClient.post('/notifications/push/subscribe', payload),

  deactivatePush: (endpoint: string) =>
    apiClient.post('/notifications/push/deactivate', { endpoint }),

  getInAppNotifications: (page = 1, limit = 20, unreadOnly = false) =>
    apiClient.get<{
      items: InAppNotification[];
      total: number;
      page: number;
      limit: number;
    }>('/notifications/in-app', {
      params: { page, limit, unreadOnly: unreadOnly ? 'true' : 'false' },
    }),

  markAsRead: (id: string) =>
    apiClient.patch(`/notifications/in-app/${id}/read`),
};
