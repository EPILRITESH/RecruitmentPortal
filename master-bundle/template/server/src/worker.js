// Cloudflare Workers entry.
//   env.DB    → D1 database          env.FILES → R2 bucket (optional; without it uploads go to D1)
//   React app → client/dist packed into static-bundle.js by `npm run build:worker`
//   Secrets   → JWT_SECRET (wrangler secret put JWT_SECRET)
import { env } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import { useD1 } from './db.js';
import { useR2, useD1Files } from './storage.js';
import { createApp, errorHandler } from './app.js';
import STATIC from './static-bundle.js';

if (env.JWT_SECRET) globalThis.process.env.JWT_SECRET = env.JWT_SECRET;
useD1(env.DB);
if (env.FILES) useR2(env.FILES); else useD1Files(env.DB);

const app = createApp();
// single-page app: exact file, else index.html
app.get(/^\/(?!api\/).*/, (req, res) => {
  const f = STATIC[req.path] || STATIC['/index.html'];
  res.setHeader('Content-Type', f.type);
  res.setHeader('Cache-Control', req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  res.send(f.b64 ? Buffer.from(f.body, 'base64') : f.body);
});
errorHandler(app);
app.listen(3000);

export default httpServerHandler({ port: 3000 });
