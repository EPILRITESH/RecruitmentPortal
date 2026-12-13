// Node.js entry for local development (Cloudflare uses worker.js). Same code, SQLite file instead of D1.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { useNodeSqlite } from './db.js';
import { migrateNode } from './migrate-node.js';
import { useLocalDir } from './storage.js';
import { createApp, errorHandler } from './app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH || path.join(here, '..', 'data', 'local.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
await useNodeSqlite(DB_PATH);
await migrateNode();
await useLocalDir(process.env.UPLOAD_DIR || path.join(here, '..', 'uploads'));

const app = createApp();
const dist = path.join(here, '..', '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}
errorHandler(app);
const PORT = Number(process.env.PORT || 4000);
app.listen(PORT, () => console.log(`Portal running on http://localhost:${PORT}`));
