// Stands in for the news sites, Airtable, the AI and Slack, so the whole system can run with no accounts.
// The "AI" here is a few fixed rules, not a real model.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const fx = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');

export function startMock(port = 4010) {
  const db = { Stories: [], Sources: [], alerts: [], aiCalls: 0 };
  const origin = `http://127.0.0.1:${port}`;
  db.Sources = [['Broken site', 'broken', 'RSS'], ['Local news', 'feed', 'RSS'], ['Bad data', 'feed', 'DOJ API'], ['DOJ press releases', 'doj', 'DOJ API']]
    .map(([Name, p, Type], i) => ({ id: `src${i}`, fields: { Name, URL: `${origin}/${p}`, Type, Active: true } }));
  const ai = (text) => {
    const article = text.split('ARTICLE:')[1] ?? ''; const head = text.match(/HEADLINE: (.*)/)?.[1] ?? '';
    if (/dispensary opens/i.test(head)) return { relevant: false, reason: 'Business opening, no justice angle' };
    if (/commutes/i.test(head)) return { relevant: true, category: 'Clemency', city: '', state: 'Examplia', summary: 'The governor commuted the sentences of 12 people serving time for cannabis offenses.', priority: 'High', reason: 'Clemency affecting 12 people' };
    // Deliberately wrong: claims a conviction, so the guilt check should catch it.
    if (/Charged/.test(head)) return { relevant: true, category: 'Indictment', city: '', state: '', summary: 'A man was convicted of transporting marijuana.', priority: 'Medium', reason: 'Federal case' };
    return { relevant: true, category: 'Raid', city: 'Sampleville', state: 'Oklahoma', summary: 'The Sample County Sheriff said two people were arrested after a property search. Both face cultivation charges.', priority: 'Medium', reason: article ? 'Local raid with arrests' : '' };
  };
  const server = createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const url = new URL(req.url, origin);
    const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
    if (url.pathname === '/feed') return send(200, fx('local-news.xml'), 'application/rss+xml');
    if (url.pathname === '/doj') return send(200, fx('doj.json'));
    if (url.pathname === '/broken') return send(500, 'down', 'text/plain');
    if (url.pathname === '/notify') { db.alerts.push(JSON.parse(raw)); return send(200, 'ok', 'text/plain'); }
    if (url.pathname === '/v1/chat/completions') { db.aiCalls += 1; return send(200, { choices: [{ message: { content: JSON.stringify(ai(JSON.parse(raw).messages[1].content)) } }] }); }
    if (url.pathname === '/state') return send(200, db);
    if (url.pathname === '/v0/meta/bases/appDEMO/tables') {
      if (req.method === 'POST') { const b = JSON.parse(raw); db.made = [...(db.made ?? []), b]; return send(200, b); }
      return send(200, { tables: db.made ?? [] });
    }
    const table = url.pathname.match(/^\/v0\/appDEMO\/(Stories|Sources)$/)?.[1];
    if (table) {
      if (req.headers.authorization !== 'Bearer demo') return send(401, { error: 'bad token' });
      if (req.method === 'GET') { // two records per page, to prove paging works
        if (url.searchParams.get('offset') === '') return send(422, { error: 'empty offset' });
        if (!url.searchParams.get('filterByFormula')) return send(422, { error: 'filter lost' });
        const at = Number(url.searchParams.get('offset') || 0); const next = at + 2;
        let rows = db[table];
        if (/Recommended/.test(url.searchParams.get('filterByFormula') ?? '')) rows = rows.filter((r) => ['Recommended', 'Needs Review'].includes(r.fields.Status));
        return send(200, { records: rows.slice(at, next), ...(next < rows.length ? { offset: String(next) } : {}) });
      }
      const body = JSON.parse(raw);
      if (body.records.length > 10) return send(422, { error: 'max 10 records' });
      const made = body.records.map((r) => ({ id: `rec${db[table].length + Math.random()}`, fields: r.fields }));
      db[table].push(...made); return send(200, { records: made });
    }
    return send(404, { error: 'not found' });
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ db, close: () => server.close() })));
}
if (process.argv[1]?.endsWith('mock-server.mjs')) { await startMock(); console.log('Mock services on http://127.0.0.1:4010 (see /state)'); }
