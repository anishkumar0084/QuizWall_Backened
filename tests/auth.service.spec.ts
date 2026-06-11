/**
 * Auth Service Integration Tests
 * Tests user registration, login, and token management with transaction handling
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { authService } from '../src/modules/auth/auth.service';
import { pool } from '../src/config/database';
import { setupTestDb, cleanDatabase } from './helpers/testDb.helper';
import { integrationEnabled } from './helpers/integrationGuard';

describe.skipIf(!integrationEnabled)('AuthService', () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  describe('register', () => {
    it('should create user with leaderboard entry and refresh token (transaction)', async () => {
      const result = await authService.register(
        'John Doe',
        'john@example.com',
        'password123',
        'neet'
      );

      // Verify user created
      expect(result.user.id).toBeDefined();
      expect(result.user.email).toBe('john@example.com');
      expect(result.user.name).toBe('John Doe');
      expect(result.user.targetExam).toBe('neet');
      expect(result.accessToken).toBeDefined();
      expect(result.refreshToken).toBeDefined();

      // Verify leaderboard entry created (transaction test)
      const leaderboard = await pool.query(
        'SELECT * FROM leaderboard WHERE user_id = $1',
        [result.user.id]
      );
      expect(leaderboard.rows.length).toBe(1);
      expect(leaderboard.rows[0].total_score).toBe(0);

      // Verify refresh token created
      const tokens = await pool.query(
        'SELECT * FROM refresh_tokens WHERE user_id = $1',
        [result.user.id]
      );
      expect(tokens.rows.length).toBe(1);
    });

    it('should reject duplicate email', async () => {
      await authService.register('User 1', 'test@example.com', 'pass1');

      await expect(
        authService.register('User 2', 'test@example.com', 'pass2')
      ).rejects.toThrow('Email already registered');
    });

    it('should normalize study goal slug', async () => {
      const result = await authService.register(
        'Student',
        'student@example.com',
        'password123',
        'JEE'
      );

      expect(result.user.targetExam).toBe('jee'); // normalized to lowercase
    });

    it('should default to general if no targetExam provided', async () => {
      const result = await authService.register(
        'Generic User',
        'generic@example.com',
        'password123'
      );

      expect(result.user.targetExam).toBe('general');
    });
  });

  describe('login', () => {
    it('should authenticate valid credentials', async () => {
      await authService.register('Test User', 'test@example.com', 'password123');

      const result = await authService.login('test@example.com', 'password123');

      expect(result.user.email).toBe('test@example.com');
      expect(result.accessToken).toBeDefined();
      expect(result.refreshToken).toBeDefined();
    });

    it('should reject invalid password', async () => {
      await authService.register('Test User', 'test@example.com', 'password123');

      await expect(
        authService.login('test@example.com', 'wrongpassword')
      ).rejects.toThrow('Invalid credentials');
    });

    it('should reject non-existent user', async () => {
      await expect(
        authService.login('nonexistent@example.com', 'password123')
      ).rejects.toThrow('User not found');
    });

    it('should reject disabled account', async () => {
      const user = await authService.register('Test User', 'test@example.com', 'password123');

      // Disable account
      await pool.query('UPDATE users SET is_active = false WHERE id = $1', [user.user.id]);

      await expect(
        authService.login('test@example.com', 'password123')
      ).rejects.toThrow('Account disabled');
    });
  });

  describe('refreshAccessToken', () => {
    it('should generate new access token from valid refresh token', async () => {
      const registered = await authService.register(
        'Test User',
        'test@example.com',
        'password123'
      );

      const result = await authService.refreshAccessToken(registered.refreshToken);

      expect(result.accessToken).toBeDefined();
      expect(result.accessToken).not.toBe(registered.accessToken);
    });

    it('should reject invalid refresh token', async () => {
      await expect(
        authService.refreshAccessToken('invalid-token')
      ).rejects.toThrow();
    });

    it('should reject expired refresh token', async () => {
      const registered = await authService.register(
        'Test User',
        'test@example.com',
        'password123'
      );

      // Manually expire the token
      await pool.query(
        'UPDATE refresh_tokens SET expires_at = NOW() - INTERVAL \'1 day\' WHERE token = $1',
        [registered.refreshToken]
      );

      await expect(
        authService.refreshAccessToken(registered.refreshToken)
      ).rejects.toThrow('Refresh token expired');
    });
  });

  describe('logout', () => {
    it('should delete refresh token', async () => {
      const registered = await authService.register(
        'Test User',
        'test@example.com',
        'password123'
      );

      await authService.logout(registered.user.id, registered.refreshToken);

      // Verify token deleted
      const tokens = await pool.query(
        'SELECT * FROM refresh_tokens WHERE token = $1',
        [registered.refreshToken]
      );
      expect(tokens.rows.length).toBe(0);
    });

    it('should handle logout without refresh token', async () => {
      const registered = await authService.register(
        'Test User',
        'test@example.com',
        'password123'
      );

      // Should not throw
      await authService.logout(registered.user.id, undefined);
    });
  });

  describe('getProfile', () => {
    it('should return user profile', async () => {
      const registered = await authService.register(
        'Test User',
        'test@example.com',
        'password123',
        'neet'
      );

      const profile = await authService.getProfile(registered.user.id);

      expect(profile.id).toBe(registered.user.id);
      expect(profile.email).toBe('test@example.com');
      expect(profile.name).toBe('Test User');
      expect(profile.targetExam).toBe('neet');
    });

    it('should throw error for non-existent user', async () => {
      await expect(
        authService.getProfile('00000000-0000-0000-0000-000000000000')
      ).rejects.toThrow('User not found');
    });
  });
});
