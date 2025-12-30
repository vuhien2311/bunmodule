import { eventBus } from "../events/eventBus";
import type {
  LeadCreatedEvent,
  LeadDuplicateEvent,
  MilestoneSlaExceededEvent,
  PaymentConfirmedEvent,
  PaymentWaitingEvent,
} from "../events/types";
import { TelegramNotifier } from "../integration/telegramNotifier";
import type { NotificationEvent } from "./notificationEvent";
import { TelegramNotificationService } from "./telegramNotificationService";
import { ZaloZnsService } from "./zaloZnsService";

let registered = false;

export function registerNotificationHandlers() {
  if (registered) return;
  registered = true;

  const notificationService = new TelegramNotificationService(
    new TelegramNotifier(),
    new ZaloZnsService()
  );

  eventBus.on("leadCreated", (event: LeadCreatedEvent) => {
    const notification: NotificationEvent = {
      type: "LEAD_NEW",
      leadId: event.leadId,
      phone: event.phone,
      name: event.name,
      email: event.email,
    };

    void notificationService.notify(notification);
  });

  eventBus.on("leadDuplicate", (event: LeadDuplicateEvent) => {
    const notification: NotificationEvent = {
      type: "LEAD_DUPLICATE",
      leadId: event.leadId,
      phone: event.phone,
      name: event.name,
    };

    void notificationService.notify(notification);
  });

  eventBus.on("milestoneSlaExceeded", (event: MilestoneSlaExceededEvent) => {
    const notification: NotificationEvent = {
      type: "TRACKING_SLA_EXCEEDED",
      leadId: event.leadId,
      phone: event.phone,
      name: event.name,
      extra: {
        milestone: event.milestoneCode,
        deadline: event.deadline,
      },
    };

    void notificationService.notify(notification);
  });

  eventBus.on("paymentWaiting", (event: PaymentWaitingEvent) => {
    const notification: NotificationEvent = {
      type: "PAYMENT_WAITING",
      leadId: event.leadId,
      phone: event.phone,
      name: event.name,
      extra: {
        package: event.packageCode,
        addons: event.addons,
      },
    };

    void notificationService.notify(notification);
  });

  eventBus.on("paymentConfirmed", (event: PaymentConfirmedEvent) => {
    const notification: NotificationEvent = {
      type: "PAYMENT_CONFIRMED",
      leadId: event.leadId,
      phone: event.phone,
      name: event.name,
      extra: {
        package: event.packageCode,
        addons: event.addons,
      },
    };

    void notificationService.notify(notification);
  });
}
