// Films the parts of the demo at the same time and joins them. Run: node entry/video/make.mjs out.mp4 [parts to film again, such as 1,3]
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const out = resolve(process.argv[2] || 'demo.mp4'), rec = fileURLToPath(new URL('record.mjs', import.meta.url)), again = process.argv[3]?.split(',').map(Number);
// Each part starts from a state of its own, so all can be filmed at once. ORDER is the order in the film.
const PARTS = ['open,park,stake', 'ink,pass,four,ten,home,end', 'milo,proof', 'tests,post,money'], ORDER = 'open,park,stake,ink,pass,milo,proof,post,tests,four,money,ten,home,end'.split(','), MELT = .3;
const partOf = (n) => PARTS.findIndex((x) => x.split(',').includes(n)), runs = []; // scenes that follow each other in one part stay one piece of film
for (const n of ORDER) { const last = runs[runs.length - 1], names = PARTS[partOf(n)].split(','); if (last && last.part === partOf(n) && names[names.indexOf(last.to) + 1] === n) last.to = n; else runs.push({ part: partOf(n), from: n, to: n }); }
const joins = runs.map((r) => r.from).join(','), stops = runs.map((r) => r.to).join(',');
const parts = await Promise.all(PARTS.map((x, i) => { const file = `${out}.${i}.mp4`, read = () => ({ file, ...JSON.parse(readFileSync(`${file}.cues.json`)) }); return again && !again.includes(i) && existsSync(`${file}.cues.json`) ? read() : new Promise((ok, no) => spawn('node', [rec, file, x, joins, stops], { stdio: 'inherit' }).on('exit', (c) => (c ? no(new Error(`${x} failed`)) : ok(read())))); }));
const cut = runs.map((r) => ({ p: parts[r.part], part: r.part, from: parts[r.part].starts[r.from], to: r.to === 'end' ? parts[r.part].end : parts[r.part].ends[r.to] }));
const uses = PARTS.map((_, i) => cut.filter((c) => c.part === i).length), seen = PARTS.map(() => 0);
// Every join melts for MELT seconds: half of it before the cut, half after, so no line moves.
const h = MELT / 2, last = cut.length - 1, len = cut.map((c, i) => c.to - c.from + (i ? h : 0) + (i < last ? h : 0)); let sum = 0;
const melt = cut.slice(1).map((_, i) => { sum += len[i] - (i ? MELT : 0); return `[${i ? `m${i}` : 's0'}][s${i + 1}]xfade=transition=fade:duration=${MELT}:offset=${(sum - MELT).toFixed(3)}[m${i + 1}]`; });
const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...parts.flatMap((x) => ['-i', x.file]), '-filter_complex', [...uses.map((n, i) => (n ? `[${i}:v]split=${n}${Array.from({ length: n }, (_, k) => `[p${i}_${k}]`).join('')}` : '')).filter(Boolean), ...cut.map((c, i) => `[p${c.part}_${seen[c.part]++}]trim=${c.from - (i ? h : 0)}:${c.to + (i < last ? h : 0)},setpts=PTS-STARTPTS,fps=30,settb=AVTB[s${i}]`), ...melt].join(';'), '-map', `[m${last}]`, '-c:v', 'libx264', '-crf', '17', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
if (r.status) process.exit(1);
let at = 0; const cues = [], sounds = [], cuts = [];
for (const { p, from, to } of cut) { cuts.push(at); for (const x of p.cues) if (x.start >= from && x.start < to) cues.push({ ...x, start: x.start - from + at, end: Math.min(x.end ?? to, to) - from + at }); for (const x of p.sounds) if (x.t >= from && x.t < to) sounds.push({ ...x, t: x.t - from + at, end: x.end && x.end - from + at }); at += to - from; }
const t = (s) => new Date(s * 1000).toISOString().slice(11, 23).replace('.', ','); writeFileSync(out.replace(/\.mp4$/, '.srt'), cues.map((x, i) => `${i + 1}\n${t(x.start)} --> ${t(x.end - .05)}\n${x.voice}\n`).join('\n')); writeFileSync(out.replace(/\.mp4$/, '.json'), JSON.stringify({ end: at, cuts, cues, sounds }, null, 1));
console.log(`${out}: ${at.toFixed(1)} s, ${cues.length} lines, ${cues.reduce((a, c) => a + c.voice.split(/\s+/).length, 0)} words`); if (at > 177) { console.log('Too long: the limit is 3:00'); process.exit(1); }
