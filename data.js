// Vercel function: stores data in Upstash Redis, locked by APP_PASSCODE
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

module.exports = async (req, res) => {
  const pass = process.env.APP_PASSCODE;
  if (!URL_ || !TOKEN || !pass) return res.status(500).json({ error: 'setup' });
  if (req.method !== 'POST') return res.status(405).end();
  if (req.headers['x-key'] !== encodeURIComponent(pass)) return res.status(401).json({ error: 'passcode' });

  const cmds = [];
  for (const op of req.body.ops || []) {
    if (op.add) cmds.push(['HSET', 'entries', op.add.id, JSON.stringify(op.add)]);
    if (op.del) cmds.push(['HDEL', 'entries', op.del]);
    if (op.cfg) cmds.push(['SET', 'cfg', JSON.stringify(op.cfg)]);
  }
  cmds.push(['HGETALL', 'entries'], ['GET', 'cfg']);

  const r = await fetch(URL_ + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN },
    body: JSON.stringify(cmds)
  });
  const out = await r.json();
  if (!r.ok || out.some(x => x.error)) return res.status(502).json({ error: 'database' });
  const [hash, cfg] = out.slice(-2).map(x => x.result);
  const entries = (hash || []).filter((_, i) => i % 2).map(v => JSON.parse(v));
  res.json({ entries, cfg: cfg ? JSON.parse(cfg) : null });
};
