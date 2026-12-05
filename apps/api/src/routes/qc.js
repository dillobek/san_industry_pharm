import { Router } from 'express';
import { z } from 'zod';
import { db, tx } from '../db/pool.js';
import { ah, badRequest, notFound } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { perm } from '../middleware/auth.js';

const r = Router();
r.use(perm('qc'));

r.get('/samples', ah(async (req, res) => {
  res.json({ items: await db.many(
    `SELECT s.*, l.lot_code, COALESCE(p.name, m.name) AS item_name, u.full_name AS analyst_name
     FROM qc_samples s LEFT JOIN stock_lots l ON l.id=s.lot_id
     LEFT JOIN products p ON p.id=l.product_id LEFT JOIN materials m ON m.id=l.material_id
     LEFT JOIN users u ON u.id=s.analyst_id
     WHERE ($1::text IS NULL OR s.status=$1) ORDER BY s.id DESC LIMIT 200`, [req.query.status || null]) });
}));

r.get('/samples/:id', ah(async (req, res) => {
  const s = await db.one(
    `SELECT s.*, l.lot_code, COALESCE(p.name, m.name) AS item_name FROM qc_samples s
     LEFT JOIN stock_lots l ON l.id=s.lot_id LEFT JOIN products p ON p.id=l.product_id LEFT JOIN materials m ON m.id=l.material_id
     WHERE s.id=$1`, [req.params.id]);
  if (!s) throw notFound();
  res.json({ ...s, results: await db.many('SELECT * FROM qc_results WHERE sample_id=$1 ORDER BY id', [s.id]) });
}));

/** Laboratoriya natijalarini saqlash */
r.put('/samples/:id/results', ah(async (req, res) => {
  const { results } = z.object({
    results: z.array(z.object({ parameter: z.string(), norm: z.string().optional(), result: z.string().optional(), passed: z.boolean().nullable().optional() }))
  }).parse(req.body);
  await tx(async (t) => {
    const s = await t.one('SELECT status FROM qc_samples WHERE id=$1 FOR UPDATE', [req.params.id]);
    if (!s) throw notFound();
    if (['approved', 'rejected'].includes(s.status)) throw badRequest('Xulosa chiqarilgan namunani o\'zgartirib bo\'lmaydi');
    await t.query('DELETE FROM qc_results WHERE sample_id=$1', [req.params.id]);
    for (const x of results) {
      await t.query('INSERT INTO qc_results (sample_id, parameter, norm, result, passed) VALUES ($1,$2,$3,$4,$5)',
        [req.params.id, x.parameter, x.norm || null, x.result || null, x.passed ?? null]);
    }
    await t.query(`UPDATE qc_samples SET status='lab', analyst_id=$2 WHERE id=$1`, [req.params.id, req.user.id]);
  });
  res.json({ ok: true });
}));

/** Xulosa: tasdiqlash (partiya sotuvga ochiladi) yoki rad etish (bloklanadi) */
r.post('/samples/:id/decision', ah(async (req, res) => {
  const b = z.object({ approve: z.boolean(), conclusion: z.string().optional() }).parse(req.body);
  await tx(async (t) => {
    const s = await t.one('SELECT * FROM qc_samples WHERE id=$1 FOR UPDATE', [req.params.id]);
    if (!s) throw notFound();
    if (['approved', 'rejected'].includes(s.status)) throw badRequest('Xulosa allaqachon chiqarilgan');
    if (b.approve) {
      const bad = await t.one('SELECT count(*)::int AS n FROM qc_results WHERE sample_id=$1 AND passed IS DISTINCT FROM true', [s.id]);
      const all = await t.one('SELECT count(*)::int AS n FROM qc_results WHERE sample_id=$1', [s.id]);
      if (!all.n) throw badRequest('Avval tekshiruv natijalarini kiriting');
      if (bad.n) throw badRequest('Barcha ko\'rsatkichlar muvofiq bo\'lmaguncha tasdiqlab bo\'lmaydi');
    }
    const status = b.approve ? 'approved' : 'rejected';
    await t.query('UPDATE qc_samples SET status=$2, conclusion=$3, decided_at=now(), analyst_id=$4 WHERE id=$1',
      [s.id, status, b.conclusion || null, req.user.id]);
    if (s.lot_id) {
      await t.query(`UPDATE stock_lots SET status=$2, location=CASE WHEN $2='available' AND location='Karantin' THEN 'Asosiy ombor' ELSE location END WHERE id=$1`,
        [s.lot_id, b.approve ? 'available' : 'blocked']);
      await t.query(`INSERT INTO stock_moves (lot_id, type, qty, reason, user_id) VALUES ($1,'status',0,$2,$3)`,
        [s.lot_id, `QC: ${status}`, req.user.id]);
    }
    if (s.batch_id) {
      await t.query('UPDATE batches SET stage=$2 WHERE id=$1', [s.batch_id, b.approve ? 'released' : 'rejected']);
      await t.query('INSERT INTO batch_events (batch_id, action, note, user_id) VALUES ($1,$2,$3,$4)',
        [s.batch_id, b.approve ? 'QC tasdiqladi, omborga chiqarildi' : 'QC rad etdi', b.conclusion || null, req.user.id]);
    }
  });
  await audit(req, 'qc.decision', 'qc_sample', req.params.id, b);
  res.json({ ok: true });
}));

export default r;
