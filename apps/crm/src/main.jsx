import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell, AuthProvider, LoginPage, OrdersView, PageHeader, Spinner, useAuth } from '@farm/shared';
import '@farm/shared/styles.css';
import { api } from './api.js';
import Leads from './pages/Leads.jsx';
import Chats from './pages/Chats.jsx';
import Pharmacies from './pages/Pharmacies.jsx';
import Campaigns from './pages/Campaigns.jsx';

const NAV = [
  { to: '/', label: 'Lidlar', module: 'crm' },
  { to: '/orders', label: 'Dorixona buyurtmalari', module: 'sales' },
  { to: '/chats', label: 'Chatlar', module: 'crm' },
  { to: '/pharmacies', label: 'Dorixonalar bazasi', module: 'crm' },
  { to: '/campaigns', label: 'Reklama manbalari', module: 'crm' }
];

function Orders() {
  return (
    <>
      <PageHeader title="Dorixona buyurtmalari" subtitle="Sayt, ilova, Telegram bot va agentlardan tushgan buyurtmalar bir joyda" />
      <OrdersView api={api} />
    </>
  );
}

function App() {
  const { user } = useAuth();
  if (user === undefined) return <Spinner />;
  if (!user) return <LoginPage api={api} title="San Pharm CRM" subtitle="Sotuv bo'limi" />;
  return (
    <Routes>
      <Route element={<AppShell brand="San Pharm CRM" items={NAV} theme="light" />}>
        <Route index element={<Leads />} />
        <Route path="orders" element={<Orders />} />
        <Route path="chats" element={<Chats />} />
        <Route path="pharmacies" element={<Pharmacies />} />
        <Route path="campaigns" element={<Campaigns />} />
        <Route path="*" element={<Leads />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter basename={import.meta.env.BASE_URL}>
    <AuthProvider api={api}><App /></AuthProvider>
  </BrowserRouter>
);
