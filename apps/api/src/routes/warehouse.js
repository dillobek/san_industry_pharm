import { Router } from 'express';
import { z } from 'zod';
import { db, tx } from '../db/pool.js';
import { ah, badRequest, notFound } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { perm } from '../middleware/auth.js';
import { receiveLot } from '../services/stock.js';

const r = Router();
r.use(perm('warehouse'));

r.get('/lots', ah(async (req, res) => {
  const type = req.query.type === 'material' ? 'material' : 'product';
  const kind = req.query.kind || null; // raw | pack (material uchun)
  const items = await db.many(
    `SELECT l.*, COALESCE(p.sku, m.code) AS sku, COALESCE(p.name, m.name) AS name,
            m.unit, m.kind, COALESCE(m.min_qty, 0) AS min_qty,
            (l.expires_at IS NOT NULL AND l.expires_at < CURRENT_DATE + 90) AS expiring
     FROM stock_lots l LEFT JOIN products p ON p.id=l.product_id LEFT JOIN materials m ON m.id=l.material_id
     WHERE l.item_type=$1 AND ($2::text IS NULL OR m.kind=$2) AND (l.qty > 0 OR l.status <> 'available')
     ORDER BY name, l.expires_at NULLS LAST`, [type, kind]);
  res.json({ items });
}));

r.get('/summary', ah(async (_req, res) => {
  const [prod, mat, lowStock, exp] = await Promise.all([
    db.one(`SELECT count(DISTINCT product_id)::int AS skus, COALESCE(sum(l.qty),0) AS units,
              COALESCE(sum(l.qty * p.wholesale_price),0) AS value
            FROM stock_lots l JOIN products p ON p.id=l.product_id WHERE l.status='available'`),
    db.one(`SELECT COALESCE(sum(l.qty * m.unit_cost),0) AS value FROM stock_lots l JOIN materials m ON m.id=l.material_id WHERE l.status='available'`),
    db.many(`SELECT * FROM (SELECT m.id, m.code, m.name, m.unit, m.min_qty,
               COALESCE((SELECT sum(qty) FROM stock_lots WHERE material_id=m.id AND status='available'),0) AS stock
             FROM materials m) x WHERE stock < min_qty ORDER BY name`),
    db.many(`SELECT l.id, l.lot_code, p.name, l.qty, l.expires_at FROM stock_lots l JOIN products p ON p.id=l.product_id
             WHERE l.status='available' AND l.qty>0 AND l.expires_at < CURRENT_DATE + 90 ORDER BY l.expires_at`)
  ]);
  res.json({ products: prod, materials_value: mat.value, low_stock: lowStock, expiring: exp });
}));

r.get('/moves', ah(async (req, res) => {
  res.json({ items: await db.many(
    `SELECT sm.*, l.lot_code, COALESCE(p.name, m.name) AS item_name, u.full_name
     FROM stock_moves sm JOIN stock_lots l ON l.id=sm.lot_id
     LEFT JOIN products p ON p.id=l.product_id LEFT JOIN materials m ON m.id=l.material_id
     LEFT JOIN users u ON u.id=sm.user_id
     WHERE ($1::date IS NULL OR sm.created_at::date = $1) ORDER BY sm.id DESC LIMIT 200`, [req.query.date || null]) });
}));

/** Kirim. Xomashyo va qadoq — QC tekshiruvigacha karantinga tushadi */
r.post('/receipts', ah(async (req, res) => {
  const b = z.object({
    item_type: z.enum(['product', 'material']),
    product_id: z.number().int().optional(), material_id: z.number().int().optional(),
    lot_code: z.string().min(1), qty: z.number().positive(),
    expires_at: z.string().optional().nullable(), location: z.string().optional(),
    unit_cost: z.number().nonnegative().optional(), skip_qc: z.boolean().default(false)
  }).parse(req.body);
  const lot = await tx(async (t) => {
    const needsQc = b.item_type === 'material' && !b.skip_qc;
    const created = await receiveLot(t, { ...b, status: needsQc ? 'quarantine' : 'available', reason: 'Ta\'minotchidan kirim', userId: req.user.id });
    if (b.item_type === 'material' && b.unit_cost !== undefined) {
      await t.query('UPDATE materials SET unit_cost=$2 WHERE id=$1', [b.material_id, b.unit_cost]);
    }
    if (needsQc) {
      const m = await t.one('SELECT kind FROM materials WHERE id=$1', [b.material_id]);
      const n = await t.one('SELECT count(*)::int + 1 AS n FROM qc_samples');
      await t.query('INSERT INTO qc_samples (code, kind, lot_id) VALUES ($1,$2,$3)', [`Q-${1000 + n.n}`, m.kind === 'raw' ? 'raw' : 'pack', created.id]);
    }
    return created;
  });
  await audit(req, 'stock.receipt', 'lot', lot.id, { qty: b.qty });
  res.status(201).json(lot);
}));

r.post('/lots/:id/adjust', ah(async (req, res) => {
  const b = z.object({ qty: z.number().nonnegative(), reason: z.string().min(3) }).parse(req.body);
  await tx(async (t) => {
    const lot = await t.one('SELECT * FROM stock_lots WHERE id=$1 FOR UPDATE', [req.params.id]);
    if (!lot) throw notFound();
    const diff = b.qty - Number(lot.qty);
    if (diff === 0) throw badRequest('O\'zgarish yo\'q');
    await t.query('UPDATE stock_lots SET qty=$2 WHERE id=$1', [lot.id, b.qty]);
    await t.query(`INSERT INTO stock_moves (lot_id, type, qty, reason, user_id) VALUES ($1,'adjust',$2,$3,$4)`, [lot.id, diff, b.reason, req.user.id]);
  });
  await audit(req, 'stock.adjust', 'lot', req.params.id, b);
  res.json({ ok: true });
}));

export default r;
