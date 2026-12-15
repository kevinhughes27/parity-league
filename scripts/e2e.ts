// Runs the Playwright tests. If the dev server is already listening on :5173,
// reuse it (and its dev league). Otherwise build the production app up front
// so the build output is visible, then let Playwright serve it.

import { spawnSync } from 'node:child_process';
import { connect } from 'node:net';

const DEV_PORT = 5173;

function portOpen(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const socket = connect({ port, host: 'localhost' });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

async function main() {
  const args = process.argv.slice(2);
  const env = { ...process.env };
  delete env.E2E_DEV;
  delete env.E2E_BUILT;

  if (await portOpen(DEV_PORT)) {
    console.log(`Reusing the dev server on :${DEV_PORT}`);
    env.E2E_DEV = '1';
  } else {
    const build = spawnSync('vite', ['build'], { stdio: 'inherit', env });
    if (build.error) throw build.error;
    if (build.status !== 0) process.exit(build.status ?? 1);
    env.E2E_BUILT = '1';
  }

  const test = spawnSync('playwright', ['test', '-c', 'e2e', ...args], {
    stdio: 'inherit',
    env,
  });
  if (test.error) throw test.error;
  process.exit(test.status ?? 1);
}

await main();
