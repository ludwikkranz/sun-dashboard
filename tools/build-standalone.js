#!/usr/bin/env node
// Bundles a layout into ONE self-contained HTML file (CSS + JS inlined), for opening straight from a
// phone's Files app / downloads, where sibling files can't be loaded.  usage: node tools/build-standalone.js [c.html] [out]
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const src = process.argv[2] || 'c.html';
const out = process.argv[3] || path.join(ROOT, 'dist', 'maroubra.html');
let html = fs.readFileSync(path.join(ROOT, src), 'utf8');
html = html.replace(/<link rel="manifest"[^>]*>\n?/, '');
html = html.replace(/<link rel="stylesheet" href="(css\/[^"]+)">/g, (m, f) => `<style>\n${fs.readFileSync(path.join(ROOT, f), 'utf8')}</style>`);
html = html.replace(/<script src="(js\/[^"]+)"><\/script>/g, (m, f) => {
  const js = fs.readFileSync(path.join(ROOT, f), 'utf8');
  if (/<\/script/i.test(js)) throw new Error(f + ' contains </script');
  return `<script>\n${js}</script>`;
});
const left = html.match(/(href|src)="(?!https?:|#|data:)[^"]+"/g);
if (left) throw new Error('unbundled local references: ' + left.join(', '));
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`${out} (${(html.length / 1024).toFixed(0)} KB)`);
