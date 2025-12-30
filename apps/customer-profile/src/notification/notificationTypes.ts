export type NotificationChannel = "ZALO_ZNS" | "TELEGRAM";
export type NotificationStatus = "PENDING" | "SENT" | "FAILED";
export type NotificationType =
  | "LEAD_NEW"
  | "LEAD_DUPLICATE"
  | "TRACKING_SLA_EXCEEDED"
  | "PAYMENT_WAITING"
  | "PAYMENT_CONFIRMED";
