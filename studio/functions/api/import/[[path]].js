/* Import: a dry run and then a write, both from the same file text.

   The preview writes nothing and answers with exactly what would happen. The commit re-runs the
   same preview on the server against the register as it is at that moment, so a row that arrived
   from another tab between the two calls is skipped rather than doubled, and only then writes the
   create rows through the register's own endpoint. The client cannot hand this handler a list of
   rows to trust: it sends the file text again. */

import { preview, commit } from '../../../assets/engine/import.js';
import { json, fail, originOk, readJson, registerState, registerKey } from '../../_lib/http.js';

const POLICY = { maxAgeDays: 90 };

export async function onRequest({ request, env, params }) {
  const parts = (Array.isArray(params.path) ? params.path : [params.path || '']).filter(Boolean);
  const route = parts.join('/');
  const method = request.method.toUpperCase();

  try {
    if (route === 'preview' && method === 'POST') {
      const body = await readJson(request, 2 * 1024 * 1024);
      const text = String(body.text || '');
      if (!text.trim()) return fail('the file is empty', 422, { fix: 'choose a CSV or JSON file, or paste its text' });
      const reg = await registerState(request, env);
      const existing = reg.ok ? reg.keys : [];
      const report = preview(text, { format: body.format, existing, now: Date.now(), policy: (reg.policy && { maxAgeDays: reg.policy.maxAgeDays || 90 }) || POLICY });
      return json({ ok: report.ok, register: { ok: reg.ok, error: reg.ok ? null : reg.error }, report });
    }

    if (route === 'commit' && method === 'POST') {
      if (!originOk(request)) return fail('origin', 403, { fix: 'import from the page itself' });
      const body = await readJson(request, 2 * 1024 * 1024);
      const text = String(body.text || '');
      if (!text.trim()) return fail('the file is empty', 422);
      const reg = await registerState(request, env);
      /* The file is judged before the register is touched, so a file carrying a value is refused
         even on a deployment that has nowhere to write it yet. */
      const report = preview(text, { format: body.format, existing: reg.ok ? reg.keys : [], now: Date.now(), policy: (reg.policy && { maxAgeDays: reg.policy.maxAgeDays || 90 }) || POLICY });
      if (!report.ok) return json({ ok: false, error: 'nothing was written', report }, 422);
      if (!reg.ok) return fail('no register to write to: ' + reg.error, 503, { fix: 'deploy the register beside this build, or point REGISTER_URL at it' });

      const known = new Set(reg.keys.map(k => String(k.fp || '').toLowerCase()));
      const out = await commit(report, {
        has: async fp => known.has(fp),
        add: async rec => registerKey(request, env, { site: rec.site, label: rec.label, rotate_by: rec.rotate_by, fp: rec.fp, note: rec.note }),
      });
      return json({ ok: out.failed.length === 0, report: { counts: report.counts }, ...out });
    }

    return fail('unknown route', 404, { routes: ['POST preview', 'POST commit'] });
  } catch (err) {
    return fail(String(err && err.message || err), 500);
  }
}
