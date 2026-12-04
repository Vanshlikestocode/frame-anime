import { build } from 'esbuild';
import { cp, rm } from 'node:fs/promises';

await rm('public/build', { recursive: true, force: true });
await build({
  entryPoints: ['src/main.js'], outdir: 'public/build', bundle: true, splitting: true,
  format: 'esm', minify: true, target: ['safari16', 'chrome110'], logLevel: 'info',
});
// MediaPipe loads its wasm at runtime; serve it ourselves instead of from a CDN.
await cp('node_modules/@mediapipe/tasks-vision/wasm', 'public/wasm', { recursive: true });
