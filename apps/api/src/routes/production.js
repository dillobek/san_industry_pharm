import { Router } from 'express';
import { z } from 'zod';
import { db, tx } from '../db/pool.js';
import { ah, badRequest, notFound } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { perm } from '../middleware/auth.js';
import { pickFEFO, receiveLot } from '../services/stock.js';

const r = Router();
r.use(perm('production'));

const NEXT = { planned: 'materials_issued', materials_issued: 'production', production: 'packaging', packaging: 'qc' };

r.get('/batches', ah(async (req, res) => {
  const items = await db.many(
    `SELECT b.*, p.name AS product_name, p.sku, u.full_name AS responsible_name
     FROM batches b JOIN products p ON p.id=b.product_id LEFT JOIN users u ON u.id=b.responsible_id
     WHERE ($1::text IS NULL OR b.stage=$1) ORDER BY b.id DESC LIMIT 200`, [req.query.stage || null]);
  res.json({ items });
}));

r.get('/batches/:id', ah(async (req, res) => {
  const b = await db.one(
    `SELECT b.*, p.name AS product_name, p.sku, u.full_name AS responsible_name, rc.version AS recipe_version, rc.batch_size
     FROM batches b JOIN products p ON p.id=b.product_id LEFT JOIN users u ON u.id=b.responsible_id
     LEFT JOIN recipes rc ON rc.id=b.recipe_id WHERE b.id=$1`, [req.params.id]);
  if (!b) throw notFound();
  const bom = b.recipe_id ? await db.many(
    `SELECT m.id AS material_id, m.code, m.name, m.unit,
            round(ri.qty * $2::numeric / $3::numeric, 3) AS need,
            COALESCE((SELECT sum(sm.qty) FROM stock_moves sm WHERE sm.ref_type='batch' AND sm.ref_id=$4
                      AND sm.lot_id IN (SELECT id FROM stock_lots WHERE material_id=m.id)),0) AS issued,
            COALESCE((SELECT sum(qty) FROM stock_lots l WHERE l.material_id=m.id AND l.status='available'),0) AS stock,
            m.min_qty
     FROM recipe_items ri JOIN materials m ON m.id=ri.material_id WHERE ri.recipe_id=$1 ORDER BY m.kind, m.name`,
    [b.recipe_id, b.planned_qty, b.batch_size, String(b.id)]) : [];
  const events = await db.many(
    `SELECT e.*, u.full_name FROM batch_events e LEFT JOIN users u ON u.id=e.user_id WHERE batch_id=$1 ORDER BY e.id DESC`, [b.id]);
  res.json({ ...b, bom, events });
}));

r.post('/batches', ah(async (req, res) => {
  const b = z.object({
    product_id: z.number().int(), planned_qty: z.number().int().positive(),
    line: z.string().optional(), shift: z.string().optional(), responsible_id: z.number().int().optional(),
    shelf_life_months: z.number().int().positive().default(24)
  }).parse(req.body);
  const batch = await tx(async (t) => {
    const p = await t.one('SELECT id, sku FROM products WHERE id=$1', [b.product_id]);
    if (!p) throw notFound('Mahsulot topilmadi');
    const rec = await t.one('SELECT id FROM recipes WHERE product_id=$1 AND is_active ORDER BY id DESC LIMIT 1', [p.id]);
    if (!rec) throw badRequest('Bu mahsulot uchun faol retsept yo\'q');
    const { ym } = await t.one(`SELECT to_char(CURRENT_DATE, 'YYMM') AS ym`);
    const n = await t.one(`SELECT count(*)::int + 1 AS n FROM batches WHERE code LIKE $1`, [`${p.sku.split('-')[0]}-${ym}-%`]);
    const code = `${p.sku.split('-')[0]}-${ym}-${String(n.n).padStart(2, '0')}`;
    const row = await t.one(
      `INSERT INTO batches (code, product_id, recipe_id, planned_qty, line, shift, responsible_id, produced_at, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7, CURRENT_DATE, CURRENT_DATE + make_interval(months => $8)) RETURNING *`,
      [code, p.id, rec.id, b.planned_qty, b.line || null, b.shift || null, b.responsible_id || req.user.id, b.shelf_life_months]);
    await t.query('INSERT INTO batch_events (batch_id, action, user_id) VALUES ($1,$2,$3)', [row.id, 'Rejaga kiritildi', req.user.id]);
    return row;
  });
  await audit(req, 'batch.create', 'batch', batch.id);
  res.status(201).json(batch);
}));

