#!/usr/bin/env node
/**
 * scan-linguaglossa-morti.mjs
 * Gemini-vision scan of downloaded Linguaglossa Morti index pages (1930-1943).
 * One call per year image; writes a single txt report next to the images.
 * Usage: node scripts/scan-linguaglossa-morti.mjs [dir] [--force]
 */
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2] && !process.argv[2].startsWith('--')
  ? process.argv[2]
  : path.join(process.env.HOME, 'Downloads/FAMILY TREE/_unsorted/linguaglossa-morti-1930-1943');
const force = process.argv.includes('--force');
const reportPath = path.join(dir, 'gemini-scan-report.txt');

const keyFile = path.join(process.cwd(), '.local', 'gemini_api_key.txt');
const keys = fs.readFileSync(keyFile, 'utf-8').split('\n')
  .map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && l.startsWith('AIza'));
if (!keys.length) { console.error('No Gemini keys in .local/gemini_api_key.txt'); process.exit(1); }

const images = fs.readdirSync(dir)
  .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
  .sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
if (!images.length) { console.error('No images found in ' + dir); process.exit(1); }

const PROMPT = `This is a page from an Italian civil death register index (Indice) for Linguaglossa, Sicily, 1930-1943. It lists surname headings with given names and act numbers.

Tasks:
1. List every entry under the surname EMMI (any given name, any spelling variant EMMI/EMMI). Format: '- EMMI <given names> — atto <number>'. If none: '- EMMI: none'.
2. List any other entries that could be siblings/relatives of Egidio Emmi (father Antonino, farmer, b.1870 Linguaglossa): especially given names ROSARIA, VENERA, ANTONINO, GIUSEPPE, FRANCESCO, CONCETTA, or any Emmi. Format: '- OTHER: <surname> <given> — atto <n> (note why)'.
3. One line: '- YEAR: <year printed on the page, or unknown>'.
Mark unreadable items [?]. Do not invent act numbers.`;

async function callGemini(b64, mime) {
  let lastErr = '';
  for (const key of keys) {
    try {
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ inline_data: { mime_type: mime, data: b64 } }, { text: PROMPT }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 2000, thinkingConfig: { thinkingBudget: 0 } },
        }),
      });
      if (!resp.ok) { lastErr = `HTTP ${resp.status}`; if (resp.status === 429) { await new Promise(r => setTimeout(r, 15000)); } continue; }
      const data = await resp.json();
      const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text || '').join('');
      if (text.trim()) return text;
      lastErr = 'empty response';
    } catch (e) { lastErr = e instanceof Error ? e.message : String(e); }
  }
  throw new Error(lastErr || 'all keys failed');
}

const ext = (f) => f.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
const results = [];
for (const img of images) {
  const year = parseInt(img, 10) || '?';
  process.stdout.write(`scanning ${img} ... `);
  try {
    const b64 = fs.readFileSync(path.join(dir, img)).toString('base64');
    const text = await callGemini(b64, ext(img));
    results.push({ img, year, text: text.trim() });
    console.log('ok');
  } catch (e) {
    results.push({ img, year, text: `(FAILED: ${e.message})` });
    console.log('FAILED: ' + e.message);
  }
}

const lines = [
  '# Gemini scan — Linguaglossa Morti indices 1930-1943',
  `# Generated: ${new Date().toISOString()}`,
  `# Source folder: ${dir}`,
  '# Model: gemini-2.5-flash (vision), temp 0.1',
  '# Each block = one year image. Verify every [?] against the scan; AI readings of old indices are fallible.',
  '',
];
for (const r of results) {
  lines.push(`## ${r.img} (year ${r.year})`, r.text, '');
}
fs.writeFileSync(reportPath, lines.join('\n'), 'utf8');
console.log(`\nreport written: ${reportPath}`);