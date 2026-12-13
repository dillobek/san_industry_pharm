// Tizim modullari (ERP > Sozlamalar > Rollar jadvalidagi qatorlar)
export const MODULES = [
  'production', 'warehouse', 'qc', 'sales', 'agents', 'finance',
  'logistics', 'employees', 'reports', 'crm', 'settings', 'users', 'products', 'bot'
];

const all = (lvl) => Object.fromEntries(MODULES.map((m) => [m, lvl]));

// Boshlang'ich rollar. Keyin ERP'dan o'zgartirish mumkin (super_admin dan tashqari).
export const DEFAULT_ROLES = [
  { code: 'super_admin', name: 'Super admin', is_system: true, permissions: all('edit') },
  { code: 'director', name: 'Direktor', is_system: false, permissions: { ...all('edit'), settings: 'view', users: 'view', bot: 'view' } },
  { code: 'technologist', name: 'Texnolog', is_system: false, permissions: { production: 'edit', warehouse: 'view', qc: 'view', reports: 'view', products: 'edit' } },
  { code: 'storekeeper', name: 'Omborchi', is_system: false, permissions: { production: 'view', warehouse: 'edit', sales: 'view', logistics: 'view', reports: 'view' } },
  { code: 'qc', name: 'Laborant (QC)', is_system: false, permissions: { production: 'view', warehouse: 'view', qc: 'edit', reports: 'view' } },
  { code: 'accountant', name: 'Buxgalter', is_system: false, permissions: { sales: 'view', agents: 'view', finance: 'edit', employees: 'view', reports: 'edit' } },
  { code: 'crm_manager', name: 'CRM menejer', is_system: false, permissions: { sales: 'edit', agents: 'view', crm: 'edit', logistics: 'view', reports: 'view', bot: 'view' } },
  { code: 'main_admin', name: 'Glavni admin', is_system: false, permissions: { sales: 'edit', agents: 'edit', finance: 'view', logistics: 'view', crm: 'view', reports: 'view' } },
  { code: 'agent', name: 'Sotuv agenti', is_system: true, permissions: {} },
  { code: 'driver', name: 'Haydovchi', is_system: true, permissions: {} },
  { code: 'pharmacy', name: 'Dorixona', is_system: true, permissions: {} },
  { code: 'customer', name: 'Mijoz', is_system: true, permissions: {} }
];

// Panelga (ERP/CRM) kira oladigan rollar — qolganlari faqat ilova/bot orqali
export const STAFF_ROLES = ['super_admin', 'director', 'technologist', 'storekeeper', 'qc', 'accountant', 'crm_manager', 'main_admin'];

export function can(user, module, level = 'view') {
  if (!user) return false;
  if (user.role_code === 'super_admin') return true;
  const p = user.permissions?.[module];
  if (level === 'view') return p === 'view' || p === 'edit';
  return p === 'edit';
}
