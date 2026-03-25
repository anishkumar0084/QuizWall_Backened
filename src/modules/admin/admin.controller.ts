import { Response } from 'express';
import { AuthenticatedRequest } from '../../types';
import { success } from '../../utils/response.util';
import { adminService } from './admin.service';

export async function getDashboard(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await adminService.getDashboardStats();
  success(res, data);
}

export async function listCategories(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await adminService.getAllCategories();
  success(res, data);
}

export async function getUsers(req: AuthenticatedRequest, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10)));
  const search = String(req.query.search || '');
  const data = await adminService.getUsers(page, limit, search);
  success(res, data);
}

export async function toggleUser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const row = await adminService.toggleUser(req.params.id);
  success(res, row, 'Updated');
}

export async function generateQuestions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { categoryId, count, difficulty, language } = req.body as {
    categoryId: string;
    count: number;
    difficulty: string;
    language?: 'en' | 'hi';
  };
  const data = await adminService.generateAIQuestions(
    categoryId,
    count || 10,
    difficulty || 'medium',
    language || 'en'
  );
  success(res, data, 'Generated', 201);
}

export async function listQuestions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const categoryId = String(req.query.categoryId || '');
  if (!categoryId) {
    res.status(400).json({ success: false, message: 'categoryId required' });
    return;
  }
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10)));
  const difficulty = req.query.difficulty ? String(req.query.difficulty) : undefined;
  const data = await adminService.getQuestions(categoryId, page, limit, difficulty);
  success(res, data);
}

export async function removeQuestion(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await adminService.deleteQuestion(req.params.id);
  success(res, data);
}
