const COOKIE_NAME = 'medquickref_auth';
const TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  // SAMEORIGIN is required so the in-page PDF preview modal <iframe> works
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Referrer-Policy', 'no-referrer');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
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
    } catch {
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

async function createAuthToken(secret) {
  const exp = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  const payload = `auth.${exp}`;
  const sig = await signValue(secret, payload);
  return `${payload}.${sig}`;
}

async function verifyAuthToken(secret, token) {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [prefix, expStr, sig] = parts;
  if (prefix !== 'auth') return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = await signValue(secret, `${prefix}.${expStr}`);
  return constantTimeEqual(sig, expected);
}

function renderMessageHtml(title, badgeText, bodyText, showForm = true, errorMessage = '') {
  const errHtml = errorMessage ? `<div class="err">${errorMessage}</div>` : '';
  const formHtml = showForm
    ? `${errHtml}
    <input type="password" inputmode="numeric" name="password" placeholder="輸入密碼" autocomplete="current-password" required autofocus />
    <button type="submit">進入</button>`
    : errHtml;

  return `<!DOCTYPE html>
<html lang="zh-HK">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${title}</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 20px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang HK", sans-serif;
      background: #191919; color: #F2F2F2;
    }
    .card {
      width: 100%; max-width: 380px; background: #232323; border: 1px solid #333333;
      border-radius: 16px; padding: 28px 24px; box-shadow: 0 18px 40px rgba(0, 0, 0, 0.45);
    }
    .badge {
      display: inline-block; font-size: 11.5px; font-weight: 700; color: #DFAC26;
      background: rgba(223, 172, 38, 0.14); padding: 4px 10px; border-radius: 999px; margin-bottom: 12px;
    }
    h1 {
      margin: 0 0 8px; font-size: 22px;
      font-family: Georgia, "Times New Roman", "Songti TC", serif;
    }
    p { margin: 0 0 18px; font-size: 13.5px; color: #A3A3A3; line-height: 1.5; }
    input {
      width: 100%; padding: 12px 14px; border-radius: 10px; border: 1px solid #424242;
      background: #191919; color: #F2F2F2; font-size: 16px; outline: none; margin-bottom: 12px;
    }
    input:focus { border-color: #DFAC26; box-shadow: 0 0 0 3px rgba(223, 172, 38, 0.2); }
    button {
      width: 100%; padding: 12px 16px; border: 0; border-radius: 10px; font-size: 15px;
      font-weight: 700; background: #2E6B5E; color: #FFFFFF; cursor: pointer;
    }
    button:hover { filter: brightness(1.08); }
    .err {
      margin-bottom: 12px; padding: 10px 12px; border-radius: 8px; font-size: 13px;
      background: rgba(239, 68, 68, 0.14); color: #FCA5A5;
    }
  </style>
</head>
<body>
  <form class="card" method="POST" action="/__auth/login">
    <span class="badge">${badgeText}</span>
    <h1>GFS Medical Quick Reference</h1>
    <p>${bodyText}</p>
    ${formHtml}
  </form>
</body>
</html>`;
}

function renderLoginHtml(errorMessage = '') {
  return renderMessageHtml(
    'GFS Medical Quick Reference — Private Access',
    'Internal Reference',
    '請輸入密碼繼續（成功後會記住裝置 30 日）',
    true,
    errorMessage
  );
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const appPassword = env.APP_PASSWORD || '';
  const url = new URL(request.url);

  // Fail-closed if APP_PASSWORD secret is not configured in Cloudflare
  if (!appPassword) {
    return withSecurityHeaders(
      new Response(
        renderMessageHtml('Access Locked', 'Not Configured', '此環境尚未設定 APP_PASSWORD，已自動鎖定。', false),
        {
          status: 503,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        }
      )
    );
  }

  const signingSecret = env.AUTH_SECRET || `${appPassword}:medquickref-hmac-v1`;
  const isHttps = url.protocol === 'https:';
  const secureFlag = isHttps ? '; Secure' : '';

  if (url.pathname === '/__auth/login' && request.method === 'POST') {
    const formData = await request.formData();
    const submitted = String(formData.get('password') || '').trim();

    if (!constantTimeEqual(submitted, appPassword)) {
      await new Promise((r) => setTimeout(r, 300));
      return withSecurityHeaders(
        new Response(renderLoginHtml('密碼不正確，請再試一次。'), {
          status: 401,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        })
      );
    }

    const token = await createAuthToken(signingSecret);
    return withSecurityHeaders(
      new Response(null, {
        status: 302,
        headers: {
          Location: '/',
          'Set-Cookie': `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${TTL_SECONDS}; HttpOnly; SameSite=Lax${secureFlag}`,
          'Cache-Control': 'no-store',
        },
      })
    );
  }

  if (url.pathname === '/__auth/logout' && request.method === 'POST') {
    return withSecurityHeaders(
      new Response(null, {
        status: 302,
        headers: {
          Location: '/',
          'Set-Cookie': `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secureFlag}`,
          'Cache-Control': 'no-store',
        },
      })
    );
  }

  const cookies = parseCookies(request.headers.get('Cookie'));
  const ok = await verifyAuthToken(signingSecret, cookies[COOKIE_NAME]);
  if (ok) {
    return withSecurityHeaders(await next());
  }

  return withSecurityHeaders(
    new Response(renderLoginHtml(), {
      status: 401,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  );
}
