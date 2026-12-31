import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const web = resolve(process.argv[2] || join(root, '../Wizards-Chess/public'));
const revisions = readFileSync(join(web, '../src/constants/gameAssets.ts'), 'utf8');
const queries = new Map([...revisions.matchAll(/['"]\/([^?'"]+)\?([^'"]+)['"]/g)].map(m => [m[1], m[2]]));
const bundle = join(root, 'bundled-web');
const files = {};
let bytes = 0;
function visit(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const key = relative(web, path).replaceAll('\\', '/');
    if (entry.isDirectory()) { visit(path); continue; }
    if (!entry.isFile() || !/\.(glb|gltf|ktx2|wasm|bin|hdr|mp3|wav|ogg|m4a|aac|webp|png)$/i.test(key)) continue;
    // Web UI images can change on any release. Only package actual game textures.
    if (/\.(webp|png)$/i.test(key) && !/^(chamber|textures|models)\//.test(key)) continue;
    const data = readFileSync(path);
    const hash = createHash('sha256').update(data).digest('hex');
    const dest = join(bundle, 'web-assets', key);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(path, dest);
    files[key] = { hash, query: queries.get(key) || '' };
    bytes += data.length;
  }
}
visit(web);
if (!files['draco/draco_decoder.wasm'] || !Object.keys(files).some(k => k.endsWith('.glb')))
  throw Error('Incomplete WebGL asset pack');
writeFileSync(join(bundle, 'index.json'), JSON.stringify(files, null, 2) + '\n');
const android = join(root, 'android/app/src/main');
if (existsSync(android)) {
  const { installAssets } = await import('../plugins/installAssets.js');
  installAssets(root, join(android, 'assets'));
}
console.log(Object.keys(files).length + ' assets, ' + (bytes / 1048576).toFixed(2) + ' MiB');
