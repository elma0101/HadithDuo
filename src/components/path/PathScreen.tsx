/**
 * المسار, the home screen (mobile UI §4): sky header with the streak and the count, the 42
 * stars on a winding road, the student beside the current star, and one gold button.
 * Details live in the hadith sheet; a finished hadith plays once on the way back.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Flame, Snowflake, Sparkles, X } from 'lucide-react';
import type { UserProgress } from '../../logic/lessonEngine';
import { getDisplayedStreak } from '../../logic/streak';
import { streakLanternState } from '../../logic/characterCues';
import {
  computeOverallProgress,
  getDailySessionSummaryForProgress,
  groupPathByVolume,
  toArabicDigits,
  type PathNode,
  type SessionContext,
} from '../../logic/manuscriptMap';
import { hadithStateLine } from '../../logic/hadithList';
import {
  layoutPath,
  sessionButtonText,
  starState,
  studentX,
  volumeTheme,
  type HadithMilestone,
} from '../../logic/pathView';
import { PixelCharacter } from '../PixelCharacter';
import { GoldButton } from '../ui/GoldButton';
import { StarIcon } from './StarIcon';
import { FinishedSheet } from './FinishedSheet';

const WIN_MS = 550;

interface PathScreenProps {
  progress: UserProgress;
  sessionContext: SessionContext;
  nodes: PathNode[];
  active: boolean;
  onStartDailySession: (allowExtraPractice?: boolean) => void;
  onOpenHadith: (hadithId: string) => void;
  onOpenProgress: () => void;
  /** One-time banner for existing learners: «جديد: اختر هدفك اليومي…» (null = hidden). */
  goalNotice?: { text: string; onOpen: () => void; onDismiss: () => void } | null;
  /** A hadith finished in the session or Chain Boss just closed (plays once). */
  milestone: HadithMilestone | null;
  onMilestoneSeen: () => void;
}

