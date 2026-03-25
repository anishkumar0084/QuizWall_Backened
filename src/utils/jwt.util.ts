import jwt, { SignOptions } from 'jsonwebtoken';
import { config } from '../config/env';
import { JwtPayload } from '../types';

const accessExpires: SignOptions['expiresIn'] = config.JWT_EXPIRES_IN as SignOptions['expiresIn'];
const refreshExpires: SignOptions['expiresIn'] = config.JWT_REFRESH_EXPIRES_IN as SignOptions['expiresIn'];

export function generateAccessToken(userId: string, email: string, role: string): string {
  const payload: JwtPayload = { userId, email, role };
  return jwt.sign(payload, config.JWT_SECRET, { expiresIn: accessExpires });
}

export function generateRefreshToken(userId: string): string {
  return jwt.sign({ userId }, config.JWT_REFRESH_SECRET, { expiresIn: refreshExpires });
}

export function verifyAccessToken(token: string): JwtPayload {
  return jwt.verify(token, config.JWT_SECRET) as JwtPayload;
}

export function verifyRefreshToken(token: string): { userId: string } {
  return jwt.verify(token, config.JWT_REFRESH_SECRET) as { userId: string };
}
