import type { Severity } from '@mis/engine/contract';

export type Role = 'admin' | 'supervisor' | 'operator' | 'responder' | 'auditor';
export interface User { id: string; org_id: string | null; email: string; name: string; role: Role; totp_on: number; on_duty: number }
export type Row = Record<string, SqlStorageValue>;

export const MIN = 60_000, DAY = 86_400_000;
/** How long a person has to check, and then acknowledge, an incident before it is escalated. */
export const DUE: Record<Severity, number> = { critical: 5 * MIN, high: 15 * MIN, medium: 60 * MIN, low: 240 * MIN };
export const DEFAULT_SETTINGS = {
  'public.advisories': false, 'public.map': false, 'public.stats': false, 'public.reports': false,
  'public.welcome': 'Official safety notices and a way to report a danger you have seen.',
  'retention.dismissedDays': 7, 'retention.evidenceDays': 90, 'retention.incidentDays': 365,
};
export type Settings = typeof DEFAULT_SETTINGS;
