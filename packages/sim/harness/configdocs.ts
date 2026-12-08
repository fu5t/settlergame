// Builds packages/sim/src/configDocs.ts: a plain-words description of every
// number in the village config and the world map config, taken from the
// comments in config.ts, plus which parts of the game read each one.
// Run after changing the config:   npx tsx packages/sim/harness/configdocs.ts
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '../src');

const program = ts.createProgram([join(src, 'config.ts'), join(src, 'configTypes.ts'), join(src, 'grand/config.ts')], { strict: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, skipLibCheck: true });
const checker = program.getTypeChecker();

function clean(text: string): string {
  return text
    .replace(/^\/\*\*?|\*\/$/g, '')
    .split('\n')
    .map((l) => l.replace(/^\s*(\*|\/\/)\s?/, '').trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface Out {
  docs: Record<string, string>;
  records: Set<string>;
}

function walkType(type: ts.Type, path: string, out: Out, depth: number, seen: Set<ts.Type>): void {
  if (depth > 7) return;
  type = checker.getNonNullableType(type);
  if (type.isUnion()) {
    for (const t of type.types) if (t.flags & ts.TypeFlags.Object) walkType(t, path, out, depth, seen);
    return;
  }
  if (!(type.flags & ts.TypeFlags.Object) || seen.has(type)) return;
  if (checker.isArrayType(type) || checker.isTupleType(type)) {
    const el = checker.getTypeArguments(type as ts.TypeReference)[0];
    if (el && el.flags & ts.TypeFlags.Object && !checker.isArrayType(el)) {
      out.records.add(path);
      walkType(el, `${path}.*`, out, depth + 1, seen);
    }
    return;
  }
  if (type.getCallSignatures().length) return;
  const next = new Set(seen).add(type);
  const index = checker.getIndexTypeOfType(type, ts.IndexKind.String);
  if (index) {
    out.records.add(path);
    walkType(index, `${path}.*`, out, depth + 1, next);
  }
  for (const sym of checker.getPropertiesOfType(type)) {
    const p = path ? `${path}.${sym.name}` : sym.name;
    const doc = clean(ts.displayPartsToString(sym.getDocumentationComment(checker)));
    if (doc && !out.docs[p]) out.docs[p] = doc;
    const decl = sym.valueDeclaration ?? sym.declarations?.[0];
    if (!decl) continue;
    walkType(checker.getTypeOfSymbolAtLocation(sym, decl), p, out, depth + 1, next);
  }
}

/** Comments written on the default values themselves (e.g. "600 ticks = 1 real minute"). */
function walkValues(node: ts.Expression, path: string, typePath: string, sf: ts.SourceFile, out: Out): void {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return walkValues(node.expression, path, typePath, sf, out);
  if (!ts.isObjectLiteralExpression(node)) return;
  for (const prop of node.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const name = prop.name.getText(sf).replace(/^['"]|['"]$/g, '');
    const tp = out.records.has(typePath) ? `${typePath}.*` : typePath ? `${typePath}.${name}` : name;
    const vp = path ? `${path}.${name}` : name;
    const comments = (ts.getLeadingCommentRanges(sf.text, prop.pos) ?? []).map((r) => sf.text.slice(r.pos, r.end));
    const text = clean(comments.join('\n'));
    if (text) {
      // A comment on a record entry (one building, one job) belongs to that entry only.
      out.docs[vp] = text;
    }
    walkValues(prop.initializer, vp, tp, sf, out);
  }
}

function build(file: string, typeName: string, constName: string, typeFile = file): Out {
  const sf = program.getSourceFile(file)!;
  const typeSf = program.getSourceFile(typeFile)!;
  const out: Out = { docs: {}, records: new Set() };
  let decl: ts.InterfaceDeclaration | undefined;
  let init: ts.Expression | undefined;
  typeSf.forEachChild((n) => {
    if (ts.isInterfaceDeclaration(n) && n.name.text === typeName) decl = n;
  });
  sf.forEachChild((n) => {
    if (ts.isVariableStatement(n)) for (const d of n.declarationList.declarations) if (d.name.getText(sf) === constName) init = d.initializer;
  });
  if (!decl || !init) throw new Error(`Could not find ${typeName}/${constName} in ${file}`);
  walkType(checker.getTypeAtLocation(decl), '', out, 0, new Set());
  walkValues(init, '', '', sf, out);
  return out;
}

const village = build(join(src, 'config.ts'), 'GameConfig', 'DEFAULT_CONFIG', join(src, 'configTypes.ts'));
const world = build(join(src, 'grand/config.ts'), 'GrandConfig', 'DEFAULT_GRAND');

// Which parts of the game read each setting (by its last name, e.g. "daysPerBirth").
const AREAS: Record<string, string> = {
  economy: 'food, storage and coin', villager: 'work output', growth: 'town hall, research and magic', monsters: 'monsters and raids', squads: 'soldiers', unrest: 'unrest and policies', sickness: 'sickness', events: 'village events', market: 'market and caravans', peoples: 'peoples', workforce: 'jobs and skill', assign: 'job assignment', hamlets: 'neighbour villages', goals: 'goals', alliance: 'alliances', bot: 'steward and computer players', world: 'new villages', tick: 'daily cycle', map: 'map making', unlocks: 'unlocks', status: 'building status', chronicle: 'yearly chronicle', commands: 'player orders', path: 'walking',
};
const SKIP = new Set(['name', 'desc', 'help', 'color', 'text', 'title', 'label', 'id', 'kind', 'type', 'list', 'per', 'cost', 'requires', 'effects', 'options', 'trigger']);
function scan(dir: string, prefix: string, files: { area: string; text: string }[]): void {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    if (f.isDirectory() && f.name !== 'content') scan(join(dir, f.name), f.name === 'grand' ? 'world map: ' : prefix, files);
    else if (f.name.endsWith('.ts') && !f.name.endsWith('.test.ts') && f.name !== 'config.ts' && f.name !== 'configTypes.ts' && f.name !== 'configDocs.ts' && f.name !== 'index.ts' && f.name !== 'dev.ts') {
      const b = basename(f.name, '.ts');
      files.push({ area: prefix + (AREAS[b] ?? b), text: readFileSync(join(dir, f.name), 'utf8') });
    }
  }
}
const files: { area: string; text: string }[] = [];
scan(src, '', files);
const names = new Set([...Object.keys(village.docs), ...Object.keys(world.docs)].map((k) => k.split('.').pop()!));
for (const r of [village, world]) for (const k of Object.keys(r.docs)) names.add(k.split('.').pop()!);
const usedIn: Record<string, string[]> = {};
for (const n of names) {
  if (SKIP.has(n) || n === '*' || n.length < 3) continue;
  const re = new RegExp(`(\\.|\\[')${n}\\b`);
  const areas = [...new Set(files.filter((f) => re.test(f.text)).map((f) => f.area))].sort();
  if (areas.length) usedIn[n] = areas;
}

const sortObj = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
const body = `// GENERATED by packages/sim/harness/configdocs.ts from the comments in config.ts and configTypes.ts. Do not edit by hand.
// Plain-words help for every setting, for the private creative mode's parameter editor.

/** Help text by setting path ("*" stands for any one entry of a list, e.g. any building). */
export const VILLAGE_DOCS: Record<string, string> = ${JSON.stringify(sortObj(village.docs), null, 1)};
export const WORLD_DOCS: Record<string, string> = ${JSON.stringify(sortObj(world.docs), null, 1)};
/** Paths whose children are entries of a list (any key), so their help is under "path.*". */
export const VILLAGE_LISTS: string[] = ${JSON.stringify([...village.records].sort())};
export const WORLD_LISTS: string[] = ${JSON.stringify([...world.records].sort())};
/** Parts of the game that read a setting, by the setting's own name. */
export const USED_IN: Record<string, string[]> = ${JSON.stringify(sortObj(usedIn), null, 1)};
`;
writeFileSync(join(src, 'configDocs.ts'), body);
console.log(`configDocs.ts: ${Object.keys(village.docs).length} village + ${Object.keys(world.docs).length} world help texts, ${Object.keys(usedIn).length} settings traced.`);
