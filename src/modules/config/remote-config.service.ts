import { config } from '../../config/env';
import { query } from '../../config/database';
import {
  DEFAULT_GEM_PACKS,
  DEFAULT_PLANS,
  parseGemPacks,
  parsePlans,
} from '../payments/payment.config.util';
import type { GemPackConfig, SubscriptionPlanConfig } from '../payments/payment.types';

export interface RemoteConfigRow {
  ads_enabled: boolean;
  admob_banner_unit_id: string;
  admob_rewarded_unit_id: string;
  admob_interstitial_unit_id: string;
  default_fcm_topic: string;
  banner_ads_enabled: boolean;
  interstitial_ads_enabled: boolean;
  rewarded_ads_enabled: boolean;
  interstitial_every_n_quizzes: number;
  premium_subscription_enabled: boolean;
  global_search_enabled: boolean;
  battle_enabled: boolean;
  friend_challenges_enabled: boolean;
  quests_enabled: boolean;
  shop_enabled: boolean;
  maintenance_mode: boolean;
  maintenance_message: string;
  min_app_version_android: string;
  min_app_version_ios: string;
  force_update_url: string;
  daily_reward_gems: number;
  rewarded_ad_gems: number;
  rewarded_ad_max_per_day: number;
  lives_max: number;
  life_refill_minutes: number;
  anonymous_quiz_limit: number;
  announcement_enabled: boolean;
  announcement_title: string;
  announcement_body: string;
  announcement_route: string;
  razorpay_enabled: boolean;
  razorpay_key_id: string;
  razorpay_key_secret: string;
  razorpay_webhook_secret: string;
  checkout_base_url: string;
  google_play_iap_enabled: boolean;
  apple_iap_enabled: boolean;
  payments_test_mode: boolean;
  gem_packs_json: unknown;
  subscription_plans_json: unknown;
  revenuecat_enabled: boolean;
  revenuecat_api_key_android: string;
  revenuecat_api_key_ios: string;
  revenuecat_entitlement_id: string;
  gemini_api_key: string;
  telegram_enabled: boolean;
  telegram_url: string;
  telegram_title: string;
  telegram_subtitle: string;
  share_app_url: string;
  daily_free_questions_limit: number;
  daily_free_battles_limit: number;
  ad_free_grace_days: number;
  updated_at: Date | string | null;
}

export interface MobilePaymentsConfig {
  razorpayEnabled: boolean;
  razorpayKeyId: string;
  checkoutBaseUrl: string;
  googlePlayIapEnabled: boolean;
  appleIapEnabled: boolean;
  paymentsTestMode: boolean;
  gemPacks: GemPackConfig[];
  subscriptionPlans: SubscriptionPlanConfig[];
  revenuecatEnabled: boolean;
  revenuecatApiKeyAndroid: string;
  revenuecatApiKeyIos: string;
  revenuecatEntitlementId: string;
}

export interface PaymentConfigInternal extends MobilePaymentsConfig {
  razorpayKeySecret: string;
  razorpayWebhookSecret: string;
}

export interface AdminRemoteSettingsDto extends MobilePublicConfig {
  razorpayKeySecretSet: boolean;
  razorpayWebhookSecretSet: boolean;
  geminiApiKeySet: boolean;
}

export interface MobilePublicConfig {
  adsEnabled: boolean;
  bannerAdsEnabled: boolean;
  interstitialAdsEnabled: boolean;
  rewardedAdsEnabled: boolean;
  bannerUnitId: string;
  rewardedUnitId: string;
  interstitialUnitId: string;
  interstitialEveryNQuizzes: number;
  premiumSubscriptionEnabled: boolean;
  globalSearchEnabled: boolean;
  battleEnabled: boolean;
  friendChallengesEnabled: boolean;
  questsEnabled: boolean;
  shopEnabled: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  minAppVersionAndroid: string;
  minAppVersionIos: string;
  forceUpdateUrl: string;
  dailyRewardGems: number;
  rewardedAdGems: number;
  rewardedAdMaxPerDay: number;
  livesMax: number;
  lifeRefillMinutes: number;
  anonymousQuizLimit: number;
  announcementEnabled: boolean;
  announcementTitle: string;
  announcementBody: string;
  announcementRoute: string;
  defaultFcmTopic: string;
  telegramEnabled: boolean;
  telegramUrl: string;
  telegramTitle: string;
  telegramSubtitle: string;
  shareAppUrl: string;
  dailyFreeQuestionsLimit: number;
  dailyFreeBattlesLimit: number;
  adFreeGraceDays: number;
  payments: MobilePaymentsConfig;
  updatedAt: string | null;
}

