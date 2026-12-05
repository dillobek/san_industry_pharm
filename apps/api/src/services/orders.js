import { badRequest, notFound } from '../lib/http.js';
import { getSetting } from './settings.js';

/**
 * Narx hisoblash. mode='block' bo'lsa qty — blok soni, aks holda dona.
 * Ulgurji pog'onalar (wholesale_tiers) blok soni bo'yicha qo'llanadi.
 */
export function priceLine(product, mode, qty) {
  if (mode === 'block') {
    const units = qty * product.pack_size;
    let price = Number(product.wholesale_price);
    for (const t of product.wholesale_tiers || []) {
      if (qty >= t.min_blocks && Number(t.price) < price) price = Number(t.price);
    }
    return { units, blocks: qty, unit_price: price, line_total: units * price };
  }
  const price = Number(product.retail_price);
  return { units: qty, blocks: null, unit_price: price, line_total: qty * price };
}

/**
 * Buyurtma yaratish (tranzaksiya ichida chaqiriladi).
 * items: [{product_id, qty}]
 */
export async function createOrder(t, input, userId = null) {
  if (!input.items?.length) throw badRequest('Buyurtmada mahsulot yo\'q');
  const ids = input.items.map((i) => i.product_id);
  const products = await t.many('SELECT * FROM products WHERE id = ANY($1) AND is_active', [ids]);
  const byId = Object.fromEntries(products.map((p) => [p.id, p]));

  const lines = input.items.map((i) => {
    const p = byId[i.product_id];
    if (!p) throw notFound(`Mahsulot #${i.product_id} topilmadi`);
    return { product_id: p.id, ...priceLine(p, input.mode, i.qty) };
  });
  const subtotal = lines.reduce((s, l) => s + l.line_total, 0);
  const totalBlocks = lines.reduce((s, l) => s + (l.blocks || 0), 0);
  let delivery = 0;
  if (input.channel !== 'agent') {
    if (input.mode === 'piece') delivery = Number(await getSetting('orders.delivery_fee_piece', 15000));
    else if (totalBlocks < Number(await getSetting('orders.free_delivery_blocks', 10))) {
      delivery = Number(await getSetting('orders.delivery_fee_block', 30000));
    }
  }
  if (input.delivery_fee !== undefined) delivery = Number(input.delivery_fee);

  const order = await t.one(
    `INSERT INTO orders (customer_id, pharmacy_id, agent_id, channel, mode, payment_method, subtotal, delivery_fee, total,
       contact_name, contact_phone, address, comment, due_date)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
    [input.customer_id || null, input.pharmacy_id || null, input.agent_id || null, input.channel, input.mode,
      input.payment_method || null, subtotal, delivery, subtotal + delivery, input.contact_name || null,
      input.contact_phone || null, input.address || null, input.comment || null, input.due_date || null]
  );
  for (const l of lines) {
    await t.query(
      'INSERT INTO order_items (order_id, product_id, units, blocks, unit_price, line_total) VALUES ($1,$2,$3,$4,$5,$6)',
      [order.id, l.product_id, l.units, l.blocks, l.unit_price, l.line_total]
    );
  }
  await t.query('INSERT INTO order_events (order_id, status, user_id) VALUES ($1,$2,$3)', [order.id, 'new', userId]);
  return order;
}

/** To'lovni qayd etish va buyurtma holatini yangilash */
export async function applyPayment(t, { order_id, provider, amount, agent_id = null, provider_txn_id = null, meta = null }) {
  const order = await t.one('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [order_id]);
  if (!order) throw notFound('Buyurtma topilmadi');
  await t.query(
    `INSERT INTO payments (order_id, pharmacy_id, provider, amount, agent_id, provider_txn_id, meta)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [order.id, order.pharmacy_id, provider, amount, agent_id, provider_txn_id, meta]
  );
  const paid = Number(order.paid_amount) + Number(amount);
  const status = paid >= Number(order.total) ? 'paid' : 'partial';
  await t.query('UPDATE orders SET paid_amount=$2, payment_status=$3, updated_at=now() WHERE id=$1', [order.id, paid, status]);

  // Onlayn to'lovlar kassa jurnaliga avtomatik tushadi
  const acc = { click: 'Click', payme: 'Payme', bank: 'Bank hisob raqami' }[provider];
  if (acc) {
    await t.query(
      `INSERT INTO cash_transactions (account_id, direction, amount, category, description, ref_type, ref_id)
       SELECT id, 'in', $2, 'Sotuv tushumi', $3, 'order', $4 FROM cash_accounts WHERE name=$1 LIMIT 1`,
      [acc, amount, `${order.number} — ${provider}`, String(order.id)]
    );
  }
  return { paid, status };
}
