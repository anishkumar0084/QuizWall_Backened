import fs from 'fs';
import path from 'path';

/** Service account JSON for FCM (admin upload). Gitignored — see /data/.gitkeep */
export const FIREBASE_SERVICE_ACCOUNT_PATH = path.join(process.cwd(), 'data', 'firebase-service-account.json');

export function ensureDataDirectory(): void {
  const dir = path.dirname(FIREBASE_SERVICE_ACCOUNT_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
