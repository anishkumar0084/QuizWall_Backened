import { config } from '../config/env';
import { logger } from '../config/logger';
import { sendSmtpMail } from './smtp.client';

/**
 * Delivers a password-reset OTP.
 * In development the code is logged to the server console.
 * In production, if SMTP_HOST is configured, it dispatches an email via SMTP.
 */
export async function sendPasswordResetOtp(email: string, otp: string): Promise<void> {
  const ttlMin = Math.round(config.PASSWORD_RESET_OTP_TTL_MS / 60_000);

  if (config.NODE_ENV !== 'production') {
    logger.info(`[password-reset] OTP for ${email}: ${otp} (expires in ${ttlMin} min)`);
  }

  if (config.SMTP_HOST) {
    try {
      const subject = `Your QuizWala Verification Code: ${otp}`;
      const html = `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e0e0e0; border-radius: 12px; background-color: #ffffff;">
          <div style="text-align: center; margin-bottom: 24px;">
            <h1 style="color: #6366f1; margin: 0; font-size: 26px; font-weight: 800;">QuizWala</h1>
            <p style="color: #64748b; margin-top: 4px; font-size: 14px;">Password Reset Verification</p>
          </div>
          <div style="padding: 20px; background-color: #f8fafc; border-radius: 8px; text-align: center; margin-bottom: 20px;">
            <p style="color: #334155; font-size: 15px; margin-bottom: 12px;">Use the verification code below to reset your password:</p>
            <div style="font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #4f46e5; background: #eef2ff; padding: 12px 24px; border-radius: 8px; display: inline-block; border: 1px dashed #6366f1;">
              ${otp}
            </div>
            <p style="color: #94a3b8; font-size: 12px; margin-top: 12px;">Valid for ${ttlMin} minutes</p>
          </div>
          <p style="color: #64748b; font-size: 13px; line-height: 1.5;">
            If you did not request a password reset, please ignore this email or reach out to support. Your account remains secure.
          </p>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
          <p style="color: #94a3b8; font-size: 11px; text-align: center; margin: 0;">
            © ${new Date().getFullYear()} QuizWala. All rights reserved.
          </p>
        </div>
      `;
      const text = `Your QuizWala verification code is: ${otp}. It expires in ${ttlMin} minutes.`;

      await sendSmtpMail(
        {
          host: config.SMTP_HOST,
          port: config.SMTP_PORT,
          user: config.SMTP_USER,
          pass: config.SMTP_PASS,
          from: config.SMTP_FROM,
          secure: config.SMTP_SECURE,
        },
        email,
        subject,
        html,
        text
      );
      logger.info(`[password-reset] OTP email successfully sent to ${email}`);
      return;
    } catch (err) {
      logger.error(`[password-reset] Failed to send OTP email to ${email}:`, err);
      if (config.NODE_ENV === 'production') {
        throw err;
      }
    }
  } else if (config.NODE_ENV === 'production') {
    logger.warn(
      `[password-reset] SMTP_HOST not configured — OTP generated for ${email}. Configure SMTP in environment variables to deliver emails.`
    );
  }
}
