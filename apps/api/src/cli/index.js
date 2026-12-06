import readline from 'node:readline';
import { pool, db } from '../db/pool.js';
import { migrate } from '../db/migrate.js';
import { seedBase } from '../db/seed.js';
import { normalizePhone } from '../lib/audit.js';
import { hashPassword, passwordProblem } from '../lib/crypto.js';
import { SECRET_REGISTRY, getSecret, setSecret, setSetting } from '../services/settings.js';
import { setupTelegram, telegramStatus } from '../services/telegramBot.js';

/*
 * Server terminalidan boshqaruv buyruqlari:
 *   npm run cli -- admin:create admin "Ism Familiya" [998901234567]   (parol ekranda ko'rinmasdan so'raladi)
 *   npm run cli -- admin:password admin                                (parolni tiklash)
 *   npm run cli -- secret:set otp.eskiz.email          (qiymat ekranda ko'rinmasdan so'raladi)
 *   npm run cli -- secret:list
 *   npm run cli -- telegram:status
 *   npm run cli -- telegram:setup https://web.sanindustrypharm.uz/tg/
 */

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (a) => { rl.close(); process.stdout.write('\n'); resolve(a); });
  });
}

/** Parolni ikki marta so'raydi. Avtomatlashtirish uchun FARM_ADMIN_PASSWORD muhit o'zgaruvchisi ham ishlaydi. */
async function askPassword() {
  const pw = process.env.FARM_ADMIN_PASSWORD || await askHidden('Parol: ');
  if (!process.env.FARM_ADMIN_PASSWORD && pw !== await askHidden('Parolni takrorlang: ')) throw new Error('Parollar mos emas');
  const problem = passwordProblem(pw);
  if (problem) throw new Error(problem);
  return pw;
}

const [cmd, ...args] = process.argv.slice(2);

async function run() {
  await migrate();
  await seedBase();
  switch (cmd) {
    case 'admin:create': {
      const username = (args[0] || '').trim();
      if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) throw new Error('Foydalanish: admin:create <login> "<Ism>" [telefon]');
      const phone = args[2] ? normalizePhone(args[2]) : null;
      if (args[2] && !phone) throw new Error('Telefon: 998XXXXXXXXX');
      const password = await askPassword();
      await db.query(
        `INSERT INTO users (username, full_name, phone, role_id, password_hash, password_changed_at)
         SELECT $1,$2,$3,id,$4,now() FROM roles WHERE code='super_admin'
         ON CONFLICT (phone) DO UPDATE SET username=EXCLUDED.username, password_hash=EXCLUDED.password_hash,
           role_id=EXCLUDED.role_id, is_active=true, password_changed_at=now(), failed_logins=0, locked_until=NULL`,
        [username, args[1] || 'Admin', phone, hashPassword(password)]);
      console.log(`✔ Super admin yaratildi. ERP'ga "${username}" login va parol bilan kiring.`);
      break;
    }
    case 'admin:password': {
      const username = (args[0] || '').trim();
      const u = await db.one('SELECT id FROM users WHERE lower(username)=lower($1)', [username]);
      if (!u) throw new Error('Bunday login topilmadi');
      const password = await askPassword();
      await db.query('UPDATE users SET password_hash=$2, password_changed_at=now(), failed_logins=0, locked_until=NULL WHERE id=$1', [u.id, hashPassword(password)]);
      await db.query('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [u.id]);
      console.log('✔ Parol yangilandi, eski sessiyalar yopildi');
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
    case 'telegram:status': {
      console.log(JSON.stringify(await telegramStatus(), null, 2));
      break;
    }
    case 'telegram:setup': {
      // telegram:setup [webapp_url] [webhook <https://api-domen>]
      if (args[0]) await setSetting('telegram.webapp_url', args[0]);
      if (args[1] === 'webhook') {
        await setSetting('telegram.mode', 'webhook');
        await setSetting('app.public_api_url', (args[2] || '').replace(/\/$/, ''));
      } else {
        await setSetting('telegram.mode', 'polling');
      }
      console.log(JSON.stringify(await setupTelegram(), null, 2));
      break;
    }
    default:
      console.log('Buyruqlar: admin:create <login> "<ism>" [tel] | admin:password <login> | secret:set <kalit> | secret:list | telegram:status | telegram:setup [webapp_url] [webhook https://api-domen]');
  }
}

run().then(() => pool.end()).catch((e) => { console.error('✘', e.message); pool.end(); process.exit(1); });
