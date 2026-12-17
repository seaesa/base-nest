import { z } from 'zod';

const stateSchema = z.enum(['ok', 'down']);
export type ProbeState = z.output<typeof stateSchema>;

export const liveSchema = z.object({ status: z.literal('ok') });
export const healthSchema = z
  .object({ status: stateSchema, database: stateSchema, redis: stateSchema })
  .meta({ id: 'Health' });
export type Health = z.output<typeof healthSchema>;
