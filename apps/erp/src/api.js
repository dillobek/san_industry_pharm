import { createApi } from '@farm/shared';

// Productionda ERP va API bitta domen ostida (nginx: /api -> Node). Boshqa domen bo'lsa VITE_API_URL bering.
export const api = createApi(import.meta.env.VITE_API_URL || '/api', 'farm.erp');
