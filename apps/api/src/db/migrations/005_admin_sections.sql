-- Admin panel bo'limlari alohida boshqariladi: "products" (do'kon mahsulotlari) va "bot" (Telegram bot) modullari.
-- Mavjud rollarga eski huquqlaridan ko'chiriladi: mahsulotlar ← ishlab chiqarish, bot ← sozlamalar.
UPDATE roles SET permissions = permissions || jsonb_build_object('products', permissions->>'production')
 WHERE permissions ? 'production' AND NOT permissions ? 'products';
UPDATE roles SET permissions = permissions || jsonb_build_object('bot', permissions->>'settings')
 WHERE permissions ? 'settings' AND NOT permissions ? 'bot';
UPDATE roles SET permissions = permissions || '{"bot":"view"}'::jsonb
 WHERE code = 'crm_manager' AND NOT permissions ? 'bot';

-- Bot matnlari (Admin → Telegram bot)
INSERT INTO settings (key, value) VALUES ('telegram.welcome_text', '""') ON CONFLICT (key) DO NOTHING;
INSERT INTO settings (key, value) VALUES ('telegram.shop_button_text', '"Do''konni ochish"') ON CONFLICT (key) DO NOTHING;
