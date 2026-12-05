import { badRequest } from '../lib/http.js';

/**
 * FEFO bo'yicha chiqim: muddati eng yaqin "available" partiyadan boshlab yechadi.
 * itemType: 'product' | 'material'
 * Qaytaradi: [{lot_id, lot_code, qty}]
 */
export async function pickFEFO(t, itemType, itemId, qty, { reason, refType, refId, userId }) {
  const col = itemType === 'product' ? 'product_id' : 'material_id';
  const lots = await t.many(
    `SELECT id, lot_code, qty FROM stock_lots
     WHERE item_type=$1 AND ${col}=$2 AND status='available' AND qty > 0
     ORDER BY expires_at NULLS LAST, id FOR UPDATE`,
    [itemType, itemId]
  );
  const available = lots.reduce((s, l) => s + Number(l.qty), 0);
  if (available + 1e-9 < qty) {
    throw badRequest(`Omborda yetarli emas: kerak ${qty}, mavjud ${available}`, 'insufficient_stock');
  }
  let left = qty;
  const picked = [];
  for (const l of lots) {
    if (left <= 0) break;
    const take = Math.min(Number(l.qty), left);
    await t.query('UPDATE stock_lots SET qty = qty - $2 WHERE id=$1', [l.id, take]);
    await t.query(
      `INSERT INTO stock_moves (lot_id, type, qty, reason, ref_type, ref_id, user_id) VALUES ($1,'out',$2,$3,$4,$5,$6)`,
      [l.id, take, reason, refType, refId != null ? String(refId) : null, userId || null]
    );
    picked.push({ lot_id: l.id, lot_code: l.lot_code, qty: take });
    left -= take;
  }
  return picked;
}

/** Kirim: yangi partiya (lot) yaratadi */
export async function receiveLot(t, { item_type, product_id, material_id, lot_code, qty, expires_at, location, status = 'available', batch_id, reason, userId }) {
  const lot = await t.one(
    `INSERT INTO stock_lots (item_type, product_id, material_id, lot_code, qty, expires_at, location, status, batch_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [item_type, product_id || null, material_id || null, lot_code, qty, expires_at || null, location || null, status, batch_id || null]
  );
  await t.query(
    `INSERT INTO stock_moves (lot_id, type, qty, reason, user_id) VALUES ($1,'in',$2,$3,$4)`,
    [lot.id, qty, reason || 'Kirim', userId || null]
  );
  return lot;
}

/** Mahsulotni omborga qaytarish (agent qaytargan tovar): oxirgi available partiyaga qo'shadi */
export async function returnProduct(t, productId, units, { reason, refType, refId, userId }) {
  let lot = await t.one(
    `SELECT id FROM stock_lots WHERE item_type='product' AND product_id=$1 AND status='available'
     ORDER BY expires_at DESC NULLS LAST, id DESC LIMIT 1 FOR UPDATE`, [productId]);
  if (!lot) throw badRequest('Qaytarish uchun mos partiya topilmadi');
  await t.query('UPDATE stock_lots SET qty = qty + $2 WHERE id=$1', [lot.id, units]);
  await t.query(
    `INSERT INTO stock_moves (lot_id, type, qty, reason, ref_type, ref_id, user_id) VALUES ($1,'in',$2,$3,$4,$5,$6)`,
    [lot.id, units, reason, refType, refId != null ? String(refId) : null, userId || null]);
}
