// Vercel function: stores data in a Supabase table, locked by APP_PASSCODE
const BASE = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const KEY = (process.env.SUPABASE_SECRET_KEY || '').trim();

async function db(query, options = {}) {
  const headers = { apikey: KEY, 'Content-Type': 'application/json', ...options.headers };
  if (KEY.startsWith('eyJ')) headers.Authorization = 'Bearer ' + KEY; // legacy service_role key
  const r = await fetch(BASE + '/rest/v1/tracker' + query, { ...options, headers });
  const text = await r.text();
  if (!r.ok) throw new Error('Database: ' + text.slice(0, 200));
  return text ? JSON.parse(text) : null;
}
const save = (kind, id, data) => db('', {
  method: 'POST',
  headers: { Prefer: 'resolution=merge-duplicates' },
  body: JSON.stringify({ kind, id, data })
});

module.exports = async (req, res) => {
  const pass = (process.env.APP_PASSCODE || '').trim();
  if (!BASE || !KEY) return res.status(500).json({ error: 'SUPABASE_URL or SUPABASE_SECRET_KEY is missing in Vercel' });
  if (!pass) return res.status(500).json({ error: 'APP_PASSCODE is missing in Vercel' });
  if (req.method !== 'POST') return res.status(405).end();
  if (req.headers['x-key'] !== encodeURIComponent(pass)) return res.status(401).json({ error: 'passcode' });

  try {
    for (const op of req.body.ops || []) {
      if (op.add) await save('entry', op.add.id, op.add);
      if (op.del) await db('?kind=eq.entry&id=eq.' + encodeURIComponent(op.del), { method: 'DELETE' });
      if (op.cfg) await save('cfg', 'cfg', op.cfg);
    }
    const rows = [];
    for (let from = 0; ; from += 1000) { // Supabase returns at most 1000 rows at a time
      const page = await db('?select=kind,data&order=kind,id&limit=1000&offset=' + from);
      rows.push(...page);
      if (page.length < 1000) break;
    }
    res.json({
      entries: rows.filter(r => r.kind === 'entry').map(r => r.data),
      cfg: rows.find(r => r.kind === 'cfg')?.data || null
    });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
};
