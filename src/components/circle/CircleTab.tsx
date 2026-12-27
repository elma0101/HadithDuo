/**
 * الحلقة (docs/design/circle): the invitation, the name and emblem, then the weekly ranking.
 * Nothing is asked from the server before joining, nor while the tab is closed.
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CIRCLE_EMBLEMS, type CircleProfile } from '../../logic/circleNames';
import type { Everyone, MyCircle } from '../../logic/circleTypes';
import { CIRCLE_PROBLEM_TEXT, lastKnownText, timeLeftText, weekEndLine, type CircleProblem } from '../../logic/circleView';
import { formatNumber } from '../../logic/numbers';
import { onAppForeground } from '../../utils/appLifecycle';
import {
  changeCircleProfile,
  circleMemory,
  circleProfile,
  fetchEveryone,
  fetchMyCircle,
  joinCircle,
  onCircleChange,
  rememberCircle,
} from '../../utils/circle';
import { PixelCharacter } from '../PixelCharacter';
import { GoldButton } from '../ui/GoldButton';
import { PixelIcon } from '../ui/PixelIcon';
import { pushSheet } from '../ui/sheetStack';
import { CircleProfileForm, randomProfile } from './CircleProfileForm';
import { CircleSheets, type CircleSheet } from './CircleSheets';
import { Ranking } from './Ranking';
import './circle.css';

export const useCircleProfile = () => useSyncExternalStore(onCircleChange, circleProfile);

interface CircleTabProps {
  /** The tab is on screen. */
  active: boolean;
  charactersEnabled: boolean;
  /** Passages already known, told to the server once, on joining. */
  known: () => { passage: string; daysAgo: number }[];
  /** Null when today's work is done: the next session is tomorrow. */
  onStartSession: (() => void) | null;
}

const Cast: React.FC<{ on: boolean }> = ({ on }) =>
  on ? (
    <div className="pz-cast tb-cast cr-cast" aria-hidden="true">
      <div className="pz-glow" data-size={2}>
        <i />
      </div>
      <div className="pz-student">
        <PixelCharacter who="student" state="idle" size={112} />
      </div>
      <div className="pz-lantern">
        <PixelCharacter who="lantern" state="idle" size={112} />
      </div>
      <div className="pz-rug" />
    </div>
  ) : (
    <div className="tb-lamp-only cr-cast" aria-hidden="true" style={{ backgroundImage: 'url(/session/lamp-3.png)' }} />
  );

const SEEN_BY_OTHERS = [
  ['pip-on', 'يرون اسمك المستعار ورمزك ونقاطك'],
  ['pip-off', 'لا يرون اسمك الحقيقي ولا صوتك'],
  ['pip-off', 'تخرج متى شئت، فيُحذف كل شيء'],
] as const;

const Invitation: React.FC<{ charactersEnabled: boolean; onJoin: () => void }> = ({ charactersEnabled, onJoin }) => (
  <div className="ui-column cr-screen" data-testid="circle-invitation">
    <div className="cr-mid">
      <h1 className="tb-ink">احفظ مع غيرك</h1>
      <p className="tb-ink">كل أسبوع حلقة من 30 متعلمًا على الأكثر، يُرتَّبون بما حفظوه وراجعوه.</p>
    </div>
    <Cast on={charactersEnabled} />
    <ul className="tb-board cr-see">
      {SEEN_BY_OTHERS.map(([art, text]) => (
        <li key={text}>
          <i className="tb-ic" aria-hidden="true" style={{ backgroundImage: `url(/session/${art}.png)` }} />
          {text}
        </li>
      ))}
    </ul>
    <div className="cr-cta">
      <GoldButton data-testid="circle-join" onClick={onJoin}>انضم إلى حلقة</GoldButton>
    </div>
  </div>
);

type View = 'mine' | 'everyone';
const VIEWS: readonly [View, string][] = [
  ['mine', 'حلقتي'],
  ['everyone', 'الجميع'],
];
interface Shown {
  mine: { data: MyCircle; at: number } | null;
  everyone: { data: Everyone; at: number } | null;
}

