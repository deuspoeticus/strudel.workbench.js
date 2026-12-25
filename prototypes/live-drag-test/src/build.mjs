// npm install && node build.mjs  ->  public/live-drag-test/index.html (one file, works offline)
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
const { outputFiles } = await build({
  entryPoints: ['main.js'], bundle: true, minify: true, keepNames: true, format: 'iife', write: false,
  charset: 'ascii', define: { 'import.meta.url': 'document.baseURI' },
});
const js = outputFiles[0].text.replaceAll('</script', '<\\/script');
const page = await readFile('page.html', 'utf8');
await writeFile('../../../public/live-drag-test/index.html', page.replace('/*BUNDLE*/', () => js));
