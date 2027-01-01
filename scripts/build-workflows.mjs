// Puts the tested code from src/ into the n8n workflow files, so there is one source of truth.
import { readFileSync, writeFileSync } from 'node:fs';
const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8').trim();

const node = (name, type, typeVersion, position, parameters, extra = {}) => ({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, type: `n8n-nodes-base.${type}`, typeVersion, position, parameters, ...extra });
const code = (name, pos, js) => node(name, 'code', 2, pos, { jsCode: js });
const link = (...names) => ({ main: names.map((n) => (n ? [].concat(n).map((x) => ({ node: x, type: 'main', index: 0 })) : [])) });
const AT = "={{ $env.AIRTABLE_API_URL }}/v0/{{ $env.AIRTABLE_BASE_ID }}";
const auth = { sendHeaders: true, headerParameters: { parameters: [{ name: 'Authorization', value: '=Bearer {{ $env.AIRTABLE_TOKEN }}' }] } };
const retry = { retryOnFail: true, maxTries: 3, waitBetweenTries: 2000 };
// n8n also uses this link for the first page, where there is no offset yet.
const pages = (table) => ({ pagination: { pagination: { paginationMode: 'responseContainsNextURL', nextURL: `${AT}/${table}{{ $pageCount > 0 ? '?offset=' + encodeURIComponent($response.body.offset) : '' }}`, paginationCompleteWhen: 'other', completeExpression: '={{ !$response.body.offset }}', limitPagesFetched: true, maxRequests: 50, requestInterval: 250 } } });
const list = (name, pos, table, formula) => node(name, 'httpRequest', 4.2, pos, { url: `${AT}/${table}`, ...auth, sendQuery: true, queryParameters: { parameters: [{ name: 'filterByFormula', value: formula }, { name: 'pageSize', value: '100' }] }, options: pages(table) }, retry);
const post = (name, pos, url, body, more = {}, extra = {}) => node(name, 'httpRequest', 4.2, pos, { method: 'POST', url, sendBody: true, specifyBody: 'json', jsonBody: body, options: {}, ...more }, { ...retry, ...extra });
const wf = (id, name, nodes, connections, settings = {}) => ({ id, name, nodes, connections, active: false, settings: { executionOrder: 'v1', ...settings }, pinData: {} });
const HOOK = '={{ $env.NOTIFY_WEBHOOK_URL }}';

