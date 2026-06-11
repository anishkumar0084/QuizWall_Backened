import { redisClient } from '../../config/redis';
import { config } from '../../config/env';
import { logger } from '../../config/logger';
import { HttpError } from '../../utils/httpError';

/**
 * Fixed-window limiter for Gemini-backed question generation per user/device.
 * Prevents cost spikes from abusive or buggy clients.
 */
export class AiQuotaService {
  private async consumeSlot(
    identityKey: string,
    max: number,
    windowMs: number,
    keyPrefix: string,
    limitMessage: string
  ): Promise<void> {
    if (max <= 0 || windowMs <= 0) {
      return;
    }

    const safeKey = identityKey.replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 200);
    const bucket = Math.floor(Date.now() / windowMs);
    const redisKey = `${keyPrefix}:${safeKey}:${bucket}`;
    const ttlSec = Math.ceil(windowMs / 1000) + 5;

    try {
      const n = await redisClient.incr(redisKey);
      if (n === 1) {
        await redisClient.expire(redisKey, ttlSec);
      }
      if (n > max) {
        throw new HttpError(429, limitMessage);
      }
    } catch (e) {
      if (e instanceof HttpError) {
        throw e;
      }
      logger.error(`AI quota Redis error: ${e}`);
      throw new HttpError(503, 'Temporary unavailable. Please try again.');
    }
  }

  async consumeGenerationSlot(identityKey: string): Promise<void> {
    await this.consumeSlot(
      identityKey,
      config.AI_GENERATION_MAX_PER_WINDOW,
      config.AI_GENERATION_WINDOW_MS,
      'ai:gen',
      'Too many AI quiz generations in a short time. Please try again later.'
    );
  }

  async consumeAdminGenerationSlot(adminUserId: string): Promise<void> {
    await this.consumeSlot(
      `admin:${adminUserId}`,
      config.ADMIN_AI_GENERATION_MAX_PER_WINDOW,
      config.ADMIN_AI_GENERATION_WINDOW_MS,
      'ai:admin:gen',
      'Too many AI question generations. Please wait before generating again.'
    );
  }
}

export const aiQuotaService = new AiQuotaService();
