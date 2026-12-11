// Relais Vercel vers le bot (tunnel Tailscale).
// Dans l'activité Discord, le navigateur ne peut joindre que les adresses
// déclarées dans le portail Discord (URL Mappings). L'appel direct au bot
// échoue donc avec « Failed to fetch ». Cet endpoint, servi par le même
// domaine que le jeu, relaie la requête au bot et renvoie sa réponse.
module.exports = async function handler(req, res) {
  const BOT_BASE = 'https://aml-s9xx-box.taildd440a.ts.net/multi';
  try {
    const url = new URL(req.url, 'https://deblock-casino.vercel.app');
    const suffix = url.pathname.replace(/^\/api\/casino\/?/, '');
    const target = BOT_BASE + '/casino/' + suffix + url.search;
    const method = (req.method || 'GET').toUpperCase();
    const init = {
      method: method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (method !== 'GET' && method !== 'HEAD') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString('utf8');
      if (raw) init.body = raw;
    }
    const upstream = await fetch(target, init);
    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.send(text);
  } catch (err) {
    res.status(502);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.send(JSON.stringify({ error: 'Relais vers le bot impossible : ' + (err && err.message ? err.message : err) }));
  }
};
