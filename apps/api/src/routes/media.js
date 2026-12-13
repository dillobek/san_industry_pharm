import express, { Router } from 'express';
import { db } from '../db/pool.js';
import { ah, badRequest, notFound } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { MEDIA_MAX, saveMedia } from '../lib/media.js';
import { requireAuth, requirePerm, requireStaff } from '../middleware/auth.js';

const r = Router();

/** Ochiq: sayt, WebApp va admin rasmlarni shu manzildan oladi. Kontent o'zgarmaydi — uzoq keshlanadi. */
r.get('/:file', ah(async (req, res) => {
  const m = /^(\d+)(?:\.(?:jpg|png|webp))?$/.exec(req.params.file);
  if (!m) throw notFound();
  const row = await db.one('SELECT mime, data, sha256 FROM media WHERE id=$1', [Number(m[1])]);
  if (!row) throw notFound();
  res.set({ 'Content-Type': row.mime, 'Cache-Control': 'public, max-age=31536000, immutable', ETag: `"${row.sha256}"`,
    'Content-Security-Policy': "default-src 'none'", 'Cross-Origin-Resource-Policy': 'cross-origin' });
  if (req.headers['if-none-match'] === `"${row.sha256}"`) return res.status(304).end();
  res.send(row.data);
}));

/** Rasm yuklash: tana — xom fayl (image/jpeg|png|webp), 5 MB gacha */
r.post('/', requireAuth, requireStaff, requirePerm('products', 'edit'),
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: MEDIA_MAX }),
  ah(async (req, res) => {
    const name = typeof req.query.name === 'string' ? req.query.name.slice(0, 120) : null;
    const saved = Buffer.isBuffer(req.body) && req.body.length ? await saveMedia(db, req.body, { name, userId: req.user.id }) : null;
    if (!saved) throw badRequest('Faqat JPG, PNG yoki WEBP rasm yuklash mumkin (5 MB gacha)', 'bad_image');
    await audit(req, 'media.upload', 'media', saved.id, { size: saved.size });
    res.status(201).json(saved);
  }));

export default r;
