import fs from 'fs';
import { Response } from 'express';
import { ensureDataDirectory, FIREBASE_SERVICE_ACCOUNT_PATH } from '../../config/data-paths';
import { AuthenticatedRequest } from '../../types';
import { success } from '../../utils/response.util';
import { remoteConfigService } from '../config/remote-config.service';
import * as fcmAdmin from '../notifications/fcm-admin.service';
import { aiQuotaService } from '../ai/ai-quota.service';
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

export async function createStudyGoal(req: AuthenticatedRequest, res: Response): Promise<void> {
  const b = req.body as Record<string, unknown>;
  const sortOrder =
    typeof b.sortOrder === 'number'
      ? b.sortOrder
      : typeof b.sortOrder === 'string'
        ? parseInt(b.sortOrder, 10)
        : undefined;
  const data = await adminService.createStudyGoal({
    slug: String(b.slug ?? ''),
    name: String(b.name ?? ''),
    nameHindi: b.nameHindi === null ? null : typeof b.nameHindi === 'string' ? b.nameHindi : undefined,
    description:
      b.description === null ? null : typeof b.description === 'string' ? b.description : undefined,
    sortOrder: Number.isFinite(sortOrder) ? sortOrder : undefined,
  });
  success(res, data, 'Created', 201);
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

export async function deleteUser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = String(req.params.id || '').trim();
  if (!id) {
    res.status(400).json({ success: false, message: 'User ID is required' });
    return;
  }
  const row = await adminService.deleteUser(id);
  success(res, row, 'Deleted');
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
  await aiQuotaService.consumeAdminGenerationSlot(req.user!.userId);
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
  const statusRaw = String(req.query.status || 'all');
  const status =
    statusRaw === 'active' || statusRaw === 'inactive' ? statusRaw : ('all' as const);
  const search = req.query.search ? String(req.query.search) : undefined;
  const data = await adminService.getQuestions(categoryId, page, limit, difficulty, status, search);
  success(res, data);
}

export async function createQuestion(req: AuthenticatedRequest, res: Response): Promise<void> {
  const b = req.body as Record<string, unknown>;
  const data = await adminService.createQuestion({
    categoryId: String(b.categoryId ?? ''),
    question: String(b.question ?? ''),
    optionA: String(b.optionA ?? ''),
    optionB: String(b.optionB ?? ''),
    optionC: String(b.optionC ?? ''),
    optionD: String(b.optionD ?? ''),
    correctOption: String(b.correctOption ?? ''),
    difficulty: typeof b.difficulty === 'string' ? b.difficulty : undefined,
    language: typeof b.language === 'string' ? b.language : undefined,
    explanation: typeof b.explanation === 'string' ? b.explanation : null,
  });
  success(res, data, 'Created', 201);
}

export async function bulkCreateQuestions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const b = req.body as {
    categoryId?: string;
    questions?: Array<{
      question: string;
      optionA: string;
      optionB: string;
      optionC: string;
      optionD: string;
      correctOption: string;
      difficulty?: string;
      language?: string;
      explanation?: string | null;
    }>;
  };
  if (!b.categoryId || !Array.isArray(b.questions) || b.questions.length === 0) {
    res.status(400).json({ success: false, message: 'categoryId and non-empty questions array are required' });
    return;
  }
  const data = await adminService.bulkCreateQuestions({
    categoryId: String(b.categoryId),
    questions: b.questions,
  });
  success(res, data, 'Questions uploaded successfully', 201);
}

export async function updateQuestion(req: AuthenticatedRequest, res: Response): Promise<void> {
  const b = req.body as Record<string, unknown>;
  const data = await adminService.updateQuestion(String(req.params.id), {
    categoryId: typeof b.categoryId === 'string' ? b.categoryId : undefined,
    question: typeof b.question === 'string' ? b.question : undefined,
    optionA: typeof b.optionA === 'string' ? b.optionA : undefined,
    optionB: typeof b.optionB === 'string' ? b.optionB : undefined,
    optionC: typeof b.optionC === 'string' ? b.optionC : undefined,
    optionD: typeof b.optionD === 'string' ? b.optionD : undefined,
    correctOption: typeof b.correctOption === 'string' ? b.correctOption : undefined,
    difficulty: typeof b.difficulty === 'string' ? b.difficulty : undefined,
    language: typeof b.language === 'string' ? b.language : undefined,
    explanation:
      b.explanation === null
        ? null
        : typeof b.explanation === 'string'
          ? b.explanation
          : undefined,
  });
  success(res, data, 'Updated');
}

export async function restoreQuestion(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await adminService.restoreQuestion(String(req.params.id));
  success(res, data, 'Restored');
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
  success(res, remoteConfigService.toAdminDto(row));
}

