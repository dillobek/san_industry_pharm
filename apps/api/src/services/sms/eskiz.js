import { getSecret, setSecret } from '../settings.js';

// Eskiz.uz SMS API. Diqqat: Eskiz kabinetida SMS shabloni oldindan tasdiqlangan bo'lishi kerak,
// aks holda xabar rad etiladi (ERP > Sozlamalar > OTP shabloni bilan bir xil bo'lsin).
const BASE = 'https://notify.eskiz.uz/api';

async function login() {
  const email = await getSecret('otp.eskiz.email');
  const password = await getSecret('otp.eskiz.password');
  if (!email || !password) throw new Error('Eskiz email/paroli kiritilmagan (ERP > Sozlamalar > Integratsiyalar)');
  const body = new FormData();
  body.append('email', email);
  body.append('password', password);
  const r = await fetch(`${BASE}/auth/login`, { method: 'POST', body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j?.data?.token) throw new Error('Eskiz login xatosi: ' + (j?.message || r.status));
  await setSecret('otp.eskiz.token', j.data.token);
  return j.data.token;
}

export async function sendSmsEskiz(phone, message) {
  const sender = (await getSecret('otp.eskiz.sender')) || '4546';
  let token = (await getSecret('otp.eskiz.token')) || (await login());

  const send = async (tk) => {
    const body = new FormData();
    body.append('mobile_phone', phone);
    body.append('message', message);
    body.append('from', sender);
    return fetch(`${BASE}/message/sms/send`, { method: 'POST', headers: { Authorization: `Bearer ${tk}` }, body });
  };

  let r = await send(token);
  if (r.status === 401) {
    token = await login();
    r = await send(token);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Eskiz SMS xatosi: ' + (j?.message || r.status));
  return j;
}
