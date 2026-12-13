# EPIL portal template

The runnable starter of the EPIL Master Project Bundle. Read `../README.md` and `../docs/` first.

```bash
npm install && npm run install:all
npm run demo && npm run dev:server     # API  http://localhost:4000
npm run dev:client                     # app  http://localhost:5173  (admin / admin@123)
```

* Change the portal → `server/project.config.js` (see `../docs/03-fms-engine-and-config.md`)
* Another example → `examples/order-to-dispatch.config.js`
* New project → `npm run new-project -- <folder> "<Portal name>" [--example order-to-dispatch]`
* Deploy → set `database_id` in `wrangler.jsonc`, `wrangler secret put JWT_SECRET`, then `npm run deploy`
* Backup → `backup/google-apps-script.gs` + Settings → Backup in the portal
