import { query } from '../../config/database';
import { HttpError } from '../../utils/httpError';

function mapCategory(row: Record<string, unknown>) {
  return {
    id: row.id as string,
    title: row.name as string,
    iconUrl: row.icon ? String(row.icon) : null,
    questionCount: Number(row.question_count),
  };
}

export class CategoriesService {
  async getAllActive() {
    const r = await query(
      `SELECT id, name, icon, question_count FROM categories WHERE is_active = true ORDER BY sort_order ASC`
    );
    return r.rows.map((row) => mapCategory(row as Record<string, unknown>));
  }

  async getById(id: string) {
    const r = await query(
      `SELECT id, name, icon, question_count FROM categories WHERE id = $1 AND is_active = true`,
      [id]
    );
    if (r.rows.length === 0) {
      throw new HttpError(404, 'Category not found');
    }
    return mapCategory(r.rows[0] as Record<string, unknown>);
  }

  async create(data: {
    name: string;
    nameHindi?: string;
    description?: string;
    icon?: string;
    color?: string;
    sortOrder?: number;
  }) {
    const r = await query(
      `INSERT INTO categories (name, name_hindi, description, icon, color, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, icon, question_count`,
      [
        data.name,
        data.nameHindi ?? null,
        data.description ?? null,
        data.icon ?? null,
        data.color ?? null,
        data.sortOrder ?? 0,
      ]
    );
    return mapCategory(r.rows[0] as Record<string, unknown>);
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
    }>
  ) {
    const fields: string[] = [];
    const vals: unknown[] = [];
    let i = 1;
    if (data.name !== undefined) {
      fields.push(`name = $${i++}`);
      vals.push(data.name);
    }
    if (data.nameHindi !== undefined) {
      fields.push(`name_hindi = $${i++}`);
      vals.push(data.nameHindi);
    }
    if (data.description !== undefined) {
      fields.push(`description = $${i++}`);
      vals.push(data.description);
    }
    if (data.icon !== undefined) {
      fields.push(`icon = $${i++}`);
      vals.push(data.icon);
    }
    if (data.color !== undefined) {
      fields.push(`color = $${i++}`);
      vals.push(data.color);
    }
    if (data.sortOrder !== undefined) {
      fields.push(`sort_order = $${i++}`);
      vals.push(data.sortOrder);
    }
    if (fields.length === 0) {
      return this.getById(id);
    }
    vals.push(id);
    const r = await query(
      `UPDATE categories SET ${fields.join(', ')} WHERE id = $${i} RETURNING id, name, icon, question_count`,
      vals
    );
    if (r.rows.length === 0) {
      throw new HttpError(404, 'Category not found');
    }
    return mapCategory(r.rows[0] as Record<string, unknown>);
  }

  async toggle(id: string) {
    await query(`UPDATE categories SET is_active = NOT is_active WHERE id = $1`, [id]);
    const r = await query(`SELECT is_active FROM categories WHERE id = $1`, [id]);
    if (r.rows.length === 0) {
      throw new HttpError(404, 'Category not found');
    }
    return { id, isActive: (r.rows[0] as { is_active: boolean }).is_active };
  }
}

export const categoriesService = new CategoriesService();
