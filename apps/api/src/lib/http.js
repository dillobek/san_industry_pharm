import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (m, c) => new HttpError(400, m, c);
export const unauthorized = (m = 'Avtorizatsiya talab qilinadi') => new HttpError(401, m, 'unauthorized');
export const forbidden = (m = 'Ruxsat yo\'q') => new HttpError(403, m, 'forbidden');
export const notFound = (m = 'Topilmadi') => new HttpError(404, m, 'not_found');

/** async route handler xatolarini express'ga uzatadi */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** zod sxema bo'yicha tekshirish */
export function parse(schema, data) {
  return schema.parse(data);
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Ma\'lumotlar noto\'g\'ri', code: 'validation', details: err.flatten() });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }
  if (err && err.code === '23505') {
    return res.status(409).json({ error: 'Bunday yozuv allaqachon mavjud', code: 'duplicate', detail: err.detail });
  }
  if (err && err.code === '23514') {
    return res.status(400).json({ error: 'Qiymat cheklovga mos emas (masalan, qoldiq manfiy bo\'lib qoldi)', code: 'check', detail: err.constraint });
  }
  console.error(err);
  res.status(500).json({ error: 'Server xatosi', code: 'internal' });
}

/** Sahifalash: ?limit=&offset= */
export function paging(q) {
  const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 500);
  const offset = Math.max(Number(q.offset) || 0, 0);
  return { limit, offset };
}
