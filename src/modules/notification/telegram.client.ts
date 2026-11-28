import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const TELEGRAM_API_URL = 'https://api.telegram.org';
const REQUEST_TIMEOUT_MS = 10_000;

@Injectable()
export class TelegramClient {
  private readonly botToken?: string;
  private readonly chatId?: string;

  constructor(config: ConfigService) {
    this.botToken = config.get<string>('TELEGRAM_BOT_TOKEN')?.trim();
    this.chatId = config.get<string>('TELEGRAM_CHAT_ID')?.trim();
  }

  isEnabled() {
    return Boolean(this.botToken && this.chatId);
  }

  async sendMessage(html: string) {
    const response = await fetch(
      `${TELEGRAM_API_URL}/bot${this.botToken}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: this.chatId,
          text: html,
          parse_mode: 'HTML',
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!response.ok) {
      const reason = await response.text();
      throw new Error(`Telegram answered ${response.status}: ${reason}`);
    }
  }
}
