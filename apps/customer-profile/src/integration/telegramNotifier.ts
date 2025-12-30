export class TelegramNotifier {
  private botToken: string;
  private chatId: string;
  constructor() {
    this.botToken = process.env.TELEGRAM_BOT_TOKEN ?? "";
    this.chatId = process.env.TELEGRAM_CHAT_ID ?? "";
  }
  async sendMessage(text: string) {
    if (!text || !text.trim()) {
      console.warn("Empty telegram message, skip send.");
      return;
    }
    if (!this.botToken || !this.chatId) {
      console.warn("Telegram botToken/chatId not configured. Skip send.");
      return;
    }
    const url = new URL(
      `https://api.telegram.org/bot${this.botToken}/sendMessage`
    );
    url.searchParams.set("chat_id", this.chatId);
    url.searchParams.set("text", text);
    const resp = await fetch(url.toString());
    if (!resp.ok) {
      const body = await resp.text();
      throw new Error(`Telegram request failed (${resp.status}): ${body}`);
    }
  }
}
