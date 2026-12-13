/**
 * API mijozi: access token xotirada, refresh token localStorage'da.
 * 401 bo'lsa refresh qilib so'rovni bir marta qaytaradi.
 */
export function createApi(baseUrl, storageKey = 'farm') {
  let access = null;
  let refreshing = null;
  const listeners = new Set();
  const RKEY = `${storageKey}.refresh`;

  const getRefresh = () => localStorage.getItem(RKEY);
  const setSession = (data) => {
    access = data?.access_token || null;
    if (data?.refresh_token) localStorage.setItem(RKEY, data.refresh_token);
    if (!data) localStorage.removeItem(RKEY);
    listeners.forEach((fn) => fn(data?.user ?? null));
  };

  async function refresh() {
    const rt = getRefresh();
    if (!rt) return false;
    if (!refreshing) {
      refreshing = fetch(`${baseUrl}/auth/refresh`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: rt })
      }).then(async (r) => {
        if (!r.ok) { setSession(null); return false; }
        setSession(await r.json());
        return true;
      }).finally(() => { refreshing = null; });
    }
    return refreshing;
  }

  async function request(method, path, body, { raw = false, retry = true } = {}) {
    const file = typeof Blob !== 'undefined' && body instanceof Blob; // rasm/fayl — xom holda yuboriladi
    const r = await fetch(baseUrl + path, {
      method,
      headers: {
        ...(file ? { 'Content-Type': body.type || 'application/octet-stream' } : body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(access ? { Authorization: `Bearer ${access}` } : {})
      },
      body: file ? body : body !== undefined ? JSON.stringify(body) : undefined
    });
    if (r.status === 401 && retry && getRefresh()) {
      if (await refresh()) return request(method, path, body, { raw, retry: false });
    }
    if (raw) return r;
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new Error(data.error || `Xato ${r.status}`);
      err.status = r.status; err.code = data.code; err.details = data.details;
      throw err;
    }
    return data;
  }

  return {
    get: (p) => request('GET', p),
    post: (p, b = {}) => request('POST', p, b),
    put: (p, b = {}) => request('PUT', p, b),
    patch: (p, b = {}) => request('PATCH', p, b),
    /** Fayl yuklash: tana Blob/File sifatida, Content-Type fayl turidan olinadi */
    upload: (p, blob) => request('POST', p, blob),
    setSession,
    refresh,
    onUser: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    async logout() {
      const rt = getRefresh();
      if (rt) await request('POST', '/auth/logout', { refresh_token: rt }).catch(() => {});
      setSession(null);
    },
    /** CSV/fayl yuklab olish (token bilan) */
    async download(path, filename) {
      const r = await request('GET', path, undefined, { raw: true });
      if (!r.ok) throw new Error('Yuklab bo\'lmadi');
      const blob = await r.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
    }
  };
}
