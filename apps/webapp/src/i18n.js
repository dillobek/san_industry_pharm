import { createContext, createElement, useContext, useMemo, useState } from 'react';

/*
 * WebApp tillari: uz — o'zbekcha (lotin), oz — ўзбекча (кирилл), ru — русский.
 * Kirill matni lotin matnidan avtomatik o'giriladi, shuning uchun alohida lug'at shart emas.
 */
export const LANGS = [['uz', "O'zbekcha"], ['oz', 'Ўзбекча'], ['ru', 'Русский']];

const uz = {
  tab_products: 'Mahsulotlar', tab_cart: 'Savat', tab_profile: 'Profil', tab_agent: 'Agent', tab_admin: 'Admin',
  all: 'Barchasi', f_sirop: 'Sirop', f_tomchi: 'Tomchi', f_sprey: 'Sprey', f_kapsula: 'Kapsula',
  search: 'Qidirish', add: "Qo'shish", out_of_stock: 'Tugagan', sum: "so'm", pcs: 'dona', blocks: 'blok',
  per_block: 'blokda {n} dona', loading: 'Yuklanmoqda…', nothing_found: 'Hech narsa topilmadi',
  added: "Savatga qo'shildi", go_cart: "Savatga o'tish · {n}", details: 'Batafsil', close: 'Yopish',
  bfq_note: "BFQ dori vositasi emas. Qo'llashdan oldin mutaxassis bilan maslahatlashing.",

  cart_empty: "Savat bo'sh", cart_empty_hint: "Mahsulotlar bo'limidan tanlang", to_products: "Mahsulotlarga o'tish",
  retail: 'Donalab', wholesale: 'Ulgurji', total: 'Jami', remove: "O'chirish",
  delivery_note: "Yetkazish narxi buyurtma tasdiqlanganda qo'shiladi (ulgurji 10 blokdan — bepul).",
  checkout: 'Rasmiylashtirish', name_or_pharmacy: 'Ism yoki dorixona nomi', address: 'Manzil', address_ph: "Ko'cha, uy, mo'ljal",
  comment: 'Izoh', payment: "To'lov usuli", cash: 'Naqd', bank: "Bank o'tkazmasi", pay: "To'lash", place_order: 'Buyurtma berish',
  order_ok: 'Buyurtma {n} qabul qilindi', order_ok_hint: "Menejerimiz tez orada bog'lanib tasdiqlaydi.", my_orders: 'Buyurtmalarim',
  fill_required: 'Ism va manzilni kiriting',

  phone: 'Telefon', role_customer: 'Mijoz', role_agent: 'Agent', language: 'Til', support: "Qo'llab-quvvatlash",
  orders_empty: "Hali buyurtma yo'q.", pay_with: '{p} orqali to\'lash',
  st_new: 'Yangi', st_confirmed: 'Tasdiqlandi', st_picking: "Yig'ilmoqda", st_shipping: "Yo'lda", st_delivered: 'Yetkazildi', st_cancelled: 'Bekor qilindi',
  pay_unpaid: "To'lanmagan", pay_partial: 'Qisman', pay_paid: "To'langan",

  bulk: 'Katta miqdorda xarid', bulk_sub: 'Ulgurji narx va maxsus shartlar',
  bulk_intro: "Blok bilan xarid qilsangiz narx pasayadi. Ko'p blok olsangiz — yanada arzon. Juda katta hajm uchun maxsus narx so'rang.",
  from_blocks: '{n} blokdan', price_piece: 'dona narxi', estimate: 'Taxminiy summa',
  add_to_cart_wholesale: "Ulgurji savatga qo'shish", ask_price: "Maxsus narx so'rash",
  ask_price_hint: "Mahsulot va hajmni yozing — menejer narx taklifi bilan bog'lanadi.",
  pharmacy_name: 'Dorixona / kompaniya nomi', region: 'Viloyat, shahar', send: 'Yuborish',
  bulk_sent: "So'rovingiz yuborildi. Menejer tez orada bog'lanadi.", bulk_need: 'Mahsulot tanlang yoki izoh yozing',

  become_agent: "Agent bo'lish", become_agent_sub: "Dorixonalarga mahsulotlarimizni sotib daromad qiling",
  agent_intro: "Agentlarimiz o'z hududidagi dorixonalarga mahsulot yetkazadi, buyurtma oladi va har bir sotuvdan daromad qiladi.",
  agent_b1: "Ombordan tovar olasiz — o'z pulingiz kerak emas", agent_b2: 'Ilovada sotuv, qarz va balans hisobi', agent_b3: "Rasmiy hujjatlar va ishlab chiqaruvchi narxi",
  full_name: 'F.I.Sh.', experience: 'Savdo tajribangiz', experience_ph: "Masalan: 2 yil dori distributsiyasida", apply: 'Ariza yuborish',
  app_pending: "Arizangiz ko'rib chiqilmoqda", app_pending_hint: "Menejerimiz siz bilan bog'lanadi. Odatda 1–2 ish kuni.",
  app_rejected: 'Oldingi arizangiz rad etilgan. Qayta yuborishingiz mumkin.', app_approved: 'Siz agentsiz', app_approved_hint: '"Agent" bo\'limidan foydalaning.',

  login_title: 'Buyurtma berish uchun raqamingizni ulashing', login_hint: "Raqamingizni Telegram o'zi tasdiqlaydi — SMS kod kerak emas.",
  share_phone: 'Raqamni ulashish', checking: 'Tekshirilmoqda…', share_needed: 'Davom etish uchun raqamni ulashing',
  update_tg: 'Telegram ilovangizni yangilang', not_confirmed: "Raqam tasdiqlanmadi. Qaytadan urinib ko'ring.",
  open_in_tg: 'Bu sahifa Telegram bot ichida ochiladi. Botga kirib "Katalog" tugmasini bosing.'
};

