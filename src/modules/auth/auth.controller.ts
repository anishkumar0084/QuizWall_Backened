import { Response } from 'express';
import { AuthenticatedRequest } from '../../types';
import { authService } from './auth.service';

export async function register(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { name, email, password, targetExam } = req.body as {
    name: string;
    email: string;
    password: string;
    targetExam?: string;
  };
  const result = await authService.register(name, email, password, targetExam);
  res.status(201).json(result);
}

export async function login(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { email, password } = req.body as { email: string; password: string };
  const result = await authService.login(email, password);
  res.json(result);
}

export async function googleAuth(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { idToken, deviceId, targetExam } = req.body as {
    idToken: string;
    deviceId?: string;
    targetExam?: string;
  };
  const result = await authService.googleLogin(idToken, deviceId, targetExam);
  res.json(result);
}

export async function refreshToken(req: AuthenticatedRequest, res: Response): Promise<void> {
  const token = (req.body as { refreshToken?: string }).refreshToken;
  if (!token) {
    res.status(400).json({ success: false, message: 'refreshToken required' });
    return;
  }
  const result = await authService.refreshAccessToken(token);
  res.json(result);
}

export async function logout(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const refreshToken = (req.body as { refreshToken?: string }).refreshToken;
  await authService.logout(userId, refreshToken);
  res.json({ success: true, message: 'Logged out' });
}

export async function getProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const user = await authService.getProfile(req.user!.userId);
  res.json(user);
}

export async function forgotPassword(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { email } = req.body as { email: string };
  await authService.sendForgotPasswordOtp(email);
  res.json({ success: true, message: 'If that email is registered, an OTP has been sent.' });
}

export async function verifyOtp(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { email, otp } = req.body as { email: string; otp: string };
  await authService.verifyForgotPasswordOtp(email, otp);
  res.json({ success: true, message: 'OTP verified' });
}

export async function resetPassword(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { email, otp, newPassword } = req.body as {
    email: string;
    otp: string;
    newPassword: string;
  };
  await authService.resetPasswordWithOtp(email, otp, newPassword);
  res.json({ success: true, message: 'Password updated' });
}
