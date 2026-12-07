import { spawnSync } from 'node:child_process';

function run(command, args, capture = false) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
  return result.stdout?.trimEnd();
}

const message = process.argv.slice(2).join(' ').trim();
const branch = run('git', ['branch', '--show-current'], true);
if (!message || !branch || branch === 'main') {
  throw new Error('Gunakan branch kerja dan berikan pesan commit.');
}
const status = run('git', ['status', '--porcelain'], true);
if (!status || status.split('\n').some(line => line[0] === '?' || line[1] !== ' ')) {
  throw new Error('Stage perubahan yang akan diuji dan pastikan tidak ada perubahan lain di working tree.');
}
for (const test of ['check', 'test:ui', 'test:rules']) {
  run(process.execPath, [process.env.npm_execpath, 'run', test]);
}
run('git', ['commit', '-m', message]);
run('git', ['push', '-u', 'origin', branch]);
