import readline from 'node:readline';
import { pool, db } from '../db/pool.js';
import { migrate } from '../db/migrate.js';
import { seedBase } from '../db/seed.js';
import { normalizePhone } from '../lib/audit.js';
import { SECRET_REGISTRY, getSecret, setSecret, setSetting } from '../services/settings.js';
import { tgApi } from '../services/telegram.js';

/*
 * Server terminalidan boshqaruv buyruqlari:
 *   npm run cli -- admin:create 998901234567 "Ism Familiya"
 *   npm run cli -- secret:set otp.eskiz.email          (qiymat ekranda ko'rinmasdan so'raladi)
 *   npm run cli -- secret:list
 *   npm run cli -- telegram:set-webhook https://api.sizning-domen.uz
 */

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (a) => { rl.close(); process.stdout.write('\n'); resolve(a); });
  });
}

const [cmd, ...args] = process.argv.slice(2);

async function run() {
  await migrate();
  await seedBase();
  switch (cmd) {
    case 'admin:create': {
      const phone = normalizePhone(args[0]);
      if (!phone) throw new Error('Telefon: 998XXXXXXXXX');
      await db.query(
        `INSERT INTO users (phone, full_name, role_id) SELECT $1,$2,id FROM roles WHERE code='super_admin'
         ON CONFLICT (phone) DO UPDATE SET role_id=EXCLUDED.role_id, is_active=true`, [phone, args[1] || 'Admin']);
      console.log(`✔ Super admin: ${phone}. ERP'ga shu raqam + OTP bilan kiring.`);
      break;
    }
    case 'secret:set': {
      const def = SECRET_REGISTRY.find((s) => s.key === args[0]);
      if (!def) throw new Error('Kalitlar: ' + SECRET_REGISTRY.map((s) => s.key).join(', '));
      const v = await askHidden(`${def.label}: `);
      await setSecret(def.key, v.trim());
      console.log('✔ Shifrlab saqlandi');
      break;
    }
    case 'secret:list': {
      for (const s of SECRET_REGISTRY) console.log(`${(await getSecret(s.key)) ? '●' : '○'} ${s.key.padEnd(28)} ${s.label}`);
      break;
    }
    case 'telegram:set-webhook': {
      const base = (args[0] || '').replace(/\/$/, '');
      if (!base.startsWith('https://')) throw new Error('https:// manzil kerak');
      const secret = await getSecret('telegram.webhook_secret');
      await tgApi('setWebhook', { url: `${base}/api/webhooks/telegram`, secret_token: secret || undefined, allowed_updates: ['message'] });
      if (args[1]) await setSetting('telegram.webapp_url', args[1]);
      console.log('✔ Webhook o\'rnatildi');
      break;
    }
    default:
      console.log('Buyruqlar: admin:create <tel> "<ism>" | secret:set <kalit> | secret:list | telegram:set-webhook <https://api-domen> [webapp_url]');
  }
}

run().then(() => pool.end()).catch((e) => { console.error('✘', e.message); pool.end(); process.exit(1); });
