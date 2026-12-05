const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

export const money = (v) => (v === null || v === undefined || v === '' ? '—' : nf.format(Number(v)).replace(/ /g, ' '));
export const sum = (v) => `${money(v)} so'm`;
export const mln = (v) => `${(Number(v || 0) / 1e6).toFixed(1).replace('.', ',')} mln`;
export const num = (v) => (v === null || v === undefined ? '—' : new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 }).format(Number(v)).replace(/ /g, ' '));

export function date(v) {
  if (!v) return '—';
  const d = new Date(v);
  return d.toLocaleDateString('ru-RU');
}
export function dateTime(v) {
  if (!v) return '—';
  const d = new Date(v);
  return `${d.toLocaleDateString('ru-RU')} ${d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
}

export const phone = (p) => (p && p.length === 12 ? `+${p.slice(0, 3)} ${p.slice(3, 5)} ${p.slice(5, 8)} ${p.slice(8, 10)} ${p.slice(10)}` : p || '—');

export const ORDER_STATUS = {
  new: ['Yangi', 'warn'], confirmed: ['Tasdiqlandi', 'ok'], picking: ["Yig'ilmoqda", 'info'],
  shipping: ["Yo'lda", 'purple'], delivered: ['Yetkazildi', 'mute'], cancelled: ['Bekor', 'bad']
};
export const PAY_STATUS = { unpaid: ["To'lanmagan", 'bad'], partial: ['Qisman', 'warn'], paid: ["To'langan", 'ok'] };
export const CHANNEL = { site: 'Sayt', app: 'Mobil ilova', telegram: 'Telegram bot', agent: 'Agent', crm: 'CRM' };
export const BATCH_STAGE = {
  planned: ['Rejada', 'mute'], materials_issued: ['Xomashyo berildi', 'mute'], production: ['Ishlab chiqarish', 'ok'],
  packaging: ['Qadoqlash', 'warn'], qc: ['QC', 'info'], released: ['Omborda', 'ok'], rejected: ['Rad etildi', 'bad']
};
export const LEAD_STAGE = {
  new: 'Yangi', contacted: 'Aloqaga chiqildi', offer: 'Taklif yuborildi', negotiation: 'Muzokara', won: 'Yutildi', lost: "Yo'qotildi"
};
export const SOURCE = { instagram: 'Instagram', telegram: 'Telegram', facebook: 'Facebook', site: 'Sayt', call: "Qo'ng'iroq", other: 'Boshqa' };
