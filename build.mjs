// Bundles src/ + three.js into one self-contained index.html (playable offline, easy to host).
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const entry = process.argv[2] || 'src/main.js';
const out = process.argv[3] || 'index.html';
const r = await build({ entryPoints: [entry], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const tpl = readFileSync('src/template.html', 'utf8');
writeFileSync(out, tpl.replace('/*__BUNDLE__*/', () => js));
console.log(`built ${out} (${(js.length / 1024).toFixed(0)} KB js)`);
