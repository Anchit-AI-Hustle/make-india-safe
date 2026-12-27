// Puts the model files and the WebAssembly runtime beside the app, so nothing is loaded from another company's server.
import { copyFile, mkdir, rm, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), out = join(here, '../public/engine/v1'), models = join(here, '../../../packages/engine/models');
const ort = dirname(createRequire(import.meta.url).resolve('onnxruntime-web/wasm'));
const files = [...['dfine-nano.onnx', 'dinov2-small-int8.onnx', 'yamnet.onnx', 'heads.json'].map((f) => join(models, f)), ...['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'].map((f) => join(ort, f))];
await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });
for (const f of files) {
  if ((await stat(f)).size > 25 * 1024 * 1024) throw new Error(`${f} is over Cloudflare's 25 MiB limit for one file.`);
  await copyFile(f, join(out, f.split('/').pop()));
}
