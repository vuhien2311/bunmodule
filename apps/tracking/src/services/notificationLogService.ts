import { prisma } from "@packages/database";

const botToken = process.env.TELEGRAM_BOT_TOKEN ?? "";
const chatId = process.env.TELEGRAM_CHAT_ID ?? "";

async function sendTelegramMessage(text: string) {
  if (!text || !text.trim()) {
    throw new Error("Empty telegram message");
  }
  if (!botToken || !chatId) {
    throw new Error("Telegram config missing");
  }

  const url = new URL(`https://api.telegram.org/bot${botToken}/sendMessage`);
  url.searchParams.set("chat_id", chatId);
  url.searchParams.set("text", text);

  const resp = await fetch(url.toString());
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Telegram request failed (${resp.status}): ${body}`);
  }
}

export const notificationLogService = {
  async list(page = 0, size = 50) {
    const skip = Math.max(0, page) * Math.max(1, size);
    const take = Math.max(1, size);

    const rows = await prisma.notification_logs.findMany({
      orderBy: { created_at: "desc" },
      skip,
      take,
    });

    return rows.map((row) => ({
      id: row.id,
      leadId: row.lead_id,
      channel: row.channel,
      eventType: row.event_type,
      recipient: row.recipient,
      contentPreview: row.content_preview,
      status: row.status,
      errorMessage: row.error_message,
      sentAt: row.sent_at,
      createdAt: row.created_at,
    }));
  },

  async retry(id: string, note?: string | null) {
    const logRow = await prisma.notification_logs.findUnique({
      where: { id },
    });
    if (!logRow) throw new Error("Notification log not found");

    try {
      if (String(logRow.channel).toUpperCase() === "TELEGRAM") {
        await sendTelegramMessage(logRow.content_preview ?? "");
      } else {
        throw new Error(`Unsupported channel: ${logRow.channel}`);
      }

      await prisma.notification_logs.update({
        where: { id: logRow.id },
        data: {
          status: "SENT",
          sent_at: new Date(),
          error_message: null,
        },
      });
    } catch (err: any) {
      const message =
        err?.message ??
        (note ? `Retry failed: ${note}` : "Notification retry failed");
      await prisma.notification_logs.update({
        where: { id: logRow.id },
        data: {
          status: "FAILED",
          error_message: message,
        },
      });
      throw err;
    }

    return { ok: true };
  },
};
