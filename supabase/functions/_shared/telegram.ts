export interface TelegramButton {
  text: string;
  callback_data: string;
}

export async function sendTelegramMessage(
  chatId: string,
  text: string,
  inlineKeyboard?: TelegramButton[][],
): Promise<{ ok: boolean; message_id?: number; error?: string }> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const targetChatId = chatId || Deno.env.get("TELEGRAM_ADMIN_CHAT_ID") || "";
  if (!token || !targetChatId) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN atau TELEGRAM_ADMIN_CHAT_ID belum diset" };
  }

  const body: Record<string, unknown> = {
    chat_id: targetChatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  };
  if (inlineKeyboard && inlineKeyboard.length > 0) {
    body.reply_markup = { inline_keyboard: inlineKeyboard };
  }

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!data.ok) {
    return { ok: false, error: data.description || "Telegram sendMessage failed" };
  }
  return { ok: true, message_id: data.result?.message_id };
}

export async function answerCallbackQuery(callbackQueryId: string, text: string): Promise<void> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) return;
  await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackQueryId, text, show_alert: false }),
  });
}

export async function editTelegramMessageText(
  chatId: string | number,
  messageId: number,
  text: string,
): Promise<void> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) return;
  await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });
}
