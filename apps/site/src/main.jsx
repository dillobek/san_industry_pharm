import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createApi, money } from '@farm/shared';
import './site.css';

const api = createApi(import.meta.env.VITE_API_URL || '/api', 'farm.site');

const COMPANY = {
  name: 'San Industry Pharm',
  legal: '«San Industry Pharm» MChJ',
  address: 'Toshkent shahri, M. Ulug\'bek tumani',
  phones: ['+998 99 101 31 14', '+998 95 110 37 10', '+998 88 827 17 10', '+998 70 081 31 14', '+998 88 999 14 01'],
  telegram: 'San_industry_pharm',
  inn: '306661993', oked: '21200', director: 'Azimov N.X.'
};
const FORMS = [['', 'Barchasi'], ['sirop', 'Sirop'], ['tomchi', 'Tomchi'], ['sprey', 'Sprey'], ['kapsula', 'Kapsula']];
const tel = (p) => `tel:${p.replace(/\s/g, '')}`;

// UTM belgilarini saqlab qo'yamiz — so'rov formasi CRM'da reklama kampaniyasiga bog'lanadi
const UTM = (() => {
  try {
    const q = new URLSearchParams(window.location.search);
    const fresh = Object.fromEntries([...q.entries()].filter(([k]) => k.startsWith('utm_')));
    if (Object.keys(fresh).length) sessionStorage.setItem('utm', JSON.stringify(fresh));
    return JSON.parse(sessionStorage.getItem('utm') || '{}');
  } catch { return {}; }
})();

/** Narx: blok rejimida ulgurji pog'onalar qo'llanadi (API bilan bir xil hisob) */
function linePrice(p, mode, qty) {
  if (mode === 'block') {
    let price = Number(p.wholesale_price);
    for (const t of p.wholesale_tiers || []) if (qty >= t.min_blocks && Number(t.price) < price) price = Number(t.price);
    return { unit: price, total: qty * p.pack_size * price, units: qty * p.pack_size };
  }
  return { unit: Number(p.retail_price), total: qty * Number(p.retail_price), units: qty };
}

function useCart() {
  const [cart, setCart] = useState(() => {
    try { return JSON.parse(localStorage.getItem('site.cart')) || { mode: 'piece', items: {} }; } catch { return { mode: 'piece', items: {} }; }
  });
  useEffect(() => { localStorage.setItem('site.cart', JSON.stringify(cart)); }, [cart]);
  return {
    cart,
    setMode: (mode) => setCart((c) => ({ ...c, mode })),
    set: (id, qty) => setCart((c) => {
      const items = { ...c.items };
      if (qty > 0) items[id] = qty; else delete items[id];
      return { ...c, items };
    }),
    add: (id, qty = 1) => setCart((c) => ({ ...c, items: { ...c.items, [id]: (c.items[id] || 0) + qty } })),
    clear: () => setCart((c) => ({ ...c, items: {} }))
  };
}

function Img({ src, className, label, style }) {
  return <div className={`ph ${className || ''}`} role={label ? 'img' : undefined} aria-label={label} style={{ ...style, ...(src ? { backgroundImage: `url(${src}), repeating-linear-gradient(135deg, #E1EBE5 0 10px, #ECF2EE 10px 20px)` } : {}) }} />;
}