export type RemoteConfigPatch = Partial<{
  adsEnabled: boolean;
  bannerAdsEnabled: boolean;
  interstitialAdsEnabled: boolean;
  rewardedAdsEnabled: boolean;
  bannerUnitId: string;
  rewardedUnitId: string;
  interstitialUnitId: string;
  interstitialEveryNQuizzes: number;
  premiumSubscriptionEnabled: boolean;
  globalSearchEnabled: boolean;
  battleEnabled: boolean;
  friendChallengesEnabled: boolean;
  questsEnabled: boolean;
  shopEnabled: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  minAppVersionAndroid: string;
  minAppVersionIos: string;
  forceUpdateUrl: string;
  dailyRewardGems: number;
  rewardedAdGems: number;
  rewardedAdMaxPerDay: number;
  livesMax: number;
  lifeRefillMinutes: number;
  anonymousQuizLimit: number;
  announcementEnabled: boolean;
  announcementTitle: string;
  announcementBody: string;
  announcementRoute: string;
  defaultFcmTopic: string;
  razorpayEnabled: boolean;
  razorpayKeyId: string;
  razorpayKeySecret: string;
  razorpayWebhookSecret: string;
  checkoutBaseUrl: string;
  googlePlayIapEnabled: boolean;
  appleIapEnabled: boolean;
  paymentsTestMode: boolean;
  gemPacksJson: GemPackConfig[];
  subscriptionPlansJson: SubscriptionPlanConfig[];
  revenuecatEnabled: boolean;
  revenuecatApiKeyAndroid: string;
  revenuecatApiKeyIos: string;
  revenuecatEntitlementId: string;
  geminiApiKey?: string;
  telegramEnabled: boolean;
  telegramUrl: string;
  telegramTitle: string;
  telegramSubtitle: string;
  shareAppUrl: string;
  dailyFreeQuestionsLimit: number;
  dailyFreeBattlesLimit: number;
  adFreeGraceDays: number;
}>;

export interface EffectiveEconomy {
  dailyRewardGems: number;
  rewardedAdGems: number;
  rewardedAdMaxPerDay: number;
  livesMax: number;
  lifeRefillMs: number;
  anonymousQuizLimit: number;
}

const SELECT_COLS = `
  ads_enabled, admob_banner_unit_id, admob_rewarded_unit_id, admob_interstitial_unit_id,
  default_fcm_topic, banner_ads_enabled, interstitial_ads_enabled, rewarded_ads_enabled,
  interstitial_every_n_quizzes, premium_subscription_enabled, global_search_enabled,
  battle_enabled, friend_challenges_enabled, quests_enabled, shop_enabled,
  maintenance_mode, maintenance_message, min_app_version_android, min_app_version_ios,
  force_update_url, daily_reward_gems, rewarded_ad_gems, rewarded_ad_max_per_day,
  lives_max, life_refill_minutes, anonymous_quiz_limit,
  announcement_enabled, announcement_title, announcement_body, announcement_route,
  razorpay_enabled, razorpay_key_id, razorpay_key_secret, razorpay_webhook_secret,
  checkout_base_url, google_play_iap_enabled, apple_iap_enabled, payments_test_mode,
  gem_packs_json, subscription_plans_json,
  revenuecat_enabled, revenuecat_api_key_android, revenuecat_api_key_ios, revenuecat_entitlement_id,
  gemini_api_key,
  telegram_enabled, telegram_url, telegram_title, telegram_subtitle,
  share_app_url, daily_free_questions_limit, daily_free_battles_limit, ad_free_grace_days,
  updated_at
`;

