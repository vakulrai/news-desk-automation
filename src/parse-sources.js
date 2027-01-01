// Turns RSS, Atom and DOJ News API responses into one common story shape.
// Runs inside an n8n Code node, so it uses no imports.

function decode(text) {
  return String(text ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');
}

function plain(html) {
  return decode(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
}

function isoDate(value) {
  if (!value) return null;
  const text = String(value).trim();
  const d = /^\d+$/.test(text) ? new Date(Number(text) * 1000) : new Date(text);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function parseFeed(xml) {
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) ?? [];
  return blocks.map((b) => {
    const atomLink = b.match(/<link[^>]*href=["']([^"']+)["']/i);
    return {
      headline: plain(tag(b, 'title')),
      url: decode(tag(b, 'link') || (atomLink ? atomLink[1] : '')).trim(),
      published: isoDate(plain(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date'))),
      text: plain(tag(b, 'content:encoded') || tag(b, 'description') || tag(b, 'content') || tag(b, 'summary')),
    };
  });
}

function parseDoj(json) {
  return (json.results ?? []).map((r) => ({
    headline: plain(r.title),
    url: String(r.url ?? '').trim(),
    published: isoDate(r.date),
    text: plain(r.body || r.teaser),
  }));
}

function parseSource(source, body) {
  const stories = source.type === 'DOJ API'
    ? parseDoj(typeof body === 'string' ? JSON.parse(body) : body)
    : parseFeed(String(body));
  return stories
    .filter((s) => s.headline && /^https?:\/\//i.test(s.url))
    .map((s) => ({ ...s, source: source.name, text: s.text.slice(0, 6000) }));
}
