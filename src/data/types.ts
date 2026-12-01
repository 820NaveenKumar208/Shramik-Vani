export type LedgerKind = 'work' | 'advance';

export interface LedgerEntry {
  id: string;
  kind: LedgerKind;
  createdAt: string;
  dayKey: string;
  contractor?: string;
  site?: string;
  hours?: number;
  clockIn?: string;
  clockOut?: string;
  earnedRupees?: number;
  advanceRupees?: number;
  phrase: string;
  syncedAt?: string;
}

export interface VoiceEntities {
  contractor?: string;
  site?: string;
  hours?: number;
  amount?: number;
  time?: string;
  isCorrection?: boolean;
}

export type VoiceIntent = 'clock_in' | 'clock_out' | 'work' | 'advance' | 'settle' | 'correction' | 'unknown';

export interface ParsedCommand {
  intent: VoiceIntent;
  entities: VoiceEntities;
  reply: string;
  understandable: boolean;
}