function defaultRow(): RemoteConfigRow {
  return {
    ads_enabled: true,
    admob_banner_unit_id: '',
    admob_rewarded_unit_id: '',
    admob_interstitial_unit_id: '',
    default_fcm_topic: 'nebulaquiz_general',
    banner_ads_enabled: true,
    interstitial_ads_enabled: true,
    rewarded_ads_enabled: true,
    interstitial_every_n_quizzes: 3,
    premium_subscription_enabled: false,
    global_search_enabled: false,
    battle_enabled: true,
    friend_challenges_enabled: true,
    quests_enabled: true,
    shop_enabled: true,
    maintenance_mode: false,
    maintenance_message: '',
    min_app_version_android: '',
    min_app_version_ios: '',
    force_update_url: '',
    daily_reward_gems: 5,
    rewarded_ad_gems: 3,
    rewarded_ad_max_per_day: 8,
    lives_max: 5,
    life_refill_minutes: 30,
    anonymous_quiz_limit: 3,
    announcement_enabled: false,
    announcement_title: '',
    announcement_body: '',
    announcement_route: '',
    razorpay_enabled: false,
    razorpay_key_id: '',
    razorpay_key_secret: '',
    razorpay_webhook_secret: '',
    checkout_base_url: '',
    google_play_iap_enabled: false,
    apple_iap_enabled: false,
    payments_test_mode: false,
    gem_packs_json: DEFAULT_GEM_PACKS,
    subscription_plans_json: DEFAULT_PLANS,
    revenuecat_enabled: false,
    revenuecat_api_key_android: '',
    revenuecat_api_key_ios: '',
    revenuecat_entitlement_id: 'premium',
    gemini_api_key: '',
    telegram_enabled: true,
    telegram_url: 'https://t.me/nebulaquizai',
    telegram_title: '',
    telegram_subtitle: '',
    share_app_url: 'https://apncodix.com/site/nebulaquiz-ai',
    daily_free_questions_limit: 40,
    daily_free_battles_limit: 5,
    ad_free_grace_days: 2,
    updated_at: null,
  };
}

function rowPaymentsPublic(row: RemoteConfigRow): MobilePaymentsConfig {
  return {
    razorpayEnabled: row.razorpay_enabled ?? false,
    razorpayKeyId: row.razorpay_key_id ?? '',
    checkoutBaseUrl: row.checkout_base_url ?? '',
    googlePlayIapEnabled: row.google_play_iap_enabled ?? false,
    appleIapEnabled: row.apple_iap_enabled ?? false,
    paymentsTestMode: row.payments_test_mode ?? false,
    gemPacks: parseGemPacks(row.gem_packs_json),
    subscriptionPlans: parsePlans(row.subscription_plans_json),
    revenuecatEnabled: row.revenuecat_enabled ?? false,
    revenuecatApiKeyAndroid: row.revenuecat_api_key_android ?? '',
    revenuecatApiKeyIos: row.revenuecat_api_key_ios ?? '',
    revenuecatEntitlementId: row.revenuecat_entitlement_id ?? 'premium',
  };
}

let economyCache: EffectiveEconomy | null = null;
let economyCacheAt = 0;
const ECONOMY_CACHE_MS = 60_000;

export class RemoteConfigService {
  async getRow(): Promise<RemoteConfigRow> {
    const r = await query(`SELECT ${SELECT_COLS} FROM app_remote_config WHERE id = 1`);
    if (r.rows.length === 0) {
      return defaultRow();
    }
    return r.rows[0] as RemoteConfigRow;
  }