/** Retsept bo'yicha xomashyoni ombordan FEFO tartibida chiqarish va tannarxni hisoblash */
r.post('/batches/:id/issue-materials', ah(async (req, res) => {
  const out = await tx(async (t) => {
    const b = await t.one('SELECT b.*, r.batch_size FROM batches b JOIN recipes r ON r.id=b.recipe_id WHERE b.id=$1 FOR UPDATE', [req.params.id]);
    if (!b) throw notFound();
    if (b.stage !== 'planned') throw badRequest('Xomashyo faqat "rejada" bosqichida beriladi');
    const items = await t.many(
      'SELECT ri.material_id, ri.qty, m.unit_cost FROM recipe_items ri JOIN materials m ON m.id=ri.material_id WHERE recipe_id=$1', [b.recipe_id]);
    let cost = 0;
    const picked = [];
    for (const i of items) {
      const need = Math.round((Number(i.qty) * b.planned_qty / b.batch_size) * 1000) / 1000;
      picked.push(...await pickFEFO(t, 'material', i.material_id, need, { reason: `Partiya ${b.code}`, refType: 'batch', refId: b.id, userId: req.user.id }));
      cost += need * Number(i.unit_cost);
    }
    await t.query(`UPDATE batches SET stage='materials_issued', unit_cost=$2 WHERE id=$1`, [b.id, Math.round(cost / b.planned_qty)]);
    await t.query('INSERT INTO batch_events (batch_id, action, user_id) VALUES ($1,$2,$3)', [b.id, `Xomashyo berildi (${items.length} pozitsiya)`, req.user.id]);
    return picked;
  });
  res.json({ ok: true, picked: out });
}));

/** Keyingi bosqichga o'tkazish. QC'ga o'tganda tayyor mahsulot karantin partiyasi va QC namunasi yaratiladi */
r.post('/batches/:id/advance', ah(async (req, res) => {
  const b = z.object({ produced_qty: z.number().int().positive().optional(), note: z.string().optional() }).parse(req.body || {});
  const result = await tx(async (t) => {
    const batch = await t.one('SELECT * FROM batches WHERE id=$1 FOR UPDATE', [req.params.id]);
    if (!batch) throw notFound();
    const next = NEXT[batch.stage];
    if (!next || next === 'materials_issued') throw badRequest('Bu bosqichdan oldinga o\'tib bo\'lmaydi');
    const produced = b.produced_qty ?? batch.produced_qty;
    if (next === 'qc' && !produced) throw badRequest('Ishlab chiqarilgan miqdorni kiriting');
    await t.query('UPDATE batches SET stage=$2, produced_qty=$3 WHERE id=$1', [batch.id, next, produced]);
    await t.query('INSERT INTO batch_events (batch_id, action, note, user_id) VALUES ($1,$2,$3,$4)',
      [batch.id, `Bosqich: ${next}`, b.note || null, req.user.id]);
    if (next === 'qc') {
      const lot = await receiveLot(t, {
        item_type: 'product', product_id: batch.product_id, lot_code: batch.code, qty: produced,
        expires_at: batch.expires_at, location: 'Karantin', status: 'quarantine', batch_id: batch.id,
        reason: `Ishlab chiqarishdan: ${batch.code}`, userId: req.user.id
      });
      const n = await t.one('SELECT count(*)::int + 1 AS n FROM qc_samples');
      await t.query(`INSERT INTO qc_samples (code, kind, batch_id, lot_id) VALUES ($1,'finished',$2,$3)`,
        [`Q-${1000 + n.n}`, batch.id, lot.id]);
    }
    return { stage: next };
  });
  await audit(req, 'batch.advance', 'batch', req.params.id, result);
  res.json(result);
}));

export default r;