const ru = {
  tab_products: 'Товары', tab_cart: 'Корзина', tab_profile: 'Профиль', tab_agent: 'Агент', tab_admin: 'Админ',
  all: 'Все', f_sirop: 'Сиропы', f_tomchi: 'Капли', f_sprey: 'Спреи', f_kapsula: 'Капсулы',
  search: 'Поиск', add: 'Добавить', out_of_stock: 'Нет в наличии', sum: 'сум', pcs: 'шт', blocks: 'блок',
  per_block: 'в блоке {n} шт', loading: 'Загрузка…', nothing_found: 'Ничего не найдено',
  added: 'Добавлено в корзину', go_cart: 'В корзину · {n}', details: 'Подробнее', close: 'Закрыть',
  bfq_note: 'БАД не является лекарственным средством. Перед применением проконсультируйтесь со специалистом.',

  cart_empty: 'Корзина пуста', cart_empty_hint: 'Выберите товары в каталоге', to_products: 'Перейти к товарам',
  retail: 'В розницу', wholesale: 'Оптом', total: 'Итого', remove: 'Удалить',
  delivery_note: 'Стоимость доставки добавляется при подтверждении (опт от 10 блоков — бесплатно).',
  checkout: 'Оформление', name_or_pharmacy: 'Имя или название аптеки', address: 'Адрес', address_ph: 'Улица, дом, ориентир',
  comment: 'Комментарий', payment: 'Способ оплаты', cash: 'Наличные', bank: 'Перечисление', pay: 'Оплатить', place_order: 'Оформить заказ',
  order_ok: 'Заказ {n} принят', order_ok_hint: 'Менеджер скоро свяжется для подтверждения.', my_orders: 'Мои заказы',
  fill_required: 'Укажите имя и адрес',

  phone: 'Телефон', role_customer: 'Покупатель', role_agent: 'Агент', language: 'Язык', support: 'Поддержка',
  orders_empty: 'Заказов пока нет.', pay_with: 'Оплатить через {p}',
  st_new: 'Новый', st_confirmed: 'Подтверждён', st_picking: 'Собирается', st_shipping: 'В пути', st_delivered: 'Доставлен', st_cancelled: 'Отменён',
  pay_unpaid: 'Не оплачен', pay_partial: 'Частично', pay_paid: 'Оплачен',

  bulk: 'Крупные закупки', bulk_sub: 'Оптовые цены и особые условия',
  bulk_intro: 'При покупке блоками цена ниже. Чем больше блоков — тем дешевле. Для очень больших объёмов запросите специальную цену.',
  from_blocks: 'от {n} блоков', price_piece: 'цена за шт', estimate: 'Примерная сумма',
  add_to_cart_wholesale: 'В оптовую корзину', ask_price: 'Запросить спеццену',
  ask_price_hint: 'Напишите товары и объём — менеджер свяжется с предложением.',
  pharmacy_name: 'Аптека / компания', region: 'Область, город', send: 'Отправить',
  bulk_sent: 'Запрос отправлен. Менеджер скоро свяжется.', bulk_need: 'Выберите товары или напишите комментарий',

  become_agent: 'Стать агентом', become_agent_sub: 'Зарабатывайте на продаже нашей продукции аптекам',
  agent_intro: 'Наши агенты поставляют продукцию в аптеки своего региона, принимают заказы и получают доход с каждой продажи.',
  agent_b1: 'Товар со склада — без вложений', agent_b2: 'Учёт продаж, долгов и баланса в приложении', agent_b3: 'Официальные документы и цена производителя',
  full_name: 'Ф.И.О.', experience: 'Опыт в продажах', experience_ph: 'Например: 2 года в фармдистрибуции', apply: 'Отправить заявку',
  app_pending: 'Заявка на рассмотрении', app_pending_hint: 'Менеджер свяжется с вами. Обычно 1–2 рабочих дня.',
  app_rejected: 'Предыдущая заявка отклонена. Можно отправить снова.', app_approved: 'Вы агент', app_approved_hint: 'Пользуйтесь разделом «Агент».',

  login_title: 'Поделитесь номером, чтобы оформлять заказы', login_hint: 'Номер подтверждает сам Telegram — SMS-код не нужен.',
  share_phone: 'Поделиться номером', checking: 'Проверяем…', share_needed: 'Чтобы продолжить, поделитесь номером',
  update_tg: 'Обновите приложение Telegram', not_confirmed: 'Номер не подтверждён. Попробуйте ещё раз.',
  open_in_tg: 'Эта страница открывается внутри Telegram-бота. Откройте бота и нажмите «Каталог».'
};

