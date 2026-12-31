import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { QhlStore } from './qhl_store.mjs';
export function qhlServer({ cutoff = 3, presenterToken = randomBytes(24).toString('hex') } = {}) {
  const store = new QhlStore(cutoff);
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const send = (code, data) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    try {
      // Loopback-only host and same-origin mutations; no CORS, no external resources.
      if (!/^127\.0\.0\.1:\d+$|^localhost:\d+$/.test(req.headers.host || '')) return send(403, { error: 'Local host only' });
      const url = new URL(req.url, `http://${req.headers.host}`);
      const files = { '/qhl_demo': ['qhl_player.html', 'text/html'], '/qhl_presenter': ['qhl_presenter.html', 'text/html'], '/qhl_client.js': ['qhl_client.js', 'text/javascript'], '/qhl_style.css': ['qhl_style.css', 'text/css'] };
      if (req.method === 'GET' && files[url.pathname]) {
        const [file, type] = files[url.pathname]; res.writeHead(200, { 'Content-Type': type }); return res.end(await readFile(new URL(file, import.meta.url)));
      }
      if (!url.pathname.startsWith('/qhl_api/')) return send(404, { error: 'Not found' });
      const credential = (req.headers.authorization || '').replace(/^Bearer /, '');
      if (req.method === 'GET' && url.pathname === '/qhl_api/state') return send(200, store.state(credential));
      if (req.method === 'GET' && url.pathname === '/qhl_api/presenter') { if (credential !== presenterToken) return send(403, { error: 'Presenter credential required' }); return send(200, store.presenter()); }
      if (req.method !== 'POST') return send(404, { error: 'Unknown operation' });
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return send(403, { error: 'Same origin required' });
      let body = ''; for await (const chunk of req) { body += chunk; if (body.length > 8192) { send(413, { error: 'Body too large' }); req.destroy(); return; } }
      const data = JSON.parse(body || '{}'); const action = url.pathname.slice('/qhl_api/'.length);
      if (action === 'join') return send(200, store.join(data));
      if (['slide', 'rule'].includes(action)) { if (credential !== presenterToken) return send(403, { error: 'Presenter credential required' }); return send(200, store[action](data)); }
      if (['save', 'suggest', 'review'].includes(action)) return send(200, store[action](credential, data));
      send(404, { error: 'Unknown operation' });
    } catch (e) { send(e.status || 400, { error: e.message }); }
  });
  return { server, store, presenterToken };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.QHL_PORT || 4317);
  const { server, presenterToken } = qhlServer({ cutoff: Number(process.env.QHL_CUTOFF ?? 3) });
  server.listen(port, '127.0.0.1', () => {
    console.log(`Player: http://127.0.0.1:${port}/qhl_demo`);
    console.log(`Presenter (private): http://127.0.0.1:${port}/qhl_presenter#${presenterToken}`);
    console.log('In-memory local demo. Restart clears all entries. No Supabase connections.');
  });
}
