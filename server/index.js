import express from 'express';
import compression from 'compression';
import fs from 'node:fs';
import path from 'node:path';
import { PORT, CLIENT_DIST } from './config.js';
import { llmStatus } from './ai/llm.js';
import { startNewsScheduler } from './news/news.js';
import { openDb } from './db.js';
import { seedIfEmpty } from './seed.js';
import { loadStore, store } from './engine/store.js';
import { api } from './routes/api.js';

const t0 = Date.now();
await openDb();
seedIfEmpty();
loadStore();
console.log(`[engine] ${store.n.toLocaleString()} analytic records loaded from ${store.activeDatasets.length} active dataset(s) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

const app = express();
app.disable('x-powered-by');
app.use(compression({ filter: (req, res) => !req.path.startsWith('/api/ai/chat') && compression.filter(req, res) }));
app.use(express.json({ limit: '25mb' }));
app.use('/api', api);
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST, { maxAge: '7d', index: false }));
  app.get(/^\/(?!api\/)(?!.*\.[a-z0-9]+$).*/i, (req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
} else {
  app.get('/', (req, res) => res.type('text').send('Frontend not built yet. Run: npm run build   (or use npm run dev and open http://localhost:5173)'));
}
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  CITILINK CARGO INTELLIGENCE running at  http://localhost:${PORT}`);
  const st = llmStatus();
  console.log(`  AI assistant: ${st.chain.join(' -> ') || 'rule-based only'}  (model: ${st.model})\n`);
  startNewsScheduler();
});

