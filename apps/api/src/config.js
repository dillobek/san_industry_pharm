function required(name) {
  const v = process.env[name];
  if (!v) throw new Error(`.env da ${name} topilmadi (.env.example faylini ko'ring)`);
  return v;
}

const masterKeyB64 = required('APP_MASTER_KEY');
const masterKey = Buffer.from(masterKeyB64, 'base64');
if (masterKey.length !== 32) {
  throw new Error('APP_MASTER_KEY 32 baytli base64 bo\'lishi kerak');
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 4000),
  databaseUrl: required('DATABASE_URL'),
  masterKey,
  corsOrigins: (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  otpDevConsole: process.env.OTP_DEV_CONSOLE === 'true' && process.env.NODE_ENV !== 'production',
  trustProxy: process.env.TRUST_PROXY === 'true',
  dbTimezone: process.env.DB_TIMEZONE || 'Asia/Tashkent'
};
