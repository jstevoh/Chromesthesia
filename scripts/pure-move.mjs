// Proves that a part of src/App.tsx moved to a file of its own and nothing else happened, with no
// browser, in about a second. The screen is 225 KB of markup inside one function. A piece of it moves out as a component
// that is given what it used, each thing under its own name, and holds no state. Put back where it stood, it
// must give the very markup there was before, token for token:
//   <DroneUnit cutoff={cutoff} setCutoff={setCutoff} />   with   function DroneUnit({ cutoff, setCutoff }: Props) { return (<AnimatePresence>...); }
// What the function does before its markup moves out the same way, as a hook that is given what it used and gives back what it made:
//   useScanLoop({ isPlaying, scanRef });   const { start, stop } = useRecording({ format });
// Its body put back in place of that statement must be what stood there. A thing given before it is declared would stop the app, and tsc says so.
// So this looks for the components and hooks that App.tsx uses now and didn't in <base>, checks that each is that plain, puts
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

/** A statement that only calls a hook: the call, and the names of what it gives back. */
function hookCall(s) {
  const one = ts.isVariableStatement(s) && s.declarationList.flags & ts.NodeFlags.Const && s.declarationList.declarations.length === 1 ? s.declarationList.declarations[0] : null;
  const call = ts.isExpressionStatement(s) ? s.expression : one && ts.isObjectBindingPattern(one.name) ? one.initializer : null;
  if (!call || !ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) return null;
  return { name: call.expression.text, call, gets: one ? one.name.elements.map(e => (e.propertyName || e.initializer || e.dotDotDotToken ? `(${e.getText()})` : e.name.getText())) : [] };
}
function compare(one, given) {
  const lost = one.takes.filter(n => !given.includes(n)), extra = given.filter(n => !one.takes.includes(n));
  if (lost.length || extra.length) fails.push(`${one.name} takes ${lost.join(', ') || 'nothing'} that it isn't given, and is given ${extra.join(', ') || 'nothing'} that it doesn't take`);
}

