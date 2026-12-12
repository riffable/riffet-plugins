import type { BenchCase } from '../types';
import { cursorPath, mentionOrder, conversationRules, timelineCache } from './objective';
import { stopReceipts, callDelivery, reading, memberSettings, splitCalls } from './review';
import { dispatchHistory } from './evolution';

// Increment when inputs, acceptance criteria or verification scripts change.
export const CASESET_VERSION = '1.0.0';

export const cases: BenchCase[] = [
  cursorPath,
  mentionOrder,
  conversationRules,
  stopReceipts,
  timelineCache,
  callDelivery,
  reading,
  memberSettings,
  splitCalls,
  dispatchHistory,
];
