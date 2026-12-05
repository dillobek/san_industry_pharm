import { Router } from 'express';
import { db } from '../db/pool.js';
import { ah, notFound } from '../lib/http.js';
import { perm, requireStaff } from '../middleware/auth.js';
import { can } from '../lib/permissions.js';
import { resolveRange } from '../lib/dates.js';
import { config } from '../config.js';

const r = Router();


// Har bir hisobot: sarlavha + SQL. ?format=csv bo'lsa Excel ochadigan CSV qaytadi.
const REPORTS = {
  production: {
    title: 'Ishlab chiqarish hisoboti',
    sql: `SELECT b.code AS "Partiya", p.name AS "Mahsulot", b.stage AS "Bosqich", b.planned_qty AS "Reja", b.produced_qty AS "Fakt",
            b.unit_cost AS "Tannarx (dona)", b.produced_at AS "Sana" FROM batches b JOIN products p ON p.id=b.product_id
          WHERE b.created_at >= $1::date AND b.created_at < $2::date + 1 ORDER BY b.id`
  },
  stock: {
    title: 'Ombor qoldiqlari',
    sql: `SELECT COALESCE(p.name, m.name) AS "Nomi", l.lot_code AS "Partiya", l.qty AS "Qoldiq", COALESCE(m.unit,'dona') AS "O'lchov",
            l.expires_at AS "Yaroqlilik", l.location AS "Joy", l.status AS "Holat"
          FROM stock_lots l LEFT JOIN products p ON p.id=l.product_id LEFT JOIN materials m ON m.id=l.material_id
          WHERE l.qty > 0 AND $1::date IS NOT NULL AND $2::date IS NOT NULL ORDER BY 1, l.expires_at`
  },
  expiring: {
    title: 'Muddati yaqin partiyalar (90 kun)',
    sql: `SELECT p.name AS "Mahsulot", l.lot_code AS "Partiya", l.qty AS "Qoldiq", l.expires_at AS "Yaroqlilik",
            l.expires_at - CURRENT_DATE AS "Qolgan kun" FROM stock_lots l JOIN products p ON p.id=l.product_id
          WHERE l.qty > 0 AND l.expires_at < CURRENT_DATE + 90 AND $1::date IS NOT NULL AND $2::date IS NOT NULL ORDER BY l.expires_at`
  },
  sales_by_product: {
    title: 'Sotuv: mahsulot bo\'yicha',
    sql: `SELECT p.name AS "Mahsulot", sum(oi.units) AS "Dona", sum(oi.line_total) AS "Summa", round(avg(oi.unit_price)) AS "O'rtacha narx"
          FROM order_items oi JOIN orders o ON o.id=oi.order_id JOIN products p ON p.id=oi.product_id
          WHERE o.status<>'cancelled' AND o.created_at >= $1::date AND o.created_at < $2::date + 1 GROUP BY p.name ORDER BY 3 DESC`
  },
  receivables: {
    title: 'Debitorlik (dorixonalar qarzi)',
    sql: `SELECT ph.name AS "Dorixona", u.full_name AS "Agent", sum(o.total - o.paid_amount) AS "Qarz",
            max(CURRENT_DATE - o.created_at::date) AS "Eng eski (kun)"
          FROM orders o JOIN pharmacies ph ON ph.id=o.pharmacy_id LEFT JOIN users u ON u.id=o.agent_id
          WHERE o.status<>'cancelled' AND o.total > o.paid_amount AND $1::date IS NOT NULL AND $2::date IS NOT NULL
          GROUP BY ph.name, u.full_name ORDER BY 3 DESC`
  },
  cash: {
    title: 'Kassa hisoboti',
    sql: `SELECT t.created_at AS "Sana", a.name AS "Hisob", t.direction AS "Yo'nalish", t.amount AS "Summa", t.category AS "Modda", t.description AS "Izoh"
          FROM cash_transactions t JOIN cash_accounts a ON a.id=t.account_id
          WHERE t.created_at >= $1::date AND t.created_at < $2::date + 1 ORDER BY t.id`
  },
  agent_ledger: {
    title: 'Agentlar oldi-berdisi',
    sql: `SELECT l.created_at AS "Sana", u.full_name AS "Agent", l.type AS "Turi", l.amount AS "Summa", l.balance_delta AS "Balansga ta'sir", l.status AS "Holat"
          FROM agent_ledger l JOIN users u ON u.id=l.agent_id WHERE l.created_at >= $1::date AND l.created_at < $2::date + 1 ORDER BY l.id`
  },
  leads: {
    title: 'Lidlar manbalar bo\'yicha',
    sql: `SELECT source AS "Manba", count(*) AS "Lidlar", count(*) FILTER (WHERE stage='won') AS "Yutilgan",
            round(100.0 * count(*) FILTER (WHERE stage='won') / GREATEST(count(*),1), 1) AS "Konversiya %"
          FROM leads WHERE created_at >= $1::date AND created_at < $2::date + 1 GROUP BY source ORDER BY 2 DESC`
  }
};

