import { config } from '../config/env';
import { logger } from '../config/logger';

/**
 * Delivers a password-reset OTP. In development the code is logged to the server console.
 * For production, wire SMTP (e.g. nodemailer + SendGrid) using env vars documented in `.env.example`.
 */
export async function sendPasswordResetOtp(email: string, otp: string): Promise<void> {
  const ttlMin = Math.round(config.PASSWORD_RESET_OTP_TTL_MS / 60_000);

  if (config.NODE_ENV !== 'production') {
    logger.info(`[password-reset] OTP for ${email}: ${otp} (expires in ${ttlMin} min)`);
    return;
  }

  logger.warn(
    `[password-reset] Email delivery not configured — OTP generated for ${email}. Set up SMTP for production.`
  );
}
