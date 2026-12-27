import React, { useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Baseline,
  CalendarClock,
  Check,
  ChevronLeft,
  Ellipsis,
  FileUp,
  Keyboard,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkle,
  Sunrise,
  Target,
  UserRound,
} from 'lucide-react';
import { formatHadithText, UserProgress, type DailyNewCardsLimit } from '../logic/lessonEngine';
import { DAILY_GOAL_OPTIONS, dailyGoalDetail } from '../logic/dailyGoal';
import type { ReminderSettings } from '../logic/reminders';
import type { ReminderPermission } from '../utils/reminderNotifications';
import { ReminderRows } from './ReminderControls';
import { listHadiths } from '../content/registry';
import { CLIENT_CONTENT_OPTIONS } from '../content/clientContent';
import { BUNDLED_VOICES } from '../content/audioManifest';
import { apiUrl } from '../utils/apiBase';
import { playArabicVoice, stopVoicePlayback } from '../utils/voicePlayer';
import { VOICE_OPTIONS, VOICE_SOURCE_OPTIONS, VoiceId, VoiceSource } from '../logic/speechPrompt';
import { dailyGoalName, settingsSample, voiceShortLabel } from '../logic/settingsView';
import { loadOptions } from '../appStorage';
import { getLocalDateIso } from '../logic/dates';
import { BACKUP_ERROR_TEXT, MAX_BACKUP_BYTES, parseBackup, shouldSuggestBackup, summarizeProgress } from '../logic/backup';
import type { ExportResult } from '../utils/backupFile';
import { BackupSection, ReplaceProgressSheet, type PendingReplacement } from './BackupSection';
import { CircleSettings } from './circle/CircleSettings';
import { ListGroup, ListRow } from './ui/ListGroup';
import { LanternSwitch } from './ui/LanternSwitch';
import { BottomSheet } from './ui/BottomSheet';
import { tapLight } from './ui/haptics';
import { PixelCharacter } from './PixelCharacter';
import { formatNumber, plusText } from '../logic/numbers';

interface SettingsViewProps {
  progress: UserProgress;
  onToggleSound: () => void;
  onToggleAutoRead: () => void;
  onToggleFajrAmbience: () => void;
  onToggleTashkeel: () => void;
  onToggleCharacters: () => void;
  onToggleTypingChallenge: () => void;
  onAdvanceDay: () => void;
  onSelectDailyNewCards: (count: DailyNewCardsLimit) => void;
  onSelectVoice: (voice: VoiceId) => void;
  onSelectVoiceSource: (source: VoiceSource) => void;
  onResetProgress: () => void;
  backup: {
    /** An import can still be undone (until the app restarts). */
    canUndo: boolean;
    onExport: () => Promise<ExportResult>;
    /** False when the current progress could not be kept: nothing was replaced. */
    onImport: (progress: UserProgress) => Promise<boolean>;
    readUndoCopy: () => Promise<UserProgress | null>;
    onUndo: (previous: UserProgress) => void;
  };
  /** Native app only (null on the web, which has no reminders). */
  reminder?: {
    permission: ReminderPermission;
    onChange: (value: ReminderSettings) => void;
    onFixPermission: () => void;
  } | null;
}

type SettingsSheet = 'goal' | 'voice' | 'advanced' | 'reset' | 'replace' | null;

/** A selectable option in a sheet: the check shows the choice, not colour alone. */
const OptionButton: React.FC<{
  selected: boolean;
  onClick: () => void;
  testId?: string;
  /** `none`: it starts a reading. */
  sound?: 'none';
  children: React.ReactNode;
}> = ({ selected, onClick, testId, sound, children }) => (
  <button
    type="button"
    role="radio"
    aria-checked={selected}
    data-testid={testId}
    data-sound={sound}
    onClick={onClick}
    className="ui-option"
    data-selected={selected}
  >
    <span className="flex-1 min-w-0">{children}</span>
    <span className="ui-option-mark" aria-hidden="true">
      {selected && <Check strokeWidth={3} />}
    </span>
  </button>
);

