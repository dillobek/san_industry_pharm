import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, Forbidden, LoginPage, Spinner, useAuth } from '@farm/shared';
import './admin.css';
import { api } from './api.js';
import { applyTheme } from './theme.js';
import { AdminShell } from './shell.jsx';

import Dashboard from './pages/Dashboard.jsx';
import Sales from './pages/Sales.jsx';
import Leads from './pages/crm/Leads.jsx';
import Chats from './pages/crm/Chats.jsx';
import Pharmacies from './pages/crm/Pharmacies.jsx';
import Campaigns from './pages/crm/Campaigns.jsx';
import Agents from './pages/Agents.jsx';
import Ledger from './pages/Ledger.jsx';
import Finance from './pages/Finance.jsx';
import Products from './pages/Products.jsx';
import Catalog from './pages/Catalog.jsx';
import Production from './pages/Production.jsx';
import Warehouse from './pages/Warehouse.jsx';
import QC from './pages/QC.jsx';
import Logistics from './pages/Logistics.jsx';
import Bot from './pages/Bot.jsx';
import Broadcast from './pages/Broadcast.jsx';
import Employees from './pages/Employees.jsx';
import Users from './pages/Users.jsx';
import Reports from './pages/Reports.jsx';
import Settings from './pages/Settings.jsx';

applyTheme();

/** Bo'limga ruxsat yo'q bo'lsa (havola to'g'ridan-to'g'ri ochilganda) — tushuntirish ko'rsatiladi */
function Guard({ module, children }) {
  const { can } = useAuth();
  return can(module) ? children : <Forbidden />;
}

const ROUTES = [
  ['sales', 'sales', <Sales />], ['leads', 'crm', <Leads />], ['chats', 'crm', <Chats />], ['pharmacies', 'crm', <Pharmacies />],
  ['campaigns', 'crm', <Campaigns />], ['agents', 'agents', <Agents />], ['ledger', 'finance', <Ledger />], ['finance', 'finance', <Finance />],
  ['products', 'products', <Products />], ['catalog', 'production', <Catalog />], ['production', 'production', <Production />],
  ['warehouse', 'warehouse', <Warehouse />], ['qc', 'qc', <QC />], ['logistics', 'logistics', <Logistics />],
  ['bot', 'bot', <Bot />], ['bot/broadcast', 'bot', <Broadcast />], ['employees', 'employees', <Employees />],
  ['users', 'users', <Users />], ['reports', 'reports', <Reports />], ['settings', 'settings', <Settings />]
];

function App() {
  const { user } = useAuth();
  if (user === undefined) return <Spinner />;
  if (!user) return <LoginPage api={api} title="San Pharm Admin" subtitle="Korxonaning yagona boshqaruv paneli" />;
  return (
    <Routes>
      <Route element={<AdminShell />}>
        <Route index element={<Dashboard />} />
        {ROUTES.map(([path, module, el]) => <Route key={path} path={path} element={<Guard module={module}>{el}</Guard>} />)}
        <Route path="crm/*" element={<Navigate to="/leads" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <AuthProvider api={api}><App /></AuthProvider>
  </BrowserRouter>
);
