import { cp, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

if (!process.argv[2]) throw new Error('Tentukan direktori staging preview.');
const staging = resolve(process.argv[2]);
await mkdir(staging);
await cp('public', resolve(staging, 'public'), { recursive: true });
const config = JSON.parse(await readFile('firebase.json', 'utf8'));
await writeFile(resolve(staging, 'firebase.json'), JSON.stringify({ hosting: config.hosting }));
const publicPath = name => resolve(staging, 'public', name);
await copyFile('scripts/preview-firebase-client.mjs', publicPath('firebase-client.js'));
await rm(publicPath('firebase-config.json'));
await writeFile(publicPath('app-config.json'), JSON.stringify({ workspaceId: 'deaf'.padEnd(64, '0') }));
const index = await readFile(publicPath('index.html'), 'utf8');
await writeFile(publicPath('index.html'), index.replace('<body>', '<body><p class="banner">Preview dengan data demo. Perubahan hilang saat halaman dimuat ulang.</p>'));
