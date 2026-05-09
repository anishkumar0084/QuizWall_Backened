import { describe, expect, it } from 'vitest';
import {
  generateAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} from '../src/utils/jwt.util';

describe('jwt.util', () => {
  it('round-trips access token', () => {
    const token = generateAccessToken('user-1', 'a@b.com', 'user');
    const payload = verifyAccessToken(token);
    expect(payload.userId).toBe('user-1');
    expect(payload.email).toBe('a@b.com');
    expect(payload.role).toBe('user');
  });

  it('round-trips refresh token', () => {
    const token = generateRefreshToken('user-2');
    const { userId } = verifyRefreshToken(token);
    expect(userId).toBe('user-2');
  });
});
