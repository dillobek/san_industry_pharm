import crypto from 'node:crypto';

export const MEDIA_MAX = 5 * 1024 * 1024;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Fayl turini sarlavhadagi "magic bytes" bo'yicha aniqlaydi (Content-Type ga ishonmaymiz) */
export function sniffImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export const mediaUrl = (row) => `/api/media/${row.id}.${EXT[row.mime]}`;

/** Rasmni saqlaydi; bir xil fayl ikki marta yuklansa mavjud yozuv qaytadi */
export async function saveMedia(db, buf, { name = null, userId = null } = {}) {
  const mime = sniffImage(buf);
  if (!mime) return null;
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const old = await db.one('SELECT id, mime, size FROM media WHERE sha256=$1', [sha]);
  if (old) return { ...old, url: mediaUrl(old) };
  const row = await db.one(
    `INSERT INTO media (sha256, mime, size, data, name, created_by) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (sha256) DO UPDATE SET sha256 = EXCLUDED.sha256 RETURNING id, mime, size`,
    [sha, mime, buf.length, buf, name, userId]);
  return { ...row, url: mediaUrl(row) };
}