function App() {
  const [products, setProducts] = useState(null);
  const [form, setForm] = useState('');
  const [open, setOpen] = useState(null);       // mahsulot oynasi
  const [drawer, setDrawer] = useState(false);  // savat
  const [toast, setToast] = useState('');
  const c = useCart();

  useEffect(() => { api.get('/public/products').then((r) => setProducts(r.items)).catch(() => setProducts([])); }, []);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(''), 2500); return () => clearTimeout(t); }, [toast]);

  const count = Object.values(c.cart.items).reduce((s, n) => s + n, 0);
  const shown = (products || []).filter((p) => !form || p.form === form);
  const addToCart = (p, qty = 1) => { c.add(p.id, qty); setToast(`${p.name} savatga qo'shildi`); };

  return (
    <>
      <div className="topbar">
        <div className="wrap">
          <div className="items">
            <span>{COMPANY.address}</span>
            <a href={tel(COMPANY.phones[0])}>{COMPANY.phones[0]}</a>
            <a href={`https://t.me/${COMPANY.telegram}`} target="_blank" rel="noreferrer">@{COMPANY.telegram}</a>
          </div>
          <span>Dush–Shan, 9:00–18:00</span>
        </div>
      </div>

      <header className="site">
        <div className="wrap">
          <a className="brand" href="#top"><span className="mark" aria-hidden="true">SP</span><span><b>{COMPANY.name}</b><small>Tabiiy BFQ ishlab chiqaruvchi</small></span></a>
          <nav className="main" aria-label="Asosiy menyu">
            <a href="#products">Mahsulotlar</a><a href="#wholesale">Dorixonalar uchun</a><a href="#about">Korxona</a><a href="#contact">Aloqa</a>
          </nav>
          <div className="head-actions">
            <button className="cart-btn" aria-label={`Savat, ${count} ta`} onClick={() => setDrawer(true)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="8" cy="21" r="1" /><circle cx="19" cy="21" r="1" /><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" /></svg>
              {count > 0 && <span className="count">{count}</span>}
            </button>
            <a className="btn btn-primary btn-sm" href="#products">Buyurtma berish</a>
          </div>
        </div>
      </header>

      <main id="top">
        <div className="wrap hero">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            <span className="pill">Biologik faol qo'shimchalar · O'zbekistonda ishlab chiqarilgan</span>
            <h1>Tabiiy ingredientlar asosidagi siroplar, tomchilar va kapsulalar</h1>
            <p className="lead">O'simlik ekstraktlari va vitamin-mineral komplekslaridan tayyorlangan mahsulotlar. Donalab xarid qiling yoki dorixonangiz uchun ulgurji buyurtma bering.</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <a className="btn btn-primary" href="#products">Katalogni ko'rish</a>
              <a className="btn btn-outline" href="#wholesale">Ulgurji buyurtma</a>
            </div>
            <div className="checks"><span>Donalab va ulgurji</span><span>Respublika bo'ylab yetkazish</span><span>Click va Payme orqali to'lov</span></div>
          </div>
          <div className="hero-visual">
            <Img className="img" src="/images/hero.jpg" label="San Industry Pharm mahsulotlari" />
            <div className="hero-card">
              <span className="small muted" style={{ fontWeight: 700 }}>Dorixonalar uchun</span>
              <b style={{ fontSize: 17, lineHeight: 1.3 }}>Shaxsiy sotuv agenti, ulgurji narx va tez yetkazib berish</b>
              <a href="#wholesale" style={{ fontWeight: 700, fontSize: 14 }}>Hamkor bo'lish →</a>
            </div>
          </div>
        </div>

        <div className="wrap">
          <div className="trust">
            <div><i aria-hidden="true">✓</i>Davlat ro'yxatidan o'tgan mahsulotlar</div>
            <div><i aria-hidden="true">✓</i>Sanitariya-epidemiologik xulosalar 2024–2025</div>
            <div><i aria-hidden="true">✓</i>O'z ishlab chiqarishimiz, Toshkent</div>
            <div><i aria-hidden="true">✓</i>Dorixonalarga to'g'ridan-to'g'ri yetkazish</div>
          </div>

          <section id="products">
            <div className="sec-head">
              <div><h2 className="sec">Mahsulotlar</h2><p>Shakl bo'yicha saralang. Har bir mahsulotni donalab yoki blok bilan buyurtma qilish mumkin.</p></div>
              <div className="filters" role="group" aria-label="Kategoriya">
                {FORMS.map(([v, l]) => <button key={v} className="chip" aria-pressed={form === v} onClick={() => setForm(v)}>{l}</button>)}
              </div>
            </div>
            <div className="grid-products">
              {products === null && <p className="muted">Yuklanmoqda…</p>}
              {products && !shown.length && <p className="muted">Bu bo'limda hozircha mahsulot yo'q.</p>}
              {shown.map((p) => (
                <article key={p.id} className="card">
                  <Img className="img" src={p.image_url} label={p.name} />
                  <div className="body">
                    <div><h3>{p.name}</h3><span className="small muted">{p.volume} · blokda {p.pack_size} dona{!p.in_stock && ' · vaqtincha tugagan'}</span></div>
                    <div className="price"><b>{money(p.retail_price)} so'm</b><span className="small muted">ulgurji: {money(p.wholesale_price)}</span></div>
                    <div className="row2">
                      <button className="btn btn-primary btn-sm" disabled={!p.in_stock} onClick={() => addToCart(p)}>Savatga</button>
                      <button className="btn btn-outline btn-sm" onClick={() => setOpen(p)}>Batafsil</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section id="wholesale" className="wholesale">
            <div className="sec-head" style={{ margin: 0 }}>
              <div style={{ maxWidth: 620 }}>
                <span style={{ color: 'var(--amber)', fontWeight: 700, fontSize: 14 }}>Dorixonalar va distribyutorlar</span>
                <h2 className="sec" style={{ marginTop: 10 }}>Ulgurji hamkorlik — buyurtmadan yetkazishgacha bitta tizimda</h2>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                <a className="btn btn-amber" href="#contact">Hamkor bo'lish</a>
                <a className="btn btn-ghost-dark" href={`https://t.me/${COMPANY.telegram}`} target="_blank" rel="noreferrer">Telegram orqali</a>
              </div>
            </div>
            <ol className="steps">
              <li><b className="n">01</b><b>Ro'yxatdan o'ting</b><span>Dorixona nomi, STIR va manzil — bir daqiqada.</span></li>
              <li><b className="n">02</b><b>Buyurtma bering</b><span>Sayt, ilova, Telegram bot yoki agentingiz orqali.</span></li>
              <li><b className="n">03</b><b>Agent tasdiqlaydi</b><span>Narx, muddat va to'lov shartlari kelishiladi.</span></li>
              <li><b className="n">04</b><b>Yetkazib beramiz</b><span>Hujjatlar va hisob-faktura bilan birga.</span></li>
            </ol>
          </section>

          <section id="about" className="two">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <h2 className="sec">Korxona haqida</h2>
              <p className="lead">{COMPANY.legal} — tabiiy ingredientlar asosida biologik faol qo'shimchalar, siroplar, tomchilar va parvarish vositalarini ishlab chiqaruvchi Toshkentdagi korxona.</p>
              <Img src="/images/factory.jpg" label="Ishlab chiqarish sexi" style={{ height: 240, borderRadius: 20 }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <h3 style={{ margin: 0, fontSize: 20 }}>Hujjatlar va sertifikatlar</h3>
              <div className="certs">
                {[['cert-1.jpg', 'Davlat ro\'yxatidan o\'tganlik guvohnomasi'], ['cert-2.jpg', 'Sanitariya-epidemiologik xulosa, 2024'], ['cert-3.jpg', 'Sanitariya-epidemiologik xulosa, 2025']].map(([f, l]) => (
                  <figure key={f}><Img className="img" src={`/images/${f}`} label={l} /><figcaption>{l}</figcaption></figure>
                ))}
              </div>
              <div className="req">
                <div><span className="muted">Direktor</span><br /><b>{COMPANY.director}</b></div>
                <div><span className="muted">STIR (INN)</span><br /><b>{COMPANY.inn}</b></div>
                <div><span className="muted">OKED</span><br /><b>{COMPANY.oked}</b></div>
              </div>
            </div>
          </section>

          <section id="contact" className="two">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <h2 className="sec">Aloqa</h2>
              <p className="lead" style={{ fontSize: 16 }}>Narx, ulgurji shartlar yoki hamkorlik bo'yicha yozing — menejerimiz bog'lanadi.</p>
              <b>{COMPANY.address}</b>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{COMPANY.phones.map((p) => <a key={p} href={tel(p)} style={{ fontWeight: 700 }}>{p}</a>)}</div>
              <a href={`https://t.me/${COMPANY.telegram}`} target="_blank" rel="noreferrer" style={{ fontWeight: 700 }}>Telegram: @{COMPANY.telegram}</a>
            </div>
            <ContactForm />
          </section>
        </div>
      </main>

      <footer>
        <div className="wrap">
          <div className="cols">
            <div><b style={{ color: '#fff', fontSize: 18 }}>{COMPANY.name}</b><p className="small">Tabiiy ingredientlar asosidagi BFQ, siroplar, tomchilar va parvarish vositalari.</p></div>
            <nav aria-label="Pastki menyu" style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
              <a href="#products">Mahsulotlar</a><a href="#wholesale">Dorixonalar uchun</a><a href="#about">Korxona</a><a href="#contact">Aloqa</a>
            </nav>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}><b style={{ color: '#fff' }}>Bog'lanish</b><a href={tel(COMPANY.phones[0])}>{COMPANY.phones[0]}</a><a href={`https://t.me/${COMPANY.telegram}`}>@{COMPANY.telegram}</a></div>
          </div>
          <div className="bottom">
            <span>© {new Date().getFullYear()} {COMPANY.legal} · STIR {COMPANY.inn} · OKED {COMPANY.oked}</span>
            <span>BFQ dori vositasi emas. Qo'llashdan oldin mutaxassis bilan maslahatlashing.</span>
          </div>
        </div>
      </footer>

      {open && <ProductModal p={open} onClose={() => setOpen(null)} onAdd={(qty, mode) => { c.setMode(mode); addToCart(open, qty); setOpen(null); }} />}
      {drawer && <Cart products={products || []} c={c} onClose={() => setDrawer(false)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

function ContactForm() {
  const [f, setF] = useState({ name: '', phone: '+998 ', request_type: 'Ulgurji hamkorlik (dorixona)', pharmacy_name: '', message: '' });
  const [state, setState] = useState({ busy: false, ok: false, err: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, ok: false, err: '' });
    try {
      await api.post('/public/leads', { ...f, pharmacy_name: f.pharmacy_name || undefined, message: f.message || undefined, utm: Object.keys(UTM).length ? UTM : undefined });
      setState({ busy: false, ok: true, err: '' });
    } catch (x) { setState({ busy: false, ok: false, err: x.status === 429 ? 'Juda ko\'p so\'rov, birozdan keyin urinib ko\'ring' : x.message }); }
  };
  if (state.ok) return <div className="panel"><h3 style={{ margin: 0 }}>Rahmat!</h3><div className="alert alert-ok">So'rovingiz qabul qilindi. Menejerimiz tez orada qo'ng'iroq qiladi.</div></div>;
  return (
    <form className="panel" onSubmit={submit}>
      <h3 style={{ margin: 0, fontSize: 22 }}>So'rov qoldirish</h3>
      <div className="form-grid">
        <label className="field">Ismingiz<input className="input" required minLength={2} value={f.name} onChange={set('name')} /></label>
        <label className="field">Telefon<input className="input" required inputMode="tel" value={f.phone} onChange={set('phone')} /></label>
      </div>
      <label className="field">So'rov turi
        <select className="input" value={f.request_type} onChange={set('request_type')}>
          <option>Ulgurji hamkorlik (dorixona)</option><option>Donalab xarid</option><option>Narx so'rash</option><option>Boshqa</option>
        </select>
      </label>
      <label className="field">Dorixona nomi (ixtiyoriy)<input className="input" value={f.pharmacy_name} onChange={set('pharmacy_name')} /></label>
      <label className="field">Xabar<textarea className="input" rows={4} value={f.message} onChange={set('message')} placeholder="Qaysi mahsulot va qancha miqdorda kerak?" /></label>
      {state.err && <div className="alert alert-bad">{state.err}</div>}
      <button className="btn btn-primary" disabled={state.busy}>Yuborish</button>
    </form>
  );
}

function ProductModal({ p, onClose, onAdd }) {
  const [mode, setMode] = useState('piece');
  const [qty, setQty] = useState(1);
  const lp = linePrice(p, mode, qty);
  useEffect(() => { const h = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={p.name}>
        <div className="drawer-head"><h2 style={{ fontSize: 20 }}>{p.name}</h2><button className="x" aria-label="Yopish" onClick={onClose}>×</button></div>
        <div className="content">
          <Img src={p.image_url} label={p.name} style={{ aspectRatio: '1 / 1', borderRadius: 18 }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <span className="pill" style={{ textTransform: 'capitalize' }}>{p.form} · {p.volume}</span>
            {p.description && <p style={{ margin: 0, lineHeight: 1.6, color: 'var(--ink2)' }}>{p.description}</p>}
            <div className="seg" role="group" aria-label="Xarid turi">
              <button aria-pressed={mode === 'piece'} onClick={() => setMode('piece')}>Donalab</button>
              <button aria-pressed={mode === 'block'} onClick={() => setMode('block')}>Ulgurji · blok ({p.pack_size})</button>
            </div>
            {mode === 'block' && (
              <div className="tiers">
                <div><span>Blok soni</span><span>Narx (dona)</span></div>
                <div><span>1 blokdan</span><b>{money(p.wholesale_price)} so'm</b></div>
                {(p.wholesale_tiers || []).map((t) => <div key={t.min_blocks}><span>{t.min_blocks} blokdan</span><b>{money(t.price)} so'm</b></div>)}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div className="stepper"><button aria-label="Kamaytirish" onClick={() => setQty(Math.max(1, qty - 1))}>−</button><span>{qty}</span><button aria-label="Ko'paytirish" onClick={() => setQty(qty + 1)}>+</button></div>
              <div style={{ textAlign: 'right' }}><div className="small muted">{lp.units} dona × {money(lp.unit)}</div><b style={{ fontSize: 24 }}>{money(lp.total)} so'm</b></div>
            </div>
            <button className="btn btn-primary" disabled={!p.in_stock} onClick={() => onAdd(qty, mode)}>{p.in_stock ? 'Savatga qo\'shish' : 'Vaqtincha tugagan'}</button>
            <span className="small muted">BFQ dori vositasi emas. Qo'llashdan oldin mutaxassis bilan maslahatlashing.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Cart({ products, c, onClose }) {
  const [step, setStep] = useState('cart'); // cart → details → otp → done
  const [f, setF] = useState({ contact_name: '', phone: '+998 ', address: '', comment: '', payment_method: 'click' });
  const [code, setCode] = useState('');
  const [state, setState] = useState({ busy: false, err: '', order: null });
  const byId = Object.fromEntries(products.map((p) => [p.id, p]));
  const lines = useMemo(() => Object.entries(c.cart.items).filter(([id]) => byId[id]).map(([id, qty]) => ({ p: byId[id], qty, ...linePrice(byId[id], c.cart.mode, qty) })), [c.cart, products]); // eslint-disable-line
  const total = lines.reduce((s, l) => s + l.total, 0);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  useEffect(() => { const h = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);

  const placeOrder = async () => {
    const r = await api.post('/shop/orders', {
      mode: c.cart.mode, channel: 'site', payment_method: f.payment_method, contact_name: f.contact_name, address: f.address, comment: f.comment || undefined,
      items: lines.map((l) => ({ product_id: l.p.id, qty: l.qty })), return_url: `${window.location.origin}/?paid=1`
    });
    c.clear();
    if (r.pay_url) { window.location.href = r.pay_url; return; }
    setState({ busy: false, err: '', order: r.order });
    setStep('done');
  };

  const run = async (fn) => {
    setState((s) => ({ ...s, busy: true, err: '' }));
    try { await fn(); setState((s) => ({ ...s, busy: false })); } catch (x) { setState((s) => ({ ...s, busy: false, err: x.message })); }
  };

  const submitDetails = (e) => {
    e.preventDefault();
    run(async () => {
      // Sessiya bo'lsa to'g'ridan-to'g'ri buyurtma, aks holda telefonni OTP bilan tasdiqlaymiz
      if (await api.refresh()) return placeOrder();
      await api.post('/auth/otp/request', { phone: f.phone });
      setStep('otp');
    });
  };
  const submitOtp = (e) => {
    e.preventDefault();
    run(async () => {
      api.setSession(await api.post('/auth/otp/verify', { phone: f.phone, code, full_name: f.contact_name }));
      await placeOrder();
    });
  };

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Savat">
        <div className="drawer-head"><h2>{step === 'done' ? 'Buyurtma qabul qilindi' : step === 'cart' ? 'Savat' : 'Rasmiylashtirish'}</h2><button className="x" aria-label="Yopish" onClick={onClose}>×</button></div>

        {step === 'done' && (
          <div className="drawer-body">
            <div className="alert alert-ok">Buyurtma <b>{state.order?.number}</b> qabul qilindi. Menejerimiz qo'ng'iroq qilib tasdiqlaydi.</div>
            <button className="btn btn-primary" onClick={onClose}>Yopish</button>
          </div>
        )}

        {step === 'cart' && (<>
          <div className="drawer-body">
            <div className="seg" role="group" aria-label="Xarid turi">
              <button aria-pressed={c.cart.mode === 'piece'} onClick={() => c.setMode('piece')}>Donalab</button>
              <button aria-pressed={c.cart.mode === 'block'} onClick={() => c.setMode('block')}>Ulgurji (blok)</button>
            </div>
            {!lines.length && <p className="muted">Savat bo'sh. Katalogdan mahsulot tanlang.</p>}
            {lines.map((l) => (
              <div key={l.p.id} className="line">
                <Img className="thumb" src={l.p.image_url} />
                <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 15 }}>{l.p.name}</b><div className="small muted">{c.cart.mode === 'block' ? `${l.qty} blok · ${l.units} dona` : `${l.qty} dona`} × {money(l.unit)}</div><b>{money(l.total)} so'm</b></div>
                <div className="stepper"><button aria-label="Kamaytirish" onClick={() => c.set(l.p.id, l.qty - 1)}>−</button><span>{l.qty}</span><button aria-label="Ko'paytirish" onClick={() => c.set(l.p.id, l.qty + 1)}>+</button></div>
              </div>
            ))}
          </div>
          <div className="drawer-foot">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 18 }}><b>Jami</b><b>{money(total)} so'm</b></div>
            <span className="small muted">Yetkazish narxi buyurtma tasdiqlanganda qo'shiladi (ulgurji 10 blokdan — bepul).</span>
            <button className="btn btn-primary" disabled={!lines.length} onClick={() => setStep('details')}>Rasmiylashtirish</button>
          </div>
        </>)}

        {step === 'details' && (
          <form onSubmit={submitDetails} style={{ display: 'contents' }}>
            <div className="drawer-body">
              <label className="field">Ism yoki dorixona nomi<input className="input" required value={f.contact_name} onChange={set('contact_name')} /></label>
              <label className="field">Telefon<input className="input" required inputMode="tel" value={f.phone} onChange={set('phone')} /></label>
              <label className="field">Manzil<input className="input" required value={f.address} onChange={set('address')} placeholder="Shahar, ko'cha, uy" /></label>
              <label className="field">Izoh<textarea className="input" rows={2} value={f.comment} onChange={set('comment')} /></label>
              <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="field" style={{ marginBottom: 8 }}>To'lov usuli</legend>
                <div className="radio-row">
                  {[['click', 'Click'], ['payme', 'Payme'], ['cash', 'Naqd (yetkazganda)'], ['bank', 'Bank o\'tkazmasi']].map(([v, l]) => (
                    <label key={v}><input type="radio" name="pay" checked={f.payment_method === v} onChange={() => setF({ ...f, payment_method: v })} />{l}</label>
                  ))}
                </div>
              </fieldset>
              {state.err && <div className="alert alert-bad">{state.err}</div>}
            </div>
            <div className="drawer-foot">
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 18 }}><b>Jami</b><b>{money(total)} so'm</b></div>
              <button className="btn btn-primary" disabled={state.busy}>{['click', 'payme'].includes(f.payment_method) ? 'To\'lovga o\'tish' : 'Buyurtma berish'}</button>
              <button type="button" className="btn btn-outline" onClick={() => setStep('cart')}>Orqaga</button>
            </div>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={submitOtp} style={{ display: 'contents' }}>
            <div className="drawer-body">
              <p>Telefon raqamingizni tasdiqlang: <b>{f.phone}</b> ga SMS kod yuborildi.</p>
              <label className="field">SMS kod<input className="input" autoFocus required inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></label>
              {state.err && <div className="alert alert-bad">{state.err}</div>}
            </div>
            <div className="drawer-foot">
              <button className="btn btn-primary" disabled={state.busy || code.length < 4}>Tasdiqlash va buyurtma berish</button>
              <button type="button" className="btn btn-outline" onClick={() => setStep('details')}>Raqamni o'zgartirish</button>
            </div>
          </form>
        )}
      </aside>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
