// Single-container entrypoint for hosts that give one free service (Hugging Face Spaces, Koyeb, ...).
// Brings the database up to date, then runs the API on 127.0.0.1:API_PORT and the web app on PORT.
// The web app proxies /api to the API, so only PORT is public. If either process exits, so does the container.
import { spawn, spawnSync } from 'node:child_process';

const apiPort = process.env.API_PORT ?? '4000';
const webPort = process.env.PORT ?? '7860';
const heap = process.env.CHILD_MAX_OLD_SPACE_MB ?? '256';
const apiDir = process.env.API_DIR ?? '/repo/apps/api';
const webDir = process.env.WEB_DIR ?? '/web';

function runOnce(script) {
  const result = spawnSync('node', [script], { cwd: apiDir, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// Migrations and the seed are idempotent, so every start is safe.
runOnce('dist/db/migrate.js');
runOnce('dist/db/seed.js');

const children = [
  spawn('node', [`--max-old-space-size=${heap}`, 'dist/main.js'], {
    cwd: apiDir,
    stdio: 'inherit',
    env: { ...process.env, PORT: apiPort },
  }),
  spawn('node', [`--max-old-space-size=${heap}`, 'apps/web/server.js'], {
    cwd: webDir,
    stdio: 'inherit',
    env: { ...process.env, PORT: webPort, HOSTNAME: '0.0.0.0' },
  }),
];

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  setTimeout(() => process.exit(code), 5000).unref();
}

for (const child of children) child.on('exit', (code) => stop(code ?? 1));
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => stop(0));