/** All that means something in a node, in order. A component that moved is replaced by what it returns, and a hook by what it does. */
function tokens(node, moved = new Map(), out = []) {
  const hook = moved.size && ts.isStatement(node) ? hookCall(node) : null;
  if (hook && moved.get(hook.name)?.does) {
    const one = moved.get(hook.name), [given] = hook.call.arguments;
    one.used++;
    if (hook.call.arguments.length !== 1 || !ts.isObjectLiteralExpression(given)) { fails.push(`${one.name} must be given one object: ({ one, two })`); return out; }
    for (const p of given.properties) if (!ts.isShorthandPropertyAssignment(p)) fails.push(`${one.name} is given "${p.getText().slice(0, 60)}": only a name by itself is a move`);
    compare(one, given.properties.map(p => p.name?.getText() ?? p.getText()));
    if ([...hook.gets].sort().join() !== [...one.returns].sort().join()) fails.push(`${one.name} gives back ${one.returns.join(', ') || 'nothing'}, and App.tsx takes ${hook.gets.join(', ') || 'nothing'}`);
    for (const s of one.does) tokens(s, moved, out);
    return out;
  }
  if (moved.size && ts.isJsxSelfClosingElement(node) && moved.has(node.tagName.getText())) {
    const one = moved.get(node.tagName.getText());
    one.used++;
    const given = node.attributes.properties.map((a) => {
      const name = a.name?.getText(), value = a.initializer?.expression;
      if (!name || !value || !ts.isIdentifier(value) || value.text !== name) fails.push(`<${one.name}> is given "${a.getText().slice(0, 60)}": only name={name} is a move`);
      return name;
    });
    compare(one, given);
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

const calls = (file) => { const all = new Set(); (function visit(n) { if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) all.add(n.expression.text); ts.forEachChild(n, visit); })(file); return all; };

const imports = (file) => { const all = new Map(); for (const s of file.statements) if (ts.isImportDeclaration(s)) for (const e of [s.importClause?.name, ...(s.importClause?.namedBindings?.elements ?? [])]) if (e) all.set((e.name ?? e).text, { from: s.moduleSpecifier.text, as: (e.propertyName ?? e.name ?? { text: 'default' }).text }); return all; };
const where = (from, spec) => (spec.startsWith('.') ? path.relative(root, path.resolve(root, path.dirname(from), spec)) : spec);

/**
 * The component in the file it moved to: its props by name and one return, and nothing it could remember or do. A hook has
 * statements, and at most a last `return { one, two }` of what it declares.
 */
function component(name, { from, as }) {
  const isHook = /^use[A-Z]/.test(name);
  const file = ['.tsx', '.ts', '/index.ts'].map(end => where(APP, from) + end).find(f => fs.existsSync(path.join(root, f)));
  if (!file) return void fails.push(`${name} comes from ${from}, which isn't there`);
  const source = parse(file, fs.readFileSync(path.join(root, file), 'utf8'));
  const it = source.statements.find(s => ts.isFunctionDeclaration(s) && (s.name?.text === as || (as === 'default' && s.modifiers?.some(m => m.kind === K.DefaultKeyword))));
  if (!it) return void fails.push(`${file} has no "function ${as}": a plain function is what this can read`);
  const [props] = it.parameters, only = it.body.statements;
  if (it.parameters.length > 1 || (props && !ts.isObjectBindingPattern(props.name))) return void fails.push(`${name} must take its props as ({ one, two }: Props)`);
  if (props?.name.elements.some(e => e.propertyName || e.initializer || e.dotDotDotToken)) fails.push(`${name} renames a prop, or gives one a usual value`);
  let gives = null, does = null, returns = [];
  if (isHook) {
    const last = only.at(-1), ends = last && ts.isReturnStatement(last);
    does = ends ? only.slice(0, -1) : [...only];
    if (ends) {
      if (!last.expression || !ts.isObjectLiteralExpression(last.expression) || !last.expression.properties.every(ts.isShorthandPropertyAssignment)) return void fails.push(`${name} must end with return { one, two }, or with no return`);
      returns = last.expression.properties.map(p => p.name.text);
      const made = new Set(does.flatMap(s => (ts.isVariableStatement(s) ? s.declarationList.declarations.map(d => d.name.getText()) : s.name ? [s.name.text] : [])));
      for (const r of returns) if (!made.has(r)) fails.push(`${name} gives back ${r}, which it doesn't declare`);
    }
    if (!does.length) return void fails.push(`${name} does nothing`);
    if (does.some(s => ts.isReturnStatement(s) || (function leaves(n) { return ts.isReturnStatement(n) || (!ts.isFunctionLike(n) && !!ts.forEachChild(n, leaves)); })(s))) fails.push(`${name} returns before its end`);
  } else {
    if (only.length !== 1 || !ts.isReturnStatement(only[0]) || !only[0].expression) return void fails.push(`${name} does more than return its markup`);
    gives = only[0].expression;
    while (ts.isParenthesizedExpression(gives)) gives = gives.expression;
  }
  const its = isHook ? does.flatMap(s => tokens(s)) : tokens(gives);
  // A line that already silenced a tool in App.tsx may come along.
  const told = before.getFullText().split('\n').map(l => l.trim()).filter(l => /^\/\/ eslint-disable-next-line/.test(l));
  const text = source.getFullText().split('\n').filter(l => !isHook || !told.includes(l.trim())).join('\n');
  const anys = (n) => n.kind === K.AnyKeyword || !!ts.forEachChild(n, anys);
  if (/@ts-|eslint-disable/.test(text) || (isHook ? anys(source) : /\bany\b/.test(text.replace(/(["'`])(?:\\.|(?!\1).)*\1|>[^<>{}]*</g, '')))) fails.push(`${file} says "any", or silences a tool: give the props their own types`);
  // A name that isn't a prop must be what it was in App.tsx: the same import.
  const theirs = imports(source), ours = imports(before), props_ = new Set(props?.name.elements.map(e => e.name.text) ?? []);
  const own = new Set(before.statements.flatMap(s => (ts.isVariableStatement(s) ? s.declarationList.declarations.map(d => d.name.text) : s.name ? [s.name.text] : [])));
  for (const [local, i] of theirs) {
    if (props_.has(local)) fails.push(`${name}: ${local} is a prop and an import`);
    const was = ours.get(local);
    if (was ? where(APP, was.from) !== where(file, i.from) || was.as !== i.as : own.has(local)) if (its.includes(local) && !(own.has(local) && i.as === local)) fails.push(`${file}: ${local} is not the ${local} that App.tsx had`);
  }
  // One declared beside it could be anything.
  for (const s of source.statements) if (s !== it && !ts.isImportDeclaration(s) && !ts.isTypeAliasDeclaration(s) && !ts.isInterfaceDeclaration(s)) fails.push(`${file} declares something besides types and ${name}: "${s.getText().slice(0, 50)}"`);
  return { name, file, takes: [...props_], gives, does, returns, used: 0, size: isHook ? does.at(-1).end - does[0].getStart() : gives.getText().length };
}

const old = new Set([...tags(before), ...calls(before)]), now = new Set([...tags(after), ...[...calls(after)].filter(n => /^use[A-Z]/.test(n))]), moved = new Map();
for (const [name, from] of imports(after)) if (now.has(name) && !old.has(name) && from.from.startsWith('.')) { const it = component(name, from); if (it) moved.set(name, it); }

const all = (file, put) => file.statements.filter(s => !ts.isImportDeclaration(s)).map(s => ({ name: s.name?.text ?? s.getText().slice(0, 40), tokens: tokens(s, put) }));
const was = all(before), is = all(after, moved);
if (was.length !== is.length) fails.push(`App.tsx had ${was.length} declarations and has ${is.length}`);
was.forEach((one, n) => {
  const now = is[n]?.tokens ?? [], k = one.tokens.findIndex((t, i) => t !== now[i]);
  if (k >= 0 || now.length !== one.tokens.length) { const at = k < 0 ? one.tokens.length : k; fails.push(`${one.name} is not what it was, from\n    was: ${one.tokens.slice(at - 6, at + 8).join(' ').slice(0, 200)}\n    is:  ${now.slice(at - 6, at + 8).join(' ').slice(0, 200)}`); }
});
if (!moved.size) fails.push('nothing moved');
for (const m of moved.values()) if (m.used !== 1) fails.push(`${m.name} is used ${m.used} times`);

for (const m of moved.values()) console.log(`${m.name.padEnd(20)} ${m.size} characters to ${m.file}, with ${m.takes.length} ${m.does ? 'things given' : 'props'}`);
console.log(`App.tsx ${before.getFullText().length} characters, now ${after.getFullText().length}`);
if (fails.length) { console.log(`FAIL (${fails.length})\n- ${[...new Set(fails)].slice(0, 8).join('\n- ')}`); process.exit(1); }
console.log(`OK: ${moved.size} moved, and every token of App.tsx is as it was`);