type Anim = { kind: 'road'; from: number; to: number } | { kind: 'crown'; at: number };

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export const PathScreen: React.FC<PathScreenProps> = ({
  progress,
  sessionContext,
  nodes,
  active,
  onStartDailySession,
  onOpenHadith,
  onOpenProgress,
  goalNotice = null,
  milestone,
  onMilestoneSeen,
}) => {
  const { contentOptions, todayIso } = sessionContext;
  const rootRef = useRef<HTMLDivElement>(null);
  const roadRef = useRef<HTMLDivElement>(null);
  const studentRef = useRef<HTMLDivElement>(null);
  const haloRef = useRef<SVGPolygonElement>(null);
  const [width, setWidth] = useState(344);
  const [compact, setCompact] = useState(false);
  const [volumeIndex, setVolumeIndex] = useState(0);
  const [anim, setAnim] = useState<Anim | null>(null);

  const streak = getDisplayedStreak(progress, todayIso ?? '');
  const overall = computeOverallProgress(progress);
  const volumes = useMemo(() => groupPathByVolume(nodes), [nodes]);
  const ordered = useMemo(() => volumes.flatMap((v) => v.nodes), [volumes]);
  const layout = useMemo(() => layoutPath(volumes.map((v) => v.nodes.length)), [volumes]);
  const summary = useMemo(
    () => getDailySessionSummaryForProgress(progress, false, { contentOptions, todayIso }),
    [progress, contentOptions, todayIso]
  );
  const cta = sessionButtonText(summary);
  const indexOf = (id: string | null | undefined) => (id ? ordered.findIndex((n) => n.hadith.id === id) : -1);
  const currentIdx = ordered.findIndex((n) => n.isCurrent);

  // While the finished-hadith sheet is open, the road and the student wait at the finished star.
  const waiting = milestone?.kind === 'learned' && milestone.nextHadithId ? indexOf(milestone.hadithId) : -1;
  const roadAnim = anim?.kind === 'road' ? anim : null;
  const litUntil =
    waiting >= 0
      ? waiting
      : currentIdx >= 0
      ? currentIdx
      : ordered.reduce((last, n, i) => (n.state === 'learned' || n.state === 'mastered' ? i : last), -1);
  const studentIdx = waiting >= 0 ? waiting : currentIdx;

  // Width of the road, for the curves.
  useLayoutEffect(() => {
    const el = roadRef.current;
    if (!el) return;
    setWidth(el.clientWidth || 344);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth || 344));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const panel = () => rootRef.current?.closest<HTMLElement>('.ui-panel') ?? null;
  const roadTop = () => {
    const p = panel();
    const r = roadRef.current;
    if (!p || !r) return 0;
    return r.getBoundingClientRect().top - p.getBoundingClientRect().top + p.scrollTop;
  };
  const scrollToStar = (idx: number, smooth: boolean) => {
    const p = panel();
    const star = layout.stars[idx];
    if (!p || !star) return;
    p.scrollTo({ top: Math.max(0, roadTop() + star.y - p.clientHeight * 0.42), behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
  };

  // On opening, the path scrolls to the current hadith.
  useLayoutEffect(() => {
    if (currentIdx >= 0) scrollToStar(waiting >= 0 ? waiting : currentIdx, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The sky shrinks to a slim bar; its title follows the volume on screen.
  useEffect(() => {
    const p = panel();
    if (!p) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      setCompact(p.scrollTop > 60);
      const probe = p.scrollTop + p.clientHeight * 0.35 - roadTop();
      let v = 0;
      layout.volumes.forEach((vol, i) => {
        if (i > 0 && vol.y <= probe) v = i;
      });
      setVolumeIndex(v);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    p.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      p.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

  // The halo only breathes while the current star is on screen.
  useEffect(() => {
    const halo = haloRef.current;
    const node = halo?.closest('.ui-node');
    if (!halo || !node || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => {
      halo.dataset.offscreen = String(!e.isIntersecting);
    });
    io.observe(node);
    return () => io.disconnect();
  }, [currentIdx, anim]);

  // Step 2 of a finished hadith: the student walks from the finished star to the new one.
  useLayoutEffect(() => {
    const el = studentRef.current;
    if (!roadAnim || !el) return;
    const from = layout.stars[roadAnim.from];
    const to = layout.stars[roadAnim.to];
    if (!from || !to) return;
    const dx = ((studentX(from.x) - studentX(to.x)) / 100) * width;
    el.style.transition = 'none';
    el.style.transform = `translate(${dx}px, ${from.y - to.y}px)`;
    el.getBoundingClientRect();
    el.style.transition = '';
    el.style.transform = '';
  }, [roadAnim, layout, width]);

  const finishMilestone = () => {
    if (!milestone) return;
    const at = indexOf(milestone.hadithId);
    const to = indexOf(milestone.nextHadithId);
    onMilestoneSeen();
    if (milestone.kind === 'learned' && to >= 0 && at >= 0) {
      setAnim({ kind: 'road', from: at, to });
      scrollToStar(to, true);
    } else if (at >= 0) {
      setAnim({ kind: 'crown', at });
    }
    window.setTimeout(() => setAnim(null), reducedMotion() ? 0 : WIN_MS * 2 + 200);
  };

  const x = (pct: number) => (pct / 100) * width;
  const segment = (i: number) => {
    const a = layout.stars[i];
    const b = layout.stars[i + 1];
    return `M${x(a.x)} ${a.y}C${x(a.x)} ${a.y + 66} ${x(b.x)} ${b.y - 66} ${x(b.x)} ${b.y}`;
  };
  const pops = (i: number) =>
    (roadAnim && (i === roadAnim.from || i === roadAnim.to)) || (anim?.kind === 'crown' && anim.at === i);

  const lanternState = streakLanternState(streak.status, progress.lastPracticedDate);
  const theme = volumes[volumeIndex] ? volumeTheme(volumes[volumeIndex].title) : '';
  const finishedNode = milestone ? ordered[indexOf(milestone.hadithId)] ?? null : null;

  return (
    <div ref={rootRef} data-testid="journey-map-view" className="ui-column relative">
      <div className="ui-sky" data-compact={compact}>
        <div className="ui-sky-bar">
          <button
            type="button"
            className="ui-chip"
            data-testid="streak-badge"
            data-status={streak.status}
            aria-label={`السلسلة: ${toArabicDigits(streak.days)} يومًا${streak.freezeAvailable && streak.status !== 'protected' ? '، يوم حماية متاح' : ''}`}
            onClick={onOpenProgress}
          >
            <span>
              {progress.charactersEnabled ? (
                <span data-testid="streak-lantern" data-character-state={lanternState} className="inline-flex">
                  <PixelCharacter who="lantern" state={lanternState} size={28} />
                </span>
              ) : (
                <Flame aria-hidden="true" className={`w-5 h-5 ${streak.days > 0 ? 'text-[var(--ui-gold)]' : 'text-[var(--ui-mute)]'}`} />
              )}
              {toArabicDigits(streak.days)}
              {streak.freezeAvailable && streak.status !== 'protected' && (
                <Snowflake data-testid="streak-freeze-available" aria-hidden="true" className="w-4 h-4 text-[#9fd3f2]" />
              )}
            </span>
          </button>
          <p className="ui-sky-title" aria-hidden={!compact} style={{ opacity: compact ? 1 : 0 }}>
            {theme}
          </p>
          <span className="ui-chip" data-testid="path-count" aria-label={`${toArabicDigits(overall.learnedCount)} من ${toArabicDigits(overall.total)} محفوظ`}>
            <span>
              {toArabicDigits(overall.learnedCount)} / {toArabicDigits(overall.total)}
            </span>
          </span>
        </div>
        <p className="ui-sky-title ui-sky-vol" aria-hidden={compact} style={{ opacity: compact ? 0 : 1 }}>
          {theme}
        </p>
      </div>

      {streak.status === 'protected' && (
        <p className="ui-banner" data-testid="streak-protected">
          <Snowflake aria-hidden="true" className="w-4 h-4 shrink-0 text-[#9fd3f2]" />
          سلسلتك محمية اليوم، تدرّب لتحافظ عليها
        </p>
      )}
      {goalNotice && (
        <div className="ui-banner" data-testid="goal-notice-card">
          <button type="button" className="ui-focus flex-1 min-w-0 text-start inline-flex items-center gap-2 min-h-[44px]" data-testid="goal-notice-open" onClick={goalNotice.onOpen}>
            <Sparkles aria-hidden="true" className="w-4 h-4 shrink-0 text-[var(--ui-gold)]" />
            <span>{goalNotice.text}</span>
          </button>
          <button type="button" className="ui-icon-btn" data-testid="goal-notice-dismiss" aria-label="إخفاء" onClick={goalNotice.onDismiss}>
            <X aria-hidden="true" />
          </button>
        </div>
      )}

      <section
        ref={roadRef}
        className="ui-road"
        style={{ height: layout.height }}
        aria-label="مسار الأحاديث"
        data-testid="winding-path-nodes"
      >
        <svg viewBox={`0 0 ${width} ${layout.height}`} aria-hidden="true">
          {layout.stars.slice(1).map((_, i) => {
            const lit = i < litUntil || (roadAnim !== null && i >= roadAnim.from && i < roadAnim.to);
            const grow = roadAnim !== null && i >= roadAnim.from && i < roadAnim.to;
            return <path key={i} d={segment(i)} pathLength={grow ? 1 : undefined} className={`${lit ? 'lit' : ''}${grow ? ' grow' : ''}`} />;
          })}
        </svg>

        {volumes.map((v, i) =>
          i === 0 ? null : (
            <p key={v.volume} className="ui-volume-title" style={{ top: layout.volumes[i].y }} data-testid={`path-volume-${v.volume}`}>
              <span>{volumeTheme(v.title)}</span>
            </p>
          )
        )}

        {ordered.map((node, i) => {
          const pos = layout.stars[i];
          const state = starState(node);
          const order = toArabicDigits(node.hadith.order);
          const isCurrent = state === 'current' && waiting < 0;
          return (
            <button
              key={node.hadith.id}
              type="button"
              className="ui-node"
              style={{ left: `${pos.x}%`, top: pos.y }}
              data-testid={`winding-hadith-node-${node.hadith.order}`}
              data-node-status={node.state}
              data-star={state}
              data-current-hadith={node.isCurrent}
              data-pop={pops(i) || undefined}
              aria-label={`${node.hadith.title}، ${hadithStateLine(order, state)}`}
              onClick={() => onOpenHadith(node.hadith.id)}
            >
              <span className="ui-star">
                <StarIcon state={state} halo={isCurrent} haloRef={isCurrent ? haloRef : undefined} />
                <b>{order}</b>
              </span>
              <em>{node.hadith.title}</em>
            </button>
          );
        })}

        {progress.charactersEnabled && studentIdx >= 0 && (
          <div
            ref={studentRef}
            className="ui-student"
            data-testid="path-student"
            aria-hidden="true"
            style={{ left: `${studentX(layout.stars[studentIdx].x)}%`, top: layout.stars[studentIdx].y }}
          >
            <PixelCharacter who="student" state={roadAnim ? 'happy' : 'idle'} rest="idle" playKey={roadAnim ? `walk-${roadAnim.to}` : 'idle'} size={84} />
          </div>
        )}
      </section>

      <div className="ui-cta">
        <GoldButton
          data-testid="start-daily-session-cta"
          data-hover-sound="start"
          onClick={() => onStartDailySession(cta.extraPractice)}
          style={cta.detail ? undefined : { justifyContent: 'center' }}
        >
          <span>{cta.label}</span>
          {cta.detail && <small data-testid="session-cta-detail">{cta.detail}</small>}
        </GoldButton>
      </div>

      <FinishedSheet
        milestone={active ? milestone : null}
        node={finishedNode}
        charactersEnabled={progress.charactersEnabled}
        onClose={finishMilestone}
      />
    </div>
  );
};
