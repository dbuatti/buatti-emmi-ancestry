#!/usr/bin/env node
/**
 * scan-indices.mjs — read a folder of Italian civil-register INDEX pages and
 * report every occurrence of a target surname, per year.
 *
 * Uses the best measured config for index pages (gemini-2.5-flash, thinking off,
 * grayscale+threshold input). It is a LEAD-FINDER: every hit must be confirmed
 * against the scan by a human. Known to invent entries.
 *
 * Usage:
 *   node scripts/scan-indices.mjs <folder> <SURNAME> [out.txt]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const folder = process.argv[2];
const surname = (process.argv[3] || '').toUpperCase();
const outFile = process.argv[4] || path.join(folder, 'index-scan.txt');
if (!folder || !surname) { console.error('usage: scan-indices.mjs <folder> <SURNAME> [out.txt]'); process.exit(1); }

const CACHE = path.join(fs.realpathSync(os.tmpdir()), 'htr-cache');
fs.mkdirSync(CACHE, { recursive: true });

const keys = fs.readFileSync(path.join(process.cwd(), '.local', 'gemini_api_key.txt'), 'utf8')
  .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && l.startsWith('AIza'));
let keyIdx = 0;

const PROMPT = (surname) => `This is a page from the Indice (annual index) of an Italian civil death register, Linguaglossa, Sicily, 1930s-40s. It lists surnames with given names and act numbers, alphabetically.

Tasks:
1. Report the PAGE YEAR if printed (else "year unknown").
2. List EVERY entry under the surname ${surname}, any given name, any spelling variant. Format: '- ${surname} <given names> — atto <number>'.
3. If there are NO ${surname} entries, write exactly '- ${surname}: none'.
4. Also list any entry whose given name is EGIDIO or CONCETTA (any surname), as '- OTHER: <surname> <given> — atto <n>'.

Rules: only report what is printed on this page; never invent an act number; mark unreadable items [?]. Do not list unrelated surnames.`;

async function preprocess(file) {
  const key = 'idx-' + path.basename(file).replace(/[^\w.-]/g, '_');
  const cachePath = path.join(CACHE, key + '.png');
  if (fs.existsSync(cachePath)) return cachePath;
  const { execFileSync } = await import('node:child_process');
  const py = `
import sys
from PIL import Image, ImageOps
im = Image.open(sys.argv[1]).convert('L')
im = ImageOps.autocontrast(im)
im = im.point(lambda x: 255 if x > 150 else 0)
im.save(sys.argv[2])
`;
  try {
    execFileSync('python3', ['-c', py, file, cachePath], { timeout: 120000 });
    return cachePath;
  } catch {
    return file;
  }
}

async function call(b64) {
  let lastErr = '';
  for (let i = 0; i < keys.length * 3; i++) {
    const key = keys[keyIdx % keys.length];
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ inline_data: { mime_type: 'image/png', data: b64 } }, { text: PROMPT(surname) }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 1500, thinkingConfig: { thinkingBudget: 0 } },
        }),
      });
      if (r.status === 429) { keyIdx++; await new Promise((z) => setTimeout(z, 10000)); lastErr = '429'; continue; }
      if (!r.ok) { lastErr = `HTTP ${r.status}`; keyIdx++; continue; }
      const d = await r.json();
      const txt = (d.candidates?.[0]?.content?.parts ?? []).map((p) => p.text || '').join('');
      if (txt.trim()) return txt;
      lastErr = 'empty';
    } catch (e) { lastErr = e.message; }
  }
  throw new Error(lastErr);
}

const files = fs.readdirSync(folder)
  .filter((f) => /\.(jpe?g|png)$/i.test(f))
  .filter((f) => !f.startsWith('.'))
  .sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));

console.log(`scanning ${files.length} index images for ${surname}\n`);
const out = [`# Index scan — ${surname}`, `# folder: ${folder}`, `# images: ${files.length}`, `# generated: ${new Date().toISOString()}`,
  '# LEAD-FINDER ONLY — confirm every hit against the scan before use.', ''];

let hits = 0;
for (const f of files) {
  const year = (f.match(/^(\d{4})/) || [])[1] || '?';
  process.stdout.write(`${f} ... `);
  try {
    const p = await preprocess(path.join(folder, f));
    const b64 = fs.readFileSync(p).toString('base64');
    const text = await call(b64);
    out.push(`## ${f} (year ${year})`, text.trim(), '');
    const found = text.toLowerCase().includes(surname.toLowerCase()) && !/:\s*none/i.test(text);
    if (found) hits++;
    console.log(found ? 'HIT' : 'no');
  } catch (e) {
    out.push(`## ${f} (year ${year})`, `(FAILED: ${e.message})`, '');
    console.log('FAILED ' + e.message);
  }
}
out.push(`## Summary`, `pages scanned: ${files.length}`, `pages reporting ${surname}: ${hits}`, '');
fs.writeFileSync(outFile, out.join('\n'), 'utf8');
console.log(`\nreport: ${outFile}`);