import { spawnSync } from 'node:child_process';

process.env.RUN_INTEGRATION_TESTS = 'true';

const result = spawnSync('npx', ['vitest', 'run'], {
  stdio: 'inherit',
  shell: true,
  env: process.env,
});

process.exit(result.status ?? 1);