  toPublicMobile(row: RemoteConfigRow): MobilePublicConfig {
    const updated =
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : row.updated_at
          ? String(row.updated_at)
          : null;
    return {
      adsEnabled: row.ads_enabled,
      bannerAdsEnabled: row.banner_ads_enabled,
      interstitialAdsEnabled: row.interstitial_ads_enabled,
      rewardedAdsEnabled: row.rewarded_ads_enabled,
      bannerUnitId: row.admob_banner_unit_id ?? '',
      rewardedUnitId: row.admob_rewarded_unit_id ?? '',
      interstitialUnitId: row.admob_interstitial_unit_id ?? '',
      interstitialEveryNQuizzes: Math.max(1, Number(row.interstitial_every_n_quizzes) || 3),
      premiumSubscriptionEnabled: row.premium_subscription_enabled,
      globalSearchEnabled: row.global_search_enabled,
      battleEnabled: row.battle_enabled,
      friendChallengesEnabled: row.friend_challenges_enabled,
      questsEnabled: row.quests_enabled,
      shopEnabled: row.shop_enabled,
      maintenanceMode: row.maintenance_mode,
      maintenanceMessage: row.maintenance_message ?? '',
      minAppVersionAndroid: row.min_app_version_android ?? '',
      minAppVersionIos: row.min_app_version_ios ?? '',
      forceUpdateUrl: row.force_update_url ?? '',
      dailyRewardGems: Number(row.daily_reward_gems) || 0,
      rewardedAdGems: Number(row.rewarded_ad_gems) || 0,
      rewardedAdMaxPerDay: Number(row.rewarded_ad_max_per_day) || 0,
      livesMax: Math.max(1, Number(row.lives_max) || 5),
      lifeRefillMinutes: Math.max(1, Number(row.life_refill_minutes) || 30),
      anonymousQuizLimit: Math.max(0, Number(row.anonymous_quiz_limit) || 0),
      announcementEnabled: row.announcement_enabled,
      announcementTitle: row.announcement_title ?? '',
      announcementBody: row.announcement_body ?? '',
      announcementRoute: row.announcement_route ?? '',
      defaultFcmTopic: row.default_fcm_topic ?? 'nebulaquiz_general',
      telegramEnabled: row.telegram_enabled ?? true,
      telegramUrl: row.telegram_url ?? 'https://t.me/nebulaquizai',
      telegramTitle: row.telegram_title ?? '',
      telegramSubtitle: row.telegram_subtitle ?? '',
      shareAppUrl: row.share_app_url ?? 'https://apncodix.com/site/nebulaquiz-ai',
      dailyFreeQuestionsLimit: Math.max(5, Number(row.daily_free_questions_limit) || 40),
      dailyFreeBattlesLimit: Math.max(1, Number(row.daily_free_battles_limit) || 5),
      adFreeGraceDays: Math.max(0, Number(row.ad_free_grace_days ?? 2)),
      payments: rowPaymentsPublic(row),
      updatedAt: updated,
    };
  }

  toAdminDto(row: RemoteConfigRow): AdminRemoteSettingsDto {
    const pub = this.toPublicMobile(row);
    return {
      ...pub,
      razorpayKeySecretSet: Boolean((row.razorpay_key_secret ?? '').trim()),
      razorpayWebhookSecretSet: Boolean((row.razorpay_webhook_secret ?? '').trim()),
      geminiApiKeySet: Boolean((row.gemini_api_key ?? '').trim()),
    };
  }

  async getPaymentConfig(): Promise<PaymentConfigInternal> {
    const row = await this.getRow();
    const pub = rowPaymentsPublic(row);
    return {
      ...pub,
      razorpayKeySecret: row.razorpay_key_secret ?? '',
      razorpayWebhookSecret: row.razorpay_webhook_secret ?? '',
    };
  }

