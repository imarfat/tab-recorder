import { readFile, readdir, stat } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { join } from 'node:path';
const manifest = JSON.parse(await readFile('dist/manifest.json', 'utf8'));
assert.equal(manifest.manifest_version, 3);
assert.equal(manifest.minimum_chrome_version, '116');
assert.equal(manifest.background.type, 'module');
assert.equal(manifest.host_permissions, undefined);
assert.equal(manifest.content_scripts, undefined);
assert.deepEqual([...manifest.permissions].sort(), [
  'activeTab',
  'downloads',
  'favicon',
  'offscreen',
  'storage',
  'tabCapture',
  'unlimitedStorage',
]);
for (const file of [
  'LICENSE.txt',
  'popup.html',
  'offscreen.html',
  'recordings.html',
  'settings.html',
  'privacy.html',
  manifest.background.service_worker,
  ...Object.values(manifest.icons),
])
  assert.ok((await stat(join('dist', file))).size > 0, file);
const notices = (
  await readFile('dist/THIRD_PARTY_NOTICES.txt', 'utf8')
).replaceAll('\r\n', '\n');
for (const name of ['react', 'react-dom', 'scheduler', 'idb']) {
  const license = await readFile(join('node_modules', name, 'LICENSE'), 'utf8');
  assert.ok(
    notices.includes(license.trim().replaceAll('\r\n', '\n')),
    'Update third-party notice for ' + name,
  );
}
async function inspect(dir) {
  for (const file of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, file.name);
    if (file.isDirectory()) await inspect(path);
    else if (/\.(js|html|css)$/.test(file.name)) {
      const content = await readFile(path, 'utf8');
      assert.ok(
        !/<script[^>]+src=["']https?:/i.test(content),
        `Remote script in ${path}`,
      );
      assert.ok(!/\beval\s*\(/.test(content), `eval in ${path}`);
    }
  }
}
await inspect('dist');
console.log(
  'Verified MV3 manifest, permissions, entry points, icons, and bundled scripts.',
);