export async function putRemoteSettings(req: AuthenticatedRequest, res: Response): Promise<void> {
  const b = req.body as Record<string, unknown>;
  const patch: Parameters<typeof remoteConfigService.update>[0] = {};
  if (typeof b.adsEnabled === 'boolean') patch.adsEnabled = b.adsEnabled;
  if (typeof b.geminiApiKey === 'string') patch.geminiApiKey = b.geminiApiKey;
  if (typeof b.bannerAdsEnabled === 'boolean') patch.bannerAdsEnabled = b.bannerAdsEnabled;
  if (typeof b.interstitialAdsEnabled === 'boolean') patch.interstitialAdsEnabled = b.interstitialAdsEnabled;
  if (typeof b.rewardedAdsEnabled === 'boolean') patch.rewardedAdsEnabled = b.rewardedAdsEnabled;
  if (typeof b.bannerUnitId === 'string') patch.bannerUnitId = b.bannerUnitId;
  if (typeof b.rewardedUnitId === 'string') patch.rewardedUnitId = b.rewardedUnitId;
  if (typeof b.interstitialUnitId === 'string') patch.interstitialUnitId = b.interstitialUnitId;
  if (typeof b.interstitialEveryNQuizzes === 'number') patch.interstitialEveryNQuizzes = b.interstitialEveryNQuizzes;
  if (typeof b.premiumSubscriptionEnabled === 'boolean') patch.premiumSubscriptionEnabled = b.premiumSubscriptionEnabled;
  if (typeof b.globalSearchEnabled === 'boolean') patch.globalSearchEnabled = b.globalSearchEnabled;
  if (typeof b.battleEnabled === 'boolean') patch.battleEnabled = b.battleEnabled;
  if (typeof b.friendChallengesEnabled === 'boolean') patch.friendChallengesEnabled = b.friendChallengesEnabled;
  if (typeof b.questsEnabled === 'boolean') patch.questsEnabled = b.questsEnabled;
  if (typeof b.shopEnabled === 'boolean') patch.shopEnabled = b.shopEnabled;
  if (typeof b.maintenanceMode === 'boolean') patch.maintenanceMode = b.maintenanceMode;
  if (typeof b.maintenanceMessage === 'string') patch.maintenanceMessage = b.maintenanceMessage;
  if (typeof b.minAppVersionAndroid === 'string') patch.minAppVersionAndroid = b.minAppVersionAndroid.trim();
  if (typeof b.minAppVersionIos === 'string') patch.minAppVersionIos = b.minAppVersionIos.trim();
  if (typeof b.forceUpdateUrl === 'string') patch.forceUpdateUrl = b.forceUpdateUrl.trim();
  if (typeof b.dailyRewardGems === 'number') patch.dailyRewardGems = b.dailyRewardGems;
  if (typeof b.rewardedAdGems === 'number') patch.rewardedAdGems = b.rewardedAdGems;
  if (typeof b.rewardedAdMaxPerDay === 'number') patch.rewardedAdMaxPerDay = b.rewardedAdMaxPerDay;
  if (typeof b.livesMax === 'number') patch.livesMax = b.livesMax;
  if (typeof b.lifeRefillMinutes === 'number') patch.lifeRefillMinutes = b.lifeRefillMinutes;
  if (typeof b.anonymousQuizLimit === 'number') patch.anonymousQuizLimit = b.anonymousQuizLimit;
  if (typeof b.announcementEnabled === 'boolean') patch.announcementEnabled = b.announcementEnabled;
  if (typeof b.announcementTitle === 'string') patch.announcementTitle = b.announcementTitle;
  if (typeof b.announcementBody === 'string') patch.announcementBody = b.announcementBody;
  if (typeof b.announcementRoute === 'string') patch.announcementRoute = b.announcementRoute.trim();
  if (typeof b.defaultFcmTopic === 'string') patch.defaultFcmTopic = b.defaultFcmTopic.trim();
  if (typeof b.razorpayEnabled === 'boolean') patch.razorpayEnabled = b.razorpayEnabled;
  if (typeof b.razorpayKeyId === 'string') patch.razorpayKeyId = b.razorpayKeyId.trim();
  if (typeof b.razorpayKeySecret === 'string') patch.razorpayKeySecret = b.razorpayKeySecret;
  if (typeof b.razorpayWebhookSecret === 'string') patch.razorpayWebhookSecret = b.razorpayWebhookSecret;
  if (typeof b.checkoutBaseUrl === 'string') patch.checkoutBaseUrl = b.checkoutBaseUrl.trim();
  if (typeof b.googlePlayIapEnabled === 'boolean') patch.googlePlayIapEnabled = b.googlePlayIapEnabled;
  if (typeof b.appleIapEnabled === 'boolean') patch.appleIapEnabled = b.appleIapEnabled;
  if (typeof b.paymentsTestMode === 'boolean') patch.paymentsTestMode = b.paymentsTestMode;
  if (typeof b.revenuecatEnabled === 'boolean') patch.revenuecatEnabled = b.revenuecatEnabled;
  if (typeof b.revenuecatApiKeyAndroid === 'string') patch.revenuecatApiKeyAndroid = b.revenuecatApiKeyAndroid.trim();
  if (typeof b.revenuecatApiKeyIos === 'string') patch.revenuecatApiKeyIos = b.revenuecatApiKeyIos.trim();
  if (typeof b.revenuecatEntitlementId === 'string') patch.revenuecatEntitlementId = b.revenuecatEntitlementId.trim();
  if (typeof b.telegramEnabled === 'boolean') patch.telegramEnabled = b.telegramEnabled;
  if (typeof b.telegramUrl === 'string') patch.telegramUrl = b.telegramUrl.trim();
  if (typeof b.telegramTitle === 'string') patch.telegramTitle = b.telegramTitle.trim();
  if (typeof b.telegramSubtitle === 'string') patch.telegramSubtitle = b.telegramSubtitle.trim();
  if (typeof b.shareAppUrl === 'string') patch.shareAppUrl = b.shareAppUrl.trim();
  if (typeof b.dailyFreeQuestionsLimit === 'number') patch.dailyFreeQuestionsLimit = Math.max(5, Math.floor(b.dailyFreeQuestionsLimit));
  if (typeof b.dailyFreeBattlesLimit === 'number') patch.dailyFreeBattlesLimit = Math.max(1, Math.floor(b.dailyFreeBattlesLimit));
  if (typeof b.adFreeGraceDays === 'number') patch.adFreeGraceDays = Math.max(0, Math.floor(b.adFreeGraceDays));
  if (Array.isArray(b.gemPacks)) patch.gemPacksJson = b.gemPacks as NonNullable<typeof patch.gemPacksJson>;
  if (Array.isArray(b.subscriptionPlans)) {
    patch.subscriptionPlansJson = b.subscriptionPlans as NonNullable<typeof patch.subscriptionPlansJson>;
  }
  const row = await remoteConfigService.update(patch);
  success(res, remoteConfigService.toAdminDto(row), 'Settings saved');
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
  const topicName = (topic || row.default_fcm_topic || 'nebulaquiz_general').trim();
  const data: Record<string, string> = {};
  if (route?.trim()) {
    data.route = route.trim();
  }
  const messageId = await fcmAdmin.sendTopicNotification(topicName, title.trim(), body.trim(), data);
  success(res, { messageId, topic: topicName }, 'Notification sent');
}

