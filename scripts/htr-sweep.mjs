#!/usr/bin/env node
/**
 * htr-sweep.mjs — exhaustive, staged sweep of every transcription lever.
 *
 * Levers: model · thinking budget · prompt style · image preprocessing.
 * Stages (each picks the winner of the previous, so the grid stays affordable):
 *   A  model x thinking                (which engine / how much deliberation)
 *   B  prompt style                    (how we ask)
 *   C  image preprocessing             (what the model actually sees)
 *   D  confirmation + self-consistency (does the winner repeat itself?)
 *
 * Usage:
 *   node scripts/htr-sweep.mjs --stage A
 *   node scripts/htr-sweep.mjs --all
 *   node scripts/htr-sweep.mjs --stage C --samples 3
 *   node scripts/htr-sweep.mjs --plan          # print matrix + call count only
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const DIR = path.resolve(process.cwd(), 'experiments/htr');
const CACHE = path.join(fs.realpathSync(os.tmpdir()), 'htr-cache');
fs.mkdirSync(CACHE, { recursive: true });

const A = process.argv.slice(2);
const opt = (name, dflt) => { const i = A.indexOf(name); return i >= 0 ? (A[i + 1] ?? true) : dflt; };
const stage = opt('--stage', 'A');
const samples = parseInt(opt('--samples', '2'), 10);
const planOnly = A.includes('--plan');

// ---------------------------------------------------------------------------
// Cases: Claude's readings as ground truth. `critical` = the fields that decide
// identity (age, year, parents, spouse) — cosmetic fields shouldn't flatter a config.
// ---------------------------------------------------------------------------
const CASES = {
  '1930': {
    label: 'Linguaglossa Morti 1930, atto 84 (our Egidio)',
    images: ['EMMI EGIDIO no 84 1930.jpg'],
    critical: ['atto', 'anno', 'eta', 'padre', 'madre', 'coniuge'],
    truth: {
      atto: ['84'],
      anno: ['trenta'],
      giorno: ['ventitre'],
      ora: ['ventidue'],
      eta: ['sessanta'],
      professione: ['bracciante'],
      padre: ['antonino'],
      madre: ['nasti', 'raiti'],
      coniuge: ['sgroi', 'concetta'],
      luogo: ['sciotto'],
    },
    reference: `Numero 84 Emmi Egidio. L'anno millenovecento trenta, addi ventitre di ottobre, a ore undici e minuti dieci, nella Casa Comunale. Avanti a me Emmi dottor Antonino, Segretario, delegato dal Commissario Prefettizio, Ufficiale dello Stato Civile del Comune di Linguaglossa, sono comparsi Gangemi Giovanni, di anni trentotto, falegname, e Pagano Giovanni, di anni cinquantadue, guardia, quali mi han dichiarato che a ore ventidue e minuti di ieri, nella casa posta in Via Sciotto, e morto Emmi Egidio, di anni sessanta, bracciante, residente in Linguaglossa, nato in Linguaglossa, da fu Antonino, bracciante, e da fu Nasti Rosaria, casalinga, marito di Sgroi Concetta. Testimoni Ragonese Egidio, di anni sessantuno, becchino, e Catalano Antonino, di anni quarantasei, becchino.`,
  },
  '1934': {
    label: 'Linguaglossa Morti 1934, atto 4 (young Egidio, S. Cristina d\'Aspromonte)',
    images: ['104212592_00081.jpg', '104212592_00082.jpg'],
    critical: ['atto', 'anno', 'eta', 'padre', 'madre'],
    truth: {
      atto: ['4'],
      anno: ['trentaquattro'],
      comune_origine: ['cristina'],
      morte_data: ['ventuno'],
      eta: ['diciotto'],
      professione: ['bracciante'],
      padre: ['antonino'],
      madre: ['lorenzo'],
      luogo: ['sanatorio', 'vittorio'],
    },
    reference: `Numero 4 Emmi Egidio. L'anno millenovecento trentaquattro, il giorno tredici del mese di novembre, alle ore nove, nella Casa Comunale. Io La Rosa Michele, delegato dal Podesta, Ufficiale dello Stato Civile del Comune di Linguaglossa, avendo ricevuto dall'Ufficiale dello Stato Civile del Comune di Santa Cristina d'Aspromonte copia autentica di atto di morte di Emmi Egidio. Municipio di Santa Cristina d'Aspromonte, Ufficio dello Stato Civile, Estratto dai registri dei morti, Anno 1934, Parte 2, Serie B, Numero 10, Emmi Egidio. L'anno millenovecento trentaquattro, addi ventidue di ottobre, a ore quindici e minuti quarantacinque, nella Casa Comunale, avendo ricevuto dal Sanatorio Vittorio Emanuele Terzo un avviso in data ventuno ottobre, do atto che a ore ventuno del giorno ventuno ottobre e morto Emmi Egidio, figlio di fu Antonino e di Rosa Di Lorenzo, nato a Linguaglossa, residente in detto luogo, di anni diciotto, celibe, di professione bracciante.`,
  },
};

// ---------------------------------------------------------------------------
// Levers
// ---------------------------------------------------------------------------
const MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
const THINKING = [
  { label: 'off', budget: 0 },
  { label: 'dyn', budget: -1 },
  { label: '1k', budget: 1024 },
  { label: '8k', budget: 8192 },
  { label: '24k', budget: 24576 },
];

const PROMPTS = {
  naive: `Transcribe this Italian civil registry act line by line. Format: \`- <label>: <exact reading>\`. Mark unreadable words [?]; keep Italian as written; do not translate.`,
  structured: `You are reading a page from an Italian civil death register (Linguaglossa, Sicily, 1930s).
STEP 1 — Describe the page layout in 2 lines (how many acts, where the margins are).
STEP 2 — List EVERY act as \`- Atto <n>: <deceased name>\`. Never guess a number you cannot see.
STEP 3 — For EACH act transcribe line by line with labels Atto n., Anno, Data, Ora, Ufficiale, Denunzianti, Deceduto (name, eta, professione, residenza, nato), Padre, Madre, Coniuge, Testimoni, Annotazioni.
Rules: transcribe only what is ON THIS PAGE; never import a name or date from another act; mark [?]; keep Italian verbatim and number words as written; write \`- <label>: (assente)\` if absent.`,
  targeted: `Read this Italian civil death register page. Answer ONLY these questions. For each, quote the exact words you based it on. If unreadable, answer "NON LEGGIBILE" — never guess a number.

1. atto: the act number in the margin.
2. anno: the year in the opening line ("L'anno millenovecento..."). The LAST word is a number word (trenta=30, otto=38).
3. giorno: the day ("addi ...").
4. eta: the deceased's age ("di anni ..."), read letter by letter (sessanta=60, quaranta=40, diciotto=18).
5. professione: the occupation word.
6. padre: the father's given name (after "da fu" / "figlio di").
7. madre: the mother's given name and surname (after "e da fu" / "e di").
8. coniuge: the spouse's name (after "marito di" / "moglie di").
9. luogo: the street or place of death.

Output one line per question: \`- atto: <n> (evidence: "...")\` and so on.`,
  english: `This is an Italian civil death register page. Think in English, quote in Italian.
First, work out from the printed form which fields exist on this page.
Then read each handwritten value and report it as a table row: field | value in Italian | your confidence (high/medium/low).
Pay special attention to NUMBERS written as words (anni, millenovecento, addi) — these are the fields that are most often misread, so read them twice and say so if the two readings disagree.
Never fill a field from general knowledge; if the ink is unclear write "unclear".`,
  json: `Transcribe this Italian civil death register page to JSON only, no prose.
Schema: {"acts":[{"atto":"<n or null>","deceased":"<name>","anno":"<word>","giorno":"<word>","morte_ora":"<word>","eta":"<word>","professione":"<word>","padre":"<name>","madre":"<name>","coniuge":"<name>","luogo":"<word>","uncertain":["<fields you could not read>"]}]}
Rules: Italian verbatim, number words as written, null when absent, list in "uncertain" anything you had to guess. Never invent a value.`,
  fewshot: `Example of the expected style (a different act, do not copy its values):
- Atto n.: 12
- Anno: millenovecento ventinove
- Data: addi cinque di marzo
- Deceduto: Rossi Mario, di anni quaranta, contadino
- Padre: da fu Giuseppe
- Madre: e da fu Nasti Rosa
- Coniuge: marito di Bianchi Anna
- Luogo: Via Roma

Now transcribe THIS page in exactly that format, one line per field. Mark [?] where unreadable. Never carry a value over from the example.`,
};

const IMAGE_MODES = {
  full: { label: 'full page (as downloaded)' },
  tiles2: { label: '2x2 native-resolution tiles' },
  tiles3: { label: '3x3 native-resolution tiles' },
  tiles4: { label: '4x4 native-resolution tiles' },
  up2: { label: 'full page upscaled 2x + autocontrast' },
  graybin: { label: 'grayscale, autocontrast, threshold' },
};

// ---------------------------------------------------------------------------
// Image prep (cached; deterministic so runs are comparable)
// ---------------------------------------------------------------------------
async function prep(mode, dir, files) {
  const key = `${mode}-${files.join('+')}`;
  const cached = path.join(CACHE, key.replace(/[^\w.-]/g, '_'));
  if (fs.existsSync(cached + '.json')) return JSON.parse(fs.readFileSync(cached + '.json', 'utf8'));

  const { execFileSync } = await import('node:child_process');
  const out = [];
  const py = `
import sys, json, os
from PIL import Image, ImageOps
mode, files, outdir = sys.argv[1], sys.argv[2:-1], sys.argv[-1]
outs = []
for f in files:
    im = Image.open(f).convert('RGB')
    base = os.path.splitext(os.path.basename(f))[0]
    if mode == 'full':
        outs.append([im, f]); continue
    if mode == 'up2':
        im = im.resize((im.width*2, im.height*2), Image.LANCZOS)
        im = ImageOps.autocontrast(im)
        p = os.path.join(outdir, base + '_up2.png'); im.save(p); outs.append([im, p]); continue
    if mode == 'graybin':
        g = ImageOps.autocontrast(im.convert('L'))
        g = g.point(lambda x: 255 if x > 150 else 0)
        p = os.path.join(outdir, base + '_bin.png'); g.save(p); outs.append([g, p]); continue
    n = int(mode.replace('tiles', ''))
    w, h = im.size
    for r in range(n):
        for c in range(n):
            box = (c*w//n, r*h//n, (c+1)*w//n, (r+1)*h//n)
            t = im.crop(box)
            p = os.path.join(outdir, f'{base}_t{r}x{c}.png'); t.save(p); outs.append([t, p])
print(json.dumps([[str(len(o[0].size)), o[1]] for o in outs]))
`;
  const tmpdir = fs.mkdtempSync(path.join(CACHE, 'prep-'));
  let raw;
  try {
    raw = execFileSync('python3', ['-c', py, mode, ...files.map((f) => path.join(dir, f)), tmpdir], { encoding: 'utf8', timeout: 180000 });
  } catch (e) {
    raw = JSON.stringify(files.map((f) => [null, path.join(dir, f)]));
  }
  const parsed = JSON.parse(raw.trim().split('\n').pop()).map(([, p]) => p).filter((p) => fs.existsSync(p));
  const result = { mode, files: parsed };
  fs.writeFileSync(cached + '.json', JSON.stringify(result));
  return result;
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

function bigrams(s) { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; }

function score(caseKey, text) {
  const c = CASES[caseKey];
  const t = norm(text);
  const fields = [];
  let hits = 0, critHits = 0;
  for (const [f, accepted] of Object.entries(c.truth)) {
    const hit = accepted.some((a) => t.includes(norm(a)));
    if (hit) { hits++; if (c.critical.includes(f)) critHits++; }
    fields.push({ field: f, hit });
  }
  const A = bigrams(norm(c.reference)), B = bigrams(t);
  let inter = 0, total = 0;
  for (const [g, n] of A) { total += n; inter += Math.min(n, B.get(g) || 0); }
  for (const [, n] of B) total += n;
  const fieldsTotal = Object.keys(c.truth).length;
  return {
    fieldScore: hits / fieldsTotal,
    criticalScore: critHits / c.critical.length,
    dice: total ? (2 * inter) / total : 0,
    chars: text.length,
    missed: fields.filter((f) => !f.hit).map((f) => f.field),
  };
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
const keys = fs.readFileSync(path.join(process.cwd(), '.local', 'gemini_api_key.txt'), 'utf8')
  .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && l.startsWith('AIza'));
let keyIdx = 0;

async function call({ model, parts, budget }) {
  let lastErr = '';
  for (let i = 0; i < keys.length * 3; i++) {
    const key = keys[keyIdx % keys.length];
    try {
      const body = {
        contents: [{ parts }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 4000, thinkingConfig: { thinkingBudget: budget } },
      };
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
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

const DIR_IMG = path.join(process.env.HOME, 'Downloads/FAMILY TREE/_unsorted/linguaglossa-morti-1930-1943');

// Stages -------------------------------------------------------------------
function configsFor(stageName) {
  const out = [];
  if (stageName === 'A') {
    for (const model of MODELS) for (const t of THINKING)
      out.push({ model, thinking: t, promptKey: 'structured', imageMode: 'full' });
  } else if (stageName === 'B') {
    for (const promptKey of Object.keys(PROMPTS))
      out.push({ model: opt('--model', 'gemini-2.5-flash'), thinking: { label: 'off', budget: 0 }, promptKey, imageMode: 'full' });
  } else if (stageName === 'C') {
    for (const imageMode of Object.keys(IMAGE_MODES))
      out.push({ model: opt('--model', 'gemini-2.5-flash'), thinking: { label: 'off', budget: 0 }, promptKey: opt('--prompt', 'structured'), imageMode });
  } else {
    out.push({ model: opt('--model', 'gemini-2.5-flash'), thinking: { label: 'off', budget: 0 }, promptKey: opt('--prompt', 'structured'), imageMode: opt('--image-mode', 'full') });
  }
  return out;
}

const configs = configsFor(stage);
const casesToRun = stage === 'A' ? ['1930'] : stage === 'D' ? Object.keys(CASES) : ['1930', '1934'];
const totalCalls = configs.length * casesToRun.length * samples;
console.log(`stage ${stage}: ${configs.length} configs x ${casesToRun.length} cases x ${samples} samples = ${totalCalls} calls`);
if (planOnly) {
  for (const c of configs) console.log('  ' + JSON.stringify({ m: c.model, t: c.thinking.label, p: c.promptKey, i: c.imageMode }));
  process.exit(0);
}

const results = [];
let n = 0;
for (const cfg of configs) {
  for (const caseKey of casesToRun) {
    for (let s = 0; s < samples; s++) {
      n++;
      const tag = `${cfg.model}|think=${cfg.thinking.label}|${cfg.promptKey}|${cfg.imageMode}|${caseKey}|#${s + 1}`;
      process.stdout.write(`[${String(n).padStart(String(totalCalls).length)}/${totalCalls}] ${tag} ... `);
      try {
        const prepd = await prep(cfg.imageMode, DIR_IMG, CASES[caseKey].images);
        const parts = [];
        for (const p of prepd.files) {
          const mime = p.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
          parts.push({ inline_data: { mime_type: mime, data: fs.readFileSync(p).toString('base64') } });
        }
        parts.push({ text: PROMPTS[cfg.promptKey] + (cfg.imageMode.startsWith('tiles') ? '\n\nThese are tiles of the page in reading order (row by row). Mentally reassemble, then answer.' : '') });
        const text = await call({ model: cfg.model, parts, budget: cfg.thinking.budget });
        const sc = score(caseKey, text);
        results.push({ ...cfg, thinkingLabel: cfg.thinking.label, budget: cfg.thinking.budget, caseKey, sample: s + 1, ok: true, ...sc, text });
        console.log(`fields ${(sc.fieldScore * 100).toFixed(0)}% | critical ${(sc.criticalScore * 100).toFixed(0)}% | dice ${(sc.dice * 100).toFixed(1)}%`);
      } catch (e) {
        results.push({ ...cfg, thinkingLabel: cfg.thinking.label, budget: cfg.thinking.budget, caseKey, sample: s + 1, ok: false, error: e.message });
        console.log('FAILED ' + e.message);
      }
    }
  }
}

fs.mkdirSync(DIR, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const jsonPath = path.join(DIR, `sweep-${stage}-${stamp}.json`);
fs.writeFileSync(jsonPath, JSON.stringify({ stage, when: new Date().toISOString(), results }, null, 2), 'utf8');

// aggregate per config (mean across samples/cases) + consistency
const groups = new Map();
for (const r of results.filter((x) => x.ok)) {
  const k = `${r.model}|${r.thinkingLabel}|${r.promptKey}|${r.imageMode}|${r.caseKey}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(r);
}
const rows = [...groups.entries()].map(([k, rs]) => {
  const mean = (f) => rs.reduce((a, b) => a + b[f], 0) / rs.length;
  const min = (f) => Math.min(...rs.map((x) => x[f]));
  return { k, n: rs.length, fields: mean('fieldScore'), crit: mean('criticalScore'), dice: mean('dice'), worst: min('fieldScore') };
}).sort((a, b) => b.crit - a.crit || b.fields - a.fields);

const md = [
  `# HTR sweep — stage ${stage}`,
  '', new Date().toISOString(), '',
  `calls: ${totalCalls} · ok: ${results.filter((r) => r.ok).length} · failed: ${results.filter((r) => !r.ok).length}`,
  '', 'sorted by **critical** fields (identity-deciding: atto/anno/eta/parents/spouse), then all fields',
  '', '| model | thinking | prompt | image | case | n | fields | critical | dice | worst |',
  '|---|---|---|---|---|---|---|---|---|---|',
  ...rows.map((r) => {
    const [m, t, p, i, c] = r.k.split('|');
    const pct = (x) => (x * 100).toFixed(0) + '%';
    return `| ${m} | ${t} | ${p} | ${i} | ${c} | ${r.n} | ${pct(r.fields)} | ${pct(r.crit)} | ${(r.dice * 100).toFixed(1)}% | ${pct(r.worst)} |`;
  }),
].join('\n');
fs.writeFileSync(path.join(DIR, `sweep-${stage}-${stamp}.md`), md, 'utf8');
console.log('\n' + md.split('\n').slice(-12).join('\n'));
console.log(`\njson: ${jsonPath}`);