<script>
  /* Slice 7a: the leak scanner. The rules run in this tab, on the text or the file you give them, and
     only a fingerprint, a rule name, a line and a place ever reach the register. The value is never
     shown, stored or sent. */
  import { onMount } from 'svelte';
  import { getLeaks, addLeaks, resolveLeak } from '$lib/api.js';
  /* the same rule set the current build runs, imported as a module so the bundler checks it at build
     time instead of the page fetching it at runtime */
  import { scanReport } from '$lib/scanner/scan.js';
  import { when } from '$lib/format.js';

  let text = '';
  let findings = [];
  let filter = 'open';
  let note = 'Nothing leaves this page.';
  let busy = false;
  let open = 0;
  let decoyHits = 0;
  let listState = 'reading the register…';

  const FILTERS = [['open', 'Open'], ['resolved', 'Resolved'], ['decoy', 'Decoy hits'], ['all', 'All']];

  async function load() {
    try {
      const j = await getLeaks(filter === 'all' ? 'all' : filter);
      findings = (j && j.findings) || [];
      const all = filter === 'all' ? findings : ((await getLeaks('all')).findings || []);
      open = all.filter(f => f.state === 'open').length;
      decoyHits = all.filter(f => f.state === 'decoy').length;
      listState = findings.length === 1 ? '1 finding' : findings.length + ' findings';
    } catch {
      listState = 'register not answering';
    }
  }

  async function scan() {
    if (!text.trim()) { note = 'Paste something first.'; return; }
    busy = true;
    note = 'Scanning…';
    try {
      const report = await scanReport(text);
      if (!report.findings.length) {
        note = 'No rule matched. ' + report.lines + ' lines read.';
      } else {
        const payload = report.findings.map(f => ({
          rule: f.rule, fp: f.fp, line: f.line, place: f.place || f.file || 'paste', source: 'paste', severity: f.severity || ''
        }));
        const res = await addLeaks(payload);
        note = report.findings.length + (report.findings.length === 1 ? ' finding' : ' findings') + ' recorded. '
          + (res && res.added != null ? res.added + ' new, ' + (res.bumped || 0) + ' already on file.' : '');
        await load();
      }
    } catch (e) {
      note = e.message;
    } finally {
      busy = false;
    }
  }

  async function scanFile(e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    busy = true;
    note = 'Reading ' + f.name + '…';
    try {
      const body = await f.text();
      const report = await scanReport(body, { path: f.name });
      if (!report.findings.length) {
        note = 'No rule matched in ' + f.name + '.';
      } else {
        await addLeaks(report.findings.map(x => ({
          rule: x.rule, fp: x.fp, line: x.line, place: x.place || f.name, source: 'file', severity: x.severity || ''
        })));
        note = report.findings.length + ' findings recorded from ' + f.name + '.';
        await load();
      }
    } catch (err) {
      note = err.message;
    } finally {
      busy = false;
    }
  }

  async function resolve(id, reopen = false) {
    try { await resolveLeak(id, reopen); await load(); } catch (e) { note = e.message; }
  }

  onMount(load);
</script>

<svelte:head>
  <title>Leak scanner · Ingato+</title>
</svelte:head>

<div class="surface-head">
  <div class="head-main">
    <p class="eyebrow">Leak scanner</p>
    <h1 class="t-display-m">Where a key shows up.</h1>
    <p class="lede">Paste text or pick one file. You get the rule, the line and an 8-character fingerprint. The value is never shown, stored or sent: the scan runs in this tab.</p>
  </div>
  <div class="head-facts">
    <div class="head-fact"><b>{open}</b><span>open</span></div>
    <div class="head-fact"><b>{decoyHits}</b><span>decoy hits</span></div>
  </div>
</div>

<div class="card">
  <div class="card-head"><h2>Scan</h2><span class="hint">rules</span></div>
  <label class="field">
    <span class="field-label">Text</span>
    <textarea rows="6" spellcheck="false" placeholder="Paste a config, a log line, a .env file…" bind:value={text}></textarea>
    <span class="field-help">Up to 2 MB. Line numbers count from the first line of what you paste.</span>
  </label>
  <div class="row">
    <button class="btn primary" type="button" on:click={scan} disabled={busy}>Scan text</button>
    <label class="btn ghost" for="leak-file">Scan a file…</label>
    <input id="leak-file" type="file" hidden on:change={scanFile} />
    <button class="btn ghost" type="button" on:click={() => { text = ''; note = 'Nothing leaves this page.'; }}>Clear</button>
  </div>
  <p class="hint" style="padding:0 20px 12px">{note}</p>
</div>

<div class="card">
  <div class="card-head"><h2>Findings</h2><span class="hint">{listState}</span></div>
  <div class="filters">
    <div class="seg" role="group" aria-label="Filter findings">
      {#each FILTERS as [id, label]}
        <button class:is-on={filter === id} type="button" on:click={() => { filter = id; load(); }}>{label}</button>
      {/each}
    </div>
  </div>
  {#if findings.length}
    <div class="rows">
      {#each findings as f (f.id)}
        <div class="row">
          <div class="who">
            <b>{f.rule}</b>
            <span>fp {f.fp} · {f.place || 'no place'}{f.line ? ' · line ' + f.line : ''} · {when(f.last_seen)}</span>
          </div>
          {#if f.state === 'open'}
            <button class="btn ghost" type="button" on:click={() => resolve(f.id)}>Mark resolved</button>
          {:else}
            <span class="pill" data-state={f.state}>{f.state}</span>
          {/if}
        </div>
      {/each}
    </div>
  {:else}
    <div class="empty">
      <p class="empty-title">Nothing on file</p>
      <p class="empty-body">A finding appears here when a scan matches one of the rules. It keeps the rule, the line, the place and the fingerprint, and nothing else.</p>
    </div>
  {/if}
</div>
