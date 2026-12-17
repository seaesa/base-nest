/** Queue names and their job payloads. Producers and processors import from here only. */
export const QUEUE = { email: 'email', tasks: 'tasks' } as const;

export interface EmailJob {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export const TASK_JOB = { remindDue: 'remind-due' } as const;

export const JOB_DEFAULTS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 1000 },
  removeOnComplete: 1000,
  removeOnFail: 5000,
} as const;