export async function postUserNotification(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { userId, title, body, route } = req.body as {
    userId?: string;
    title?: string;
    body?: string;
    route?: string;
  };
  if (!userId?.trim() || !title?.trim() || !body?.trim()) {
    res.status(400).json({ success: false, message: 'userId, title and body required' });
    return;
  }
  const data: Record<string, string> = {};
  if (route?.trim()) {
    data.route = route.trim();
  }
  await fcmAdmin.sendNotificationToUser(userId.trim(), title.trim(), body.trim(), data);
  success(res, null, 'Notification sent to user');
}

export async function getSuspiciousLogs(req: AuthenticatedRequest, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10)));
  const data = await adminService.getSuspiciousLogs(page, limit);
  success(res, data);
}

export async function autonomousSync(req: AuthenticatedRequest, res: Response): Promise<void> {
  const result = await adminService.autonomousSync();
  success(res, result, 'Autonomous admin sync completed');
}

export async function getLeaderboard(req: AuthenticatedRequest, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '25'), 10)));
  const targetExam = typeof req.query.targetExam === 'string' ? req.query.targetExam : '';
  const search = typeof req.query.search === 'string' ? req.query.search : '';

  const data = await adminService.getAdminLeaderboard(page, limit, targetExam, search);
  success(res, data);
}

export async function rewardLeaderboardUser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { userId, gems, bonusScore, note } = req.body as {
    userId?: string;
    gems?: number;
    bonusScore?: number;
    note?: string;
  };
  if (!userId?.trim()) {
    res.status(400).json({ success: false, message: 'userId is required' });
    return;
  }
  const data = await adminService.rewardLeaderboardUser(userId.trim(), {
    gems: gems ? Number(gems) : 0,
    bonusScore: bonusScore ? Number(bonusScore) : 0,
    note: note?.trim(),
  });
  success(res, data, 'User rewarded successfully');
}

export async function resetLeaderboardUserScore(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { userId, reason } = req.body as {
    userId?: string;
    reason?: string;
  };
  if (!userId?.trim()) {
    res.status(400).json({ success: false, message: 'userId is required' });
    return;
  }
  const data = await adminService.resetLeaderboardUserScore(userId.trim(), reason?.trim());
  success(res, data, 'User score reset successfully');
}
