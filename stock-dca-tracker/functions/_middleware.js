const COOKIE_NAME = 'dca_auth';
const TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const PUBLIC_ASSET_PATHS = new Set(['/manifest.json', '/icon.svg', '/sw.js']);
const MAX_LOGIN_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_SEC = 15 * 60; // 15 minutes

function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'no-referrer');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch (e) {
      out[k] = v;
    }
  }
  return out;
}

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function signValue(secret, payload) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return toBase64Url(new Uint8Array(sig));
}

async function createAuthToken(secret, role) {
  const exp = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  const payload = `${role}.${exp}`;
  const sig = await signValue(secret, payload);
  return `${payload}.${sig}`;
}

async function verifyAuthToken(secret, token) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [role, expStr, sig] = parts;
  if (role !== 'editor' && role !== 'viewer') return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null;
  const expected = await signValue(secret, `${role}.${expStr}`);
  if (!constantTimeEqual(sig, expected)) return null;
  return role;
}

function renderMessageHtml(title, badgeText, bodyText, showForm = true, errorMessage = '') {
  const errHtml = errorMessage ? `<div class="err">${errorMessage}</div>` : '';
  const formHtml = showForm
    ? `${errHtml}
    <input type="password" name="password" placeholder="輸入密碼" autocomplete="current-password" required autofocus />
    <button type="submit">進入</button>`
    : errHtml;

  return `<!DOCTYPE html>
<html lang="zh-HK">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${title}</title>
  <style>
    :root { color-scheme: light dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 20px;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang HK", sans-serif;
      background: #f1f5f9; color: #0f172a;
    }
    @media (prefers-color-scheme: dark) {
      body { background: #0b1120; color: #f8fafc; }
      .card { background: #111827 !important; border-color: #1f2937 !important; }
      input { background: #0f172a !important; color: #f8fafc !important; border-color: #334155 !important; }
    }
    .card {
      width: 100%; max-width: 380px; background: #ffffff; border: 1px solid #e2e8f0;
      border-radius: 20px; padding: 28px 24px; box-shadow: 0 18px 40px -24px rgba(15, 23, 42, 0.35);
    }
    .badge {
      display: inline-block; font-size: 12px; font-weight: 600; color: #0f766e;
      background: rgba(15, 118, 110, 0.12); padding: 4px 10px; border-radius: 999px; margin-bottom: 12px;
    }
    h1 { margin: 0 0 6px; font-size: 22px; }
    p { margin: 0 0 18px; font-size: 14px; color: #64748b; }
    input {
      width: 100%; padding: 12px 14px; border-radius: 12px; border: 1px solid #cbd5e1;
      font-size: 16px; outline: none; margin-bottom: 12px;
    }
    input:focus { border-color: #0f766e; box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.18); }
    button {
      width: 100%; padding: 12px 16px; border: 0; border-radius: 12px; font-size: 15px;
      font-weight: 600; background: #0f766e; color: #ffffff; cursor: pointer;
    }
    .err {
      margin-bottom: 12px; padding: 10px 12px; border-radius: 10px; font-size: 13px;
      background: rgba(239, 68, 68, 0.12); color: #ef4444;
    }
  </style>
</head>
<body>
  <form class="card" method="POST" action="/__auth/login">
    <span class="badge">${badgeText}</span>
    <h1>nchoiaitrial</h1>
    <p>${bodyText}</p>
    ${formHtml}
  </form>
</body>
</html>`;
}

