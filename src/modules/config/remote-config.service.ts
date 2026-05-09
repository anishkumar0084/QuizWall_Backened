import { query } from '../../config/database';

export interface RemoteConfigRow {
  ads_enabled: boolean;
  admob_banner_unit_id: string;
  admob_rewarded_unit_id: string;
  admob_interstitial_unit_id: string;
  default_fcm_topic: string;
}

export interface MobilePublicConfig {
  adsEnabled: boolean;
  bannerUnitId: string;
  rewardedUnitId: string;
  interstitialUnitId: string;
}

export class RemoteConfigService {
  async getRow(): Promise<RemoteConfigRow> {
    const r = await query(
      `SELECT ads_enabled, admob_banner_unit_id, admob_rewarded_unit_id,
              admob_interstitial_unit_id, default_fcm_topic
       FROM app_remote_config WHERE id = 1`
    );
    if (r.rows.length === 0) {
      return {
        ads_enabled: true,
        admob_banner_unit_id: '',
        admob_rewarded_unit_id: '',
        admob_interstitial_unit_id: '',
        default_fcm_topic: 'quizwala_general',
      };
    }
    return r.rows[0] as RemoteConfigRow;
  }

  toPublicMobile(row: RemoteConfigRow): MobilePublicConfig {
    return {
      adsEnabled: row.ads_enabled,
      bannerUnitId: row.admob_banner_unit_id ?? '',
      rewardedUnitId: row.admob_rewarded_unit_id ?? '',
      interstitialUnitId: row.admob_interstitial_unit_id ?? '',
    };
  }

  async update(patch: Partial<{
    adsEnabled: boolean;
    bannerUnitId: string;
    rewardedUnitId: string;
    interstitialUnitId: string;
    defaultFcmTopic: string;
  }>): Promise<RemoteConfigRow> {
    const cur = await this.getRow();
    const ads_enabled = patch.adsEnabled ?? cur.ads_enabled;
    const admob_banner_unit_id =
      patch.bannerUnitId !== undefined ? patch.bannerUnitId : cur.admob_banner_unit_id;
    const admob_rewarded_unit_id =
      patch.rewardedUnitId !== undefined ? patch.rewardedUnitId : cur.admob_rewarded_unit_id;
    const admob_interstitial_unit_id =
      patch.interstitialUnitId !== undefined ? patch.interstitialUnitId : cur.admob_interstitial_unit_id;
    const default_fcm_topic =
      patch.defaultFcmTopic !== undefined ? patch.defaultFcmTopic : cur.default_fcm_topic;

    await query(
      `UPDATE app_remote_config SET
        ads_enabled = $1,
        admob_banner_unit_id = $2,
        admob_rewarded_unit_id = $3,
        admob_interstitial_unit_id = $4,
        default_fcm_topic = $5,
        updated_at = NOW()
       WHERE id = 1`,
      [ads_enabled, admob_banner_unit_id, admob_rewarded_unit_id, admob_interstitial_unit_id, default_fcm_topic]
    );
    return this.getRow();
  }
}

export const remoteConfigService = new RemoteConfigService();
