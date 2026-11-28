
const headers = {
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};
const json = (body, status = 200) => Response.json(body, {
  status, headers: {...headers, 'Cache-Control': 'no-store'},
});
const unavailable = () => json({message: 'Приём ответов пока закрыт.'}, 503);

function getSettings(env) {
  if (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET_KEY || !env.RSVP_WEBHOOK_URL || !env.RSVP_HOSTNAME) return null;
  try {
    const endpoint = new URL(env.RSVP_WEBHOOK_URL);
    return endpoint.protocol === 'https:' && !endpoint.username && !endpoint.password ? {endpoint} : null;
  } catch { return null; }
}

async function acceptRsvp(request, url, env, settings) {
  if (!settings && !env.localReplies) return unavailable();
  if (request.headers.get('Origin') !== url.origin) return json({message: 'Откройте форму на странице приглашения.'}, 403);
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return json({message: 'Неверный формат ответа.'}, 415);
  let payload;
  try {
    const reader = request.body?.getReader();
    if (!reader) return json({message: 'Заполните форму.'}, 400);
    const decoder = new TextDecoder('utf-8', {fatal: true});
    let raw = '';
    let size = 0;
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) {
        await reader.cancel();
        return json({message: 'Ответ слишком большой.'}, 413);
      }
      raw += decoder.decode(value, {stream: true});
    }
    payload = JSON.parse(raw + decoder.decode());
  } catch { return json({message: 'Проверьте данные формы.'}, 400); }

  const {name, attendance, token} = payload ?? {};
  const guest = typeof name === 'string' ? name.trim() : '';
  if (!guest || guest.length > 100 || /[\u0000-\u001f\u007f]/u.test(guest) || !['yes', 'no'].includes(attendance)) {
    return json({message: 'Укажите имя и выберите ответ.'}, 400);
  }
  if (!settings && env.localReplies) {
    await env.localReplies(guest, attendance);
    return json({accepted: true});
  }
  if (typeof token !== 'string' || !token || token.length > 2048) {
    return json({message: 'Пройдите проверку перед отправкой.'}, 400);
  }

  try {
    const verify = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({secret: env.TURNSTILE_SECRET_KEY, response: token}),
      signal: AbortSignal.timeout(8000),
    });
    if (!verify.ok) throw new Error('Verification unavailable');
    const challenge = await verify.json();
    if (!challenge.success || challenge.action !== 'wedding_rsvp' || challenge.hostname !== env.RSVP_HOSTNAME) {
      return json({message: 'Проверка не пройдена. Попробуйте ещё раз.'}, 400);
    }

    // The receiving service should honour Idempotency-Key for concurrent replays.
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
    const idempotencyKey = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    const deliveryHeaders = {'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey};
    if (env.RSVP_WEBHOOK_TOKEN) deliveryHeaders.Authorization = 'Bearer ' + env.RSVP_WEBHOOK_TOKEN;
    const delivery = await fetch(settings.endpoint, {
      method: 'POST', headers: deliveryHeaders, redirect: 'error',
      body: JSON.stringify({name: guest, attendance}),
      signal: AbortSignal.timeout(8000),
    });
    if (!delivery.ok) throw new Error('Delivery rejected');
    return json({accepted: true});
  } catch {
    return json({message: 'Не удалось принять ответ. Попробуйте ещё раз позже.'}, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/rsvp/config' && request.method === 'GET') {
      return json({siteKey: getSettings(env) ? env.TURNSTILE_SITE_KEY : null, mode: !getSettings(env) && env.localReplies ? "local" : "webhook"});
    }
    if (url.pathname === '/api/rsvp' && request.method === 'POST') {
      return acceptRsvp(request, url, env, getSettings(env));
    }
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, {status: 405, headers});
    const assetPath = url.pathname === '/' ? '/index.html' : url.pathname;
    const asset = Object.hasOwn(assets, assetPath) ? assets[assetPath] : null;
    if (!asset) return new Response('Страница не найдена', {status: 404, headers});
    const [type, encoded] = asset;
    return new Response(request.method === 'HEAD' ? null : Uint8Array.from(atob(encoded), char => char.charCodeAt(0)), {
      headers: {...headers, 'Content-Type': type, 'Cache-Control': url.pathname.startsWith('/images/') ? 'public, max-age=3600' : 'no-cache'},
    });
  },
};
