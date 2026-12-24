/**
 * Android back button (mobile UI §2): skip the opening → close the open sheet → close the
 * open player → settings back to تقدّمي → the reader back to where it was opened → the other
 * tabs back to المسار → exit.
 */
import type { AppView } from './viewRouting';

export type BackAction =
  | 'skip_intro'
  | 'close_sheet'
  | 'close_player'
  | 'settings_to_progress'
  | 'reader_back'
  | 'to_path'
  | 'exit';

export function resolveBackAction(state: {
  introShown: boolean;
  sheetOpen: boolean;
  playerOpen: boolean;
  view: AppView;
}): BackAction {
  if (state.introShown) return 'skip_intro';
  if (state.sheetOpen) return 'close_sheet';
  if (state.playerOpen) return 'close_player';
  if (state.view === 'settings') return 'settings_to_progress';
  if (state.view === 'reader') return 'reader_back';
  if (state.view !== 'stages') return 'to_path';
  return 'exit';
}
