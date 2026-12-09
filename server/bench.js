// The latest benchmark of AI models for the Teaching Assistant (decision of
// 9 December 2026), written by bench/run.mjs into DATA_DIR/bench.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

export function latestBench() {
  const dir = path.join(config.dataDir, 'bench');
  if (!fs.existsSync(dir)) return null;
  const f = fs.readdirSync(dir).filter(x => x.endsWith('.json')).sort().pop();
  if (!f) return null;
  try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; }
}
