import { fileURLToPath } from 'node:url';
import { pool, tx } from './pool.js';
import { DEFAULT_ROLES } from '../lib/permissions.js';

export const DEFAULT_SETTINGS = {
  'company.name': 'San Industry Pharm',
  'otp.provider': 'eskiz',            // eskiz | telegram | console (faqat dev)
  'otp.ttl_seconds': 120,
  'otp.max_attempts': 5,
  'otp.resend_seconds': 60,
  'otp.message_template': 'San Industry Pharm: tasdiqlash kodi {code}. Hech kimga bermang.',
  'auth.access_ttl_minutes': 15,
  'auth.refresh_ttl_days': 30,
  'app.public_api_url': '',
  'telegram.mode': 'polling',
  'telegram.webapp_url': '',
  'telegram.big_order_chat_id': '',
  'telegram.welcome_text': '',         // /start salomlashuvi (bo'sh bo'lsa standart matn)
  'telegram.shop_button_text': 'Do\'konni ochish',   // katta buyurtma so'rovlari tushadigan guruh (masalan -1001234567890)
  'orders.delivery_fee_piece': 15000,
  'orders.delivery_fee_block': 30000,
  'orders.free_delivery_blocks': 10
};

export async function seedBase() {
  await tx(async (t) => {
    for (const r of DEFAULT_ROLES) {
      await t.query(
        `INSERT INTO roles (code, name, permissions, is_system) VALUES ($1,$2,$3,$4)
         ON CONFLICT (code) DO NOTHING`,
        [r.code, r.name, r.permissions, r.is_system]
      );
    }
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      await t.query('INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING', [k, JSON.stringify(v)]);
    }
    const { rows } = await t.query('SELECT count(*)::int AS n FROM cash_accounts');
    if (rows[0].n === 0) {
      await t.query(`INSERT INTO cash_accounts (name, kind) VALUES
        ('Asosiy kassa (naqd)','cash'), ('Bank hisob raqami','bank'), ('Click','online'), ('Payme','online')`);
    }
  });
}

export async function seedDemo() {
  await tx(async (t) => {
    const products = [
      ['IMS-100', 'Bolalar uchun immun sirop', 'sirop', '100 ml', 24, 38000, 31500, [{ min_blocks: 10, price: 30000 }]],
      ['YOT-150', "Yo'tal uchun o'simlik siropi", 'sirop', '150 ml', 24, 42000, 35000, [{ min_blocks: 10, price: 33500 }]],
      ['D3-30', 'Vitamin D3 tomchi', 'tomchi', '30 ml', 40, 35000, 29000, []],
      ['FE-30', 'Temir + vitamin C tomchi', 'tomchi', '30 ml', 40, 39000, 32500, []],
      ['SPR-50', 'Dengiz tuzli burun spreyi', 'sprey', '50 ml', 30, 31000, 25500, []],
      ['OM3-60', 'Omega-3 kapsula', 'kapsula', '60 kapsula', 20, 89000, 74000, []]
    ];
    for (const p of products) {
      await t.query(
        `INSERT INTO products (sku,name,form,volume,pack_size,retail_price,wholesale_price,wholesale_tiers)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (sku) DO NOTHING`,
        [...p.slice(0, 7), JSON.stringify(p[7])]
      );
    }
    const materials = [
      ['XM-1124', 'Sirop asosi (shakar)', 'raw', 'kg', 300, 9000],
      ['XM-1131', 'Exinatseya ekstrakti', 'raw', 'kg', 20, 780000],
      ['XM-1129', 'Itburun ekstrakti', 'raw', 'kg', 30, 450000],
      ['XM-1102', 'Vitamin C (askorbin kislota)', 'raw', 'kg', 10, 120000],
      ['QM-0877', 'Flakon 100 ml (PET)', 'pack', 'dona', 5000, 1850],
      ['QM-0880', 'Karton quti + yo\'riqnoma', 'pack', 'dona', 5000, 900]
    ];
    for (const m of materials) {
      await t.query('INSERT INTO materials (code,name,kind,unit,min_qty,unit_cost) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (code) DO NOTHING', m);
    }
    const ims = await t.one("SELECT id FROM products WHERE sku='IMS-100'");
    const rec = await t.one(
      `INSERT INTO recipes (product_id, version, batch_size) VALUES ($1,'v3',6000)
       ON CONFLICT (product_id, version) DO UPDATE SET batch_size = EXCLUDED.batch_size RETURNING id`, [ims.id]);
    const items = [['XM-1124', 420], ['XM-1131', 18], ['XM-1129', 24], ['XM-1102', 3.6], ['QM-0877', 6000], ['QM-0880', 6000]];
    for (const [code, qty] of items) {
      await t.query(
        `INSERT INTO recipe_items (recipe_id, material_id, qty)
         SELECT $1, id, $3 FROM materials WHERE code=$2 ON CONFLICT DO NOTHING`, [rec.id, code, qty]);
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  (async () => {
    await seedBase();
    console.log('✔ rollar, sozlamalar, kassalar');
    if (process.argv.includes('--demo')) {
      await seedDemo();
      console.log('✔ namuna mahsulotlar va xomashyo');
    }
    await pool.end();
  })().catch((e) => { console.error(e); process.exit(1); });
}
