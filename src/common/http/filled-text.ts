import { z } from 'zod';

/**
 * Text that must hold a visible character. The `\S` pattern is what the trim enforces, so the
 * published contract matches it (a lone `\v` is refused, as the schema says).
 */
export const filledText = (): z.ZodString => z.string().trim().regex(/\S/u);
