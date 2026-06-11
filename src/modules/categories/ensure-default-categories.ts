import { prisma } from '../../config/prisma';
import { logger } from '../../config/logger';
import { templatesForGoal } from './default-categories';

/**
 * Ensures every study goal has starter categories without admin setup.
 * Idempotent: only runs when the goal has zero active categories.
 */
export async function ensureDefaultCategoriesForGoal(goalSlug: string): Promise<void> {
  const slug = goalSlug.trim().toLowerCase();
  if (!slug) {
    return;
  }

  const goal = await prisma.study_goals.findFirst({
    where: { slug, isActive: true },
    select: { slug: true },
  });
  if (!goal) {
    return;
  }

  const existing = await prisma.categories.count({
    where: { goalSlug: slug, isActive: true },
  });
  if (existing > 0) {
    return;
  }

  const templates = templatesForGoal(slug);
  await prisma.$transaction(async (tx) => {
    const again = await tx.categories.count({
      where: { goalSlug: slug, isActive: true },
    });
    if (again > 0) {
      return;
    }

    for (const t of templates) {
      await tx.categories.create({
        data: {
          name: t.name,
          nameHindi: t.nameHindi ?? null,
          description: t.description ?? null,
          color: t.color ?? null,
          sortOrder: t.sortOrder,
          goalSlug: slug,
          questionCount: 0,
          isActive: true,
        },
      });
    }
  });

  logger.info(`Auto-seeded ${templates.length} default categories for study goal "${slug}"`);
}

/**
 * Seeds default categories for all active study goals (server startup).
 */
export async function ensureAllDefaultCategories(): Promise<void> {
  const goals = await prisma.study_goals.findMany({
    where: { isActive: true },
    select: { slug: true },
    orderBy: { sortOrder: 'asc' },
  });
  for (const g of goals) {
    await ensureDefaultCategoriesForGoal(g.slug);
  }
}