const Rankings: React.FC<{
  active: boolean;
  charactersEnabled: boolean;
  profile: CircleProfile;
  onStartSession: (() => void) | null;
  onOpenProfile: (locked: boolean) => void;
}> = ({ active, charactersEnabled, profile, onStartSession, onOpenProfile }) => {
  const [view, setView] = useState<View>('mine');
  const [shown, setShown] = useState<Shown>(() => ({ mine: circleMemory().mine ?? null, everyone: circleMemory().everyone ?? null }));
  const [problem, setProblem] = useState<CircleProblem | null>(null);
  const [climbFrom, setClimbFrom] = useState<number | null>(null);
  const [sheet, setSheet] = useState<CircleSheet>(null);
  const [now, setNow] = useState(() => Date.now());
  const latest = useRef(0);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    const res = view === 'mine' ? await fetchMyCircle() : await fetchEveryone();
    if (turn !== latest.current) return;
    setNow(Date.now());
    if ('problem' in res) {
      setProblem(res.problem);
      return;
    }
    setProblem(null);
    if (view === 'everyone') {
      setShown((s) => ({ ...s, everyone: { data: res.value as Everyone, at: Date.now() } }));
      return;
    }
    const data = res.value as MyCircle;
    const { seen, resultSeen } = circleMemory();
    const points = data.points.total;
    setClimbFrom(seen?.week === data.week && data.rows.length > 0 && points > seen.points ? seen.points : null);
    rememberCircle({ seen: { week: data.week, points } });
    setShown((s) => ({ ...s, mine: { data, at: Date.now() } }));
    if (data.previous && data.previous.week > (resultSeen ?? -Infinity)) {
      rememberCircle({ resultSeen: data.previous.week });
      setSheet('result');
    }
  }, [view]);

  // Asked on opening the tab, on coming back to it, and when the network returns.
  useEffect(() => {
    if (!active) return;
    void load();
    const again = () => void load();
    window.addEventListener('online', again);
    const offForeground = onAppForeground(again);
    return () => {
      latest.current++; // an answer that comes after leaving is for the next visit
      window.removeEventListener('online', again);
      offForeground();
    };
  }, [active, load]);

  const current = view === 'mine' ? shown.mine : shown.everyone;
  // Only differences of the phone's clock are used, so it may be wrong.
  const left = current ? current.data.endsAt - current.data.now - (now - current.at) : 0;
  const weekOver = left <= 0;

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [active]);
  useEffect(() => {
    if (active && current && weekOver) void load();
  }, [active, weekOver, load]);

  // The ranking of a finished week is only shown when a new one can't be had.
  const usable = current && (!weekOver || problem) ? current : null;
  const line = problem
    ? `${CIRCLE_PROBLEM_TEXT[problem]}${usable ? ` ${lastKnownText(usable.at, now)}` : ''}`
    : !usable
    ? 'نفتح الحلقة…'
    : view === 'mine'
    ? timeLeftText(left)
    : 'أفضل 50 متعلمًا هذا الأسبوع';

  const mine = usable && view === 'mine' ? shown.mine!.data : null;
  const everyone = usable && view === 'everyone' ? shown.everyone!.data : null;
  const myPlace = everyone && [...everyone.top, ...everyone.around].find((r) => r.me)?.place;
  const openMine = useCallback(() => setSheet('points'), []);
  const locked = Boolean(shown.mine && !shown.mine.data.me.canRename && shown.mine.data.endsAt - shown.mine.data.now > now - shown.mine.at);

  return (
    <div className="ui-column cr-screen" data-testid="circle-rankings">
      <header className="tb-head">
        <h1 className="tb-h1 tb-ink">الحلقة</h1>
        <button type="button" className="ui-icon-btn tb-board" aria-label="اسمك ورمزك" data-testid="circle-open-profile" data-sound="open" onClick={() => onOpenProfile(locked)}>
          <i className="tb-ic cr-mine" aria-hidden="true" style={{ backgroundImage: `url(/circle/em-${CIRCLE_EMBLEMS[profile.emblem]}.png)` }} />
        </button>
      </header>
      <div className="cr-seg" role="group" aria-label="الترتيب">
        {VIEWS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            data-testid={`circle-view-${id}`}
            data-sound={view === id ? 'none' : 'tab'}
            onClick={() => {
              if (view === id) return;
              setProblem(null);
              setClimbFrom(null);
              setNow(Date.now());
              setView(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="cr-left tb-ink" role="status" data-testid="circle-status">
        <PixelIcon name="i-clock" />
        {line}
      </p>
      {problem && (
        <button type="button" className="cr-link tb-ink" data-testid="circle-retry" onClick={() => void load()}>
          أعد المحاولة
        </button>
      )}

      {!usable && problem && <Cast on={charactersEnabled} />}

      {mine && mine.rows.length > 0 && (
        <Ranking label="ترتيب حلقتك" rows={mine.rows} climbFrom={climbFrom} follow onOpenMine={openMine}>
          <p className="cr-note tb-ink">
            {mine.rows.length === 1 && !problem && 'أنت أول الواصلين هذا الأسبوع. '}
            {!problem && weekEndLine(mine.endsAt)}
          </p>
        </Ranking>
      )}
      {mine && mine.rows.length === 0 && (
        <>
          <Cast on={charactersEnabled} />
          <div className="cr-mid" data-testid="circle-new-week">
            <h2 className="tb-ink">حلقتك تنتظرك</h2>
            <p className="tb-ink">
              {onStartSession ? 'أول جلسة لك هذا الأسبوع تُدخلك الحلقة.' : 'أنجزتَ عمل اليوم. جلستك القادمة تُدخلك الحلقة.'}
            </p>
          </div>
          {onStartSession && (
            <div className="cr-cta">
              <GoldButton data-testid="circle-start-session" onClick={onStartSession}>ابدأ جلسة اليوم</GoldButton>
            </div>
          )}
        </>
      )}

      {everyone && (
        <Ranking label="ترتيب الجميع" rows={everyone.top} around={everyone.around} onOpenMine={openMine}>
          <p className="cr-note tb-ink" data-testid="circle-place">
            {myPlace
              ? `أنت في المركز ${formatNumber(myPlace)} من ${formatNumber(everyone.size)}.`
              : everyone.size === 0
              ? 'لم يبدأ أحد بعد هذا الأسبوع.'
              : 'أول جلسة لك هذا الأسبوع تُدخلك الترتيب.'}
          </p>
        </Ranking>
      )}

      {shown.mine && <CircleSheets sheet={active ? sheet : null} data={shown.mine.data} profile={profile} onChange={setSheet} />}
    </div>
  );
};

export const CircleTab: React.FC<CircleTabProps> = ({ active, charactersEnabled, known, onStartSession }) => {
  const profile = useCircleProfile();
  /** The name and emblem are being chosen. */
  const [choosing, setChoosing] = useState<{ initial: CircleProfile; locked: boolean } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const screen = choosing ? 'choose' : profile ? 'ranking' : 'invitation';

  // Each screen starts at its top, and the back button of the phone closes the choice.
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    boxRef.current?.closest('.ui-panel')?.scrollTo({ top: 0 });
    boxRef.current?.focus({ preventScroll: true });
  }, [screen]);
  useEffect(() => (active && choosing ? pushSheet(() => setChoosing(null)) : undefined), [active, choosing]);

  return (
    <div ref={boxRef} tabIndex={-1} className="cr tb-px ui-safe-top" data-testid="circle-tab" data-screen={screen}>
      {choosing ? (
        <CircleProfileForm
          initial={choosing.initial}
          joining={!profile}
          locked={choosing.locked}
          onBack={() => setChoosing(null)}
          onSubmit={(next) => (profile ? changeCircleProfile(next) : joinCircle(next, known()))}
          onDone={() => setChoosing(null)}
        />
      ) : profile ? (
        <Rankings
          active={active}
          charactersEnabled={charactersEnabled}
          profile={profile}
          onStartSession={onStartSession}
          onOpenProfile={(locked) => setChoosing({ initial: profile, locked })}
        />
      ) : (
        <Invitation charactersEnabled={charactersEnabled} onJoin={() => setChoosing({ initial: randomProfile(), locked: false })} />
      )}
    </div>
  );
};
