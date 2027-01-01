import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const load = (f, ...names) => new Function(`${readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')}; return { ${names} };`)();
const fx = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const { parseSource } = load('parse-sources.js', 'parseSource');
const { urlKey, similarity, selectNew } = load('dedupe.js', 'urlKey', 'similarity', 'selectNew');
const { toRecord, inBatches } = load('triage.js', 'toRecord', 'inBatches');
const { message, digest } = load('notify.js', 'message', 'digest');
const reply = (o) => ({ choices: [{ message: { content: typeof o === 'string' ? o : JSON.stringify(o) } }] });
const story = { headline: 'Man charged in marijuana case', url: 'https://a.example/1', key: 'a.example/1', source: 'X', text: 'He was charged.', published: null };
const good = { relevant: true, category: 'Arrest', city: '', state: '', summary: 'A man was charged, police said.', priority: 'High', reason: 'x' };

test('reads RSS and cleans HTML', () => {
  const s = parseSource({ name: 'L', type: 'RSS' }, fx('local-news.xml'));
  assert.equal(s.length, 5);
  assert.equal(s[0].published, '2026-12-31T14:00:00.000Z');
  assert.ok(!/[<>]/.test(s[0].text));
  assert.match(s[3].headline, /music & food/);
});
test('reads Atom links', () => {
  const s = parseSource({ name: 'A', type: 'RSS' }, '<feed><entry><title>T</title><link href="https://a.example/x"/><updated>2026-12-31T00:00:00Z</updated></entry></feed>');
  assert.equal(s[0].url, 'https://a.example/x');
});
test('reads the DOJ News API', () => {
  const s = parseSource({ name: 'D', type: 'DOJ API' }, fx('doj.json'));
  assert.equal(s.length, 2); assert.ok(s[0].published.startsWith('2026-12-31'));
});
test('ignores tracking parameters in links', () => assert.equal(urlKey('https://www.A.example/x/?utm_source=r&id=2'), urlKey('http://a.example/x?id=2')));
test('spots the same story from two outlets', () => assert.ok(similarity('Sample County deputies arrest two in marijuana grow raid', 'Two arrested in Sample County marijuana grow raid, deputies say') >= 0.6));
test('keeps new stories only', () => {
  const s = parseSource({ name: 'L', type: 'RSS' }, fx('local-news.xml'));
  assert.equal(selectNew(s, []).length, 3);
  assert.equal(selectNew(s, [{ key: 'news.example/clemency', headline: 'z' }]).length, 2);
});
test('accepts a clean AI answer', () => assert.equal(toRecord(story, reply(good)).Status, 'Recommended'));
test('stops a summary that claims guilt', () => assert.equal(toRecord(story, reply({ ...good, summary: 'He was convicted.' })).Status, 'Needs Review'));
test('sends broken AI answers to a person', () => {
  for (const r of [reply('sorry'), {}, { error: 'timeout' }]) assert.equal(toRecord(story, r).Status, 'Needs Review');
});
test('rejects made-up categories', () => assert.equal(toRecord(story, reply({ ...good, category: 'Gossip' })).Category, 'Other'));
test('Airtable batches never exceed 10', () => assert.deepEqual(inBatches(Array(23).fill(0)).map((b) => b.length), [10, 10, 3]));
test('message format for Slack and Discord', () => {
  assert.deepEqual(message('a', 'https://hooks.slack.com/x'), { text: 'a' });
  assert.deepEqual(message('a', 'https://discord.com/api/x'), { content: 'a' });
});
test('digest puts high priority first', () => assert.ok(digest([{ fields: { Headline: 'L', Priority: 'Low' } }, { fields: { Headline: 'H', Priority: 'High' } }]).indexOf('H\n') < digest([{ fields: { Headline: 'L', Priority: 'Low' } }, { fields: { Headline: 'H', Priority: 'High' } }]).indexOf('L\n')));
