import { prisma } from "@packages/database";
import { TelegramNotifier } from "../integration/telegramNotifier";
import type { NotificationEvent } from "./notificationEvent";
import type {
  NotificationChannel,
  NotificationStatus,
  NotificationType,
} from "./notificationTypes";
import type { NotificationService } from "./notificationService";
import { ZaloZnsService } from "./zaloZnsService";

export class TelegramNotificationService implements NotificationService {
  constructor(
    private telegramNotifier: TelegramNotifier,
    private zaloZnsService: ZaloZnsService
  ) {}

  async notify(event: NotificationEvent) {
    if (!event?.type) return;

    const message = this.buildMessage(event);
    let logRow = await prisma.notification_logs.create({
      data: {
        id: crypto.randomUUID(),
        lead_id: event.leadId ?? null,
        channel: "TELEGRAM" as NotificationChannel,
        event_type: event.type,
        recipient: "TELEGRAM_CHAT",
        content_preview: message ?? "",
        status: "PENDING" as NotificationStatus,
        created_at: new Date(),
      },
    });

    try {
      if (message && message.trim()) {
        await this.telegramNotifier.sendMessage(message);
      }

      logRow = await prisma.notification_logs.update({
        where: { id: logRow.id },
        data: {
          status: "SENT" as NotificationStatus,
          sent_at: new Date(),
        },
      });
    } catch (err: any) {
      await prisma.notification_logs.update({
        where: { id: logRow.id },
        data: {
          status: "FAILED" as NotificationStatus,
          error_message: err?.message ?? "Failed to send Telegram message",
        },
      });
    }

    if (event.type === "LEAD_NEW") {
      await this.zaloZnsService.notifyZalo(
        event.leadId ?? null,
        event.phone ?? null,
        "EVENT_WELCOME",
        {
          customer_name: this.n(event.name),
          phone: this.n(event.phone),
        }
      );
    }
  }

  async retry(log: any) {
    if (String(log?.channel ?? "") !== "TELEGRAM") return;

    try {
      await this.telegramNotifier.sendMessage(log?.content_preview ?? "");
      await prisma.notification_logs.update({
        where: { id: log.id },
        data: {
          status: "SENT" as NotificationStatus,
          sent_at: new Date(),
        },
      });
    } catch (err: any) {
      await prisma.notification_logs.update({
        where: { id: log.id },
        data: {
          status: "FAILED" as NotificationStatus,
          error_message: err?.message ?? "Retry failed",
        },
      });
    }
  }

  private buildMessage(event: NotificationEvent) {
    switch (event.type as NotificationType) {
      case "LEAD_NEW":
        return this.formatLeadNew(event);
      case "LEAD_DUPLICATE":
        return this.formatLeadDuplicate(event);
      case "TRACKING_SLA_EXCEEDED":
        return this.formatSlaExceeded(event);
      case "PAYMENT_WAITING":
        return this.formatPaymentWaiting(event);
      case "PAYMENT_CONFIRMED":
        return this.formatPaymentConfirmed(event);
      default:
        return "";
    }
  }

  private formatLeadNew(event: NotificationEvent) {
    return `🚀 KHÁCH HÀNG MỚI ĐĂNG KÝ
👤 Tên: ${this.n(event.name)}
📞 SĐT: ${this.n(event.phone)}
📧 Email: ${this.n(event.email)}`;
  }

  private formatLeadDuplicate(event: NotificationEvent) {
    return `⚠️ CẢNH BÁO: KHÁCH HÀNG TRÙNG LẶP
👤 Tên: ${this.n(event.name)}
📞 SĐT: ${this.n(event.phone)}
ℹ️ Khách hàng này đã tồn tại trên hệ thống.`;
  }

  private formatSlaExceeded(event: NotificationEvent) {
    const milestone = event.extra?.milestone ?? "N/A";
    const deadline = event.extra?.deadline ?? "N/A";

    return `🚨 CẢNH BÁO QUÁ HẠN XỬ LÝ (SLA)
📌 Bước: ${this.n(milestone)}
👤 Khách: ${this.n(event.name)} (${this.n(event.phone)})
⏳ Deadline: ${this.n(deadline)}
👉 Vui lòng kiểm tra tiến độ ngay!`;
  }

  private formatPaymentWaiting(event: NotificationEvent) {
    const pkg = (event.extra?.package as string | undefined) ?? "N/A";
    const fullPackageName = this.formatPackageWithAddons(pkg, event);

    return `💸 YÊU CẦU THANH TOÁN MỚI
👤 Khách: ${this.n(event.name)} (${this.n(event.phone)})
📦 Dịch vụ: ${this.n(fullPackageName)}
👉 Vui lòng liên hệ khách để hoàn tất thanh toán.`;
  }

  private formatPaymentConfirmed(event: NotificationEvent) {
    const pkg = (event.extra?.package as string | undefined) ?? "N/A";
    const fullPackageName = this.formatPackageWithAddons(pkg, event);

    return `🎉 THANH TOÁN THÀNH CÔNG
👤 Khách: ${this.n(event.name)} (${this.n(event.phone)})
📦 Dịch vụ: ${this.n(fullPackageName)}
✅ Hệ thống đã ghi nhận doanh thu và mở khóa bước tiếp theo.`;
  }

  private formatPackageWithAddons(mainPackage: string, event: NotificationEvent) {
    const addons = event.extra?.addons;
    if (!Array.isArray(addons) || addons.length === 0) return mainPackage;

    const addonStr = addons.map((item) => String(item)).join(" + ");
    return `${mainPackage} + ${addonStr}`;
  }

  private n(value: unknown) {
    return value == null ? "" : String(value);
  }
}
