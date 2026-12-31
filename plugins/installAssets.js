const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Expo uploads the staging pack because generated android/ is excluded from EAS.
exports.installAssets = function installAssets(root, assets) {
  const input = path.join(root, 'bundled-web');
  const index = JSON.parse(fs.readFileSync(path.join(input, 'index.json'), 'utf8'));
  for (const [key, meta] of Object.entries(index)) {
    if (key.includes('..') || !/^[\w./-]+$/.test(key) || key.startsWith('/')) throw Error(key);
    const src = path.join(input, 'web-assets', key);
    const dst = path.join(assets, 'web-assets', key);
    if (crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex') !== meta.hash)
      throw Error('Run npm run sync:assets to refresh ' + key);
    fs.mkdirSync(path.dirname(dst), {recursive:true});
    fs.copyFileSync(src, dst);
  }
  fs.writeFileSync(path.join(assets, 'wc-index.json'), JSON.stringify(index));
};
