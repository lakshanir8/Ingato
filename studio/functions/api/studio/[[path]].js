/* Ingato+ — the two things the page must not hardcode.

   GET  /api/studio/ui   the interface's own settings: product name, tile and icon sizing, icon
                         placement, navigation order. Stored in the register's D1 under pgk_meta
                         key 'studio-ui' as JSON, so changing a layout is a row update, not a deploy.
                         With no row, or no database, the defaults below answer and say so.
   POST /api/studio/ui   { theme: 'system'|'light'|'dark' }  merges that one field into the row.
   GET /api/studio/logo?site=host
                         that site's own icon, fetched from the site and cached in D1 so a render
                         does not hit the network. Sources tried in order: <link rel=icon> and
                         apple-touch-icon from the page's HTML, /apple-touch-icon.png, /favicon.ico.
                         Nothing found answers 404 and the page keeps its monogram. */

import { originOk } from '../../_lib/http.js';
import { tablesPresent } from '../../_lib/schema.js';
import * as U from '../../_lib/users.js';
import * as S from '../../_lib/store.js';

const J = (o, s = 200, extra = {}) => new Response(JSON.stringify(o), {
  status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra },
});

/* The session cookie: HttpOnly so a script cannot read it, Strict so another site cannot send it,
   and the same 8 hours the session row lives for. */
const cookie = (token) => 'pgk_session=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800';

const DEFAULTS = {
  name: 'Ingato+',
  tagline: 'Ingato and the token studio, one shell.',
  tile: { size: 44, radius: 12, gap: 12, ground: 'auto' },
  icon: { size: 20, placement: 'start', stroke: 1.6 },
  nav: { density: 'comfortable', order: ['home', 'create', 'registry', 'policy', 'groups', 'apis', 'activity', 'log', 'settings'] },
  list: { columns: 4, rowHeight: 64 },
};

const SITE = /^[a-z0-9][a-z0-9.-]{1,62}$/;
const LOGO_TTL = 30 * 24 * 3600 * 1000;

async function ensure(db) {
  /* GET /logo is a read, and it used to create this table first: one write per icon fetched. */
  if (await tablesPresent(db, ['pgk_logos'])) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS pgk_logos (site TEXT PRIMARY KEY, data TEXT NOT NULL, type TEXT NOT NULL, source TEXT, fetched INTEGER NOT NULL)').run();
}

