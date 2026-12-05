import { db } from '../db/pool.js';

/**
 * Sana oralig'i (bazaning vaqt zonasi bo'yicha — Asia/Tashkent).
 * from berilmasa — joriy oyning 1-kuni, to berilmasa — bugun.
 */
export async function resolveRange(from, to) {
  const r = await db.one(
    `SELECT to_char(COALESCE($1::date, date_trunc('month', CURRENT_DATE)::date), 'YYYY-MM-DD') AS "from",
            to_char(COALESCE($2::date, CURRENT_DATE), 'YYYY-MM-DD') AS "to"`,
    [from || null, to || null]);
  return r;
}

export async function today() {
  return (await db.one(`SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS d`)).d;
}
