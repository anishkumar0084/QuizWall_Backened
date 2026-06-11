/**
 * Frees the API port before dev/restart so EADDRINUSE does not block nodemon on Windows.
 * Reads PORT from .env (same as the app).
 */
const { execSync } = require('child_process');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const port = parseInt(process.env.PORT || '3000', 10);
if (!Number.isFinite(port) || port < 1 || port > 65535) {
  console.error(`free-port: invalid PORT "${process.env.PORT}"`);
  process.exit(1);
}

function collectListeningPidsWin() {
  const pids = new Set();
  let out;
  try {
    out = execSync(`netstat -ano | findstr :${port}`, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] });
  } catch {
    return pids;
  }
  for (const line of out.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 5 || parts[3] !== 'LISTENING') continue;
    const portMatch = parts[1].match(/:(\d+)$/);
    if (!portMatch || parseInt(portMatch[1], 10) !== port) continue;
    const pid = parts[parts.length - 1];
    if (pid && pid !== '0') pids.add(pid);
  }
  return pids;
}

function collectListeningPidsUnix() {
  const pids = new Set();
  try {
    const out = execSync(`lsof -nP -iTCP:${port} -sTCP:LISTEN -t 2>/dev/null`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
      shell: true,
    });
    for (const pid of out.split(/\s+/).filter(Boolean)) pids.add(pid);
  } catch {
    // nothing listening
  }
  return pids;
}

const pids = process.platform === 'win32' ? collectListeningPidsWin() : collectListeningPidsUnix();
const selfPid = String(process.pid);

for (const pid of pids) {
  if (pid === selfPid) continue;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /PID ${pid} /F`, { stdio: 'ignore' });
    } else {
      execSync(`kill -9 ${pid}`, { stdio: 'ignore' });
    }
    console.log(`[free-port] Stopped PID ${pid} on port ${port}`);
  } catch {
    // already gone
  }
}
