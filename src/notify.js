// Slack and Discord expect slightly different message bodies.
function message(text, url) {
  return /discord(app)?\.com/i.test(String(url)) ? { content: text.slice(0, 1900) } : { text };
}

function storyLine(f) {
  const place = [f.City, f.State].filter(Boolean).join(', ');
  return `• [${f.Priority ?? 'Unrated'}] ${f.Headline}${place ? ` (${place})` : ''}\n  ${f['Source URL']}`;
}

function digest(records) {
  const rank = { High: 0, Medium: 1, Low: 2 };
  const rows = records.map((r) => r.fields).sort((a, b) => (rank[a.Priority] ?? 3) - (rank[b.Priority] ?? 3));
  if (!rows.length) return 'Good morning. There are no stories waiting for approval today.';
  return `Good morning. ${rows.length} ${rows.length === 1 ? 'story is' : 'stories are'} waiting for approval:\n${rows.slice(0, 15).map(storyLine).join('\n')}`;
}
