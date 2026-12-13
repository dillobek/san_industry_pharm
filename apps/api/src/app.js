import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { errorHandler } from './lib/http.js';
import { requireAuth, requireStaff } from './middleware/auth.js';

import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import catalogRoutes from './routes/catalog.js';
import productionRoutes from './routes/production.js';
import warehouseRoutes from './routes/warehouse.js';
import qcRoutes from './routes/qc.js';
import salesRoutes from './routes/sales.js';
import { adminRouter as agentsAdmin, agentRouter } from './routes/agents.js';
import financeRoutes from './routes/finance.js';
import logisticsRoutes from './routes/logistics.js';
import employeesRoutes from './routes/employees.js';
import reportsRoutes, { dashboardRouter } from './routes/reports.js';
import crmRoutes from './routes/crm.js';
import botRoutes from './routes/bot.js';
import { publicRouter, shopRouter } from './routes/shop.js';
import webappRoutes from './routes/webapp.js';
import paymentRoutes from './routes/payments.js';
import webhookRoutes from './routes/webhooks.js';
import mediaRoutes from './routes/media.js';

export function createApp() {
  const app = express();
  if (config.trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());

  // To'lov va webhooklar o'z body-parser'idan foydalanadi (imzo tekshiruvi uchun) — CORS'siz
  app.use('/api/payments', paymentRoutes);
  app.use('/api/webhooks', webhookRoutes);

  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes(origin)),
    credentials: false
  }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRouter);
  app.use('/api/media', mediaRoutes); // GET ochiq, POST — xodim + mahsulotlar huquqi
  app.use('/api/shop', shopRouter);
  app.use('/api/webapp', webappRoutes);
  app.use('/api/agent', requireAuth, agentRouter);

  // ---- Xodimlar paneli (ERP + CRM) ----
  const staff = [requireAuth, requireStaff];
  app.use('/api/dashboard', ...staff, dashboardRouter);
  app.use('/api/admin', ...staff, adminRoutes);
  app.use('/api/catalog', ...staff, catalogRoutes);
  app.use('/api/production', ...staff, productionRoutes);
  app.use('/api/warehouse', ...staff, warehouseRoutes);
  app.use('/api/qc', ...staff, qcRoutes);
  app.use('/api/sales', ...staff, salesRoutes);
  app.use('/api/agents', ...staff, agentsAdmin);
  app.use('/api/finance', ...staff, financeRoutes);
  app.use('/api/logistics', ...staff, logisticsRoutes);
  app.use('/api/employees', ...staff, employeesRoutes);
  app.use('/api/reports', ...staff, reportsRoutes);
  app.use('/api/crm', ...staff, crmRoutes);
  app.use('/api/bot', ...staff, botRoutes);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint topilmadi' }));
  app.use(errorHandler);
  return app;
}
