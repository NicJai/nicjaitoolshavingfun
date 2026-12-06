const KV_KEY = 'portfolio_state_v1';
const HISTORY_KEY = 'portfolio_history_v1';
const MAX_HISTORY_SNAPSHOTS = 5;
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB safety limit
const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store'
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: JSON_HEADERS });
}

export async function onRequestGet(context) {
  const { env, data } = context;
  const role = data.authRole || 'editor';

  if (!env.DCA_KV) {
    return jsonResponse({ ok: true, configured: false, role });
  }

  const stored = await env.DCA_KV.get(KV_KEY, { type: 'json' });
  return jsonResponse({
    ok: true,
    configured: true,
    role,
    revision: stored && typeof stored.revision === 'number' ? stored.revision : 0,
    updatedAt: stored && stored.updatedAt ? stored.updatedAt : null,
    data: stored && stored.data ? stored.data : null
  });
}

export async function onRequestPut(context) {
  const { request, env, data } = context;
  const role = data.authRole || 'editor';

  if (role === 'viewer') {
    return jsonResponse({ ok: false, error: 'read_only' }, 403);
  }

  if (!env.DCA_KV) {
    return jsonResponse({ ok: false, error: 'kv_not_configured' }, 503);
  }

  let bodyText = '';
  try {
    bodyText = await request.text();
  } catch (e) {
    return jsonResponse({ ok: false, error: 'invalid_body' }, 400);
  }

  if (bodyText.length > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'payload_too_large' }, 413);
  }

  let body = null;
  try {
    body = JSON.parse(bodyText);
  } catch (e) {
    return jsonResponse({ ok: false, error: 'invalid_json' }, 400);
  }

  const nextData = body && body.data;
  if (!nextData || !Array.isArray(nextData.accounts) || !Array.isArray(nextData.records)) {
    return jsonResponse({ ok: false, error: 'invalid_schema' }, 400);
  }

  const stored = await env.DCA_KV.get(KV_KEY, { type: 'json' });
  const currentRev = stored && typeof stored.revision === 'number' ? stored.revision : 0;
  const baseRevision = body.baseRevision;
  const force = Boolean(body.force);

  if (!force && typeof baseRevision === 'number' && currentRev > 0 && baseRevision !== currentRev) {
    return jsonResponse({
      ok: false,
      error: 'conflict',
      revision: currentRev,
      updatedAt: stored && stored.updatedAt ? stored.updatedAt : null,
      data: stored && stored.data ? stored.data : null
    }, 409);
  }

  // Keep up to 5 recent non-empty snapshots in KV for accidental-wipe recovery
  if (
    stored &&
    stored.data &&
    ((Array.isArray(stored.data.accounts) && stored.data.accounts.length > 0) ||
      (Array.isArray(stored.data.records) && stored.data.records.length > 0))
  ) {
    try {
      const prevHistory = await env.DCA_KV.get(HISTORY_KEY, { type: 'json' });
      const historyList = Array.isArray(prevHistory) ? prevHistory : [];
      const nextHistory = [
        { revision: currentRev, updatedAt: stored.updatedAt || null, data: stored.data },
        ...historyList
      ].slice(0, MAX_HISTORY_SNAPSHOTS);
      await env.DCA_KV.put(HISTORY_KEY, JSON.stringify(nextHistory));
    } catch (e) {}
  }

  const newRevision = currentRev + 1;
  const updatedAt = new Date().toISOString();
  await env.DCA_KV.put(KV_KEY, JSON.stringify({
    revision: newRevision,
    updatedAt,
    data: nextData
  }));

  return jsonResponse({
    ok: true,
    revision: newRevision,
    updatedAt
  });
}