function toCsv(rows) {
  if (!rows.length) return '﻿';
  const cols = Object.keys(rows[0]);
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = v instanceof Date ? v.toLocaleString('sv-SE', { timeZone: config.dbTimezone }) : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // Excel (uz/ru lokal) uchun ";" ajratgich va BOM
  return '﻿' + [cols.join(';'), ...rows.map((r) => cols.map((c) => esc(r[c])).join(';'))].join('\r\n');
}

r.get('/', perm('reports'), (_req, res) => {
  res.json({ items: Object.entries(REPORTS).map(([key, v]) => ({ key, title: v.title })) });
});

r.get('/:key', perm('reports'), ah(async (req, res) => {
  const rep = REPORTS[req.params.key];
  if (!rep) throw notFound();
  const { from, to } = await resolveRange(req.query.from, req.query.to);
  const rows = await db.many(rep.sql, [from, to]);
  if (req.query.format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.key}_${from}_${to}.csv"`);
    return res.send(toCsv(rows));
  }
  res.json({ title: rep.title, from, to, rows });
}));

// ---------- Bosh panel ----------
export const dashboardRouter = Router();
dashboardRouter.get('/', requireStaff, ah(async (req, res) => {
  const out = {};
  if (can(req.user, 'production')) {
    out.production = await db.one(
      `SELECT COALESCE(sum(produced_qty) FILTER (WHERE produced_at = CURRENT_DATE),0) AS today,
              count(*) FILTER (WHERE stage NOT IN ('released','rejected'))::int AS active,
              count(*) FILTER (WHERE stage='qc')::int AS in_qc FROM batches`);
    out.production_week = await db.many(
      `SELECT d::date AS day, COALESCE(sum(b.produced_qty),0) AS produced, COALESCE(sum(b.planned_qty),0) AS planned
       FROM generate_series(CURRENT_DATE - 6, CURRENT_DATE, '1 day') d LEFT JOIN batches b ON b.produced_at = d::date GROUP BY d ORDER BY d`);
  }
  if (can(req.user, 'warehouse')) {
    out.stock = await db.one(
      `SELECT COALESCE(sum(l.qty * p.wholesale_price),0) AS value, COALESCE(sum(l.qty),0) AS units
       FROM stock_lots l JOIN products p ON p.id=l.product_id WHERE l.status='available'`);
    out.low_materials = await db.many(
      `SELECT * FROM (SELECT m.name, m.unit, m.min_qty, COALESCE((SELECT sum(qty) FROM stock_lots WHERE material_id=m.id AND status='available'),0) AS stock
       FROM materials m) x WHERE stock < min_qty`);
    out.expiring = await db.many(
      `SELECT l.lot_code, p.name, l.qty, l.expires_at FROM stock_lots l JOIN products p ON p.id=l.product_id
       WHERE l.status='available' AND l.qty>0 AND l.expires_at < CURRENT_DATE + 90 ORDER BY l.expires_at LIMIT 5`);
  }
  if (can(req.user, 'sales')) {
    out.sales = await db.one(
      `SELECT COALESCE(sum(total) FILTER (WHERE created_at >= date_trunc('month', now())),0) AS month,
              COALESCE(sum(total - paid_amount) FILTER (WHERE status<>'cancelled'),0) AS receivables,
              count(*) FILTER (WHERE status='new')::int AS new_orders FROM orders`);
    out.channels = await db.many(
      `SELECT channel, sum(total) AS total FROM orders WHERE status<>'cancelled' AND created_at >= date_trunc('month', now()) GROUP BY channel ORDER BY 2 DESC`);
  }
  if (can(req.user, 'qc')) out.qc_pending = (await db.one(`SELECT count(*)::int AS n FROM qc_samples WHERE status IN ('pending','lab')`)).n;
  if (can(req.user, 'agents')) out.approvals_pending = (await db.one(`SELECT count(*)::int AS n FROM approvals WHERE status='pending'`)).n;
  if (can(req.user, 'crm')) out.new_leads = (await db.one(`SELECT count(*)::int AS n FROM leads WHERE stage='new'`)).n;
  res.json(out);
}));

export default r;