  /** Env fallback when DB value is 0 or missing. */
  async getEffectiveEconomy(): Promise<EffectiveEconomy> {
    const now = Date.now();
    if (economyCache && now - economyCacheAt < ECONOMY_CACHE_MS) {
      return economyCache;
    }
    const row = await this.getRow();
    const pub = this.toPublicMobile(row);
    economyCache = {
      dailyRewardGems: pub.dailyRewardGems > 0 ? pub.dailyRewardGems : config.DAILY_REWARD_GEMS,
      rewardedAdGems: pub.rewardedAdGems > 0 ? pub.rewardedAdGems : config.REWARDED_AD_GEMS,
      rewardedAdMaxPerDay:
        pub.rewardedAdMaxPerDay > 0 ? pub.rewardedAdMaxPerDay : config.REWARDED_AD_MAX_PER_DAY,
      livesMax: pub.livesMax > 0 ? pub.livesMax : config.LIVES_MAX,
      lifeRefillMs:
        pub.lifeRefillMinutes > 0
          ? pub.lifeRefillMinutes * 60 * 1000
          : config.LIFE_REFILL_MS,
      anonymousQuizLimit:
        pub.anonymousQuizLimit > 0 ? pub.anonymousQuizLimit : config.ANONYMOUS_QUIZ_LIMIT,
    };
    economyCacheAt = now;
    return economyCache;
  }

  invalidateEconomyCache(): void {
    economyCache = null;
    economyCacheAt = 0;
  }

