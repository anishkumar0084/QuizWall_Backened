import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { HttpError } from '../../utils/httpError';
import { ensureDefaultCategoriesForGoal } from './ensure-default-categories';

function mapCategory(row: {
  id: string;
  name: string;
  icon: string | null;
  questionCount: number;
  goalSlug: string;
}) {
  return {
    id: row.id,
    title: row.name,
    iconUrl: row.icon,
    questionCount: row.questionCount,
    goalSlug: row.goalSlug,
  };
}

export class CategoriesService {
  private async assertGoalSlug(slug: string): Promise<void> {
    const row = await prisma.study_goals.findFirst({
      where: { slug, isActive: true },
      select: { slug: true },
    });
    if (!row) {
      throw new HttpError(400, 'Invalid or inactive study goal slug');
    }
  }

  async getAllActive(goal?: string | null) {
    const g = goal?.trim().toLowerCase();
    if (g && g.length > 0) {
      await ensureDefaultCategoriesForGoal(g);
    }
    const rows = await prisma.categories.findMany({
      where: {
        isActive: true,
        ...(g && g.length > 0 ? { goalSlug: g } : {}),
      },
      select: {
        id: true,
        name: true,
        icon: true,
        questionCount: true,
        goalSlug: true,
      },
      orderBy: { sortOrder: 'asc' },
    });
    return rows.map((row) => mapCategory(row));
  }

  async getById(id: string) {
    const row = await prisma.categories.findFirst({
      where: { id, isActive: true },
      select: {
        id: true,
        name: true,
        icon: true,
        questionCount: true,
        goalSlug: true,
      },
    });
    if (!row) {
      throw new HttpError(404, 'Category not found');
    }
    return mapCategory(row);
  }

  async create(data: {
    name: string;
    nameHindi?: string;
    description?: string;
    icon?: string;
    color?: string;
    sortOrder?: number;
    goalSlug?: string;
  }) {
    const goalSlug = (data.goalSlug ?? 'general').trim().toLowerCase();
    await this.assertGoalSlug(goalSlug);
    const row = await prisma.categories.create({
      data: {
        name: data.name,
        nameHindi: data.nameHindi ?? null,
        description: data.description ?? null,
        icon: data.icon ?? null,
        color: data.color ?? null,
        sortOrder: data.sortOrder ?? 0,
        goalSlug,
      },
      select: {
        id: true,
        name: true,
        icon: true,
        questionCount: true,
        goalSlug: true,
      },
    });
    return mapCategory(row);
  }

  async update(
    id: string,
    data: Partial<{
      name: string;
      nameHindi: string;
      description: string;
      icon: string;
      color: string;
      sortOrder: number;
      goalSlug: string;
    }>
  ) {
    if (data.goalSlug !== undefined) {
      const slug = data.goalSlug.trim().toLowerCase();
      await this.assertGoalSlug(slug);
    }
    const patch: Prisma.categoriesUpdateInput = {};
    if (data.name !== undefined) patch.name = data.name;
    if (data.nameHindi !== undefined) patch.nameHindi = data.nameHindi;
    if (data.description !== undefined) patch.description = data.description;
    if (data.icon !== undefined) patch.icon = data.icon;
    if (data.color !== undefined) patch.color = data.color;
    if (data.sortOrder !== undefined) patch.sortOrder = data.sortOrder;
    if (data.goalSlug !== undefined) {
      patch.studyGoal = { connect: { slug: data.goalSlug.trim().toLowerCase() } };
    }

    if (Object.keys(patch).length === 0) {
      return this.getById(id);
    }

    try {
      const row = await prisma.categories.update({
        where: { id },
        data: patch,
        select: {
          id: true,
          name: true,
          icon: true,
          questionCount: true,
          goalSlug: true,
        },
      });
      return mapCategory(row);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') {
        throw new HttpError(404, 'Category not found');
      }
      throw e;
    }
  }

  async toggle(id: string) {
    const existing = await prisma.categories.findUnique({
      where: { id },
      select: { isActive: true },
    });
    if (!existing) {
      throw new HttpError(404, 'Category not found');
    }
    const updated = await prisma.categories.update({
      where: { id },
      data: { isActive: !existing.isActive },
      select: { isActive: true },
    });
    return { id, isActive: updated.isActive };
  }
}

export const categoriesService = new CategoriesService();
