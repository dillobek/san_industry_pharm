import { db } from '../db/pool.js';

export async function audit(req, action, entity, entityId, meta) {
  try {
    await db.query(
      'INSERT INTO audit_log (user_id, action, entity, entity_id, meta, ip) VALUES ($1,$2,$3,$4,$5,$6)',
      [req?.user?.id || null, action, entity || null, entityId != null ? String(entityId) : null, meta || null, req?.ip || null]
    );
  } catch (e) {
    console.error('audit xatosi', e.message);
  }
}

/** Telefonni 998XXXXXXXXX ko'rinishiga keltiradi */
export function normalizePhone(input) {
  const d = String(input || '').replace(/\D/g, '');
  if (d.length === 9) return '998' + d;
  if (d.length === 12 && d.startsWith('998')) return d;
  return null;
}
