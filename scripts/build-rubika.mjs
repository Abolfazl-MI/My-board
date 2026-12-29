// Bundles the TypeScript-only `rubika` client into an ES module Electron's main process can import().
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await build({
  entryPoints: [path.join(root, 'node_modules/rubika/client/index.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: path.join(root, 'src/main/vendor/rubika-client.mjs'),
  alias: { bun: path.join(root, 'scripts/bun-stub.js') },
  banner: {
    js: [
      '/* Bundled from rubika@1.2.9 (MIT) by scripts/build-rubika.mjs */',
      "import { createRequire as __mbCreateRequire } from 'node:module';",
      'const require = __mbCreateRequire(import.meta.url);',
    ].join('\n'),
  },
});
console.log('built src/main/vendor/rubika-client.mjs');
