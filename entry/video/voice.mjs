// The narrator's lines are kept by their own words, so changing one line never shifts the others.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
export const wavFor = (text) => fileURLToPath(new URL(`voice/${createHash('sha1').update(text).digest('hex').slice(0, 10)}.wav`, import.meta.url));
export const seconds = (file) => (existsSync(file) ? Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).stdout) : 0);
