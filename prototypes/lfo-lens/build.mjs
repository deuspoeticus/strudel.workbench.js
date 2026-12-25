// Puts everything into one file that opens with a double-click.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const { outputFiles } = await build({ entryPoints: ['src/main.js'], bundle: true, format: 'iife', minify: true, target: 'es2022', write: false });
const js = outputFiles[0].text.replaceAll('</script', '<\\/script');
writeFileSync('../../public/lfo-lens/index.html', readFileSync('src/page.html', 'utf8').replace('/*BUNDLE*/', () => js));
console.log('public/lfo-lens/index.html', (js.length / 1024).toFixed(0) + ' KB of script');
