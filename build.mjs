// Bundles src/ + three.js into one self-contained index.html (playable offline, easy to host).
// The interface fonts (subset woff2 files in src/fonts, SIL OFL 1.1) are inlined as base64 @font-face rules.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const entry = process.argv[2] || 'src/main.js';
const out = process.argv[3] || 'index.html';
const r = await build({ entryPoints: [entry], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const FONTS = [
  ['Grenze Gotisch', 'grenze-gotisch.woff2', '100 900', 'normal'],
  ['Cormorant SC', 'cormorant-sc-700.woff2', '700', 'normal'],
  ['Alegreya', 'alegreya.woff2', '400 900', 'normal'],
  ['Alegreya', 'alegreya-italic.woff2', '400 900', 'italic'],
];
const fontCss = '/* Fonts: Grenze Gotisch (c) 2020 The Grenze Gotisch Project Authors; Cormorant SC (c) 2015 The Cormorant Project Authors; ' +
  'Alegreya (c) 2011 The Alegreya Project Authors. Subset; SIL Open Font License 1.1 (see src/fonts/OFL.txt, https://openfontlicense.org) */\n' +
  FONTS.map(([family, file, weight, style]) => `@font-face{font-family:'${family}';src:url(data:font/woff2;base64,${readFileSync('src/fonts/' + file).toString('base64')}) format('woff2');font-weight:${weight};font-style:${style};font-display:block}`).join('\n');
const tpl = readFileSync('src/template.html', 'utf8');
writeFileSync(out, tpl.replace('/*__FONTS__*/', () => fontCss).replace('/*__BUNDLE__*/', () => js));
console.log(`built ${out} (${(js.length / 1024).toFixed(0)} KB js, ${(fontCss.length / 1024).toFixed(0)} KB fonts)`);