  async update(patch: RemoteConfigPatch): Promise<RemoteConfigRow> {
    const cur = await this.getRow();
    const next = {
      ads_enabled: patch.adsEnabled ?? cur.ads_enabled,
      admob_banner_unit_id:
        patch.bannerUnitId !== undefined ? patch.bannerUnitId : cur.admob_banner_unit_id,
      admob_rewarded_unit_id:
        patch.rewardedUnitId !== undefined ? patch.rewardedUnitId : cur.admob_rewarded_unit_id,
      admob_interstitial_unit_id:
        patch.interstitialUnitId !== undefined ? patch.interstitialUnitId : cur.admob_interstitial_unit_id,
      default_fcm_topic:
        patch.defaultFcmTopic !== undefined ? patch.defaultFcmTopic : cur.default_fcm_topic,
      banner_ads_enabled: patch.bannerAdsEnabled ?? cur.banner_ads_enabled,
      interstitial_ads_enabled: patch.interstitialAdsEnabled ?? cur.interstitial_ads_enabled,
      rewarded_ads_enabled: patch.rewardedAdsEnabled ?? cur.rewarded_ads_enabled,
      interstitial_every_n_quizzes:
        patch.interstitialEveryNQuizzes ?? cur.interstitial_every_n_quizzes,
      premium_subscription_enabled:
        patch.premiumSubscriptionEnabled ?? cur.premium_subscription_enabled,
      global_search_enabled: patch.globalSearchEnabled ?? cur.global_search_enabled,
      battle_enabled: patch.battleEnabled ?? cur.battle_enabled,
      friend_challenges_enabled: patch.friendChallengesEnabled ?? cur.friend_challenges_enabled,
      quests_enabled: patch.questsEnabled ?? cur.quests_enabled,
      shop_enabled: patch.shopEnabled ?? cur.shop_enabled,
      maintenance_mode: patch.maintenanceMode ?? cur.maintenance_mode,
      maintenance_message:
        patch.maintenanceMessage !== undefined ? patch.maintenanceMessage : cur.maintenance_message,
      min_app_version_android:
        patch.minAppVersionAndroid !== undefined
          ? patch.minAppVersionAndroid
          : cur.min_app_version_android,
      min_app_version_ios:
        patch.minAppVersionIos !== undefined ? patch.minAppVersionIos : cur.min_app_version_ios,
      force_update_url:
        patch.forceUpdateUrl !== undefined ? patch.forceUpdateUrl : cur.force_update_url,
      daily_reward_gems: patch.dailyRewardGems ?? cur.daily_reward_gems,
      rewarded_ad_gems: patch.rewardedAdGems ?? cur.rewarded_ad_gems,
      rewarded_ad_max_per_day: patch.rewardedAdMaxPerDay ?? cur.rewarded_ad_max_per_day,
      lives_max: patch.livesMax ?? cur.lives_max,
      life_refill_minutes: patch.lifeRefillMinutes ?? cur.life_refill_minutes,
      anonymous_quiz_limit: patch.anonymousQuizLimit ?? cur.anonymous_quiz_limit,
      announcement_enabled: patch.announcementEnabled ?? cur.announcement_enabled,
      announcement_title:
        patch.announcementTitle !== undefined ? patch.announcementTitle : cur.announcement_title,
      announcement_body:
        patch.announcementBody !== undefined ? patch.announcementBody : cur.announcement_body,
      announcement_route:
        patch.announcementRoute !== undefined ? patch.announcementRoute : cur.announcement_route,
      razorpay_enabled: patch.razorpayEnabled ?? cur.razorpay_enabled,
      razorpay_key_id:
        patch.razorpayKeyId !== undefined ? patch.razorpayKeyId : cur.razorpay_key_id,
      razorpay_key_secret:
        patch.razorpayKeySecret !== undefined && patch.razorpayKeySecret.trim() !== ''
          ? patch.razorpayKeySecret.trim()
          : cur.razorpay_key_secret,
      razorpay_webhook_secret:
        patch.razorpayWebhookSecret !== undefined && patch.razorpayWebhookSecret.trim() !== ''
          ? patch.razorpayWebhookSecret.trim()
          : cur.razorpay_webhook_secret,
      checkout_base_url:
        patch.checkoutBaseUrl !== undefined ? patch.checkoutBaseUrl : cur.checkout_base_url,
      google_play_iap_enabled: patch.googlePlayIapEnabled ?? cur.google_play_iap_enabled,
      apple_iap_enabled: patch.appleIapEnabled ?? cur.apple_iap_enabled,
      payments_test_mode: patch.paymentsTestMode ?? cur.payments_test_mode,
      gem_packs_json:
        patch.gemPacksJson !== undefined
          ? JSON.stringify(patch.gemPacksJson)
          : typeof cur.gem_packs_json === 'string'
            ? cur.gem_packs_json
            : JSON.stringify(cur.gem_packs_json ?? DEFAULT_GEM_PACKS),
      subscription_plans_json:
        patch.subscriptionPlansJson !== undefined
          ? JSON.stringify(patch.subscriptionPlansJson)
          : typeof cur.subscription_plans_json === 'string'
            ? cur.subscription_plans_json
            : JSON.stringify(cur.subscription_plans_json ?? DEFAULT_PLANS),
      revenuecat_enabled: patch.revenuecatEnabled ?? cur.revenuecat_enabled,
      revenuecat_api_key_android:
        patch.revenuecatApiKeyAndroid !== undefined
          ? patch.revenuecatApiKeyAndroid
          : cur.revenuecat_api_key_android,
      revenuecat_api_key_ios:
        patch.revenuecatApiKeyIos !== undefined ? patch.revenuecatApiKeyIos : cur.revenuecat_api_key_ios,
      revenuecat_entitlement_id:
        patch.revenuecatEntitlementId !== undefined
          ? patch.revenuecatEntitlementId
          : cur.revenuecat_entitlement_id,
      gemini_api_key:
        patch.geminiApiKey !== undefined && patch.geminiApiKey.trim() !== ''
          ? patch.geminiApiKey.trim()
          : cur.gemini_api_key,
      telegram_enabled: patch.telegramEnabled ?? cur.telegram_enabled ?? true,
      telegram_url:
        patch.telegramUrl !== undefined ? patch.telegramUrl : cur.telegram_url,
      telegram_title:
        patch.telegramTitle !== undefined ? patch.telegramTitle : cur.telegram_title,
      telegram_subtitle:
        patch.telegramSubtitle !== undefined ? patch.telegramSubtitle : cur.telegram_subtitle,
      share_app_url:
        patch.shareAppUrl !== undefined ? patch.shareAppUrl : cur.share_app_url,
      daily_free_questions_limit:
        patch.dailyFreeQuestionsLimit ?? cur.daily_free_questions_limit ?? 40,
      daily_free_battles_limit:
        patch.dailyFreeBattlesLimit ?? cur.daily_free_battles_limit ?? 5,
      ad_free_grace_days:
        patch.adFreeGraceDays ?? cur.ad_free_grace_days ?? 2,
    };

    await query(
      `UPDATE app_remote_config SET
        ads_enabled = $1,
        admob_banner_unit_id = $2,
        admob_rewarded_unit_id = $3,
        admob_interstitial_unit_id = $4,
        default_fcm_topic = $5,
        banner_ads_enabled = $6,
        interstitial_ads_enabled = $7,
        rewarded_ads_enabled = $8,
        interstitial_every_n_quizzes = $9,
        premium_subscription_enabled = $10,
        global_search_enabled = $11,
        battle_enabled = $12,
        friend_challenges_enabled = $13,
        quests_enabled = $14,
        shop_enabled = $15,
        maintenance_mode = $16,
        maintenance_message = $17,
        min_app_version_android = $18,
        min_app_version_ios = $19,
        force_update_url = $20,
        daily_reward_gems = $21,
        rewarded_ad_gems = $22,
        rewarded_ad_max_per_day = $23,
        lives_max = $24,
        life_refill_minutes = $25,
        anonymous_quiz_limit = $26,
        announcement_enabled = $27,
        announcement_title = $28,
        announcement_body = $29,
        announcement_route = $30,
        razorpay_enabled = $31,
        razorpay_key_id = $32,
        razorpay_key_secret = $33,
        razorpay_webhook_secret = $34,
        checkout_base_url = $35,
        google_play_iap_enabled = $36,
        apple_iap_enabled = $37,
        payments_test_mode = $38,
        gem_packs_json = $39::jsonb,
        subscription_plans_json = $40::jsonb,
        revenuecat_enabled = $41,
        revenuecat_api_key_android = $42,
        revenuecat_api_key_ios = $43,
        revenuecat_entitlement_id = $44,
        gemini_api_key = $45,
        telegram_enabled = $46,
        telegram_url = $47,
        telegram_title = $48,
        telegram_subtitle = $49,
        share_app_url = $50,
        daily_free_questions_limit = $51,
        daily_free_battles_limit = $52,
        ad_free_grace_days = $53,
        updated_at = NOW()
       WHERE id = 1`,
      [
        next.ads_enabled,
        next.admob_banner_unit_id,
        next.admob_rewarded_unit_id,
        next.admob_interstitial_unit_id,
        next.default_fcm_topic,
        next.banner_ads_enabled,
        next.interstitial_ads_enabled,
        next.rewarded_ads_enabled,
        next.interstitial_every_n_quizzes,
        next.premium_subscription_enabled,
        next.global_search_enabled,
        next.battle_enabled,
        next.friend_challenges_enabled,
        next.quests_enabled,
        next.shop_enabled,
        next.maintenance_mode,
        next.maintenance_message,
        next.min_app_version_android,
        next.min_app_version_ios,
        next.force_update_url,
        next.daily_reward_gems,
        next.rewarded_ad_gems,
        next.rewarded_ad_max_per_day,
        next.lives_max,
        next.life_refill_minutes,
        next.anonymous_quiz_limit,
        next.announcement_enabled,
        next.announcement_title,
        next.announcement_body,
        next.announcement_route,
        next.razorpay_enabled,
        next.razorpay_key_id,
        next.razorpay_key_secret,
        next.razorpay_webhook_secret,
        next.checkout_base_url,
        next.google_play_iap_enabled,
        next.apple_iap_enabled,
        next.payments_test_mode,
        next.gem_packs_json,
        next.subscription_plans_json,
        next.revenuecat_enabled,
        next.revenuecat_api_key_android,
        next.revenuecat_api_key_ios,
        next.revenuecat_entitlement_id,
        next.gemini_api_key,
        next.telegram_enabled,
        next.telegram_url,
        next.telegram_title,
        next.telegram_subtitle,
        next.share_app_url,
        next.daily_free_questions_limit,
        next.daily_free_battles_limit,
        next.ad_free_grace_days,
      ]
    );
    this.invalidateEconomyCache();
    return this.getRow();
  }
}

export const remoteConfigService = new RemoteConfigService();
