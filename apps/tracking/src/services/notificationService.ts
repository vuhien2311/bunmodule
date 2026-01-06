import { prisma } from "@packages/database";

const botToken = process.env.TELEGRAM_BOT_TOKEN ?? "";
const chatId = process.env.TELEGRAM_CHAT_ID ?? "";
const ultraChatId = process.env.TELEGRAM_ULTRA_CHAT_ID ?? chatId;
const zaloAccessToken = process.env.ZALO_OA_ACCESS_TOKEN ?? "";
const zaloRenewTemplateId = process.env.ZALO_RENEW_TEMPLATE_ID ?? "";

type NotificationParams = {
  leadId: string;
  phone?: string | null;
  name?: string | null;
  packageCode?: string | null;
  addons?: string[] | null;
  milestoneCode?: string | null;
};

type NotificationStatus = "PENDING" | "SENT" | "FAILED";

type NotificationChannel = "TELEGRAM" | "ZALO_ZNS";

type NotificationType =
  | "PAYMENT_WAITING"
  | "PAYMENT_CONFIRMED"
  | "TRACKING_SLA_EXCEEDED"
  | "RENEWAL_REMINDER_TAX"
  | "RENEWAL_REMINDER_ZNS";

function formatPackageWithAddons(
  mainPackage: string,
  addons: string[] | null | undefined
) {
  if (!addons || addons.length === 0) return mainPackage;
  return `${mainPackage} + ${addons.join(" + ")}`;
}

async function sendTelegramMessage(text: string, targetChatId?: string) {
  if (!text || !text.trim()) return;
  const resolvedChatId = targetChatId ?? chatId;
  if (!botToken || !resolvedChatId) return;

  const url = new URL(`https://api.telegram.org/bot${botToken}/sendMessage`);
  url.searchParams.set("chat_id", resolvedChatId);
  url.searchParams.set("text", text);

  const resp = await fetch(url.toString());
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Telegram request failed (${resp.status}): ${body}`);
  }
}

async function logAndSend(
  type: NotificationType,
  params: NotificationParams,
  message: string,
  targetChatId?: string
) {
  let logRow = await prisma.notification_logs.create({
    data: {
      id: crypto.randomUUID(),
      lead_id: params.leadId,
      channel: "TELEGRAM" as NotificationChannel,
      event_type: type,
      recipient: "TELEGRAM_CHAT",
      content_preview: message,
      status: "PENDING" as NotificationStatus,
      created_at: new Date(),
    },
  });

  try {
    await sendTelegramMessage(message, targetChatId);
    await prisma.notification_logs.update({
      where: { id: logRow.id },
      data: {
        status: "SENT" as NotificationStatus,
        sent_at: new Date(),
      },
    });
    return true;
  } catch (err: any) {
    await prisma.notification_logs.update({
      where: { id: logRow.id },
      data: {
        status: "FAILED" as NotificationStatus,
        error_message: err?.message ?? "Telegram send failed",
      },
    });
    return false;
  }
}

function sanitizePhone(phone: string) {
  if (!phone) return "";
  let digits = phone.replace(/[^0-9]/g, "");
  if (digits.startsWith("0")) {
    digits = "84" + digits.substring(1);
  } else if (!digits.startsWith("84")) {
    digits = "84" + digits;
  }
  return digits;
}

async function logAndSendZns(
  type: NotificationType,
  params: NotificationParams,
  templateData: Record<string, unknown>
) {
  const sanitizedPhone = sanitizePhone(params.phone ?? "");

  let logRow = await prisma.notification_logs.create({
    data: {
      id: crypto.randomUUID(),
      lead_id: params.leadId,
      channel: "ZALO_ZNS" as NotificationChannel,
      event_type: type,
      recipient: sanitizedPhone,
      content_preview: templateData ? JSON.stringify(templateData) : "",
      status: "PENDING" as NotificationStatus,
      created_at: new Date(),
    },
  });

  try {
    if (!zaloAccessToken) {
      throw new Error("Missing ZALO_OA_ACCESS_TOKEN");
    }
    if (!zaloRenewTemplateId) {
      throw new Error("Missing ZALO_RENEW_TEMPLATE_ID");
    }
    if (!sanitizedPhone) {
      throw new Error("Missing phone number");
    }

    const resp = await fetch(
      "https://business.openapi.zalo.me/message/template",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${zaloAccessToken}`,
        },
        body: JSON.stringify({
          phone: sanitizedPhone,
          template_id: zaloRenewTemplateId,
          template_data: templateData ?? {},
        }),
      }
    );

    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`Zalo send failed (${resp.status}): ${text}`);
    }

    await prisma.notification_logs.update({
      where: { id: logRow.id },
      data: {
        status: "SENT" as NotificationStatus,
        sent_at: new Date(),
      },
    });
    return true;
  } catch (err: any) {
    await prisma.notification_logs.update({
      where: { id: logRow.id },
      data: {
        status: "FAILED" as NotificationStatus,
        error_message: err?.message ?? "Zalo send failed",
      },
    });
    return false;
  }
}

