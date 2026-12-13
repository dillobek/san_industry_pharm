import { db } from '../db/pool.js';

/**
 * Telegram akkauntni telefon raqamga bog'laydi. Raqamni Telegram'ning o'zi tasdiqlagan bo'lishi shart
 * (WebApp requestContact imzosi yoki botga yuborilgan o'z kontakti). SMS ishlatilmaydi.
 * Raqam bazada bo'lmasa — yangi mijoz yaratiladi. Natija: foydalanuvchi id.
 */
export async function linkTelegramPhone(tgUser, phone, fullName = null) {
  let u = await db.one('SELECT id FROM users WHERE phone=$1', [phone]);
  if (fullName && u) {
    // Botda yozilgan ism faqat bo'sh bo'lsa qo'yiladi — xodimlar ismi ustidan yozilmaydi
    await db.query(`UPDATE users SET full_name=$2 WHERE id=$1 AND COALESCE(full_name,'')=''`, [u.id, fullName]);
  }
  if (!u) {
    const name = fullName || [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') || null;
    u = await db.one(`INSERT INTO users (phone, full_name, role_id, telegram_id) SELECT $1,$2,id,$3 FROM roles WHERE code='customer' RETURNING id`,
      [phone, name, tgUser.id]);
  } else {
    await db.query('UPDATE users SET telegram_id=NULL WHERE telegram_id=$1 AND id<>$2', [tgUser.id, u.id]);
    await db.query('UPDATE users SET telegram_id=$2 WHERE id=$1', [u.id, tgUser.id]);
  }
  return u.id;
}
