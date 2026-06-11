import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import * as ctrl from './leaderboard.controller';

const r = Router();

/**
 * @openapi
 * /v1/leaderboard:
 *   get:
 *     summary: Get global leaderboard
 *     tags: [Leaderboard]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 50
 *       - in: query
 *         name: studyGoal
 *         schema:
 *           type: string
 *           enum: [neet, jee, upsc, cat, gate, general]
 *         description: Filter by study goal
 *     responses:
 *       200:
 *         description: Leaderboard retrieved successfully
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 */
r.get('/', authenticate, ctrl.getGlobal);

/**
 * @openapi
 * /v1/leaderboard/my-rank:
 *   get:
 *     summary: Get current user's rank
 *     tags: [Leaderboard]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User rank retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     globalRank:
 *                       type: number
 *                       example: 42
 *                     studyGoalRank:
 *                       type: number
 *                       example: 12
 *                     totalScore:
 *                       type: number
 *                       example: 1500
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 */
r.get('/my-rank', authenticate, ctrl.getMyRank);

export default r;
