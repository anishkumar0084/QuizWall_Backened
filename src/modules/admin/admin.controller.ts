import fs from 'fs';
import { Response } from 'express';
import { ensureDataDirectory, FIREBASE_SERVICE_ACCOUNT_PATH } from '../../config/data-paths';
import { AuthenticatedRequest } from '../../types';
import { success } from '../../utils/response.util';
import { remoteConfigService } from '../config/remote-config.service';
import * as fcmAdmin from '../notifications/fcm-admin.service';
import { quizService } from '../quiz/quiz.service';
import { adminService } from './admin.service';

export async function getDashboard(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await adminService.getDashboardStats();
  success(res, data);
}

export async function listCategories(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await adminService.getAllCategories();
  success(res, data);
}

export async function listStudyGoals(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await adminService.listStudyGoals();
  success(res, data);
}

export async function patchStudyGoal(req: AuthenticatedRequest, res: Response): Promise<void> {
  const slug = String(req.params.slug || '').trim();
  if (!slug) {
    res.status(400).json({ success: false, message: 'slug required' });
    return;
  }
  const b = req.body as Record<string, unknown>;
  let sortOrder: number | undefined;
  if (typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder)) {
    sortOrder = b.sortOrder;
  } else if (typeof b.sortOrder === 'string' && b.sortOrder.trim()) {
    const n = parseInt(b.sortOrder, 10);
    if (Number.isFinite(n)) sortOrder = n;
  }
  const data = await adminService.patchStudyGoal(slug, {
    name: typeof b.name === 'string' ? b.name : undefined,
    nameHindi: b.nameHindi === null ? null : typeof b.nameHindi === 'string' ? b.nameHindi : undefined,
    description: b.description === null ? null : typeof b.description === 'string' ? b.description : undefined,
    isActive: typeof b.isActive === 'boolean' ? b.isActive : undefined,
    sortOrder,
  });
  success(res, data, 'Updated');
}

export async function getUsers(req: AuthenticatedRequest, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10)));
  const search = String(req.query.search || '');
  const data = await adminService.getUsers(page, limit, search);
  success(res, data);
}

export async function listFriendChallenges(req: AuthenticatedRequest, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10)));
  const search = String(req.query.search || '');
  const data = await adminService.listFriendChallenges(page, limit, search);
  success(res, data);
}

export async function toggleUser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const row = await adminService.toggleUser(req.params.id);
  success(res, row, 'Updated');
}

/** Support-only: PATCH name / targetExam, or `{ clearAvatar: true }`. */
export async function patchUserProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = String(req.params.id || '').trim();
  const b = req.body as Record<string, unknown>;
  const row = await adminService.patchUserProfileSupport(id, {
    name: typeof b.name === 'string' ? b.name : undefined,
    targetExam: typeof b.targetExam === 'string' ? b.targetExam : undefined,
    clearAvatar: b.clearAvatar === true,
  });
  success(res, row, 'Updated');
}

export async function generateQuestions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { categoryId, count, difficulty, language } = req.body as {
    categoryId: string;
    count: number;
    difficulty: string;
    language?: 'en' | 'hi';
  };
  const data = await adminService.generateAIQuestions(
    categoryId,
    count || 10,
    difficulty || 'medium',
    language || 'en'
  );
  success(res, data, 'Generated', 201);
}

export async function listQuestions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const categoryId = String(req.query.categoryId || '');
  if (!categoryId) {
    res.status(400).json({ success: false, message: 'categoryId required' });
    return;
  }
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10)));
  const difficulty = req.query.difficulty ? String(req.query.difficulty) : undefined;
  const data = await adminService.getQuestions(categoryId, page, limit, difficulty);
  success(res, data);
}

export async function removeQuestion(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await adminService.deleteQuestion(req.params.id);
  success(res, data);
}

/** Pre-generate today's daily quiz via Gemini (cron or manual). Idempotent if cache already full. */
export async function warmDailyChallenge(_req: AuthenticatedRequest, res: Response): Promise<void> {
  await quizService.warmDailyChallengeCache();
  success(res, { warmed: true }, 'Daily cache refreshed');
}

export async function getRemoteSettings(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const row = await remoteConfigService.getRow();
  success(res, {
    adsEnabled: row.ads_enabled,
    bannerUnitId: row.admob_banner_unit_id,
    rewardedUnitId: row.admob_rewarded_unit_id,
    interstitialUnitId: row.admob_interstitial_unit_id,
    defaultFcmTopic: row.default_fcm_topic,
  });
}

export async function putRemoteSettings(req: AuthenticatedRequest, res: Response): Promise<void> {
  const b = req.body as Record<string, unknown>;
  const patch: Parameters<typeof remoteConfigService.update>[0] = {};
  if (typeof b.adsEnabled === 'boolean') patch.adsEnabled = b.adsEnabled;
  if (typeof b.bannerUnitId === 'string') patch.bannerUnitId = b.bannerUnitId;
  if (typeof b.rewardedUnitId === 'string') patch.rewardedUnitId = b.rewardedUnitId;
  if (typeof b.interstitialUnitId === 'string') patch.interstitialUnitId = b.interstitialUnitId;
  if (typeof b.defaultFcmTopic === 'string') patch.defaultFcmTopic = b.defaultFcmTopic.trim();
  const row = await remoteConfigService.update(patch);
  success(
    res,
    {
      adsEnabled: row.ads_enabled,
      bannerUnitId: row.admob_banner_unit_id,
      rewardedUnitId: row.admob_rewarded_unit_id,
      interstitialUnitId: row.admob_interstitial_unit_id,
      defaultFcmTopic: row.default_fcm_topic,
    },
    'Settings saved'
  );
}

export async function postFirebaseCredentials(req: AuthenticatedRequest, res: Response): Promise<void> {
  const body = req.body as Record<string, unknown>;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.status(400).json({ success: false, message: 'Paste full service account JSON object in body' });
    return;
  }
  ensureDataDirectory();
  await fcmAdmin.reinitializeFirebaseAdmin(body);
  fs.writeFileSync(FIREBASE_SERVICE_ACCOUNT_PATH, JSON.stringify(body, null, 2), { mode: 0o600 });
  success(
    res,
    { saved: true, projectId: body.project_id },
    'Firebase Admin credentials saved — FCM broadcast enabled'
  );
}

export async function getFirebaseStatus(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const filePresent = fs.existsSync(FIREBASE_SERVICE_ACCOUNT_PATH);
  let projectId: string | null = null;
  if (filePresent) {
    try {
      const j = JSON.parse(fs.readFileSync(FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8')) as { project_id?: string };
      projectId = j.project_id ?? null;
    } catch {
      projectId = null;
    }
  }
  success(res, {
    configured: fcmAdmin.isFcmAdminReady(),
    filePresent,
    projectId,
  });
}

export async function postBroadcastNotification(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { title, body, topic, route } = req.body as {
    title?: string;
    body?: string;
    topic?: string;
    route?: string;
  };
  if (!title?.trim() || !body?.trim()) {
    res.status(400).json({ success: false, message: 'title and body required' });
    return;
  }
  const row = await remoteConfigService.getRow();
  const topicName = (topic || row.default_fcm_topic || 'quizwala_general').trim();
  const data: Record<string, string> = {};
  if (route?.trim()) {
    data.route = route.trim();
  }
  const messageId = await fcmAdmin.sendTopicNotification(topicName, title.trim(), body.trim(), data);
  success(res, { messageId, topic: topicName }, 'Notification sent');
}