async function fetchLogo(site) {
  const base = 'https://' + site;
  const tryFetch = async (url) => {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(5000), headers: { 'user-agent': 'IngatoPlus/1 (+icon fetch)' } });
    return r.ok ? r : null;
  };
  /* 1. the page's own declared icon, which is what the site says to use */
  try {
    const page = await tryFetch(base + '/');
    if (page) {
      const html = (await page.text()).slice(0, 200000);
      const links = [...html.matchAll(/<link[^>]+rel=["']?(?:apple-touch-icon(?:-precomposed)?|icon|shortcut icon)["']?[^>]*>/gi)].map(m => m[0]);
      for (const tag of links) {
        const href = (tag.match(/href=["']([^"']+)["']/i) || [])[1];
        if (!href) continue;
        const abs = new URL(href, base + '/').href;
        if (!abs.startsWith('https://')) continue;
        const icon = await tryFetch(abs);
        if (icon) return { res: icon, source: abs };
      }
      const manifest = (html.match(/<link[^>]+rel=["']?manifest["']?[^>]*href=["']([^"']+)["']/i) || [])[1];
      if (manifest) {
        const m = await tryFetch(new URL(manifest, base + '/').href);
        if (m) {
          const j = await m.json().catch(() => null);
          const best = (j && j.icons || []).filter(i => i && i.src).sort((a, b) => (parseInt(b.sizes) || 0) - (parseInt(a.sizes) || 0))[0];
          if (best) {
            const icon = await tryFetch(new URL(best.src, base + '/').href);
            if (icon) return { res: icon, source: new URL(best.src, base + '/').href };
          }
        }
      }
    }
  } catch {}
  /* 2. the conventional locations */
  for (const p of ['/apple-touch-icon.png', '/favicon.ico']) {
    try { const r = await tryFetch(base + p); if (r) return { res: r, source: base + p }; } catch {}
  }
  return null;
}

export async function onRequest({ request, env, params }) {
  const path = (Array.isArray(params.path) ? params.path : [params.path]).join('/');
  const u = new URL(request.url);
  const db = env && env.DB;

  /* ── people: sign-in, sessions, roles, and the forge ─────────────────────────
     The gate decides whether the door opens. This decides who came through it, and what that person
     may do. A role belongs to one account, so changing it changes that account and nothing else. */

  if (path === 'session' || path === 'users' || path === 'forge' || path === 'verify') {
    if (!db) return J({ ok: false, error: 'no database bound' }, 503);
    const now = Date.now();
    const body = async () => {
      try { return await request.json(); } catch { return null; }
    };
    try {
      /* Inside the try on purpose: with the account's daily write limit spent, creating the tables
         fails, and that failure has to leave here as a sentence with a status, not as a bare 1101. */
      await U.initUsers(db);
      if (path === 'session') {
        if (request.method === 'GET') {
          const user = await U.userFromRequest(db, request, now);
          return J({ ok: true, user, setup: (await U.userCount(db)) === 0 });
        }
        if (request.method === 'POST') {
          if (!originOk(request, u)) return J({ ok: false, error: 'same-origin only' }, 403);
          const b = await body();
          if (!b) return J({ ok: false, error: 'body must be JSON' }, 422);
          /* First run: the first person to set a name and password becomes the owner, and only when
             the studio has nobody in it at all. */
          if ((await U.userCount(db)) === 0) {
            const made = await U.createUser(db, { name: b.name, password: b.password, role: 'owner' }, now);
            const sess = await U.signIn(db, { name: made.name, password: b.password }, now);
            return J({ ok: true, created: true, user: sess.user }, 201, { 'set-cookie': cookie(sess.token) });
          }
          const sess = await U.signIn(db, { name: b.name, password: b.password }, now);
          return J({ ok: true, user: sess.user }, 200, { 'set-cookie': cookie(sess.token) });
        }
        if (request.method === 'DELETE') {
          await U.signOut(db, U.tokenFrom(request));
          return J({ ok: true }, 200, { 'set-cookie': 'pgk_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
        }
        return J({ ok: false, error: 'not found' }, 404);
      }

      if (path === 'users') {
        const owner = await U.requireRole(db, request, 'owner', now);
        if (request.method === 'GET') return J({ ok: true, users: await U.listUsers(db), you: owner });
        if (request.method === 'POST') {
          if (!originOk(request, u)) return J({ ok: false, error: 'same-origin only' }, 403);
          const b = await body();
          if (!b) return J({ ok: false, error: 'body must be JSON' }, 422);
          if (b.action === 'role') {
            const out = await U.setRole(db, String(b.id || ''), String(b.role || ''), now);
            return J({ ok: true, user: out });
          }
          if (b.action === 'create') {
            const made = await U.createUser(db, { name: b.name, password: b.password, role: b.role }, now);
            return J({ ok: true, user: made }, 201);
          }
          return J({ ok: false, error: 'action must be role or create' }, 422);
        }
        return J({ ok: false, error: 'not found' }, 404);
      }

      if (path === 'forge') {
        if (request.method !== 'POST') return J({ ok: false, error: 'not found' }, 404);
        if (!originOk(request, u)) return J({ ok: false, error: 'same-origin only' }, 403);
        const who = await U.requireRole(db, request, 'editor', now);
        const b = (await body()) || {};
        /* The value is made here, hashed here, and returned once. Only the hashes reach the register. */
        const key = U.mintValue();
        const { fp, fp_full } = await U.fingerprintOf(key);
        const registered = await S.register(db, now, {
          site: b.site, label: b.label, scope: b.scope, rotate_by: b.rotate_by,
          fp, fp_full, token_id: 'ingk-' + fp, source: 'studio', note: 'minted by ' + who.name,
        });
        return J({ ok: true, key, fp, key_id: registered && registered.key && registered.key.id, site: b.site, rotate_by: registered && registered.key && registered.key.rotate_by, minted_by: who.name }, 201);
      }

      if (path === 'verify') {
        if (request.method !== 'POST') return J({ ok: false, error: 'not found' }, 404);
        if (!originOk(request, u)) return J({ ok: false, error: 'same-origin only' }, 403);
        const b = (await body()) || {};
        if (typeof b.key !== 'string' || !b.key) return J({ ok: false, error: 'send the key as {"key": "..."}' }, 422);
        const { fp_full, fp } = await U.fingerprintOf(b.key);
        const row = await db.prepare('SELECT * FROM pgk_keys WHERE fp_full=?').bind(fp_full).first();
        if (!row) return J({ ok: false, error: 'not a key this register knows' }, 401);
        const view = S.view(row, now);
        if (view.status === 'revoked') return J({ ok: false, error: 'revoked', fp, site: row.site }, 401);
        if (view.lifecycle === 'retiring' && row.retire_at && Number(row.retire_at) <= now) return J({ ok: false, error: 'retired', fp, site: row.site }, 401);
        await S.append(db, now, 'verify', fp, row.site, 'minted key presented');
        return J({ ok: true, fp, site: row.site, status: view.status }, 200);
      }
    } catch (e) {
      const status = e && e.status ? e.status : 500;
      return J({ ok: false, error: e && e.message ? e.message : 'server error' }, status);
    }
  }

  /* POST /api/studio/ui  { theme }  the one thing the page itself writes here. Layout stays a row
     update made by hand; the appearance choice has to follow him, so it goes in the same row.
     Nothing but a mode name is accepted, and token-shaped field names are refused outright. */
  if (path === 'ui' && request.method === 'POST') {
    if (!db) return J({ ok: false, error: 'no database bound' }, 503);
    /* Every other write in this app needs the site's own Origin. This one did not, which made it the
       single write a page elsewhere could reach if the browser ever let the request through. */
    if (!originOk(request, u)) return J({ ok: false, error: 'same-origin only' }, 403);
    let body = null;
    try { body = await request.json(); } catch { return J({ ok: false, error: 'body must be JSON' }, 422); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return J({ ok: false, error: 'body must be an object' }, 422);
    const banned = Object.keys(body).filter(k => /^(key|value|secret|token|password)$/i.test(k));
    if (banned.length) return J({ ok: false, error: 'refused: this endpoint takes no key material', fields: banned }, 422);
    /* Only these fields, only these shapes. Anything else is refused rather than stored. */
    const num = (v, lo, hi, name) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(name + ' must be ' + lo + ' to ' + hi);
      return Math.round(n * 100) / 100;
    };
    const NAV = DEFAULTS.nav.order;
    const cfgNext = {};
    try {
      if ('theme' in body) {
        if (!['system', 'light', 'dark'].includes(body.theme)) throw new Error('theme must be system, light or dark');
        cfgNext.theme = body.theme;
      }
      if ('name' in body) {
        const n = String(body.name || '').trim();
        if (!n || n.length > 40) throw new Error('name must be 1 to 40 characters');
        if (/[<>\u0000-\u001f]/.test(n)) throw new Error('name must be plain text');
        cfgNext.name = n;
      }
      if ('tagline' in body) {
        const t = String(body.tagline || '').trim();
        if (t.length > 90) throw new Error('tagline must be 90 characters or fewer');
        cfgNext.tagline = t;
      }
      if (body.tile && typeof body.tile === 'object') {
        const t = {};
        if ('size' in body.tile) t.size = num(body.tile.size, 28, 96, 'tile size');
        if ('radius' in body.tile) t.radius = num(body.tile.radius, 0, 32, 'tile radius');
        if ('gap' in body.tile) t.gap = num(body.tile.gap, 0, 40, 'tile gap');
        if (Object.keys(t).length) cfgNext.tile = t;
      }
      if (body.icon && typeof body.icon === 'object') {
        const i = {};
        if ('size' in body.icon) i.size = num(body.icon.size, 12, 48, 'icon size');
        if ('placement' in body.icon) {
          if (!['start', 'end', 'top'].includes(body.icon.placement)) throw new Error('icon placement must be start, end or top');
          i.placement = body.icon.placement;
        }
        if (Object.keys(i).length) cfgNext.icon = i;
      }
      if (body.list && typeof body.list === 'object' && 'columns' in body.list) {
        cfgNext.list = { columns: num(body.list.columns, 1, 8, 'list columns') };
      }
      if (body.nav && typeof body.nav === 'object' && 'order' in body.nav) {
        const order = Array.isArray(body.nav.order) ? body.nav.order.map(String) : [];
        const ok = order.length === NAV.length && NAV.every(s => order.includes(s)) && new Set(order).size === order.length;
        if (!ok) throw new Error('nav order must list each of: ' + NAV.join(', '));
        cfgNext.nav = { order };
      }
      if (!Object.keys(cfgNext).length) throw new Error('nothing to change');
    } catch (e) {
      return J({ ok: false, error: e.message }, 422);
    }
    try {
      const row = await db.prepare("SELECT v FROM pgk_meta WHERE k='studio-ui'").first();
      let cfg = {};
      if (row && row.v) { try { cfg = JSON.parse(row.v) || {}; } catch { cfg = {}; } }
      for (const [k, v] of Object.entries(cfgNext)) {
        cfg[k] = (v && typeof v === 'object' && !Array.isArray(v)) ? { ...(cfg[k] || {}), ...v } : v;
      }
      await db.prepare("INSERT INTO pgk_meta (k,v) VALUES ('studio-ui',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v")
        .bind(JSON.stringify(cfg)).run();
      return J({ ok: true, source: 'register', ui: { ...DEFAULTS, ...cfg } });
    } catch (e) {
      return J({ ok: false, error: 'could not save: ' + (e && e.name || 'error') }, 502);
    }
  }

  if (path === 'ui') {
    let cfg = null, where = 'defaults';
    if (db) {
      try {
        const row = await db.prepare("SELECT v FROM pgk_meta WHERE k='studio-ui'").first();
        if (row && row.v) { cfg = JSON.parse(row.v); where = 'register'; }
      } catch {}
    }
    return J({ ok: true, source: where, ui: { ...DEFAULTS, ...(cfg || {}) } });
  }

  if (path === 'logo') {
    const site = (u.searchParams.get('site') || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!SITE.test(site)) return J({ ok: false, error: 'site must be a hostname' }, 422);
    if (!db) return J({ ok: false, error: 'no database bound' }, 503);
    try {
      await ensure(db);
      const row = await db.prepare('SELECT data, type, source, fetched FROM pgk_logos WHERE site=?').bind(site).first();
      if (row && Date.now() - row.fetched < LOGO_TTL) {
        return J({ ok: true, site, source: row.source, cached: true, data: `data:${row.type};base64,${row.data}` });
      }
      const got = await fetchLogo(site);
      if (!got) {
        if (row) return J({ ok: true, site, source: row.source, cached: true, stale: true, data: `data:${row.type};base64,${row.data}` });
        return J({ ok: false, site, error: 'no icon found' }, 404);
      }
      const buf = new Uint8Array(await got.res.arrayBuffer());
      if (buf.length > 200000) return J({ ok: false, site, error: 'icon too large' }, 413);
      let bin = '';
      for (const b of buf) bin += String.fromCharCode(b);
      const b64 = btoa(bin);
      const type = got.res.headers.get('content-type') || 'image/png';
      await db.prepare('INSERT INTO pgk_logos (site,data,type,source,fetched) VALUES (?,?,?,?,?) ON CONFLICT(site) DO UPDATE SET data=excluded.data, type=excluded.type, source=excluded.source, fetched=excluded.fetched')
        .bind(site, b64, type, got.source, Date.now()).run();
      return J({ ok: true, site, source: got.source, cached: false, data: `data:${type};base64,${b64}` });
    } catch (e) {
      return J({ ok: false, site, error: 'icon fetch failed: ' + (e && e.name || 'error') }, 502);
    }
  }

  return J({ ok: false, error: 'not found' }, 404);
}