export async function notifyPaymentWaiting(params: NotificationParams) {
  const pkg = params.packageCode ?? "N/A";
  const serviceName = formatPackageWithAddons(pkg, params.addons);

  const message = `YEU CAU THANH TOAN MOI\nKhach: ${params.name ?? ""} (${params.phone ?? ""})\nDich vu: ${serviceName}\nVui long lien he khach de hoan tat thanh toan.`;

  await logAndSend("PAYMENT_WAITING", params, message);
}

export async function notifyPaymentConfirmed(params: NotificationParams) {
  const pkg = params.packageCode ?? "N/A";
  const serviceName = formatPackageWithAddons(pkg, params.addons);

  const message = `🎉 THANH TOÁN THÀNH CÔNG
👤 Khách: ${params.name ?? ""} (${params.phone ?? ""})
📦 Dịch vụ: ${serviceName}
✅ Hệ thống đã ghi nhận doanh thu và mở khóa bước tiếp theo.`;

  await logAndSend("PAYMENT_CONFIRMED", params, message);
}

export async function notifySlaExceeded(params: {
  leadId: string;
  phone?: string | null;
  name?: string | null;
  milestoneCode: string;
  milestoneName?: string | null;
  deadline: Date;
}) {
  const milestoneLabel = params.milestoneName
    ? `${params.milestoneName} (${params.milestoneCode})`
    : params.milestoneCode;
  const deadlineText =
    params.deadline instanceof Date
      ? params.deadline.toLocaleString("vi-VN")
      : String(params.deadline);

  const message = `🚨 CẢNH BÁO QUÁ HẠN XỬ LÝ (SLA)
📌 Bước: ${milestoneLabel}
👤 Khách: ${params.name ?? ""} (${params.phone ?? ""})
⏳ Deadline: ${deadlineText}
👉 Vui lòng kiểm tra tiến độ ngay!`;

  await logAndSend(
    "TRACKING_SLA_EXCEEDED",
    {
      leadId: params.leadId,
      phone: params.phone ?? null,
      name: params.name ?? null,
      milestoneCode: params.milestoneCode,
    },
    message
  );
}

export async function notifyRenewalWithTax(params: NotificationParams) {
  const pkg = params.packageCode ?? "GOI_1/GOI_2";
  const name = params.name ?? "";

  const message =
    "\ud83d\udd14 NH\u1eacc RENEW: Kh\u00e1ch " +
    name +
    " (" +
    pkg +
    " + Thu\u1ebf) \u0111\u00e3 ho\u1ea1t \u0111\u1ed9ng 11 th\u00e1ng. Ultra vui l\u00f2ng li\u00ean h\u1ec7 t\u01b0 v\u1ea5n gia h\u1ea1n CKS & H\u0110\u0110T.";

  return await logAndSend("RENEWAL_REMINDER_TAX", params, message, ultraChatId);
}

export async function notifyRenewalCustomer(params: NotificationParams & { renewLink: string }) {
  const templateData = {
    customer_name: params.name ?? "",
    renew_link: params.renewLink ?? "",
  };

  return await logAndSendZns("RENEWAL_REMINDER_ZNS", params, templateData);
}
