/**
 * Characters of the daily session and of the Chain Boss (characters prompt §3, §6): each
 * turns its screen's situation into a cue and shows it on top of the active card.
 */
import React from 'react';
import {
  chainBossCue,
  characterCue,
  summaryLanternCue,
  type ChainBossSituation,
  type SessionSituation,
} from '../logic/characterCues';
import { CharacterRow, useCueMemory } from './CharacterRow';
import { PixelCharacter } from './PixelCharacter';

/** How far the character's base overlaps the card border (CSS px). */
export const CHARACTER_OVERLAP_PX = 4;

const SESSION_MAIN_BUTTONS = [
  '[data-testid="tier1-start-practice-btn"]',
  '[data-testid="warmup-continue-btn"]',
  '[data-testid="warmup-check-btn"]',
  '[data-testid="oral-reveal-resume-btn"]',
  '[data-testid="flashcard-reveal-btn"]',
  '[data-testid^="rate-"]',
];

const CHAIN_BOSS_MAIN_BUTTONS = ['[data-testid="chain-boss-reveal-btn"]', '[data-testid^="chain-rate-"]'];

export const SessionCharacter: React.FC<{ situation: SessionSituation; enabled: boolean }> = ({ situation, enabled }) => {
  const cue = useCueMemory((memory) => characterCue(situation, memory));
  return (
    <CharacterRow
      cue={cue}
      enabled={enabled}
      fitKey={`${situation.visit}|${situation.cardId}|${situation.step}|${situation.revealed}`}
      fitScope='[data-testid="flashcard-card"]'
      mainButtons={SESSION_MAIN_BUTTONS}
      overlap={CHARACTER_OVERLAP_PX}
      testId="session-character"
    />
  );
};

export const ChainBossCharacter: React.FC<{ situation: ChainBossSituation; enabled: boolean }> = ({ situation, enabled }) => {
  const cue = useCueMemory((memory) => chainBossCue(situation, memory));
  return (
    <CharacterRow
      cue={cue}
      enabled={enabled}
      fitKey={`${situation.linkOrder}|${situation.attempt}|${situation.revealed}`}
      fitScope='[data-testid="chain-boss-active-card"]'
      mainButtons={CHAIN_BOSS_MAIN_BUTTONS}
      overlap={CHARACTER_OVERLAP_PX}
      testId="chain-boss-character"
    />
  );
};

/** Session summary: the lantern in place of the check icon; it celebrates once per summary. */
export const SummaryLantern: React.FC<{ hadItems: boolean }> = ({ hadItems }) => {
  const cue = summaryLanternCue(hadItems);
  return (
    <div data-testid="summary-lantern" data-character-state={cue.state} className="flex justify-center">
      <PixelCharacter who={cue.who} state={cue.state} rest={cue.rest} playKey={cue.key} size={84} />
    </div>
  );
};
