#!/usr/bin/env node
/**
 * htr-experiment.mjs — score transcription configs against a known-good reading.
 *
 * Ground truth = Claude's readings (human-adjudicated). Every config is scored on
 * a key-field rubric plus character similarity, so "better" is a number, not a vibe.
 *
 * Usage:
 *   node scripts/htr-experiment.mjs --phase 1        # model x thinking x prompt
 *   node scripts/htr-experiment.mjs --phase 2        # image mode (tiles) on winner
 *   node scripts/htr-experiment.mjs --phase 3        # confirm on the 2-page act
 *   node scripts/htr-experiment.mjs --dry-run        # print the matrix, no calls
 *
 * Writes experiments/htr/<phase>-<timestamp>.json + a readable .md table.
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.resolve(process.cwd(), 'experiments/htr');
const args = process.argv.slice(2);
const flag = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? (args[i + 1] ?? true) : d; };
const phase = flag('--phase', '1');
const dryRun = args.includes('--dry-run');

// ---------------------------------------------------------------------------
// Ground truth (Claude, 12/11/2026) — key fields only, normalised for scoring
// ---------------------------------------------------------------------------
const CASES = {
  '1930': {
    label: 'Linguaglossa Morti 1930, atto 84 (our Egidio)',
    images: ['EMMI EGIDIO no 84 1930.jpg'],
    // field -> acceptable answers (lowercased, accent/space-insensitive match)
    truth: {
      'atto': ['84'],
      'anno': ['1930'],
      'morte_data': ['ventitre', '23'],
      'ora': ['ventidue', '22'],
      'eta': ['sessanta', '60'],
      'professione': ['bracciante'],
      'padre': ['antonino'],
      'madre': ['nasti', 'raiti'],
      'coniuge': ['sgroi concetta', 'concetta'],
      'luogo': ['sciotto'],
    },
    // What Claude's full text contains, for similarity scoring.
    reference: `Numero 84 Emmi Egidio. L'anno millenovecento trenta, addì ventitre di ottobre, a ore undici e minuti dieci, nella Casa Comunale. Avanti a me Emmi dottor Antonino, Segretario, delegato dal Commissario Prefettizio, Ufficiale dello Stato Civile del Comune di Linguaglossa, sono comparsi Gangemi Giovanni, di anni trentotto, falegname, e Pagano Giovanni, di anni cinquantadue, guardia, quali mi han dichiarato che a ore ventidue e minuti di ieri, nella casa posta in Via Sciotto, è morto Emmi Egidio, di anni sessanta, bracciante, residente in Linguaglossa, nato in Linguaglossa, da fu Antonino, bracciante, e da fu Nasti Rosaria, casalinga, marito di Sgroi Concetta. Testimoni Ragonese Egidio, di anni sessantuno, becchino, e Catalano Antonino, di anni quarantasei, becchino.`,
  },
  '1934': {
    label: 'Linguaglossa Morti 1934, atto 4 (young Egidio, S. Cristina d\'Aspromonte)',
    images: ['104212592_00081.jpg', '104212592_00082.jpg'],
    truth: {
      'atto': ['4', 'n 4', 'numero 4'],
      'anno': ['1934'],
      'comune_origine': ['santa cristina', 's. cristina', 'cristina'],
      'morte_data': ['ventuno', '21'],
      'eta': ['diciotto', '18'],
      'professione': ['bracciante'],
      'padre': ['antonino'],
      'madre': ['lorenzo', 'di lorenzo'],
      'luogo': ['sanatorio', 'vittorio'],
    },
    reference: `Numero 4 Emmi Egidio. L'anno millenovecento trenta quattro, il giorno tredici del mese di novembre, alle ore nove, nella Casa Comunale. Io La Rosa Michele, delegato dal Podesta, Ufficiale dello Stato Civile del Comune di Linguaglossa, avendo ricevuto dall'Ufficiale dello Stato Civile del Comune di Santa Cristina d'Aspromonte copia autentica di atto di morte di Emmi Egidio. Municipio di Santa Cristina d'Aspromonte, Ufficio dello Stato Civile, Estratto dai registri dei morti, Anno 1934, Parte 2, Serie B, Numero 10, Emmi Egidio. L'anno millenovecento trentaquattro, addi ventidue di ottobre, a ore quindici e minuti quarantacinque, nella Casa Comunale, avendo ricevuto dal Sanatorio Vittorio Emanuele Terzo un avviso in data ventuno ottobre, do atto che a ore ventuno del giorno ventuno ottobre e morto Emmi Egidio, figlio di fu Antonino e di Rosa Di Lorenzo, nato a Linguaglossa, residente in detto luogo, di anni diciotto, celibe, di professione bracciante.`,
  },
};

// ---------------------------------------------------------------------------
// Configs
// ---------------------------------------------------------------------------
// 2.5-pro returns 404 ("no longer available to new users") on every key in
// .local/gemini_api_key.txt as of 12/11/2026 — verified per-key. Drop it until a
// key with access exists.
const MODELS = ['gemini-2.5-flash'];

const PROMPTS = {
  naive: `Transcribe this Italian civil registry act line by line. Output format: \`- <field label>: <exact reading>\`. Rules: transcribe handwriting diplomatically; mark unreadable words [?]; keep Italian as written; do not translate; do not summarise; skip empty boilerplate.`,
  structured: `You are reading a page from an Italian civil death register (Linguaglossa, Sicily, 1930s).

STEP 1 — Describe the page layout in 2 lines (how many acts, where the margins are).
STEP 2 — List EVERY act on the page as: \`- Atto <n>: <deceased name>\`. Do not guess numbers you cannot see.
STEP 3 — For EACH act, transcribe line by line: \`- <label>: <exact reading>\`, with labels Atto n., Anno, Data, Ora, Casa Comunale, Ufficiale, Denunzianti, Deceduto (name, eta, professione, residenza, nato), Padre, Madre, Coniuge, Testimoni, Annotazioni.

Rules: transcribe what is ON THE PAGE. Never import names, places or facts from another act on the page. Mark unreadable [?]. Keep Italian verbatim, number words as written, no translation. If a field is not present, write \`- <label>: (assente)\`.`,
  targeted: `Read this Italian civil death register page. Answer ONLY these questions. For each, quote the exact words you based it on. If you cannot read it, answer "NON LEGGIBILE" — never guess a number.

1. atto: the act number in the margin.
2. anno: the year in the opening line ("L'anno millenovecento..."). Read the LAST word very carefully — it is a number word (trenta=30, otto=38). Evidence: the full opening clause.
3. giorno: the day ("addi ...").
4. eta: the deceased's age ("di anni ..."). Read the number word letter by letter (sessanta=60, quaranta=40, diciotto=18). Evidence: the clause containing "di anni".
5. professione: the deceased's occupation word.
6. padre: the father's given name (after "da fu" or "figlio di").
7. madre: the mother's given name and surname (after "e da fu" / "e di").
8. coniuge: the spouse's name (after "marito di" / "moglie di").
9. luogo: the street or place of death.

Output exactly one line per question, in that order, e.g.:
- atto: 84 (evidence: "...")
- anno: trenta (evidence: "...")`,
};

// Phase 1: model x thinking x prompt
function phase1() {
  const out = [];
  for (const model of MODELS) {
    for (const thinking of [false, true]) {
      for (const promptKey of Object.keys(PROMPTS)) {
        out.push({ phase: 1, model, thinking, promptKey, imageMode: 'full' });
      }
    }
  }
  return out;
}

// Phase 2: image handling, on the phase-1 winner (set winner via env or flag)
function phase2() {
  const model = flag('--model', process.env.HTR_MODEL || 'gemini-2.5-pro');
  const thinking = flag('--thinking', 'true') !== 'false';
  const promptKey = flag('--prompt', 'structured');
  return ['full', 'tiles'].map((imageMode) => ({ phase: 2, model, thinking, promptKey, imageMode }));
}

function phase3() {
  const model = flag('--model', process.env.HTR_MODEL || 'gemini-2.5-pro');
  const thinking = flag('--thinking', 'true') !== 'false';
  const promptKey = flag('--prompt', 'structured');
  const imageMode = flag('--image-mode', 'full');
  return ['1930', '1934'].map((k) => ({ phase: 3, caseKey: k, model, thinking, promptKey, imageMode }));
}

const MATRIX = phase === '2' ? phase2() : phase === '3' ? phase3() : phase1();

if (dryRun) {
  console.log(`${MATRIX.length} configs:`);
  for (const c of MATRIX) console.log('  ' + JSON.stringify(c));
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------
const norm = (s) => (s || '')
  .toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9\s]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

function scoreCase(caseKey, text) {
  const c = CASES[caseKey];
  const t = norm(text);
  const fields = [];
  let hits = 0;
  for (const [field, accepted] of Object.entries(c.truth)) {
    const hit = accepted.some((a) => t.includes(norm(a)));
    if (hit) hits++;
    fields.push({ field, hit });
  }
  // character bigram similarity to the reference (Dice)
  const bigrams = (s) => { const out = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); out.set(g, (out.get(g) || 0) + 1); } return out; };
  const A = bigrams(norm(c.reference)), B = bigrams(t);
  let inter = 0, total = 0;
  for (const [g, n] of A) { total += n; inter += Math.min(n, B.get(g) || 0); }
  for (const [, n] of B) total += n;
  const dice = total ? (2 * inter) / total : 0;
  return { fieldScore: hits / Object.keys(c.truth).length, fields, dice, chars: text.length };
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
const keyFile = path.join(process.cwd(), '.local', 'gemini_api_key.txt');
const keys = fs.readFileSync(keyFile, 'utf8').split('\n').map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#') && l.startsWith('AIza'));
if (!keys.length) { console.error('no gemini keys'); process.exit(1); }

let keyIdx = 0;
async function callGemini({ model, parts, thinking, maxOut = 4000 }) {
  let lastErr = '';
  for (let attempt = 0; attempt < keys.length * 2; attempt++) {
    const key = keys[keyIdx % keys.length];
    try {
      const body = {
        contents: [{ parts }],
        generationConfig: { temperature: 0.1, maxOutputTokens: maxOut },
      };
      if (thinking) body.generationConfig.thinkingConfig = { thinkingBudget: -1 };
      else body.generationConfig.thinkingConfig = { thinkingBudget: 0 };
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (resp.status === 429) { keyIdx++; await new Promise((r) => setTimeout(r, 12000)); lastErr = 'HTTP 429'; continue; }
      if (!resp.ok) { lastErr = `HTTP ${resp.status}`; keyIdx++; continue; }
      const data = await resp.json();
      const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text || '').join('');
      if (text.trim()) return { text, model };
      lastErr = 'empty';
    } catch (e) { lastErr = e.message; }
  }
  throw new Error(`${model}: ${lastErr}`);
}

// Native-resolution tiles (Gemini downsamples big images to ~1568px long edge)
async function makeTiles(dir, files) {
  const { execFileSync } = await import('node:child_process');
  const outDir = fs.mkdtempSync(path.join(fs.realpathSync('/tmp'), 'htr-tiles-'));
  const tiles = [];
  for (const f of files) {
    const src = path.join(dir, f);
    const base = path.basename(f).replace(/\.[^.]+$/, '');
    // 3x3 grid at native resolution
    const grid = path.join(outDir, `${base}-tile-%dx%d.png`);
    try {
      execFileSync('python3', ['-c', `
import sys
from PIL import Image
im = Image.open(sys.argv[1])
w, h = im.size
cols = rows = 3
for r in range(rows):
    for c in range(cols):
        box = (c*w//cols, r*h//rows, (c+1)*w//cols, (r+1)*h//rows)
        im.crop(box).save(sys.argv[2] % (r, c))
`, src, grid], { timeout: 120000 });
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
        const p = path.join(outDir, `${base}-tile-${r}x${c}.png`);
        if (fs.existsSync(p)) tiles.push(p);
      }
    } catch (e) {
      // fall back to whole image
      tiles.push(src);
    }
  }
  return tiles;
}

const dir = path.join(process.env.HOME, 'Downloads/FAMILY TREE/_unsorted/linguaglossa-morti-1930-1943');
const results = [];
const caseKeys = Object.keys(CASES);
const started = new Date().toISOString();

for (const cfg of MATRIX) {
  const keysToRun = cfg.caseKey ? [cfg.caseKey] : caseKeys;
  for (const caseKey of keysToRun) {
    const c = CASES[caseKey];
    const tag = `${cfg.model}|think=${cfg.thinking ? 'on' : 'off'}|${cfg.promptKey}|${cfg.imageMode}`;
    process.stdout.write(`\n[${tag}] ${caseKey} ... `);
    try {
      let parts = [];
      if (cfg.imageMode === 'tiles') {
        const tiles = await makeTiles(dir, c.images);
        for (const t of tiles) {
          const mime = t.endsWith('.png') ? 'image/png' : 'image/jpeg';
          parts.push({ inline_data: { mime_type: mime, data: fs.readFileSync(t).toString('base64') } });
        }
        parts.push({ text: PROMPTS[cfg.promptKey] + '\n\nThese are 3x3 tiles of the page(s), in reading order (row by row). Reassemble mentally, then follow the steps.' });
      } else {
        for (const f of c.images) {
          const p = path.join(dir, f);
          const mime = f.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
          parts.push({ inline_data: { mime_type: mime, data: fs.readFileSync(p).toString('base64') } });
        }
        parts.push({ text: PROMPTS[cfg.promptKey] });
      }
      const { text } = await callGemini({ model: cfg.model, parts, thinking: cfg.thinking });
      const sc = scoreCase(caseKey, text);
      results.push({ ...cfg, caseKey, ok: true, ...sc, text });
      console.log(`fields ${(sc.fieldScore * 100).toFixed(0)}%  dice ${(sc.dice * 100).toFixed(1)}%  chars ${sc.chars}`);
    } catch (e) {
      results.push({ ...cfg, caseKey, ok: false, error: e.message });
      console.log('FAILED: ' + e.message);
    }
  }
}

fs.mkdirSync(DIR, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const jsonPath = path.join(DIR, `phase${phase}-${stamp}.json`);
fs.writeFileSync(jsonPath, JSON.stringify({ started, phase, matrix: MATRIX.length, results }, null, 2), 'utf8');

// markdown table
const rows = results.map((r) => {
  if (!r.ok) return `| ${r.model} | ${r.thinking ? 'on' : 'off'} | ${r.promptKey} | ${r.imageMode} | ${r.caseKey} | FAILED | — | — | ${r.error} |`;
  const pct = (n) => (n * 100).toFixed(0) + '%';
  const missed = (r.fields || []).filter((f) => !f.hit).map((f) => f.field);
  return `| ${r.model} | ${r.thinking ? 'on' : 'off'} | ${r.promptKey} | ${r.imageMode} | ${r.caseKey} | ${pct(r.fieldScore)} | ${(r.dice * 100).toFixed(1)}% | ${r.chars} | ${missed.join(', ') || '—'} |`;
});
const md = [
  `# HTR experiment — phase ${phase}`,
  '',
  `Started: ${started}`,
  '',
  `Ground truth: Claude's readings (fields per act: ${Object.values(CASES).map((c) => Object.keys(c.truth).length).join('/')}).`,
  'field% = key fields found · dice = character-bigram similarity to the reference · missed = fields not found',
  '',
  '| model | thinking | prompt | image | case | fields | dice | chars | missed |',
  '|---|---|---|---|---|---|---|---|---|',
  ...rows,
  '',
  'Full transcripts in the JSON.',
].join('\n');
const mdPath = path.join(DIR, `phase${phase}-${stamp}.md`);
fs.writeFileSync(mdPath, md, 'utf8');
console.log(`\nreport: ${mdPath}`);
console.log(`json:   ${jsonPath}`);