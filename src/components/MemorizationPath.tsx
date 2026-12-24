import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Crown,
  Flame,
  Hourglass,
  Keyboard,
  Link2,
  Lock,
  Play,
  ScrollText,
  Snowflake,
  Sparkles,
  X,
} from 'lucide-react';
import { HADITH_STAGES, HadithStage } from '../data/hadithJibril';
import { JIBRIL_HADITH_ID } from '../content/registry';
import { UserProgress } from '../logic/lessonEngine';
import { getHadithRequirement } from '../logic/hadithProgress';
import { getDisplayedStreak } from '../logic/streak';
import { streakLanternState } from '../logic/characterCues';
import { PixelCharacter } from './PixelCharacter';
import { getLocalDateIso } from '../logic/dates';
import {
  buildHadithPathNodes,
  computeChainBossEligibility,
  computeHadithMasteryMetrics,
  createProgressionContext,
  getDailySessionSummaryForProgress,
  groupPathByVolume,
  MASTERY_BADGE_THRESHOLD,
  type PathNode,
  type SessionContext,
  toArabicDigits,
} from '../logic/manuscriptMap';
import { MnemonicTier, ScrollMasteryColor } from '../logic/mnemonicEngine';
import { NawawiLibraryDrawer } from './NawawiLibraryDrawer';

export { toArabicDigits };

interface MemorizationPathProps {
  progress: UserProgress;
  /** This build's content (drafts in dev only) and today's local date. */
  sessionContext: SessionContext;
  activeStage: HadithStage;
  onStartDailySession: (allowExtraPractice?: boolean) => void;
  onStartChainBoss: (hadithId: string) => void;
  onStartTypingChallenge: (stage: HadithStage, tier: MnemonicTier) => void;
  onOpenReader: (hadithId: string) => void;
  /** One-time card for existing learners: «جديد: اختر هدفك اليومي…» (null = hidden). */
  goalNotice?: { text: string; onOpen: () => void; onDismiss: () => void } | null;
}

const WINDING_X_OFFSET_PX = [0, 74, 108, 36, -68, -104, -34];

const NODE_STATE_LABEL: Record<PathNode['state'], string> = {
  learning: 'قيد الحفظ',
  learned: 'محفوظ',
  mastered: 'برُتبة الإتقان',
  locked: 'مقفل',
  coming_soon: 'قريبًا',
};

const RING_STROKE_BY_COLOR: Record<ScrollMasteryColor, string> = {
  slate: '#5c6487',
  cream: '#faeccb',
  amber: '#f2a43b',
  gold: '#ffe496',
};

