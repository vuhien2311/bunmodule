import type { NotificationEvent } from "./notificationEvent";
export interface NotificationService {
  notify(event: NotificationEvent): Promise<void> | void;
  retry(log: any): Promise<void> | void;
}
