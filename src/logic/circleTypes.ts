/** The answers of `/api/circle`. */
import type { CircleProfile } from './circleNames';

/** What everyone sees of a learner. */
export interface CircleRow extends CircleProfile {
  place: number;
  points: number;
  me?: true;
}
export interface MyCircle {
  /** The server's clock, in ms: the phone's may be wrong. */
  now: number;
  week: number;
  endsAt: number;
  me: CircleProfile & { canRename: boolean };
  /** Empty before the first points of the week. */
  rows: CircleRow[];
  points: { new: number; review: number; session: number; total: number };
  voicePrecision: number | null;
  previous: { week: number; place: number; size: number; points: number; best: boolean } | null;
}
export interface Everyone {
  now: number;
  week: number;
  endsAt: number;
  size: number;
  top: CircleRow[];
  around: CircleRow[];
}
