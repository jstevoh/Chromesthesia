// Proves that a part of src/App.tsx moved to a file of its own and nothing else happened, with no
// browser, in about a second. The screen is 225 KB of markup inside one function. A piece of it moves out as a component
// that is given what it used, each thing under its own name, and holds no state. Put back where it stood, it
// must give the very markup there was before, token for token:
//   <DroneUnit cutoff={cutoff} setCutoff={setCutoff} />   with   function DroneUnit({ cutoff, setCutoff }: Props) { return (<AnimatePresence>...); }
// So this looks for the components that App.tsx uses now and didn't in <base>, checks that each is that plain, puts
// each back and compares. Comments and spaces don't count. Imports may change, and nothing else in App.tsx may.
//   node scripts/pure-move.mjs <base commit>        prints what moved, and "OK" or "FAIL"
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const ts = createRequire(import.meta.url)('typescript'), root = path.resolve(import.meta.dirname, '..'), base = process.argv[2], APP = 'src/App.tsx';
if (!base) { console.error('node scripts/pure-move.mjs <base commit>'); process.exit(2); }
const parse = (name, text) => ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const before = parse(APP, execFileSync('git', ['show', `${base}:${APP}`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 })), after = parse(APP, fs.readFileSync(path.join(root, APP), 'utf8'));
const fails = [], K = ts.SyntaxKind;

/** All that means something in a node, in order. A component that moved is replaced by what it returns. */
function tokens(node, moved = new Map(), out = []) {
  if (moved.size && ts.isJsxSelfClosingElement(node) && moved.has(node.tagName.getText())) {
    const one = moved.get(node.tagName.getText());
    one.used++;
    const given = node.attributes.properties.map((a) => {
      const name = a.name?.getText(), value = a.initializer?.expression;
      if (!name || !value || !ts.isIdentifier(value) || value.text !== name) fails.push(`<${one.name}> is given "${a.getText().slice(0, 60)}": only name={name} is a move`);
      return name;
    });
    const lost = one.takes.filter(n => !given.includes(n)), extra = given.filter(n => !one.takes.includes(n));
    if (lost.length || extra.length) fails.push(`<${one.name}> takes ${lost.join(', ') || 'nothing'} that it isn't given, and is given ${extra.join(', ') || 'nothing'} that it doesn't take`);
    // Inside markup an expression stands in braces, and an element doesn't.
    return tokens(one.gives, moved, out);
  }
  // Text between tags: only its words, as React sees them.
  if (ts.isJsxText(node)) { const text = node.text.replace(/\s*\n\s*/g, '\n').replace(/^\n|\n$/g, ''); if (text) out.push(`text:${text}`); return out; }
  if (ts.isJsxExpression(node) && !node.expression) return out; // {/* a comment */}
  const inside = node.getChildren();
  if (!inside.length) { const text = node.getText(); if (text) out.push(text); return out; }
  for (const child of inside) if (child.kind < K.FirstJSDocNode || child.kind > K.LastJSDocNode) tokens(child, moved, out);
  return out;
}
const tags = (file) => { const all = new Set(); (function visit(n) { if (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) all.add(n.tagName.getText()); ts.forEachChild(n, visit); })(file); return all; };

const imports = (file) => { const all = new Map(); for (const s of file.statements) if (ts.isImportDeclaration(s)) for (const e of [s.importClause?.name, ...(s.importClause?.namedBindings?.elements ?? [])]) if (e) all.set((e.name ?? e).text, { from: s.moduleSpecifier.text, as: (e.propertyName ?? e.name ?? { text: 'default' }).text }); return all; };
const where = (from, spec) => (spec.startsWith('.') ? path.relative(root, path.resolve(root, path.dirname(from), spec)) : spec);

