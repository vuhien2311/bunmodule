import { prisma } from "@packages/database";
import type { NotificationChannel, NotificationStatus } from "./notificationTypes";
import { ZALO_TEMPLATE_MAPPING } from "./zaloTemplateMapping";

export class ZaloZnsService {
  private accessToken: string;

  constructor() {
    this.accessToken = process.env.ZALO_OA_ACCESS_TOKEN ?? "";
  }

  async notifyZalo(
    leadId: string | null,
    phoneNumber: string | null,
    eventType: string,
    params: Record<string, unknown>
  ) {
    const templateId = ZALO_TEMPLATE_MAPPING[eventType];
    const sanitizedPhone = this.sanitizePhone(phoneNumber ?? "");

    let logRow = await prisma.notification_logs.create({
      data: {
        id: crypto.randomUUID(),
        lead_id: leadId ?? null,
        channel: "ZALO_ZNS" as NotificationChannel,
        event_type: eventType,
        recipient: sanitizedPhone,
        content_preview: params ? JSON.stringify(params) : "",
        status: "PENDING" as NotificationStatus,
        created_at: new Date(),
      },
    });

    try {
      if (!templateId) {
        throw new Error(`Template mapping not found for event: ${eventType}`);
      }
      if (!this.accessToken) {
        throw new Error("Missing ZALO OA access token");
      }

      const body = {
        phone: sanitizedPhone,
        template_id: templateId,
        template_data: params ?? {},
      };

      const resp = await fetch(
        "https://business.openapi.zalo.me/message/template",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.accessToken}`,
          },
          body: JSON.stringify(body),
        }
      );

      if (!resp.ok) {
        const text = await resp.text();
        throw new Error(`Zalo send failed (${resp.status}): ${text}`);
      }

      logRow = await prisma.notification_logs.update({
        where: { id: logRow.id },
        data: {
          status: "SENT" as NotificationStatus,
          sent_at: new Date(),
        },
      });

      return logRow;
    } catch (err: any) {
      await prisma.notification_logs.update({
        where: { id: logRow.id },
        data: {
          status: "FAILED" as NotificationStatus,
          error_message: err?.message ?? "Zalo send failed",
        },
      });

      console.warn("Zalo send failed but business continues:", err?.message);
      return logRow;
    }
  }

  private sanitizePhone(phone: string) {
    if (!phone) return "";
    let digits = phone.replace(/[^0-9]/g, "");
    if (digits.startsWith("0")) {
      digits = "84" + digits.substring(1);
    } else if (!digits.startsWith("84")) {
      digits = "84" + digits;
    }
    return digits;
  }
}
