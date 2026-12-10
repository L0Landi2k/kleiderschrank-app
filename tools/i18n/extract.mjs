// Sammelt alle Übersetzungsschlüssel aus t()/tp()-Aufrufen in src/ (Quelltext = deutscher Schlüssel).
// Nutzung: node tools/i18n/extract.mjs [--json]  → Liste mit Fundstellen; Fehler bei nicht-literalen Argumenten.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
export const PLURAL_SEPARATOR = ' ‖ ';

function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) {
      if (f !== '__tests__' && f !== 'locales') walk(p, out);
    } else if (/\.tsx?$/.test(f) && !f.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

function literal(node) {
  if (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) return node.text;
  return null;
}

/** @returns {{ keys: Map<string, {plural: boolean, one?: string, other?: string, refs: string[]}>, errors: string[] }} */
export function extract() {
  const keys = new Map();
  const errors = [];
  for (const file of walk(path.join(ROOT, 'src'))) {
    const src = fs.readFileSync(file, 'utf8');
    if (!/i18n'/.test(src)) continue;
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const names = new Map(); // lokaler Name → 't' | 'tp'
    for (const st of sf.statements) {
      if (!ts.isImportDeclaration(st) || !/(^|\/)i18n$/.test(st.moduleSpecifier.text)) continue;
      const nb = st.importClause?.namedBindings;
      if (nb && ts.isNamedImports(nb))
        for (const el of nb.elements) {
          const orig = (el.propertyName ?? el.name).text;
          if (orig === 't' || orig === 'tp') names.set(el.name.text, orig);
        }
    }
    if (!names.size) continue;
    const rel = path.relative(ROOT, file);
    const visit = (n) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && names.has(n.expression.text)) {
        const kind = names.get(n.expression.text);
        const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
        const ref = `${rel}:${line}`;
        if (kind === 't') {
          const k = literal(n.arguments[0]);
          if (k === null) errors.push(`${ref}: t() braucht ein Stringliteral`);
          else {
            const e = keys.get(k) ?? { plural: false, refs: [] };
            e.refs.push(ref);
            keys.set(k, e);
          }
        } else {
          const one = literal(n.arguments[1]);
          const other = literal(n.arguments[2]);
          if (one === null || other === null) errors.push(`${ref}: tp() braucht Stringliterale`);
          else {
            const k = one + PLURAL_SEPARATOR + other;
            const e = keys.get(k) ?? { plural: true, one, other, refs: [] };
            e.refs.push(ref);
            keys.set(k, e);
          }
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return { keys, errors };
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const { keys, errors } = extract();
  for (const e of errors) console.error(e);
  console.log(`${keys.size} Schlüssel (${[...keys.values()].filter((k) => k.plural).length} Mehrzahl)`);
  if (errors.length) process.exit(1);
}