function renderLoginHtml(errorMessage = '') {
  return renderMessageHtml(
    'nchoiaitrial — Access',
    'Private Workspace',
    '請輸入密碼繼續（成功後會記住裝置 30 日）',
    true,
    errorMessage
  );
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const editorPassword = env.APP_PASSWORD || '';
  const viewerPassword = env.VIEWER_PASSWORD || '';
  const url = new URL(request.url);

  // Fail-closed: if no password is configured on this environment, block access
  if (!editorPassword && !viewerPassword) {
    if (url.pathname.startsWith('/api/')) {
      return withSecurityHeaders(new Response(JSON.stringify({ ok: false, error: 'auth_not_configured' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
      }));
    }
    return withSecurityHeaders(new Response(
      renderMessageHtml('nchoiaitrial — Locked', 'Access Locked', '此環境尚未設定密碼保護，已自動鎖定。', false),
      {
        status: 503,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
      }
    ));
  }

  const signingSecret = env.AUTH_SECRET || `${editorPassword}:${viewerPassword}:stock-dca-tracker-hmac`;
  const isHttps = url.protocol === 'https:';
  const secureFlag = isHttps ? '; Secure' : '';

  if (url.pathname === '/__auth/login' && request.method === 'POST') {
    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
    const rlKey = `rl_login_${clientIp}`;
    let rlData = null;

    if (env.DCA_KV) {
      try {
        rlData = await env.DCA_KV.get(rlKey, { type: 'json' });
        if (rlData && rlData.count >= MAX_LOGIN_ATTEMPTS && rlData.resetAt > Date.now()) {
          const retrySec = Math.max(1, Math.ceil((rlData.resetAt - Date.now()) / 1000));
          return withSecurityHeaders(new Response(
            renderLoginHtml('登入嘗試次數過多，請 15 分鐘後再試。'),
            {
              status: 429,
              headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-store',
                'Retry-After': String(retrySec)
              }
            }
          ));
        }
      } catch (e) {}
    }

    const formData = await request.formData();
    const submitted = String(formData.get('password') || '');
    let matchedRole = null;
    if (editorPassword && constantTimeEqual(submitted, editorPassword)) {
      matchedRole = 'editor';
    } else if (viewerPassword && constantTimeEqual(submitted, viewerPassword)) {
      matchedRole = 'viewer';
    }

    if (!matchedRole) {
      if (env.DCA_KV) {
        try {
          const now = Date.now();
          const activeWindow = rlData && rlData.resetAt > now;
          const nextCount = activeWindow ? (rlData.count || 0) + 1 : 1;
          const nextResetAt = activeWindow ? rlData.resetAt : now + RATE_LIMIT_WINDOW_SEC * 1000;
          await env.DCA_KV.put(rlKey, JSON.stringify({ count: nextCount, resetAt: nextResetAt }), {
            expirationTtl: RATE_LIMIT_WINDOW_SEC
          });
        } catch (e) {}
      }
      await new Promise((r) => setTimeout(r, 300));
      return withSecurityHeaders(new Response(renderLoginHtml('密碼不正確，請再試一次。'), {
        status: 401,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
      }));
    }

    if (env.DCA_KV && rlData) {
      try {
        await env.DCA_KV.delete(rlKey);
      } catch (e) {}
    }

    const token = await createAuthToken(signingSecret, matchedRole);
    return withSecurityHeaders(new Response(null, {
      status: 302,
      headers: {
        Location: '/',
        'Set-Cookie': `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${TTL_SECONDS}; HttpOnly; SameSite=Lax${secureFlag}`,
        'Cache-Control': 'no-store'
      }
    }));
  }

  if (url.pathname === '/__auth/logout' && request.method === 'POST') {
    return withSecurityHeaders(new Response(null, {
      status: 302,
      headers: {
        Location: '/',
        'Set-Cookie': `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secureFlag}`,
        'Cache-Control': 'no-store'
      }
    }));
  }

  if (PUBLIC_ASSET_PATHS.has(url.pathname)) {
    return withSecurityHeaders(await next());
  }

  const cookies = parseCookies(request.headers.get('Cookie'));
  const role = await verifyAuthToken(signingSecret, cookies[COOKIE_NAME]);
  if (role) {
    context.data.authRole = role;
    return withSecurityHeaders(await next());
  }

  if (url.pathname.startsWith('/api/')) {
    return withSecurityHeaders(new Response(JSON.stringify({ ok: false, error: 'unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    }));
  }

  return withSecurityHeaders(new Response(renderLoginHtml(), {
    status: 401,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
  }));
}
