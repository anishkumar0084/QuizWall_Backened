import * as admin from 'firebase-admin';
import fs from 'fs';
import { FIREBASE_SERVICE_ACCOUNT_PATH } from '../../config/data-paths';
import { logger } from '../../config/logger';
import { HttpError } from '../../utils/httpError';

function hasApp(): boolean {
  return admin.apps.length > 0;
}

export async function reinitializeFirebaseAdmin(obj: Record<string, unknown>): Promise<void> {
  if (!obj.project_id || !obj.private_key || !obj.client_email) {
    throw new HttpError(400, 'Invalid service account JSON (need project_id, private_key, client_email)');
  }
  while (admin.apps.length > 0) {
    const a = admin.apps[0];
    if (a) {
      await a.delete();
    }
  }
  admin.initializeApp({
    credential: admin.credential.cert(obj as admin.ServiceAccount),
  });
  logger.info(`Firebase Admin initialized for project ${String(obj.project_id)}`);
}

export async function tryInitFirebaseFromDisk(): Promise<boolean> {
  try {
    if (!fs.existsSync(FIREBASE_SERVICE_ACCOUNT_PATH)) {
      return false;
    }
    const raw = fs.readFileSync(FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    await reinitializeFirebaseAdmin(parsed);
    return true;
  } catch (e) {
    logger.warn(`Could not load Firebase service account from disk: ${e}`);
    return false;
  }
}

export function isFcmAdminReady(): boolean {
  return hasApp();
}

export async function sendTopicNotification(
  topic: string,
  title: string,
  body: string,
  data: Record<string, string> = {}
): Promise<string> {
  if (!hasApp()) {
    throw new HttpError(503, 'FCM not configured — upload Firebase service account JSON in Admin → Settings');
  }
  const clean = topic.replace(/^\/topics\//, '').trim();
  if (!clean) {
    throw new HttpError(400, 'topic required');
  }
  const messaging = admin.messaging();
  return messaging.send({
    topic: clean,
    notification: { title, body },
    data,
    android: { priority: 'high' },
    apns: { payload: { aps: { sound: 'default' } } },
  });
}
