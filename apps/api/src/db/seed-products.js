/**
 * San Industry Pharm mahsulotlari katalogini rasmlari bilan to'ldiradi.
 *   npm run seed:products -w @farm/api            — mahsulotlarni qo'shadi/yangilaydi (SKU bo'yicha)
 *   npm run seed:products -w @farm/api -- --keep-old — eski namunaviy mahsulotlarni sotuvda qoldiradi
 * Qayta ishga tushirish xavfsiz: narxlar, pog'onalar va "sotuvda" belgisi admin paneldan o'zgartirilgan
 * bo'lsa saqlanib qoladi; faqat nomi, shakli, hajmi, tavsifi va rasmi yangilanadi.
 * Narxlar — namunaviy, admin paneldagi "Mahsulotlar va narxlar" bo'limida to'g'rilang.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, pool } from './pool.js';
import { saveMedia } from '../lib/media.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'demo-products');

// sku, nomi, shakl, hajm, blokda, dona narxi, ulgurji narx, pog'onalar, tavsif, rasm
export const CATALOG = [
  ['AKT-220', 'AktiFer sirop', 'sirop', '220 ml', 20, 58000, 48000, [[10, 46000], [30, 44500]],
    "Temir saqlovchi sirop. Immunitetni oshiradi va kamqonlikda (anemiya) yordam beradi.", 'aktifer-sirop-220ml.jpg'],
  ['BNF-150', 'Bionefron sirop', 'sirop', '150 ml', 24, 52000, 43000, [[10, 41500]],
    "Buyrak va siydik yo'llari salomatligi uchun. Makro- va mikroelementlar, vitaminlar va minerallar bilan boyitilgan.", 'bionefron-sirop-150ml.jpg'],
  ['EVK-50', 'Eveksan antiseptik sprey', 'sprey', '50 ml', 40, 34000, 28000, [[20, 27000]],
    'Antiseptik sprey. Qo\'llashdan oldin yo\'riqnoma bilan tanishing.', 'eveksan.jpg'],
  ['GNR-K30', 'Ginoriya kapsula', 'kapsula', '30 kapsula', 20, 64000, 53000, [[10, 51000]],
    "Qon hosil bo'lishini qo'llab-quvvatlaydi. Temir va B guruhi vitaminlari manbai.", 'ginoriya-kapsula-30ta.jpg'],
  ['GNR-100', 'Ginoriya sirop', 'sirop', '100 ml', 24, 46000, 38000, [[10, 36500]],
    "Energiya va immunitet uchun kompleks: temir va B guruhi vitaminlari, charchoq va kamqonlikda yordam, tabiiy o'simlik komponentlari.", 'ginoriya-sirop-100ml-new.jpg'],
  ['KRD-150', 'Kordivit sirop', 'sirop', '150 ml', 24, 55000, 45500, [[10, 44000]],
    'Yurak-qon tomir tizimini mustahkamlaydi.', 'kordivit-sirop-150ml.jpg'],
  ['LCX-50', 'Lactivix', 'tomchi', '50 ml', 40, 49000, 40500, [[20, 39000]],
    "Ichak mikroflorasi muvozanatini qo'llab-quvvatlash uchun.", 'lactivix-50ml-new.jpg'],
  ['PRV-K30', 'Provir kapsula', 'kapsula', '30 kapsula', 20, 72000, 60000, [[10, 58000]],
    "Kuchaytirilgan formula. Immunitetni qo'llab-quvvatlovchi biologik faol qo'shimcha.", 'provir.jpg'],
  ['PRV-150', 'Provir sirop', 'sirop', '150 ml', 24, 54000, 45000, [[10, 43500]],
    "Organizmning viruslarga qarshi himoyasini qo'llab-quvvatlovchi sirop.", 'provir-sirop-150ml.jpg'],
  ['VZC-100', 'Vazocryl', 'boshqa', '100 ml', 30, 41000, 34000, [],
    "Qon to'xtatuvchi vosita.", 'vazocryl-100ml-natural.jpg'],
  ['YNC-D3-50', 'Yunitical CaD3', 'tomchi', '50 ml', 40, 47000, 39000, [[20, 37500]],
    "Kalsiy va vitamin D3 yetishmovchiligining oldini olish uchun.", 'yunitical-cad3-50ml-new.jpg'],
  ['YNC-MG-100', 'YunitiCal Magniy sirop', 'sirop', '100 ml', 24, 51000, 42500, [[10, 41000]],
    'Magniy hamda B1, B6, B12 va C vitaminlari bilan sirop.', 'yunitical-magniy-100ml.jpg'],
  ['ZRM-150', 'Zrenomax sirop', 'sirop', '150 ml', 24, 59000, 49000, [[10, 47000]],
    "Ko'rish va ko'z salomatligini qo'llab-quvvatlaydi.", 'zrenomax-sirop-150ml-new.jpg']
];

// seed.js dagi eski namunaviy (to'qima) mahsulotlar — sotuvdan olinadi, o'chirilmaydi (retseptlar ularga bog'liq)
const OLD_DEMO = ['IMS-100', 'YOT-150', 'D3-30', 'FE-30', 'SPR-50', 'OM3-60'];

export async function seedProducts({ keepOld = false, log = console.log } = {}) {
  let added = 0; let updated = 0;
  for (const [sku, name, form, volume, pack, retail, wholesale, tiers, description, file] of CATALOG) {
    const img = await saveMedia(db, fs.readFileSync(path.join(DIR, file)), { name: file });
    const row = await db.one(
      `INSERT INTO products (sku,name,form,volume,pack_size,retail_price,wholesale_price,wholesale_tiers,description,image_url,is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true)
       ON CONFLICT (sku) DO UPDATE SET name=EXCLUDED.name, form=EXCLUDED.form, volume=EXCLUDED.volume,
         description=EXCLUDED.description, image_url=EXCLUDED.image_url
       RETURNING (xmax = 0) AS inserted`,
      [sku, name, form, volume, pack, retail, wholesale,
        JSON.stringify(tiers.map(([min_blocks, price]) => ({ min_blocks, price }))), description, img.url]);
    if (row.inserted) added++; else updated++;
    log(`  ${row.inserted ? '+' : '~'} ${sku.padEnd(11)} ${name}  →  ${img.url}`);
  }
  let hidden = 0;
  if (!keepOld) {
    hidden = (await db.query('UPDATE products SET is_active=false WHERE sku = ANY($1) AND is_active', [OLD_DEMO])).rowCount;
  }
  log(`Tayyor: ${added} ta qo'shildi, ${updated} ta yangilandi${hidden ? `, ${hidden} ta eski namunaviy mahsulot sotuvdan olindi` : ''}.`);
  return { added, updated, hidden };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  seedProducts({ keepOld: process.argv.includes('--keep-old') })
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => pool.end());
}
