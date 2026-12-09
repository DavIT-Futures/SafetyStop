// Lists texts passed to tr()/plural() that have no English translation in
// src/i18n/en.json (and translations no longer used). Usage:
//   node scripts/i18n_check.mjs            report
//   node scripts/i18n_check.mjs --missing  print missing keys as JSON
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const require = createRequire(join(root, 'package.json'));
const { parse } = require('@babel/parser');
const traverse = require('@babel/traverse').default;

const files = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });

const used = new Set();
for (const file of files(join(root, 'src'))) {
  const src = readFileSync(file, 'utf8');
  if (!/\b(tr|plural)\(/.test(src)) continue;
  const ast = parse(src, { sourceType: 'module', plugins: ['typescript', 'jsx'] });
  traverse(ast, {
    CallExpression(path) {
      const c = path.node.callee;
      if (c.type !== 'Identifier') return;
      const args = c.name === 'tr' ? path.node.arguments.slice(0, 1) : c.name === 'plural' ? path.node.arguments.slice(1) : [];
      for (const a of args) if (a.type === 'StringLiteral') used.add(a.value);
    },
  });
}
const en = JSON.parse(readFileSync(join(root, 'src/i18n/en.json'), 'utf8'));
const missing = [...used].filter((k) => !(k in en)).sort();
const unused = Object.keys(en).filter((k) => !used.has(k));
if (process.argv.includes('--missing')) {
  console.log(JSON.stringify(missing, null, 1));
} else {
  console.log(`${used.size} texts, ${missing.length} without English, ${unused.length} unused translations`);
  for (const k of missing) console.log(`  missing: ${JSON.stringify(k)}`);
  for (const k of unused) console.log(`  unused: ${JSON.stringify(k)}`);
  if (missing.length) process.exitCode = 1;
}