const HadithRingMedallion: React.FC<{
  node: PathNode;
  isSelected: boolean;
  onClick?: () => void;
}> = ({ node, isSelected, onClick }) => {
  const isInteractive = node.isSelectable;
  const sizePx = isInteractive ? 92 : 74;
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const clampedPct = Math.max(0, Math.min(100, node.masteryPct));
  const strokeDashoffset = circumference * (1 - clampedPct / 100);
  const ringStroke = RING_STROKE_BY_COLOR[node.colorTier];

  // 90% threshold tick mark clockwise from top (-90deg)
  const angle90 = -Math.PI / 2 + 0.9 * 2 * Math.PI;
  const tickX1 = 50 + (radius - 4) * Math.cos(angle90);
  const tickY1 = 50 + (radius - 4) * Math.sin(angle90);
  const tickX2 = 50 + (radius + 4) * Math.cos(angle90);
  const tickY2 = 50 + (radius + 4) * Math.sin(angle90);

  const glowAlpha = isInteractive ? Number((0.08 + node.glowIntensity * 0.42).toFixed(2)) : 0;

  const innerCoreStyle: React.CSSProperties =
    !isInteractive
      ? {
          background: 'radial-gradient(circle, rgba(28,32,56,0.92) 0%, rgba(16,19,36,0.96) 100%)',
        }
      : {
          background: `radial-gradient(circle, rgba(242,184,87,${glowAlpha}) 0%, rgba(28,31,58,0.94) 68%, rgba(17,20,38,0.98) 100%)`,
          boxShadow:
            clampedPct >= 90
              ? '0 0 28px rgba(255, 228, 150, 0.42), inset 0 0 20px rgba(242, 184, 87, 0.25)'
              : clampedPct > 0
              ? `0 0 ${Math.round(12 + node.glowIntensity * 18)}px rgba(242, 184, 87, ${Number(
                  (0.16 + node.glowIntensity * 0.26).toFixed(2)
                )})`
              : '0 8px 24px rgba(6, 8, 18, 0.65)',
        };

  const content = (
    <div className="flex flex-col items-center gap-2 select-none">
      <div
        className="relative flex items-center justify-center"
        style={{ width: sizePx, height: sizePx }}
      >
        {/* Outer SVG Circular Mastery Progress Ring + 90% Marker */}
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full overflow-visible"
        >
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={
              isInteractive ? 'rgba(242, 184, 87, 0.18)' : 'rgba(152, 158, 194, 0.16)'
            }
            strokeWidth={isInteractive ? 5 : 4}
          />

          {clampedPct > 0 && (
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke={ringStroke}
              strokeWidth={isInteractive ? 5.5 : 4.5}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              transform="rotate(-90 50 50)"
              style={{ transition: 'stroke-dashoffset 500ms ease, stroke 350ms ease' }}
            />
          )}

          {/* Subtle 90% mastery gate notch on active Hadith ring */}
          {isInteractive && (
            <line
              x1={tickX1}
              y1={tickY1}
              x2={tickX2}
              y2={tickY2}
              stroke={clampedPct >= 90 ? '#fff0a8' : '#f2b857'}
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity={clampedPct >= 90 ? 1 : 0.72}
            />
          )}
        </svg>

        {/* Inner Medallion */}
        <div
          style={innerCoreStyle}
          className={`relative rounded-full flex flex-col items-center justify-center border transition-all ${
            isInteractive
              ? `w-[70px] h-[70px] group-hover:border-[#ffe496] ${
                  isSelected ? 'border-[#ffe496] shadow-[0_0_18px_rgba(255,228,150,0.45)]' : 'border-[#f2b857]/60'
                }`
              : node.state === 'locked'
              ? 'w-[56px] h-[56px] border-[#f2b857]/30'
              : 'w-[56px] h-[56px] border-[#989ec2]/20'
          }`}
        >
          {node.state === 'mastered' ? (
            <Crown className="w-6 h-6 text-[#ffe496] drop-shadow-[0_0_8px_rgba(255,228,150,0.75)]" />
          ) : node.state === 'learned' ? (
            <CheckCircle2 className="w-5 h-5 text-[#f2b857]" />
          ) : node.state === 'learning' ? (
            <Sparkles className="w-5 h-5 text-[#f2b857]" />
          ) : node.state === 'locked' ? (
            <Lock className="w-4 h-4 text-[#b9a77e]" />
          ) : (
            <Hourglass className="w-4 h-4 text-[#7e85a8]" />
          )}
          <span
            className={`text-[10px] font-bold tabular-nums mt-0.5 ${
              isInteractive
                ? 'text-[#faeccb]'
                : node.state === 'locked'
                ? 'text-[#e8d5a8]'
                : 'text-[#8990b5]'
            }`}
          >
            {toArabicDigits(node.hadith.order)}
          </span>
        </div>
      </div>

      {/* Node Label Below Medallion */}
      <div className="text-center max-w-[11.5rem]">
        <div
          className={`text-xs sm:text-sm font-bold leading-snug ${
            isInteractive
              ? 'text-[#faeccb]'
              : node.state === 'locked'
              ? 'text-[#e8d5a8]'
              : 'text-[#8990b5]'
          }`}
        >
          {node.hadith.title}
        </div>
        <div className="text-[11px] text-[#989ec2] mt-0.5 tabular-nums">
          {isInteractive
            ? `${NODE_STATE_LABEL[node.state]} · ${toArabicDigits(clampedPct)}٪ إتقان`
            : node.state === 'locked'
            ? 'يُفتح بعد حفظ ما قبله'
            : 'قريبًا'}
        </div>
      </div>
    </div>
  );

  if (isInteractive && onClick) {
    return (
      <button
        type="button"
        data-testid={`winding-hadith-node-${node.hadith.order}`}
        data-node-status={node.state}
        data-color-tier={node.colorTier}
        data-mastery-pct={node.masteryPct}
        aria-pressed={isSelected}
        onClick={onClick}
        className="group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ffe496] rounded-2xl p-1.5 transition-transform hover:scale-[1.03]"
      >
        {content}
      </button>
    );
  }

  return (
    <div
      data-testid={`winding-hadith-node-${node.hadith.order}`}
      data-node-status={node.state}
      className={`p-1.5 ${node.state === 'locked' ? 'opacity-85' : 'opacity-60'}`}
    >
      {content}
    </div>
  );
};

