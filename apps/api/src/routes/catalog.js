import { Router } from 'express';
import { z } from 'zod';
import { db, tx } from '../db/pool.js';
import { ah, forbidden, notFound } from '../lib/http.js';
import { can } from '../lib/permissions.js';
import { audit } from '../lib/audit.js';
import { perm } from '../middleware/auth.js';

const r = Router();
/** Bir nechta moduldan biriga ko'rish huquqi bo'lsa yetarli */
const anyView = (...mods) => (req, _res, next) => (mods.some((m) => can(req.user, m, 'view')) ? next() : next(forbidden()));

const productSchema = z.object({
  sku: z.string().min(2),
  name: z.string().min(2),
  form: z.enum(['sirop', 'tomchi', 'sprey', 'kapsula', 'boshqa']),
  volume: z.string().optional().nullable(),
  pack_size: z.number().int().positive(),
  retail_price: z.number().nonnegative(),
  wholesale_price: z.number().nonnegative(),
  wholesale_tiers: z.array(z.object({ min_blocks: z.number().int().positive(), price: z.number().positive() })).default([]),
  description: z.string().optional().nullable(),
  // to'liq https manzil yoki o'zimizga yuklangan rasm (/api/media/12.webp)
  image_url: z.union([z.string().url().startsWith('https://'), z.string().regex(/^\/api\/media\/\d+\.(jpg|png|webp)$/)]).optional().nullable(),
  is_active: z.boolean().default(true)
});

r.get('/products', anyView('warehouse', 'products', 'production'), ah(async (_req, res) => {
  res.json({ items: await db.many(
    `SELECT p.*, COALESCE((SELECT sum(qty) FROM stock_lots l WHERE l.product_id=p.id AND l.status='available'),0) AS stock
     FROM products p ORDER BY p.name`) });
}));

r.post('/products', perm('products'), ah(async (req, res) => {
  const b = productSchema.parse(req.body);
  const row = await db.one(
    `INSERT INTO products (sku,name,form,volume,pack_size,retail_price,wholesale_price,wholesale_tiers,description,image_url,is_active)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [b.sku, b.name, b.form, b.volume, b.pack_size, b.retail_price, b.wholesale_price, JSON.stringify(b.wholesale_tiers), b.description, b.image_url, b.is_active]);
  await audit(req, 'product.create', 'product', row.id);
  res.status(201).json(row);
}));

r.put('/products/:id', perm('products'), ah(async (req, res) => {
  const b = productSchema.partial().parse(req.body);
  const cur = await db.one('SELECT * FROM products WHERE id=$1', [req.params.id]);
  if (!cur) throw notFound();
  const m = { ...cur, ...b };
  const row = await db.one(
    `UPDATE products SET sku=$2,name=$3,form=$4,volume=$5,pack_size=$6,retail_price=$7,wholesale_price=$8,
       wholesale_tiers=$9,description=$10,image_url=$11,is_active=$12 WHERE id=$1 RETURNING *`,
    [cur.id, m.sku, m.name, m.form, m.volume, m.pack_size, m.retail_price, m.wholesale_price, JSON.stringify(m.wholesale_tiers), m.description, m.image_url, m.is_active]);
  await audit(req, 'product.update', 'product', cur.id, b);
  res.json(row);
}));

// ---------- Xomashyo / qadoq materiallari ----------
r.get('/materials', perm('warehouse'), ah(async (_req, res) => {
  res.json({ items: await db.many(
    `SELECT m.*, COALESCE((SELECT sum(qty) FROM stock_lots l WHERE l.material_id=m.id AND l.status='available'),0) AS stock
     FROM materials m ORDER BY m.kind, m.name`) });
}));

r.post('/materials', perm('warehouse'), ah(async (req, res) => {
  const b = z.object({
    code: z.string(), name: z.string(), kind: z.enum(['raw', 'pack']), unit: z.string().default('kg'),
    min_qty: z.number().nonnegative().default(0), unit_cost: z.number().nonnegative().default(0)
  }).parse(req.body);
  res.status(201).json(await db.one(
    'INSERT INTO materials (code,name,kind,unit,min_qty,unit_cost) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
    [b.code, b.name, b.kind, b.unit, b.min_qty, b.unit_cost]));
}));

// ---------- Retseptlar (BOM) ----------
r.get('/recipes', perm('production'), ah(async (req, res) => {
  const items = await db.many(
    `SELECT r.*, p.name AS product_name,
       COALESCE(json_agg(json_build_object('material_id',m.id,'code',m.code,'name',m.name,'unit',m.unit,'qty',ri.qty))
         FILTER (WHERE m.id IS NOT NULL), '[]') AS items
     FROM recipes r JOIN products p ON p.id=r.product_id
     LEFT JOIN recipe_items ri ON ri.recipe_id=r.id LEFT JOIN materials m ON m.id=ri.material_id
     WHERE ($1::int IS NULL OR r.product_id=$1) GROUP BY r.id, p.name ORDER BY p.name, r.version`,
    [req.query.product_id ? Number(req.query.product_id) : null]);
  res.json({ items });
}));

r.post('/recipes', perm('production'), ah(async (req, res) => {
  const b = z.object({
    product_id: z.number().int(), version: z.string(), batch_size: z.number().int().positive(),
    items: z.array(z.object({ material_id: z.number().int(), qty: z.number().positive() })).min(1)
  }).parse(req.body);
  const rec = await tx(async (t) => {
    await t.query('UPDATE recipes SET is_active=false WHERE product_id=$1', [b.product_id]);
    const rc = await t.one('INSERT INTO recipes (product_id,version,batch_size) VALUES ($1,$2,$3) RETURNING *', [b.product_id, b.version, b.batch_size]);
    for (const i of b.items) await t.query('INSERT INTO recipe_items VALUES ($1,$2,$3)', [rc.id, i.material_id, i.qty]);
    return rc;
  });
  await audit(req, 'recipe.create', 'recipe', rec.id);
  res.status(201).json(rec);
}));

export default r;
