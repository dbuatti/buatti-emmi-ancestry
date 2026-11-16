#!/usr/bin/env node
/**
 * check-data-integrity.mjs — catch the data bugs that crash pages.
 *
 * Sparse arrays are invisible to forEach/TS but blow up for...of loops
 * (`undefined.type`). A stray comma in familyData.ts is enough.
 *
 * Usage: node scripts/check-data-integrity.mjs
 * Exit 1 if anything is wrong.
 */
import fs from 'node:fs';
import path from 'node:path';

const problems = [];
const note = (file, msg) => problems.push(`${file}: ${msg}`);

function checkPersonList(file, people, label) {
  if (!Array.isArray(people)) { note(file, `${label} is not an array`); return; }
  people.forEach((p, i) => {
    if (!p || typeof p !== 'object') { note(file, `${label}[${i}] is ${p}`); return; }
    if (typeof p.id !== 'string' || !p.id) note(file, `${label}[${i}] has no id`);
    if (!Array.isArray(p.records)) {
      if (p.records !== undefined) note(file, `${p.id}: records is ${typeof p.records}, not an array`);
    } else {
      for (let k = 0; k < p.records.length; k++) {
        if (!(k in p.records)) { note(file, `${p.id}.records[${k}] is a HOLE (stray comma?)`); continue; }
        const r = p.records[k];
        if (!r || typeof r !== 'object') { note(file, `${p.id}.records[${k}] is ${r}`); continue; }
        if (typeof r.type !== 'string') note(file, `${p.id}.records[${k}] has no type`);
      }
    }
    for (const key of ['spouses', 'parents', 'children', 'notes', 'lifeEvents']) {
      const v = p[key];
      if (v === undefined) continue;
      if (!Array.isArray(v)) { note(file, `${p.id}.${key} is ${typeof v}, not an array`); continue; }
      for (let k = 0; k < v.length; k++) if (!(k in v)) note(file, `${p.id}.${key}[${k}] is a HOLE`);
    }
  });
}

const roots = ['src/data/familyData.ts', 'src/data/tree-overrides.json'];
for (const rel of roots) {
  const abs = path.resolve(process.cwd(), rel);
  if (!fs.existsSync(abs)) { note(rel, 'missing'); continue; }
  try {
    if (rel.endsWith('.json')) {
      const j = JSON.parse(fs.readFileSync(abs, 'utf8'));
      checkPersonList(rel, j.addedPeople ?? [], 'addedPeople');
      if (j.deletedPersonIds && !Array.isArray(j.deletedPersonIds)) note(rel, 'deletedPersonIds not an array');
    } else {
      const mod = await import(pathToFileUrl(abs));
      checkPersonList(rel, mod.initialPeople ?? [], 'initialPeople');
    }
  } catch (e) {
    note(rel, `load failed: ${e.message}`);
  }
}

// Cross-file: every id referenced by a parent/spouse/child must exist —
// either in familyData or as a UI-added person in the sidecar.
try {
  const abs = path.resolve(process.cwd(), 'src/data/familyData.ts');
  const mod = await import(pathToFileUrl(abs));
  const people = mod.initialPeople ?? [];
  const ids = new Set(people.map((p) => p.id));
  const sidecarAbs = path.resolve(process.cwd(), 'src/data/tree-overrides.json');
  if (fs.existsSync(sidecarAbs)) {
    const j = JSON.parse(fs.readFileSync(sidecarAbs, 'utf8'));
    for (const p of j.addedPeople ?? []) if (p?.id) ids.add(p.id);
    for (const id of j.deletedPersonIds ?? []) ids.delete(id);
  }
  let dangling = 0;
  for (const p of people) {
    for (const key of ['parents', 'spouses', 'children']) {
      for (const id of p[key] ?? []) {
        if (!ids.has(id)) { note('familyData.ts', `${p.id}.${key} -> unknown id "${id}"`); dangling++; }
      }
    }
  }
  if (dangling === 0) console.log(`ok: ${people.length} people, no dangling refs`);
} catch (e) {
  note('familyData.ts', `cross-ref check skipped: ${e.message}`);
}

if (problems.length) {
  console.error(`FAIL — ${problems.length} problem(s):`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('data integrity: clean');

function pathToFileUrl(p) { return 'file://' + p; }