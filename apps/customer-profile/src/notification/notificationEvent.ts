import type { NotificationType } from "./notificationTypes";
export type NotificationEvent = {
  type: NotificationType;
  leadId?: string | null;
  phone?: string | null;
  name?: string | null;
  email?: string | null;
  extra?: Record<string, unknown> | null;
};
