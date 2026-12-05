import { createApi } from '@farm/shared';

export const tg = window.Telegram?.WebApp;
export const api = createApi(import.meta.env.VITE_API_URL || '/api', 'farm.tg');
