// Creates the Stories and Sources tables in an empty Airtable base. Safe to run again: existing tables are skipped.
const { AIRTABLE_API_URL: api = 'https://api.airtable.com', AIRTABLE_TOKEN: token, AIRTABLE_BASE_ID: base } = process.env;
if (!token || !base) throw new Error('Set AIRTABLE_TOKEN and AIRTABLE_BASE_ID in .env first.');
const call = async (path, body) => {
  const r = await fetch(`${api}/v0/${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(`Airtable ${r.status}: ${JSON.stringify(data)}`);
  return data;
};
const text = (name, type = 'singleLineText') => ({ name, type });
const select = (name, ...choices) => ({ name, type: 'singleSelect', options: { choices: choices.map((c) => ({ name: c })) } });
const date = (name) => ({ name, type: 'dateTime', options: { timeZone: 'America/New_York', dateFormat: { name: 'iso' }, timeFormat: { name: '24hour' } } });

const tables = [
  { name: 'Stories', fields: [text('Headline'), text('Source URL', 'url'), text('Source'), date('Published'), text('City'), text('State'),
    select('Category', 'Arrest', 'Raid', 'Indictment', 'Sentencing', 'Incarceration', 'Asset Forfeiture', 'Clemency', 'Policy', 'Other'),
    text('AI Summary', 'multilineText'), select('Priority', 'High', 'Medium', 'Low'), text('Priority Reason'),
    select('Status', 'Recommended', 'Needs Review', 'Approved', 'In Production', 'Ready for Review', 'Published', 'Rejected', 'Filtered Out'),
    text('Assigned To'), text('Review Note', 'multilineText'), text('Supporting Materials', 'multipleAttachments'), text('Dedupe Key'), date('Collected At')] },
  { name: 'Sources', fields: [text('Name'), text('URL', 'url'), select('Type', 'RSS', 'DOJ API'), { name: 'Active', type: 'checkbox', options: { icon: 'check', color: 'greenBright' } }] },
];
const have = new Set((await call(`meta/bases/${base}/tables`)).tables.map((t) => t.name));
for (const t of tables) {
  if (have.has(t.name)) { console.log(`${t.name}: already there, skipped`); continue; }
  await call(`meta/bases/${base}/tables`, t);
  console.log(`${t.name}: created`);
  if (t.name === 'Sources') {
    await call(`${base}/Sources`, { records: [
      { fields: { Name: 'DOJ press releases', Type: 'DOJ API', Active: true, URL: 'https://www.justice.gov/api/v1/press_releases.json?pagesize=50&sort=date&direction=DESC' } },
    ] });
    console.log('Sources: added the DOJ News API');
  }
}
