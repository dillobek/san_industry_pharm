import { config } from './config.js';
import { createApp } from './app.js';
import { migrate } from './db/migrate.js';
import { seedBase } from './db/seed.js';
import { getJwtSecret } from './services/settings.js';
import { startTelegramPolling } from './services/telegramBot.js';

async function main() {
  await migrate();
  await seedBase();
  await getJwtSecret(); // birinchi ishga tushishda JWT kaliti yaratiladi va shifrlab saqlanadi
  startTelegramPolling(); // token kiritilgan bo'lsa bot avtomatik ishlaydi
  const app = createApp();
  app.listen(config.port, () => {
    console.log(`API: http://localhost:${config.port}/api  (${config.env})`);
    if (config.otpDevConsole) console.log('⚠ OTP_DEV_CONSOLE yoqilgan: kodlar konsolga chiqadi (faqat lokal uchun)');
  });
}

main().catch((e) => {
  console.error('Ishga tushmadi:', e.message);
  process.exit(1);
});
