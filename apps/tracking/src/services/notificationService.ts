import { prisma } from "@packages/database";

const botToken = process.env.TELEGRAM_BOT_TOKEN ?? "";
const chatId = process.env.TELEGRAM_CHAT_ID ?? "";

type NotificationParams = {
  leadId: string;
  phone?: string | null;
  name?: string | null;
  packageCode?: string | null;
  addons?: string[] | null;
  milestoneCode?: string | null;
};

type NotificationStatus = "PENDING" | "SENT" | "FAILED";

type NotificationChannel = "TELEGRAM";

type NotificationType =
  | "PAYMENT_WAITING"
  | "PAYMENT_CONFIRMED"
  | "TRACKING_SLA_EXCEEDED";

function formatPackageWithAddons(
  mainPackage: string,
  addons: string[] | null | undefined
) {
  if (!addons || addons.length === 0) return mainPackage;
  return `${mainPackage} + ${addons.join(" + ")}`;
}

async function sendTelegramMessage(text: string) {
  if (!text || !text.trim()) return;
  if (!botToken || !chatId) return;

  const url = new URL(`https://api.telegram.org/bot${botToken}/sendMessage`);
  url.searchParams.set("chat_id", chatId);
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
  message: string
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
    await sendTelegramMessage(message);
    await prisma.notification_logs.update({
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
        error_message: err?.message ?? "Telegram send failed",
      },
    });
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
