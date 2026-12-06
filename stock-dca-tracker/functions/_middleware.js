const COOKIE_NAME = 'dca_auth';
const TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const PUBLIC_ASSET_PATHS = new Set(['/manifest.json', '/icon.svg', '/sw.js']);

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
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

function renderLoginHtml(errorMessage = '') {
  const errHtml = errorMessage ? `<div class="err">${errorMessage}</div>` : '';
  return `<!DOCTYPE html>
<html lang="zh-HK">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>月供股票記數本 — 密碼驗證</title>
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
    <span class="badge">私人共享記數空間</span>
    <h1>月供股票記數本</h1>
    <p>請輸入密碼解鎖（成功後會記住裝置 30 日）</p>
    ${errHtml}
    <input type="password" name="password" placeholder="輸入密碼" autocomplete="current-password" required autofocus />
    <button type="submit">解鎖進入</button>
  </form>
</body>
</html>`;
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const editorPassword = env.APP_PASSWORD || '';
  const viewerPassword = env.VIEWER_PASSWORD || '';

  // If no passwords are configured, allow direct editor access
  if (!editorPassword && !viewerPassword) {
    context.data.authRole = 'editor';
    return next();
  }

  const url = new URL(request.url);
  const signingSecret = env.AUTH_SECRET || `${editorPassword}:${viewerPassword}:stock-dca-tracker-hmac`;
  const isHttps = url.protocol === 'https:';
  const secureFlag = isHttps ? '; Secure' : '';

  if (url.pathname === '/__auth/login' && request.method === 'POST') {
    const formData = await request.formData();
    const submitted = String(formData.get('password') || '');
    let matchedRole = null;
    if (editorPassword && constantTimeEqual(submitted, editorPassword)) {
      matchedRole = 'editor';
    } else if (viewerPassword && constantTimeEqual(submitted, viewerPassword)) {
      matchedRole = 'viewer';
    }

    if (!matchedRole) {
      return new Response(renderLoginHtml('密碼不正確，請再試一次。'), {
        status: 401,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }

    const token = await createAuthToken(signingSecret, matchedRole);
    return new Response(null, {
      status: 302,
      headers: {
        Location: '/',
        'Set-Cookie': `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${TTL_SECONDS}; HttpOnly; SameSite=Lax${secureFlag}`,
        'Cache-Control': 'no-store'
      }
    });
  }

  if (url.pathname === '/__auth/logout' && request.method === 'POST') {
    return new Response(null, {
      status: 302,
      headers: {
        Location: '/',
        'Set-Cookie': `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secureFlag}`,
        'Cache-Control': 'no-store'
      }
    });
  }

  if (PUBLIC_ASSET_PATHS.has(url.pathname)) {
    return next();
  }

  const cookies = parseCookies(request.headers.get('Cookie'));
  const role = await verifyAuthToken(signingSecret, cookies[COOKIE_NAME]);
  if (role) {
    context.data.authRole = role;
    return next();
  }

  if (url.pathname.startsWith('/api/')) {
    return new Response(JSON.stringify({ ok: false, error: 'unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }

  return new Response(renderLoginHtml(), {
    status: 401,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}