/** The component in the file it moved to: its props by name and one return, and nothing it could remember or do. */
function component(name, { from, as }) {
  const file = ['.tsx', '.ts', '/index.ts'].map(end => where(APP, from) + end).find(f => fs.existsSync(path.join(root, f)));
  if (!file) return void fails.push(`${name} comes from ${from}, which isn't there`);
  const source = parse(file, fs.readFileSync(path.join(root, file), 'utf8'));
  const it = source.statements.find(s => ts.isFunctionDeclaration(s) && (s.name?.text === as || (as === 'default' && s.modifiers?.some(m => m.kind === K.DefaultKeyword))));
  if (!it) return void fails.push(`${file} has no "function ${as}": a plain function is what this can read`);
  const [props] = it.parameters, only = it.body.statements;
  if (it.parameters.length > 1 || (props && !ts.isObjectBindingPattern(props.name))) return void fails.push(`${name} must take its props as ({ one, two }: Props)`);
  if (props?.name.elements.some(e => e.propertyName || e.initializer || e.dotDotDotToken)) fails.push(`${name} renames a prop, or gives one a usual value`);
  if (only.length !== 1 || !ts.isReturnStatement(only[0]) || !only[0].expression) return void fails.push(`${name} does more than return its markup`);
  let gives = only[0].expression;
  while (ts.isParenthesizedExpression(gives)) gives = gives.expression;
  if (/\bany\b|@ts-|eslint-disable/.test(source.getFullText().replace(/(["'`])(?:\\.|(?!\1).)*\1|>[^<>{}]*</g, ''))) fails.push(`${file} says "any", or silences a tool: give the props their own types`);
  // A name that isn't a prop must be what it was in App.tsx: the same import.
  const theirs = imports(source), ours = imports(before), props_ = new Set(props?.name.elements.map(e => e.name.text) ?? []);
  const own = new Set(before.statements.flatMap(s => (ts.isVariableStatement(s) ? s.declarationList.declarations.map(d => d.name.text) : s.name ? [s.name.text] : [])));
  for (const [local, i] of theirs) {
    if (props_.has(local)) fails.push(`${name}: ${local} is a prop and an import`);
    const was = ours.get(local);
    if (was ? where(APP, was.from) !== where(file, i.from) || was.as !== i.as : own.has(local)) if (tokens(gives).includes(local) && !(own.has(local) && i.as === local)) fails.push(`${file}: ${local} is not the ${local} that App.tsx had`);
  }
  // One declared beside it could be anything.
  for (const s of source.statements) if (s !== it && !ts.isImportDeclaration(s) && !ts.isTypeAliasDeclaration(s) && !ts.isInterfaceDeclaration(s)) fails.push(`${file} declares something besides types and ${name}: "${s.getText().slice(0, 50)}"`);
  return { name, file, takes: [...props_], gives, used: 0, size: gives.getText().length };
}

const old = tags(before), moved = new Map();
for (const [name, from] of imports(after)) if (tags(after).has(name) && !old.has(name) && from.from.startsWith('.')) { const it = component(name, from); if (it) moved.set(name, it); }

const all = (file, put) => file.statements.filter(s => !ts.isImportDeclaration(s)).map(s => ({ name: s.name?.text ?? s.getText().slice(0, 40), tokens: tokens(s, put) }));
const was = all(before), is = all(after, moved);
if (was.length !== is.length) fails.push(`App.tsx had ${was.length} declarations and has ${is.length}`);
was.forEach((one, n) => {
  const now = is[n]?.tokens ?? [], k = one.tokens.findIndex((t, i) => t !== now[i]);
  if (k >= 0 || now.length !== one.tokens.length) { const at = k < 0 ? one.tokens.length : k; fails.push(`${one.name} is not what it was, from\n    was: ${one.tokens.slice(at - 6, at + 8).join(' ').slice(0, 200)}\n    is:  ${now.slice(at - 6, at + 8).join(' ').slice(0, 200)}`); }
});
if (!moved.size) fails.push('nothing moved');
for (const m of moved.values()) if (m.used !== 1) fails.push(`<${m.name}> is used ${m.used} times`);

for (const m of moved.values()) console.log(`${m.name.padEnd(20)} ${m.size} characters to ${m.file}, with ${m.takes.length} props`);
console.log(`App.tsx ${before.getFullText().length} characters, now ${after.getFullText().length}`);
if (fails.length) { console.log(`FAIL (${fails.length})\n- ${[...new Set(fails)].slice(0, 8).join('\n- ')}`); process.exit(1); }
console.log(`OK: ${moved.size} moved, and every token of App.tsx is as it was`);