/** Settings (§6): grouped rows, details in sheets, no paragraph under any row. */
export const SettingsView: React.FC<SettingsViewProps> = ({
  progress,
  onToggleSound,
  onToggleAutoRead,
  onToggleFajrAmbience,
  onToggleTashkeel,
  onToggleCharacters,
  onToggleTypingChallenge,
  onAdvanceDay,
  onSelectDailyNewCards,
  onSelectVoice,
  onSelectVoiceSource,
  onResetProgress,
  backup,
  reminder = null,
}) => {
  const [sheet, setSheet] = useState<SettingsSheet>(null);
  const [goalPick, setGoalPick] = useState(0);
  const advancedRowRef = useRef<HTMLButtonElement>(null);
  const isDevBuild = Boolean(import.meta.env?.DEV);
  const showVoices = isDevBuild || BUNDLED_VOICES.length > 1;
  const sample = useMemo(() => settingsSample(listHadiths(CLIENT_CONTENT_OPTIONS)), []);
  const hasAnyProgress =
    progress.xp > 0 ||
    progress.dayOffset > 0 ||
    Object.keys(progress.flashcardStates ?? {}).length > 0 ||
    progress.completedStageIds.length > 0;

  const closeSheet = () => {
    if (sheet === 'voice') stopVoicePlayback();
    setSheet(null);
  };

  const closeReset = () => {
    setSheet(null);
    // The reset sheet was opened from the advanced sheet, which is gone: focus its row.
    window.setTimeout(() => {
      if (document.activeElement === document.body) advancedRowRef.current?.focus({ preventScroll: true });
    }, 340);
  };

  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMessage, setBackupMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [replacement, setReplacement] = useState<(PendingReplacement & { progress: UserProgress }) | null>(null);
  const fail = (text: string) => setBackupMessage({ text, isError: true });

  const runBackupStep = async (step: () => Promise<void>) => {
    if (backupBusy) return;
    setBackupBusy(true);
    setBackupMessage(null);
    try {
      await step();
    } finally {
      setBackupBusy(false);
    }
  };

  const exportBackup = () =>
    runBackupStep(async () => {
      const result = await backup.onExport();
      if (result === 'done') setBackupMessage({ text: 'صُدِّرت نسختك', isError: false });
      else if (result === 'failed') fail('تعذّر تصدير النسخة. حاول مرة أخرى.');
    });

  const askToReplace = (kind: PendingReplacement['kind'], next: UserProgress, exportedAt: string | null) => {
    setReplacement({ kind, exportedAt, progress: next, summary: summarizeProgress(next, getLocalDateIso()) });
    setSheet('replace');
  };

  const pickBackupFile = (file: File) =>
    runBackupStep(async () => {
      if (file.size > MAX_BACKUP_BYTES) return fail(BACKUP_ERROR_TEXT.invalid);
      const text = await file.text().catch(() => null);
      if (text === null) return fail('تعذّرت قراءة الملف. حاول مرة أخرى.');
      const parsed = parseBackup(text, loadOptions());
      if ('error' in parsed) return fail(BACKUP_ERROR_TEXT[parsed.error]);
      askToReplace('import', parsed.progress, parsed.exportedAt);
    });

  const openUndo = () =>
    runBackupStep(async () => {
      const previous = await backup.readUndoCopy();
      if (previous) askToReplace('undo', previous, null);
      else fail('تعذّرت استعادة تقدّمك السابق.');
    });

  const confirmReplacement = () =>
    runBackupStep(async () => {
      if (!replacement) return;
      if (replacement.kind === 'undo') {
        backup.onUndo(replacement.progress);
        setBackupMessage({ text: 'عاد تقدّمك السابق', isError: false });
      } else if (await backup.onImport(replacement.progress)) {
        setBackupMessage({ text: 'استُوردت النسخة', isError: false });
      } else {
        fail('تعذّر حفظ تقدّمك الحالي، فلم يتغيّر شيء.');
      }
      setSheet('advanced');
    });

  const pickVoice = (voice: VoiceId) => {
    tapLight();
    onSelectVoice(voice);
    if (!sample) return;
    void playArabicVoice({
      text: sample.cardText,
      keyId: 'settings-voice-sample',
      styleMode: 'hadith',
      voiceName: voice,
      voiceSource: progress.voiceSource,
      onStateChange: () => {},
    });
  };

  return (
    <main className="ui-column pb-10" data-testid="settings-view">
      <ListGroup title="الحفظ" testId="settings-group-memorize">
        <ListRow
          testId="daily-goal-row"
          icon={<Target aria-hidden="true" />}
          label="هدفك اليومي"
          value={dailyGoalName(progress.dailyNewCards)}
          onClick={() => setSheet('goal')}
        />
        {reminder && (
          <ReminderRows
            value={progress.reminder}
            permission={reminder.permission}
            onChange={reminder.onChange}
            onFixPermission={reminder.onFixPermission}
          />
        )}
      </ListGroup>

      <ListGroup title="الصوت" testId="settings-group-sound">
        {showVoices && (
          <ListRow
            testId="voice-row"
            icon={<AudioLines aria-hidden="true" />}
            label="صوت القارئ"
            value={voiceShortLabel(progress.voiceName)}
            onClick={() => setSheet('voice')}
          />
        )}
        <LanternSwitch
          testId="toggle-auto-read"
          icon={<Play aria-hidden="true" />}
          label="القراءة التلقائية"
          checked={progress.autoReadVoice}
          onChange={onToggleAutoRead}
        />
        <LanternSwitch
          testId="toggle-sound"
          icon={<Sparkle aria-hidden="true" />}
          label="المؤثرات الصوتية"
          checked={progress.soundEnabled}
          onChange={onToggleSound}
        />
        {/* The ambience plays only with effects on (unchanged), so it is dimmed while they are off. */}
        <LanternSwitch
          testId="toggle-fajr"
          icon={<Sunrise aria-hidden="true" />}
          label="أجواء الفجر"
          checked={progress.fajrAmbienceEnabled && progress.soundEnabled}
          disabled={!progress.soundEnabled}
          onChange={onToggleFajrAmbience}
        />
      </ListGroup>

      <ListGroup title="العرض" testId="settings-group-display">
        {sample && (
          <div className="ui-row ui-sample" data-tashkeel={progress.tashkeelEnabled} aria-hidden="true">
            <span className="font-hadith" data-variant="on">{formatHadithText(sample.words, true)}</span>
            <span className="font-hadith" data-variant="off">{formatHadithText(sample.words, false)}</span>
          </div>
        )}
        <LanternSwitch
          testId="toggle-tashkeel-btn"
          icon={<Baseline aria-hidden="true" />}
          label="إظهار التشكيل"
          checked={progress.tashkeelEnabled}
          onChange={onToggleTashkeel}
        />
        <LanternSwitch
          testId="characters-toggle"
          icon={<UserRound aria-hidden="true" />}
          label="الشخصيات المتحركة"
          checked={progress.charactersEnabled}
          onChange={onToggleCharacters}
        />
      </ListGroup>

      <CircleSettings />

      <ListGroup className="pt-5">
        <button
          ref={advancedRowRef}
          type="button"
          className="ui-row"
          data-testid="settings-advanced" data-sound="open"
          onClick={() => {
            setBackupMessage(null);
            setSheet('advanced');
          }}
        >
          <Ellipsis aria-hidden="true" />
          <span className="ui-row-label">خيارات متقدمة</span>
          <ChevronLeft className="ui-chevron" aria-hidden="true" />
        </button>
      </ListGroup>
      {shouldSuggestBackup(progress, getLocalDateIso()) && (
        <p className="px-5 pt-3 text-[14px] text-[var(--ui-soft)]" data-testid="backup-nudge">
          احفظ نسخة من تقدّمك
        </p>
      )}

      {/* Daily goal: the three existing options; the choice applies at once. */}
      <BottomSheet open={sheet === 'goal'} onClose={closeSheet} labelledBy="goal-sheet-title" testId="daily-goal-section">
        <div className="text-center">
          {progress.charactersEnabled && (
            <div className="flex justify-center" data-testid="goal-student">
              <PixelCharacter who="student" state={goalPick ? 'happy' : 'idle'} rest="idle" playKey={`goal-${goalPick}`} size={112} />
            </div>
          )}
          <h2 id="goal-sheet-title" className="ui-title mt-2 mb-4">هدفك اليومي</h2>
        </div>
        <div role="radiogroup" aria-labelledby="goal-sheet-title">
          {DAILY_GOAL_OPTIONS.map((option) => (
            <OptionButton
              key={option.cards}
              testId={`daily-new-cards-${option.cards}`}
              selected={progress.dailyNewCards === option.cards}
              onClick={() => {
                tapLight();
                if (progress.dailyNewCards !== option.cards) {
                  onSelectDailyNewCards(option.cards);
                  setGoalPick((n) => n + 1);
                }
              }}
            >
              <span className="block font-bold">{option.name}</span>
              <span className="block text-[14px] text-[var(--ui-soft)] tabular-nums">
                {dailyGoalDetail(option, formatNumber)}
              </span>
            </OptionButton>
          ))}
        </div>
      </BottomSheet>

      {/* Voice: a tap selects and plays a sample from a reviewed hadith. */}
      {showVoices && (
        <BottomSheet open={sheet === 'voice'} onClose={closeSheet} labelledBy="voice-sheet-title" testId="voice-sheet">
          <h2 id="voice-sheet-title" className="ui-title">صوت القارئ</h2>
          <p className="text-[15px] text-[var(--ui-soft)] mb-4">اضغط لتسمع عيّنة ثم اختر</p>
          <div role="radiogroup" aria-labelledby="voice-sheet-title">
            {VOICE_OPTIONS.map((v) => (
              <OptionButton
                key={v.id}
                testId={`voice-option-${v.id}`}
                sound="none"
                selected={progress.voiceName === v.id}
                onClick={() => pickVoice(v.id)}
              >
                <span className="font-bold">{v.label}</span>
              </OptionButton>
            ))}
          </div>
        </BottomSheet>
      )}

      <BottomSheet open={sheet === 'advanced'} onClose={closeSheet} labelledBy="advanced-sheet-title" testId="advanced-sheet">
        <h2 id="advanced-sheet-title" className="ui-title">خيارات متقدمة</h2>
        <p className="text-[15px] text-[var(--ui-soft)] mb-4">إعدادات نادرة الاستخدام</p>
        <BackupSection
          lastBackupAt={progress.lastBackupAt}
          canExport={hasAnyProgress}
          busy={backupBusy}
          message={backupMessage}
          canUndo={backup.canUndo}
          onExport={() => void exportBackup()}
          onPickFile={(file) => void pickBackupFile(file)}
          onUndo={() => void openUndo()}
        />
        <div className="ui-group tb-board mx-0!">
          <LanternSwitch
            testId="toggle-typing-challenge-btn"
            icon={<Keyboard aria-hidden="true" />}
            label="تحدي الكتابة للمتقنين"
            checked={progress.typingChallengeEnabled}
            onChange={onToggleTypingChallenge}
          />
          <a
            className="ui-row"
            href={apiUrl('/privacy')}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="privacy-link"
          >
            <ShieldCheck aria-hidden="true" />
            <span className="ui-row-label">سياسة الخصوصية</span>
          </a>
          {isDevBuild && (
            <button type="button" className="ui-row" data-testid="simulate-next-day-btn" onClick={onAdvanceDay}>
              <CalendarClock aria-hidden="true" />
              <span className="ui-row-label">محاكاة مرور يوم (للتطوير)</span>
              <span className="ui-row-value tabular-nums" data-testid="simulated-day-status">
                {plusText(progress.dayOffset)}
              </span>
            </button>
          )}
          <button
            type="button"
            className="ui-row ui-row-danger"
            data-testid="reset-progress-btn" data-sound="open"
            disabled={!hasAnyProgress}
            onClick={() => {
              setBackupMessage(null);
              setSheet('reset');
            }}
          >
            <RotateCcw aria-hidden="true" />
            <span className="ui-row-label">إعادة ضبط التقدم</span>
          </button>
        </div>
        {isDevBuild && (
          <div role="radiogroup" aria-label="مصدر الصوت (للتطوير)" className="mt-4">
            <h3 className="ui-label px-1!">مصدر الصوت (للتطوير)</h3>
            {VOICE_SOURCE_OPTIONS.map((src) => (
              <OptionButton
                key={src.id}
                testId={`voice-source-${src.id}`}
                selected={progress.voiceSource === src.id}
                onClick={() => onSelectVoiceSource(src.id)}
              >
                <span className="font-bold text-[15px]">{src.label}</span>
              </OptionButton>
            ))}
          </div>
        )}
      </BottomSheet>

      {/* Reset needs this second, explicit tap. Closing in any other way only cancels. */}
      <BottomSheet open={sheet === 'reset'} onClose={closeReset} labelledBy="reset-sheet-title" testId="reset-sheet">
        <h2 id="reset-sheet-title" className="ui-title">إعادة ضبط التقدم</h2>
        <p className="text-[16px] leading-relaxed text-[var(--ui-cream)] mt-2 mb-5" data-testid="reset-warning">
          سيُحذف تقدّمك كله: الأحاديث المحفوظة والسلسلة والنقاط. لا يمكن التراجع.
        </p>
        <button type="button" className="ui-gold w-full" data-testid="reset-cancel" data-sound="back" onClick={closeReset}>
          إلغاء
        </button>
        <button
          type="button"
          className="ui-secondary w-full mt-4"
          data-testid="reset-export"
          disabled={backupBusy}
          onClick={() => void exportBackup()}
        >
          <FileUp className="w-5 h-5" aria-hidden="true" />
          صدّر نسخة أولًا
        </button>
        <p role="status" className="text-center text-[15px] font-semibold mt-2">{backupMessage?.text}</p>
        <button
          type="button"
          className="ui-danger-btn"
          data-testid="reset-confirm"
          onClick={() => {
            setSheet(null);
            onResetProgress();
          }}
        >
          احذف تقدّمي
        </button>
      </BottomSheet>

      <ReplaceProgressSheet
        open={sheet === 'replace'}
        pending={replacement}
        busy={backupBusy}
        onClose={() => setSheet('advanced')}
        onConfirm={() => void confirmReplacement()}
      />
    </main>
  );
};
