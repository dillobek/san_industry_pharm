import { db } from '../db/pool.js';
import { sendTelegramMessage } from './telegram.js';

const LABEL = { confirmed: 'tasdiqlandi', picking: 'yig\'ilmoqda', shipping: 'yo\'lga chiqdi', delivered: 'yetkazildi', cancelled: 'bekor qilindi' };

/** Buyurtma holati o'zgarsa mijozga Telegram orqali xabar (bot bog'langan bo'lsa) */
export async function notifyOrderStatus(order) {
  const ids = [order.customer_id, (await db.one('SELECT user_id FROM pharmacies WHERE id=$1', [order.pharmacy_id]))?.user_id].filter(Boolean);
  if (!ids.length) return;
  const users = await db.many('SELECT telegram_id FROM users WHERE id = ANY($1) AND telegram_id IS NOT NULL', [ids]);
  for (const u of users) {
    await sendTelegramMessage(u.telegram_id, `Buyurtma <b>${order.number}</b> ${LABEL[order.status] || order.status}.`);
  }
}