export const MemorizationPath: React.FC<MemorizationPathProps> = ({
  progress,
  sessionContext,
  onStartDailySession,
  onStartChainBoss,
  onStartTypingChallenge,
  onOpenReader,
  goalNotice = null,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { contentOptions, todayIso } = sessionContext;
  const streak = getDisplayedStreak(progress, todayIso ?? getLocalDateIso());

  const pathNodes = useMemo(
    () => buildHadithPathNodes(progress, { contentOptions, todayIso }),
    [progress, contentOptions, todayIso]
  );
  const volumes = useMemo(() => groupPathByVolume(pathNodes), [pathNodes]);

  // Focus card: the tapped hadith, else the current one, else the first selectable one.
  const selectedNode =
    pathNodes.find((n) => n.hadith.id === selectedId && n.isSelectable) ??
    pathNodes.find((n) => n.isCurrent) ??
    pathNodes.find((n) => n.isSelectable) ??
    pathNodes.find((n) => n.hadith.id === JIBRIL_HADITH_ID)!;
  const selectedHadithId = selectedNode.hadith.id;
  const isJibrilSelected = selectedHadithId === JIBRIL_HADITH_ID;

  const mastery = useMemo(
    () => computeHadithMasteryMetrics(progress, HADITH_STAGES, { hadithId: selectedHadithId, contentOptions }),
    [progress, selectedHadithId, contentOptions]
  );
  const chainBoss = useMemo(
    () => computeChainBossEligibility(progress, HADITH_STAGES, selectedHadithId, contentOptions),
    [progress, selectedHadithId, contentOptions]
  );
  const requirement = useMemo(
    () =>
      selectedNode.state === 'learning'
        ? getHadithRequirement(progress, selectedHadithId, createProgressionContext({ contentOptions, todayIso }))
        : null,
    [progress, selectedHadithId, selectedNode.state, contentOptions, todayIso]
  );
  const dailySummary = useMemo(
    () => getDailySessionSummaryForProgress(progress, false, { contentOptions, todayIso }),
    [progress, contentOptions, todayIso]
  );
  const hasAnyDueOrNew = dailySummary.items.length > 0;

  let pathIndex = -1;

  return (
    <main
      data-testid="journey-map-view"
      className="relative z-10 w-full flex-1 flex flex-col items-center px-3 sm:px-6 py-3 lg:min-h-0"
    >
      <div className="max-w-5xl w-full lg:h-[calc(100dvh-5.25rem)] flex flex-col gap-3 min-h-0">
        {/* Clean Minimal Path Header Bar */}
        <section
          aria-label="رأس مسار الأربعين النووية"
          className="rounded-2xl border border-[#f2b857]/24 bg-[#16192f]/90 px-4 sm:px-6 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-[0_12px_36px_rgba(6,8,18,0.5)]"
        >
          <div className="flex items-center gap-3 min-w-0">
            <BookOpen className="w-4 h-4 text-[#f2b857] shrink-0" />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#faeccb] truncate">
                مسار الأربعين النووية
              </h1>
              <p className="text-[11px] text-[#989ec2] tabular-nums">
                التكرار المتباعد الهادئ
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="nawawi-drawer-trigger"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
            className="px-3.5 py-2 rounded-xl border border-[#f2b857]/35 bg-[#1f2340] hover:border-[#ffe496] hover:bg-[#262b4d] text-xs sm:text-sm font-semibold text-[#faeccb] inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <span>عرض كل الأحاديث ({toArabicDigits(pathNodes.length)})</span>
            <ChevronDown className="w-4 h-4 text-[#f2b857] shrink-0" />
          </button>
        </section>

        {goalNotice && (
          <div
            data-testid="goal-notice-card"
            className="rounded-2xl border border-[#f2b857]/45 bg-[#1f2340]/94 px-4 py-2.5 flex items-center justify-between gap-3 shrink-0"
          >
            <button
              type="button"
              data-testid="goal-notice-open"
              onClick={goalNotice.onOpen}
              className="min-w-0 text-right text-sm font-semibold text-[#ffe496] hover:text-[#fff3cc] inline-flex items-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#f2b857] shrink-0" />
              <span>{goalNotice.text}</span>
            </button>
            <button
              type="button"
              data-testid="goal-notice-dismiss"
              aria-label="إخفاء"
              onClick={goalNotice.onDismiss}
              className="p-1.5 rounded-lg text-[#989ec2] hover:text-[#faeccb] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Scrollable Inner Canvas: Focus Card + Winding Path grouped by volume */}
        <section
          aria-label="مسار الأحاديث المتدرّج"
          data-testid="winding-hadith-path-panel"
          className="flex-1 min-h-0 rounded-2xl border border-[#f2b857]/26 bg-gradient-to-b from-[#16192f]/94 to-[#1b1f39]/94 shadow-[0_24px_70px_rgba(6,8,18,0.82),inset_0_0_48px_rgba(242,184,87,0.05)] overflow-hidden flex flex-col"
        >
          <div className="manuscript-scroll flex-1 overflow-y-auto px-4 sm:px-8 py-5 sm:py-6">
            <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,18.5rem)_minmax(0,1fr)] gap-6 lg:gap-8 items-start">
              {/* Focus card of the selected hadith */}
              <aside
                data-testid="active-hadith-focus-card"
                data-hadith-id={selectedHadithId}
                aria-label="بطاقة التركيز للحديث المختار"
                className="lg:sticky lg:top-2 rounded-2xl border border-[#f2b857]/42 bg-[#14172b]/94 p-5 space-y-4 shadow-[0_18px_46px_rgba(5,7,16,0.72),inset_0_0_24px_rgba(242,184,87,0.07)]"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#f2b857]">
                    <span data-testid="focus-hadith-state">
                      الحديث {toArabicDigits(selectedNode.hadith.order)} · {NODE_STATE_LABEL[selectedNode.state]}
                    </span>
                    <span className="inline-flex items-center gap-1">
                    {progress.charactersEnabled && (
                      <span
                        data-testid="streak-lantern"
                        data-character-state={streakLanternState(streak.status, progress.lastPracticedDate)}
                        className="inline-flex"
                      >
                        <PixelCharacter
                          who="lantern"
                          state={streakLanternState(streak.status, progress.lastPracticedDate)}
                          size={56}
                        />
                      </span>
                    )}
                    <span
                      data-testid="streak-badge"
                      data-status={streak.status}
                      className="inline-flex items-center gap-1 tabular-nums text-[#faeccb]/90"
                    >
                      <Flame className={`w-3.5 h-3.5 ${streak.days > 0 ? 'text-[#f2b857]' : 'text-[#989ec2]'}`} />
                      سلسلة {toArabicDigits(streak.days)}
                      {streak.freezeAvailable && streak.status !== 'protected' && (
                        <span
                          data-testid="streak-freeze-available"
                          title="يوم حماية متاح"
                          aria-label="يوم حماية متاح"
                          className="inline-flex"
                        >
                          <Snowflake className="w-3.5 h-3.5 text-[#9fd3f2]" aria-hidden="true" />
                        </span>
                      )}
                    </span>
                    </span>
                  </div>
                  {streak.status === 'protected' && (
                    <p
                      data-testid="streak-protected"
                      className="rounded-lg border border-[#9fd3f2]/35 bg-[#9fd3f2]/8 px-2.5 py-1.5 text-xs font-semibold text-[#cfeaf8] inline-flex items-center gap-1.5"
                    >
                      <Snowflake className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      سلسلتك محمية اليوم — تدرّب لتحافظ عليها
                    </p>
                  )}

                  <h2
                    data-testid="manuscript-hadith-title"
                    className="font-hadith text-2xl font-bold text-[#faeccb] leading-snug"
                  >
                    {selectedNode.hadith.title}
                  </h2>

                  <p className="text-xs text-[#b4bad6]">
                    {toArabicDigits(mastery.flashcardsPracticedCount)} من{' '}
                    {toArabicDigits(mastery.flashcardsTotalCount)} مقاطع في الذاكرة
                  </p>
                </div>

                {/* Honest 3-Metric Strip (selected hadith) */}
                <div
                  data-testid="mastery-metrics-grid"
                  className="grid grid-cols-3 gap-2 pt-3 pb-3 border-y border-[#f2b857]/15 text-center"
                >
                  <div data-testid="metric-card-accuracy">
                    <div className="text-[11px] text-[#989ec2]">الدقة</div>
                    <div
                      data-testid="metric-value-accuracy"
                      className="text-base sm:text-lg font-bold text-[#faeccb] tabular-nums mt-0.5"
                    >
                      {toArabicDigits(mastery.accuracyPct)}٪
                    </div>
                  </div>

                  <div
                    data-testid="metric-card-retention"
                    className="border-x border-[#f2b857]/15"
                  >
                    <div className="text-[11px] text-[#989ec2]">الرسوخ</div>
                    <div
                      data-testid="metric-value-retention"
                      className="text-base sm:text-lg font-bold text-[#faeccb] tabular-nums mt-0.5"
                    >
                      {toArabicDigits(mastery.retentionPct)}٪
                    </div>
                  </div>

                  <div data-testid="metric-card-mastery">
                    <div className="text-[11px] text-[#f2b857] font-semibold">الإتقان</div>
                    <div
                      data-testid="metric-value-mastery"
                      className="text-base sm:text-lg font-bold text-[#ffe496] tabular-nums mt-0.5"
                    >
                      {toArabicDigits(mastery.masteryPct)}٪
                    </div>
                  </div>
                </div>

                {/* Daily Pacing Summary (one session across hadiths) + what the selected hadith needs */}
                <div
                  data-testid="daily-queue-summary"
                  className="text-xs text-[#b4bad6] space-y-1 tabular-nums"
                >
                  {hasAnyDueOrNew ? (
                    <p className="text-[#faeccb]/95 font-medium">
                      جلسة اليوم:{' '}
                      {dailySummary.dueCount > 0 && (
                        <span className="text-[#ffe496]">
                          {toArabicDigits(dailySummary.dueCount)} مراجعة مستحقة
                        </span>
                      )}
                      {dailySummary.dueCount > 0 && dailySummary.newCount > 0 && ' + '}
                      {dailySummary.newCount > 0 && (
                        <span>{toArabicDigits(dailySummary.newCount)} مقاطع جديدة</span>
                      )}
                    </p>
                  ) : (
                    <p className="text-[#f2d89f]">أتممت حصّة اليوم الهادئة! يمكنك المراجعة الإضافية.</p>
                  )}
                  <p data-testid="focus-hadith-requirement" className="text-[11px] text-[#989ec2]">
                    {requirement
                      ? requirement.missing === 'new_cards'
                        ? `للانتقال إلى الحديث التالي: تعرّف على ${toArabicDigits(requirement.unseenCardCount)} من المقاطع الجديدة${requirement.hasChainBoss ? ' ثم التسميع المتصل' : ''}.`
                        : requirement.missing === 'chain_boss'
                        ? 'للانتقال إلى الحديث التالي: أتمّ التسميع المتصل للحديث كاملًا.'
                        : `للانتقال إلى الحديث التالي: راجع ${toArabicDigits(requirement.reviewsRemaining)} من المقاطع بنجاح بالمفاتيح أو غيبًا.`
                      : selectedNode.state === 'mastered'
                      ? 'محفوظ ونِلتَ رُتبة الإتقان.'
                      : `محفوظ · رُتبة الإتقان عند ${toArabicDigits(MASTERY_BADGE_THRESHOLD)}٪.`}
                  </p>
                </div>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    data-testid="start-daily-session-cta"
                    data-hover-sound="start"
                    onClick={() => onStartDailySession(!hasAnyDueOrNew)}
                    className="tactile-gold w-full px-5 py-3.5 rounded-xl font-bold text-sm sm:text-base cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    <span>{hasAnyDueOrNew ? 'ابدأ جلسة اليوم' : 'مراجعة إضافية سريعة'}</span>
                  </button>

                  {/* Chain Boss of the selected hadith (only hadiths with 3+ links have one) */}
                  {selectedNode.hasChainBoss &&
                    (chainBoss.unlocked ? (
                      <button
                        type="button"
                        data-testid="launch-chain-boss-btn"
                        data-hover-sound="start"
                        onClick={() => onStartChainBoss(selectedHadithId)}
                        className={`w-full px-4 py-3 rounded-xl border font-bold text-xs sm:text-sm inline-flex items-center justify-between gap-2 cursor-pointer transition-all ${
                          chainBoss.passed
                            ? 'border-emerald-400/45 bg-[#152824]/85 text-emerald-100 hover:border-emerald-300'
                            : 'border-[#ffe496]/65 bg-gradient-to-l from-[#262040] to-[#1b1f3b] text-[#ffe496] shadow-[0_0_20px_rgba(242,184,87,0.2)] hover:border-[#fff0a8]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Link2 className="w-4 h-4 text-[#ffe496] shrink-0" />
                          <span>التسميع المتصل · الحديث كاملاً</span>
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#121528]/80 border border-[#f2b857]/30">
                          {chainBoss.passed ? 'مُنجز' : 'مفتوح الآن'}
                        </span>
                      </button>
                    ) : (
                      <div
                        data-testid="chain-boss-lock-status"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#989ec2]/20 bg-[#171b33]/75 text-[11px] text-[#989ec2] flex items-center justify-between gap-2 tabular-nums"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-[#7e85a8] shrink-0" />
                          <span>التسميع المتصل (يُفتح عند ٧٠٪ لكل مقطع)</span>
                        </span>
                        <span className="font-bold text-[#b4bad6] shrink-0">
                          {toArabicDigits(chainBoss.readyCount)}/{toArabicDigits(chainBoss.totalLinks)}
                        </span>
                      </div>
                    ))}

                  {/* Jibril-only extras (stage lessons and typing tiers stay Jibril-only) */}
                  {isJibrilSelected && progress.typingChallengeEnabled && (
                    <button
                      type="button"
                      data-testid="launch-typing-challenge-btn"
                      onClick={() =>
                        onStartTypingChallenge(
                          mastery.recommendedStage,
                          mastery.recommendedTier
                        )
                      }
                      className="w-full px-4 py-2.5 rounded-xl border border-[#f2b857]/35 bg-[#1b1f3b] hover:border-[#ffe496] text-xs font-semibold text-[#faeccb] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Keyboard className="w-4 h-4 text-[#f2b857] shrink-0" />
                      <span>وضع تحدي الكتابة للمتقنين</span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="open-hadith-reader-btn"
                    onClick={() => onOpenReader(selectedHadithId)}
                    className="w-full px-4 py-2.5 rounded-xl border border-[#f2b857]/25 bg-[#171b33] hover:border-[#ffe496] text-xs font-semibold text-[#faeccb] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <ScrollText className="w-4 h-4 text-[#f2b857] shrink-0" />
                    <span>اقرأ الحديث كاملًا</span>
                  </button>
                </div>
              </aside>

              {/* Duolingo-style winding path, grouped by the 4 volumes */}
              <div data-testid="winding-path-nodes" className="relative flex flex-col items-center py-1 gap-2">
                {volumes.map((volume) => (
                  <section
                    key={volume.volume}
                    data-testid={`path-volume-${volume.volume}`}
                    aria-label={volume.title}
                    className="w-full flex flex-col items-center space-y-3 sm:space-y-4"
                  >
                    <div className="w-full flex items-center gap-3 pt-2">
                      <span className="h-px flex-1 bg-[#f2b857]/20" />
                      <span className="text-[11px] sm:text-xs font-bold text-[#f2b857] whitespace-nowrap">
                        {volume.title}
                      </span>
                      <span className="text-[11px] text-[#989ec2] tabular-nums">{volume.rangeLabel}</span>
                      <span className="h-px flex-1 bg-[#f2b857]/20" />
                    </div>
                    {volume.nodes.map((node, i) => {
                      pathIndex += 1;
                      const offsetPx = WINDING_X_OFFSET_PX[pathIndex % WINDING_X_OFFSET_PX.length];
                      const nextOffsetPx = WINDING_X_OFFSET_PX[(pathIndex + 1) % WINDING_X_OFFSET_PX.length];
                      const isPathDone = node.state === 'learned' || node.state === 'mastered';
                      return (
                        <div key={node.hadith.id} className="relative w-full flex flex-col items-center">
                          <div
                            className="relative z-10 transition-transform winding-node-offset"
                            style={{ '--winding-x': `${offsetPx}px` } as React.CSSProperties}
                          >
                            <HadithRingMedallion
                              node={node}
                              isSelected={node.hadith.id === selectedHadithId}
                              onClick={node.isSelectable ? () => setSelectedId(node.hadith.id) : undefined}
                            />
                          </div>
                          {i < volume.nodes.length - 1 && (
                            <svg
                              aria-hidden="true"
                              viewBox="-160 0 320 56"
                              className="w-[150px] sm:w-[320px] h-8 sm:h-9 -my-1.5 pointer-events-none overflow-visible"
                            >
                              <path
                                d={`M ${offsetPx} 4 C ${offsetPx} 28, ${nextOffsetPx} 28, ${nextOffsetPx} 52`}
                                fill="none"
                                stroke={isPathDone ? '#f2b857' : 'rgba(152, 158, 194, 0.28)'}
                                strokeWidth="3"
                                strokeDasharray={isPathDone ? undefined : '6 7'}
                                strokeLinecap="round"
                              />
                            </svg>
                          )}
                        </div>
                      );
                    })}
                  </section>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>

      <NawawiLibraryDrawer
        open={drawerOpen}
        nodes={pathNodes}
        onClose={() => setDrawerOpen(false)}
        onSelectHadith={(hadithId) => {
          setSelectedId(hadithId);
          setDrawerOpen(false);
        }}
      />
    </main>
  );
};
