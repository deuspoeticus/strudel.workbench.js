import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [svelte()],
  // Relative asset paths, so the build also works from a subfolder.
  base: './',
  // The Strudel packages make the bundle large; that is expected here.
  build: { chunkSizeWarningLimit: 2500 },
});
