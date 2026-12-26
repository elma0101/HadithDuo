/** The board under a recitation: the microphone, the recording, the check, or one calm message. */
import React, { useEffect, useState } from 'react';
import type { RecitationFlow } from '../../hooks/useRecitationFlow';
import { RECITATION_SCOPE_NOTE_AR } from '../../logic/recitationScoring';
import { isNativeApp } from '../../platform';
import { PixelGoldButton } from '../puzzles/PixelGoldButton';

const METER = Array.from({ length: 13 }, (_, i) => Math.abs(i - 6) / 6);

const Meter: React.FC<{ level: number }> = ({ level }) => (
  <div className="rc-meter" aria-hidden="true">
    {METER.map((distance, i) => {
      const on = level > 0.04 && level > distance * 0.95;
      return <i key={i} data-on={on || undefined} style={{ height: 8 + (on ? Math.max(0, Math.round((level - distance * 0.7) * 7)) * 4 : 0) }} />;
    })}
  </div>
);

/** One calm line once the wait is longer than usual: the server is waking up. */
const SlowNote: React.FC<{ afterMs: number }> = ({ afterMs }) => {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(true), afterMs);
    return () => window.clearTimeout(timer);
  }, [afterMs]);
  return (
    <p role="status" data-testid="recitation-waking" hidden={!late}>
      {late && 'نجهّز خدمة التسميع، وقد يستغرق ذلك نحو دقيقة'}
    </p>
  );
};

export const RecitationBoard: React.FC<{ flow: RecitationFlow; revealTestId: string; onReveal: () => void }> = ({ flow, revealTestId, onReveal }) => {
  const { phase, problem } = flow;

  if (phase === 'unavailable') {
    return (
      <>
        <p data-testid={flow.reason?.kind === 'offline' ? 'recitation-offline' : 'recitation-unavailable'}>{flow.reason?.text}</p>
        <PixelGoldButton data-testid={revealTestId} onClick={onReveal}>
          أظهر النص
        </PixelGoldButton>
      </>
    );
  }

  if (phase === 'intro') {
    return (
      <div data-testid="recitation-mic-intro" className="rc-stack">
        <b>قبل أن نطلب إذن الميكروفون</b>
        <ul className="rc-list">
          <li>{isNativeApp() ? 'سيطلب التطبيق' : 'سيطلب المتصفح'} إذن استخدام الميكروفون لتسجيل تلاوتك لهذا المقطع.</li>
          <li>يُرسَل التسجيل للتحليل ثم يُحذف فوراً، ولا نحفظه على أي خادم.</li>
          <li>{RECITATION_SCOPE_NOTE_AR}.</li>
        </ul>
        <PixelGoldButton data-testid="recitation-intro-continue" data-sound="none" onClick={flow.acceptIntro}>
          متابعة
        </PixelGoldButton>
        <button type="button" className="rc-link" data-sound="back" onClick={flow.dismissIntro}>
          ليس الآن
        </button>
      </div>
    );
  }

  if (phase === 'analysing') {
    return (
      <div data-testid="recitation-analysing" role="status" className="rc-stack">
        <span className="sr-only">لحظة، نراجع تسميعك</span>
        <div className="rc-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <SlowNote afterMs={10_000} />
        <button type="button" className="rc-link" data-sound="back" onClick={flow.cancel}>
          إلغاء
        </button>
      </div>
    );
  }

  if (phase === 'recording' || phase === 'requesting') {
    const waiting = phase === 'requesting';
    return (
      <div data-testid="recitation-recording" className="rc-stack">
        <Meter level={waiting ? 0 : flow.level} />
        <div className="rc-row">
          <PixelGoldButton data-testid="recitation-stop-btn" data-sound="none" disabled={waiting} onClick={flow.stop}>
            <i className="rc-ic is-stop" />
            انتهيت
          </PixelGoldButton>
          <button type="button" className="rc-square" data-testid="recitation-rerecord-btn" data-sound="none" aria-label="أعد التسجيل من البداية" disabled={waiting} onClick={flow.restart}>
            <i className="rc-ic is-again" />
          </button>
          <button type="button" className="rc-square" data-testid="recitation-cancel-btn" data-sound="none" aria-label="إلغاء التسجيل" onClick={flow.cancel}>
            <i className="rc-ic is-close" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="recitation-recorder" data-recorder-state={problem ? 'error' : phase} className="rc-stack">
      {problem && (
        <div data-testid="recitation-message" role="alert">
          <b>{problem.title}</b>
          {problem.text && <p>{problem.text}</p>}
        </div>
      )}
      {phase === 'checking' && <SlowNote afterMs={2_500} />}
      <PixelGoldButton data-testid="recitation-start-btn" data-sound="none" disabled={phase === 'checking'} onClick={flow.start}>
        <i className="rc-ic is-mic" />
        {problem ? 'حاول مرة أخرى' : 'سمّع بصوتك'}
      </PixelGoldButton>
      <button type="button" className="rc-link" data-testid={revealTestId} onClick={onReveal}>
        أظهر النص وقيّم نفسك
      </button>
    </div>
  );
};
