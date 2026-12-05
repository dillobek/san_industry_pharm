import { forbidden, unauthorized } from '../lib/http.js';
import { can, STAFF_ROLES } from '../lib/permissions.js';
import { loadUser, verifyAccess } from '../services/tokens.js';

export async function requireAuth(req, _res, next) {
  try {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) throw unauthorized();
    let payload;
    try {
      payload = await verifyAccess(token);
    } catch {
      throw unauthorized('Token yaroqsiz yoki muddati tugagan');
    }
    const user = await loadUser(Number(payload.sub));
    if (!user || !user.is_active) throw unauthorized('Foydalanuvchi faol emas');
    req.user = user;
    next();
  } catch (e) {
    next(e);
  }
}

export const requireStaff = (req, _res, next) =>
  STAFF_ROLES.includes(req.user?.role_code) ? next() : next(forbidden('Faqat xodimlar uchun'));

export const requirePerm = (module, level = 'view') => (req, _res, next) =>
  can(req.user, module, level) ? next() : next(forbidden(`"${module}" moduliga ${level === 'edit' ? 'tahrirlash' : 'ko\'rish'} huquqi yo'q`));

export const requireRole = (...codes) => (req, _res, next) =>
  codes.includes(req.user?.role_code) || req.user?.role_code === 'super_admin' ? next() : next(forbidden());

/** GET -> view, boshqalar -> edit */
export const perm = (module) => (req, res, next) =>
  requirePerm(module, req.method === 'GET' ? 'view' : 'edit')(req, res, next);