/** O'zbek lotin → kirill */
const MAP = { a: 'а', b: 'б', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'ҳ', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'қ', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', x: 'х', y: 'й', z: 'з' };
const PAIRS = [["o'", 'ў'], ["g'", 'ғ'], ['sh', 'ш'], ['ch', 'ч'], ['yo', 'ё'], ['yu', 'ю'], ['ya', 'я'], ['ye', 'е']];
export function toCyrillic(text) {
  const s = String(text).replace(/[‘’ʻʼ`]/g, "'");
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]; const lo = ch.toLowerCase(); const up = ch !== lo;
    const two = s.slice(i, i + 2).toLowerCase();
    const pair = PAIRS.find(([l]) => l === two);
    const keep = (c) => (up ? c.toUpperCase() : c);
    if (pair) { out += keep(pair[1]); i++; continue; }
    if (lo === 'e' && (i === 0 || !/[a-z']/i.test(s[i - 1]))) { out += keep('э'); continue; }
    if (ch === "'" && /[a-z]/i.test(s[i - 1] || '') && /[a-z]/i.test(s[i + 1] || '')) { out += 'ъ'; continue; }
    out += MAP[lo] ? keep(MAP[lo]) : ch;
  }
  return out;
}

function translate(lang, key, vars) {
  let s = (lang === 'ru' ? ru[key] : uz[key]) ?? uz[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
  return lang === 'oz' ? toCyrillic(s) : s;
}

const Ctx = createContext(null);
export function I18nProvider({ initial, children }) {
  const [lang, setLang] = useState(() => {
    try { return localStorage.getItem('farm.tg.lang') || initial || 'uz'; } catch { return initial || 'uz'; }
  });
  const value = useMemo(() => ({
    lang,
    setLang: (l) => { setLang(l); try { localStorage.setItem('farm.tg.lang', l); } catch { /* */ } },
    t: (k, v) => translate(lang, k, v),
    /** Ma'lumot matni (mahsulot nomi va h.k.) — kirillda o'giriladi, rus tilida o'zgarmaydi */
    tx: (s) => (lang === 'oz' && s ? toCyrillic(s) : s)
  }), [lang]);
  return createElement(Ctx.Provider, { value }, children);
}
export const useT = () => useContext(Ctx);
