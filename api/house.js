// House page data: its own password (HOUSE_PASSCODE), same Supabase table
const BASE = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const KEY = (process.env.SUPABASE_SECRET_KEY || '').trim();

async function db(query, options = {}) {
  const headers = { apikey: KEY, 'Content-Type': 'application/json', ...options.headers };
  if (KEY.startsWith('eyJ')) headers.Authorization = 'Bearer ' + KEY;
  const r = await fetch(BASE + '/rest/v1/tracker' + query, { ...options, headers });
  const text = await r.text();
  if (!r.ok) throw new Error('Database: ' + text.slice(0, 200));
  return text ? JSON.parse(text) : null;
}
const save = (kind, id, data) => db('', {
  method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
  body: JSON.stringify({ kind, id, data })
});

module.exports = async (req, res) => {
  const pass = (process.env.HOUSE_PASSCODE || '').trim();
  if (!BASE || !KEY || !pass) return res.status(500).json({ error: 'HOUSE_PASSCODE or Supabase settings missing in Vercel' });
  if (req.method !== 'POST') return res.status(405).end();
  if (req.headers['x-key'] !== encodeURIComponent(pass)) return res.status(401).json({ error: 'Wrong password' });
  try {
    const { add, del, price } = req.body;
    if (add) await save('house', add.id, add);
    if (del) await db('?kind=eq.house&id=eq.' + encodeURIComponent(del), { method: 'DELETE' });
    if (price != null) await save('housecfg', 'cfg', { price });
    const entries = [];
    for (let from = 0; ; from += 1000) {
      const page = await db('?kind=eq.house&select=data&order=id&limit=1000&offset=' + from);
      entries.push(...page.map(r => r.data));
      if (page.length < 1000) break;
    }
    const cfg = await db('?kind=eq.housecfg&select=data');
    res.json({ entries, price: cfg[0]?.data.price || 0 });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
};