const collect = wf('newsdeskcollect1', 'News Desk 1 - Collect and triage', [
  node('Every Hour', 'scheduleTrigger', 1.2, [0, 0], { rule: { interval: [{ field: 'hours' }] } }),
  node('Run Now', 'manualTrigger', 1, [0, 200], {}),
  list('Get Active Sources', [220, 100], 'Sources', '{Active}'),
  code('List Sources', [440, 100], `return $input.all().flatMap((p) => p.json.records ?? []).map((r) => ({ json: { name: r.fields.Name, url: r.fields.URL, type: r.fields.Type } }));`),
  node('Fetch Source', 'httpRequest', 4.2, [660, 100], { url: '={{ $json.url }}', sendHeaders: true, headerParameters: { parameters: [{ name: 'User-Agent', value: '={{ $env.BOT_USER_AGENT }}' }] }, options: { timeout: 20000, response: { response: { responseFormat: 'text', outputPropertyName: 'body' } }, batching: { batch: { batchSize: 1, batchInterval: 500 } } } }, { ...retry, onError: 'continueErrorOutput' }),
  code('Read Stories', [880, 0], `${src('parse-sources.js')}

const stories = [];
const failures = [];
for (const [n, item] of $input.all().entries()) {
  // itemMatching follows n8n's own item links, so this stays right when another source fails.
  const source = $('List Sources').itemMatching(n).json;
  try { stories.push(...parseSource(source, item.json.body)); }
  catch (e) { failures.push(source.name); }
}
return [{ json: { stories, failures } }];`),
  list('Get Recent Stories', [1100, 0], 'Stories', "IS_AFTER({Collected At}, DATEADD(NOW(), -30, 'days'))"),
  code('Remove Duplicates', [1320, 0], `${src('dedupe.js')}

const existing = $input.all().flatMap((p) => p.json.records ?? []).map((r) => ({ key: r.fields['Dedupe Key'], headline: r.fields.Headline }));
return selectNew($('Read Stories').first().json.stories, existing).map((s) => ({ json: s }));`),
  code('Write AI Request', [1540, 0], `${src('triage.js')}

return $input.all().map((i, n) => ({ json: { story: i.json, request: buildRequest(i.json, $env.LLM_MODEL) }, pairedItem: n }));`),
  post('Ask AI', [1760, 0], '={{ $env.LLM_BASE_URL }}/chat/completions', '={{ JSON.stringify($json.request) }}', { sendHeaders: true, headerParameters: { parameters: [{ name: 'Authorization', value: '=Bearer {{ $env.LLM_API_KEY }}' }] }, options: { timeout: 60000, batching: { batch: { batchSize: 3, batchInterval: 1000 } } } }, { onError: 'continueRegularOutput' }),
  code('Check AI Answer', [1980, 0], `${src('triage.js')}

const asked = $('Write AI Request').all();
const records = $input.all().map((item, n) => ({ fields: toRecord(asked[n].json.story, item.json) }));
return inBatches(records).map((b) => ({ json: { records: b, typecast: false } }));`),
  post('Save to Airtable', [2200, 0], `${AT}/Stories`, '={{ JSON.stringify($json) }}', { ...auth, options: { batching: { batch: { batchSize: 1, batchInterval: 250 } } } }),
  code('Pick Urgent Stories', [2420, 0], `${src('notify.js')}

const high = $input.all().flatMap((i) => i.json.records ?? []).filter((r) => r.fields.Status === 'Recommended' && r.fields.Priority === 'High');
return high.length ? [{ json: message('High priority stories to approve:\\n' + high.map((r) => storyLine(r.fields)).join('\\n'), $env.NOTIFY_WEBHOOK_URL) }] : [];`),
  post('Alert Founder', [2640, 0], HOOK, '={{ JSON.stringify($json) }}'),
  code('List Failed Sources', [880, 240], `${src('notify.js')}

const names = $input.all().map((i) => i.json.name);
return [{ json: message('These news sources could not be read: ' + names.join(', ') + '. Other sources were not affected.', $env.NOTIFY_WEBHOOK_URL) }];`),
  code('List Unreadable Sources', [1100, 420], `${src('notify.js')}

const names = $input.first().json.failures;
return names.length ? [{ json: message('These news sources sent something unreadable: ' + names.join(', ') + '. Check their links in the Sources table.', $env.NOTIFY_WEBHOOK_URL) }] : [];`),
  post('Alert Source Problem', [1320, 240], HOOK, '={{ JSON.stringify($json) }}'),
], {
  'Every Hour': link('Get Active Sources'), 'Run Now': link('Get Active Sources'), 'Get Active Sources': link('List Sources'), 'List Sources': link('Fetch Source'),
  'Fetch Source': link('Read Stories', 'List Failed Sources'), 'Read Stories': link(['Get Recent Stories', 'List Unreadable Sources']), 'List Unreadable Sources': link('Alert Source Problem'), 'Get Recent Stories': link('Remove Duplicates'),
  'Remove Duplicates': link('Write AI Request'), 'Write AI Request': link('Ask AI'), 'Ask AI': link('Check AI Answer'), 'Check AI Answer': link('Save to Airtable'),
  'Save to Airtable': link('Pick Urgent Stories'), 'Pick Urgent Stories': link('Alert Founder'), 'List Failed Sources': link('Alert Source Problem'),
}, { errorWorkflow: 'newsdeskerrors01' });

const daily = wf('newsdeskdigest01', 'News Desk 2 - Daily digest', [
  node('Every Morning', 'scheduleTrigger', 1.2, [0, 0], { rule: { interval: [{ field: 'days', triggerAtHour: 8 }] } }),
  node('Run Now', 'manualTrigger', 1, [0, 200], {}),
  list('Get Waiting Stories', [220, 100], 'Stories', "OR({Status}='Recommended',{Status}='Needs Review')"),
  code('Write Digest', [440, 100], `${src('notify.js')}

return [{ json: message(digest($input.all().flatMap((p) => p.json.records ?? [])), $env.NOTIFY_WEBHOOK_URL) }];`),
  post('Send Digest', [660, 100], HOOK, '={{ JSON.stringify($json) }}'),
], { 'Every Morning': link('Get Waiting Stories'), 'Run Now': link('Get Waiting Stories'), 'Get Waiting Stories': link('Write Digest'), 'Write Digest': link('Send Digest') }, { errorWorkflow: 'newsdeskerrors01' });

const errors = wf('newsdeskerrors01', 'News Desk 3 - Error alert', [
  node('When a Workflow Fails', 'errorTrigger', 1, [0, 0], {}),
  code('Write Alert', [220, 0], `${src('notify.js')}

const e = $input.first().json;
return [{ json: message('News Desk stopped: "' + e.workflow.name + '" failed at step "' + (e.execution?.lastNodeExecuted ?? 'unknown') + '". ' + (e.execution?.error?.message ?? ''), $env.NOTIFY_WEBHOOK_URL) }];`),
  post('Send Alert', [440, 0], HOOK, '={{ JSON.stringify($json) }}'),
], { 'When a Workflow Fails': link('Write Alert'), 'Write Alert': link('Send Alert') });

for (const [f, w] of [['1-collect-and-triage', collect], ['2-daily-digest', daily], ['3-error-alert', errors]]) {
  writeFileSync(new URL(`../workflows/${f}.json`, import.meta.url), JSON.stringify(w, null, 2) + '\n');
}
console.log('Built 3 workflows');
