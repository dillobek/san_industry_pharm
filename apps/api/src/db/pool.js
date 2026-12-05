import pg from 'pg';
import { config } from '../config.js';

// NUMERIC ni JS number sifatida qaytaramiz (so'm summalari uchun yetarli aniqlik)
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
// BIGINT (id) — number
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));

// DATE ustunlarini matn ('YYYY-MM-DD') holida qaytaramiz — vaqt zonasi siljishining oldini oladi
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: 15,
  // Barcha "bugun", "shu oy" hisob-kitoblari O'zbekiston vaqti bo'yicha
  options: `-c timezone=${config.dbTimezone}`
});

export const db = {
  query: (text, params) => pool.query(text, params),
  async one(text, params) {
    const r = await pool.query(text, params);
    return r.rows[0] || null;
  },
  async many(text, params) {
    const r = await pool.query(text, params);
    return r.rows;
  }
};

/** Tranzaksiya: fn(client) ichida client.query ishlating */
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const helpers = {
      query: (t, p) => client.query(t, p),
      one: async (t, p) => (await client.query(t, p)).rows[0] || null,
      many: async (t, p) => (await client.query(t, p)).rows
    };
    const res = await fn(helpers);
    await client.query('COMMIT');
    return res;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
