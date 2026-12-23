/**
 * Android back button (Phase 3 §9): skip the intro, else close the open player, else go back
 * to the path, else exit the app.
 */
export type BackAction = 'skip_intro' | 'close_player' | 'to_path' | 'exit';

export function resolveBackAction(state: {
  introShown: boolean;
  playerOpen: boolean;
  view: 'hero' | 'stages' | 'settings' | 'reader';
}): BackAction {
  if (state.introShown) return 'skip_intro';
  if (state.playerOpen) return 'close_player';
  if (state.view === 'settings' || state.view === 'reader') return 'to_path';
  return 'exit';
}
