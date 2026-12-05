import { Router } from 'express';
import { z } from 'zod';
import { db, tx } from '../db/pool.js';
import { ah, badRequest, notFound } from '../lib/http.js';
import { perm } from '../middleware/auth.js';

const r = Router();
r.use(perm('logistics'));

r.get('/trips', ah(async (req, res) => {
  res.json({ items: await db.many(
    `SELECT t.*, u.full_name AS driver_name,
       (SELECT count(*)::int FROM trip_stops s WHERE s.trip_id=t.id) AS stops,
       (SELECT count(*)::int FROM trip_stops s WHERE s.trip_id=t.id AND s.status='delivered') AS delivered,
       (SELECT COALESCE(sum(o.total),0) FROM trip_stops s JOIN orders o ON o.id=s.order_id WHERE s.trip_id=t.id) AS cargo_value
     FROM trips t LEFT JOIN users u ON u.id=t.driver_id
     WHERE ($1::date IS NULL OR t.trip_date=$1) ORDER BY t.trip_date DESC, t.id DESC LIMIT 100`, [req.query.date || null]) });
}));

r.get('/trips/:id', ah(async (req, res) => {
  const t = await db.one('SELECT t.*, u.full_name AS driver_name FROM trips t LEFT JOIN users u ON u.id=t.driver_id WHERE t.id=$1', [req.params.id]);
  if (!t) throw notFound();
  const stops = await db.many(
    `SELECT s.*, o.number, o.total, o.address, COALESCE(ph.name, o.contact_name) AS client
     FROM trip_stops s JOIN orders o ON o.id=s.order_id LEFT JOIN pharmacies ph ON ph.id=o.pharmacy_id
     WHERE s.trip_id=$1 ORDER BY s.seq`, [t.id]);
  res.json({ ...t, stops });
}));

/** Yetkazishga tayyor (picking/confirmed) va hali reysga qo'shilmagan buyurtmalar */
r.get('/ready-orders', ah(async (_req, res) => {
  res.json({ items: await db.many(
    `SELECT o.id, o.number, o.total, o.address, COALESCE(ph.name, o.contact_name) AS client, ph.region
     FROM orders o LEFT JOIN pharmacies ph ON ph.id=o.pharmacy_id
     WHERE o.status IN ('confirmed','picking') AND o.channel<>'agent'
       AND NOT EXISTS (SELECT 1 FROM trip_stops s WHERE s.order_id=o.id AND s.status<>'failed') ORDER BY o.id`) });
}));

r.post('/trips', ah(async (req, res) => {
  const b = z.object({
    driver_id: z.number().int().optional(), vehicle: z.string().optional(), route_name: z.string().optional(),
    trip_date: z.string().optional(), order_ids: z.array(z.number().int()).default([])
  }).parse(req.body);
  const trip = await tx(async (t) => {
    const n = await t.one(`SELECT count(*)::int + 1 AS n FROM trips WHERE trip_date = COALESCE($1::date, CURRENT_DATE)`, [b.trip_date || null]);
    const row = await t.one(
      `INSERT INTO trips (code, driver_id, vehicle, route_name, trip_date) VALUES ($1,$2,$3,$4,COALESCE($5::date, CURRENT_DATE)) RETURNING *`,
      [`R-${n.n}`, b.driver_id || null, b.vehicle || null, b.route_name || null, b.trip_date || null]);
    let seq = 1;
    for (const id of b.order_ids) await t.query('INSERT INTO trip_stops (trip_id, order_id, seq) VALUES ($1,$2,$3)', [row.id, id, seq++]);
    return row;
  });
  res.status(201).json(trip);
}));

r.post('/trips/:id/status', ah(async (req, res) => {
  const { status } = z.object({ status: z.enum(['planned', 'loading', 'on_road', 'done']) }).parse(req.body);
  await tx(async (t) => {
    const trip = await t.one('UPDATE trips SET status=$2 WHERE id=$1 RETURNING id', [req.params.id, status]);
    if (!trip) throw notFound();
    if (status === 'on_road') {
      // Reys yo'lga chiqqanda yig'ilgan buyurtmalar "yo'lda" bo'ladi
      await t.query(
        `UPDATE orders SET status='shipping', updated_at=now() WHERE id IN (SELECT order_id FROM trip_stops WHERE trip_id=$1) AND status='picking'`, [trip.id]);
    }
  });
  res.json({ ok: true });
}));

r.post('/stops/:id', ah(async (req, res) => {
  const { status } = z.object({ status: z.enum(['arrived', 'delivered', 'failed']) }).parse(req.body);
  await tx(async (t) => {
    const s = await t.one('UPDATE trip_stops SET status=$2, delivered_at=CASE WHEN $2=\'delivered\' THEN now() END WHERE id=$1 RETURNING order_id', [req.params.id, status]);
    if (!s) throw notFound();
    if (status === 'delivered') {
      const o = await t.one('SELECT status FROM orders WHERE id=$1', [s.order_id]);
      if (o.status !== 'shipping') throw badRequest('Buyurtma "yo\'lda" holatida emas');
      await t.query(`UPDATE orders SET status='delivered', updated_at=now() WHERE id=$1`, [s.order_id]);
      await t.query(`INSERT INTO order_events (order_id, status, user_id) VALUES ($1,'delivered',$2)`, [s.order_id, req.user.id]);
    }
  });
  res.json({ ok: true });
}));

export default r;
