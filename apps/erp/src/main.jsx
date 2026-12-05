import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell, AuthProvider, LoginPage, Spinner, useAuth } from '@farm/shared';
import '@farm/shared/styles.css';
import { api } from './api.js';

import Dashboard from './pages/Dashboard.jsx';
import Production from './pages/Production.jsx';
import Catalog from './pages/Catalog.jsx';
import Warehouse from './pages/Warehouse.jsx';
import QC from './pages/QC.jsx';
import Sales from './pages/Sales.jsx';
import Agents from './pages/Agents.jsx';
import Finance from './pages/Finance.jsx';
import Logistics from './pages/Logistics.jsx';
import Employees from './pages/Employees.jsx';
import Reports from './pages/Reports.jsx';
import Settings from './pages/Settings.jsx';
import Users from './pages/Users.jsx';

const NAV = [
  { to: '/', label: 'Bosh panel' },
  { to: '/production', label: 'Ishlab chiqarish', module: 'production' },
  { to: '/catalog', label: 'Mahsulot va retseptlar', module: 'production' },
  { to: '/warehouse', label: 'Ombor', module: 'warehouse' },
  { to: '/qc', label: 'Sifat nazorati (QC)', module: 'qc' },
  { to: '/sales', label: 'Sotuv va fakturalar', module: 'sales' },
  { to: '/agents', label: 'Agentlar va qarzdorlik', module: 'agents' },
  { to: '/finance', label: 'Moliya va kassa', module: 'finance' },
  { to: '/logistics', label: 'Logistika', module: 'logistics' },
  { to: '/employees', label: 'Xodimlar', module: 'employees' },
  { to: '/reports', label: 'Hisobotlar', module: 'reports' },
  { to: '/users', label: 'Foydalanuvchilar', module: 'users' },
  { to: '/settings', label: 'Sozlamalar', module: 'settings' }
];

function App() {
  const { user } = useAuth();
  if (user === undefined) return <Spinner />;
  if (!user) return <LoginPage api={api} title="San Pharm ERP" subtitle="Korxona boshqaruvi" />;
  return (
    <Routes>
      <Route element={<AppShell brand="San Pharm ERP" items={NAV} theme="dark" />}>
        <Route index element={<Dashboard />} />
        <Route path="production" element={<Production />} />
        <Route path="catalog" element={<Catalog />} />
        <Route path="warehouse" element={<Warehouse />} />
        <Route path="qc" element={<QC />} />
        <Route path="sales" element={<Sales />} />
        <Route path="agents" element={<Agents />} />
        <Route path="finance" element={<Finance />} />
        <Route path="logistics" element={<Logistics />} />
        <Route path="employees" element={<Employees />} />
        <Route path="reports" element={<Reports />} />
        <Route path="users" element={<Users />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Dashboard />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <AuthProvider api={api}><App /></AuthProvider>
  </BrowserRouter>
);
