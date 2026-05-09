import { Response } from 'express';
import { AuthenticatedRequest } from '../../types';
import { categoriesService } from './categories.service';

export async function listAll(req: AuthenticatedRequest, res: Response): Promise<void> {
  const goal = typeof req.query.goal === 'string' ? req.query.goal : undefined;
  const items = await categoriesService.getAllActive(goal);
  res.json(items);
}

export async function getOne(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  const cat = await categoriesService.getById(id);
  res.json(cat);
}

export async function create(req: AuthenticatedRequest, res: Response): Promise<void> {
  const body = req.body as Record<string, unknown>;
  const cat = await categoriesService.create({
    name: body.name as string,
    nameHindi: body.nameHindi as string | undefined,
    description: body.description as string | undefined,
    icon: body.icon as string | undefined,
    color: body.color as string | undefined,
    sortOrder: body.sortOrder as number | undefined,
    goalSlug: typeof body.goalSlug === 'string' ? body.goalSlug : undefined,
  });
  res.status(201).json(cat);
}

export async function update(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  const body = req.body as Record<string, unknown>;
  const cat = await categoriesService.update(id, {
    name: body.name as string | undefined,
    nameHindi: body.nameHindi as string | undefined,
    description: body.description as string | undefined,
    icon: body.icon as string | undefined,
    color: body.color as string | undefined,
    sortOrder: body.sortOrder as number | undefined,
    goalSlug: typeof body.goalSlug === 'string' ? body.goalSlug : undefined,
  });
  res.json(cat);
}

export async function toggle(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  const result = await categoriesService.toggle(id);
  res.json(result);
}
