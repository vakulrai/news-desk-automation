// Removes repeats and obviously unrelated stories BEFORE any AI cost.

const TOPIC = /\b(cannabis|marijuana|marihuana|hemp|thc|dispensar(?:y|ies)|weed)\b/i;

// Same article shared with tracking parameters should count once.
function urlKey(url) {
  const [base, query = ''] = String(url).split('#')[0].split('?');
  const kept = query.split('&').filter((p) => p && !/^(utm_|fbclid|gclid|mc_|ref=)/i.test(p)).sort();
  const clean = base.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');
  return kept.length ? `${clean}?${kept.join('&')}` : clean;
}

const STOP = new Set(['the', 'a', 'an', 'in', 'on', 'of', 'to', 'for', 'and', 'with', 'at', 'by', 'after', 'from', 'is', 'as']);
function words(title) {
  return new Set(String(title).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)));
}

// Share of words two headlines have in common (0 to 1).
function similarity(a, b) {
  const x = words(a); const y = words(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared += 1;
  return shared / (x.size + y.size - shared);
}

function selectNew(stories, existing, { threshold = 0.6, limit = 40 } = {}) {
  const keys = new Set(existing.map((e) => e.key));
  const titles = existing.map((e) => e.headline);
  const fresh = [];
  for (const s of stories) {
    const key = urlKey(s.url);
    if (keys.has(key)) continue;
    if (!TOPIC.test(`${s.headline} ${s.text}`)) continue;
    if (titles.some((t) => similarity(t, s.headline) >= threshold)) continue;
    keys.add(key);
    titles.push(s.headline);
    fresh.push({ ...s, key });
    if (fresh.length >= limit) break;
  }
  return fresh;
}
