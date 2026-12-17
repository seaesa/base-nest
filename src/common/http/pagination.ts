import { z } from 'zod';

const PAGE_SIZE_MAX = 100;
const PAGE_SIZE_DEFAULT = 20;

/** `?page=&pageSize=`, shared by every numbered list. */
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(PAGE_SIZE_DEFAULT),
});
export type PageQuery = z.output<typeof pageQuerySchema>;

export function pageSchema<T extends z.ZodType>(item: T, id: string) {
  return z.object({ items: z.array(item), total: z.int(), page: z.int(), pageSize: z.int() }).meta({ id });
}

/** Prisma `skip`/`take` for a page. */
export function pageWindow({ page, pageSize }: PageQuery): { skip: number; take: number } {
  return { skip: (page - 1) * pageSize, take: pageSize };
}
