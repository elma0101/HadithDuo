/** The sheets of the circle: my points, how they are counted, and the end of the week. */
import React, { useEffect, useState } from 'react';
import type { CircleProfile } from '../../logic/circleNames';
import type { MyCircle } from '../../logic/circleTypes';
import { weekResult } from '../../logic/circleView';
import { pointsNoun } from '../../logic/countedNouns';
import { formatNumber, percentText } from '../../logic/numbers';
import { DAY_LIMIT, FIRMNESS, NEW_PASSAGE_POINTS, OVER_LIMIT_DIVISOR, REVIEW_POINTS, SELF_PRECISION, SESSION_POINTS } from '../../logic/points';
import { BottomSheet } from '../ui/BottomSheet';
import { GoldButton } from '../ui/GoldButton';
import { Emblem } from './Ranking';

const counted = (n: number) => `${formatNumber(n)} ${pointsNoun(n)}`;
const LONGEST = FIRMNESS[0];

const HOW: readonly [string | null, string][] = [
  ['الحفظ', `كل مقطع جديد ${counted(NEW_PASSAGE_POINTS)}، وكل مراجعة في وقتها ${formatNumber(REVIEW_POINTS)}.`],
  ['الدقة', `كلما صحّت كلمات أكثر زادت النقاط. التسميع بالصوت يُحسب بنتيجته، والتقييم الذاتي بنسبة ${percentText(SELF_PRECISION.sure)} على الأكثر.`],
  ['الرسوخ', `من يتذكر مقطعًا بعد ${formatNumber(LONGEST.fromDays)} يومًا تُضرب نقاطه في ${formatNumber(LONGEST.percent / 100)}.`],
  ['المواظبة', `${counted(SESSION_POINTS)} لكل جلسة يومية تتمّها.`],
  [null, 'تكرار المقطع في اليوم نفسه مفيد، لكنه لا يزيد النقاط.'],
  [null, `ما زاد على ${counted(DAY_LIMIT)} في اليوم يُقسم على ${formatNumber(OVER_LIMIT_DIVISOR)}.`],
];

const Parts: React.FC<{ points: MyCircle['points'] }> = ({ points }) => {
  const parts = [
    ['حفظ جديد', points.new],
    ['مراجعة', points.review],
    ['جلسات اليوم', points.session],
  ] as const;
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setFilled(true), 200);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <dl className="cr-parts">
      {parts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <u aria-hidden="true">
            <i style={{ width: filled && points.total > 0 ? `${Math.min(100, (100 * value) / points.total)}%` : 0 }} />
          </u>
          <dd>{formatNumber(value)}</dd>
        </div>
      ))}
    </dl>
  );
};

export type CircleSheet = 'points' | 'how' | 'result' | null;

export const CircleSheets: React.FC<{
  sheet: CircleSheet;
  data: MyCircle;
  profile: CircleProfile;
  onChange: (sheet: CircleSheet) => void;
}> = ({ sheet, data, profile, onChange }) => {
  const close = () => onChange(null);
  const result = data.previous && weekResult(data.previous, data.week);
  // The words stay while the sheet slides out.
  const [last, setLast] = useState<'points' | 'how'>('points');
  if ((sheet === 'points' || sheet === 'how') && sheet !== last) setLast(sheet);
  return (
    <>
      <BottomSheet open={sheet === 'points' || sheet === 'how'} onClose={close} labelledBy="circle-points-title" testId="circle-points-sheet">
        {last === 'points' ? (
          <div className="cr-sheet">
            <h2 id="circle-points-title">نقاطك هذا الأسبوع</h2>
            <p className="cr-total" data-testid="circle-total">
              {formatNumber(data.points.total)} <small>{pointsNoun(data.points.total)}</small>
            </p>
            <Parts points={data.points} />
            {data.voicePrecision !== null && (
              <p className="cr-line" data-testid="circle-voice-precision">دقة تسميعك هذا الأسبوع {percentText(data.voicePrecision)}</p>
            )}
            <button type="button" className="cr-link" data-sound="open" data-testid="circle-how" onClick={() => onChange('how')}>
              كيف تُحسب النقاط؟
            </button>
            <GoldButton data-sound="back" onClick={close}>حسنًا</GoldButton>
          </div>
        ) : (
          <div className="cr-sheet">
            <h2 id="circle-points-title">كيف تُحسب النقاط؟</h2>
            <ul className="cr-how" data-testid="circle-how-list">
              {HOW.map(([title, text]) => (
                <li key={text}>
                  {title && <b>{title}: </b>}
                  {text}
                </li>
              ))}
            </ul>
            <GoldButton data-sound="back" onClick={close}>فهمت</GoldButton>
          </div>
        )}
      </BottomSheet>

      {result && (
        <BottomSheet open={sheet === 'result'} onClose={close} labelledBy="circle-result-title" testId="circle-result-sheet">
          <div className="cr-sheet">
            <div className="cr-medal" aria-hidden="true">
              <Emblem emblem={profile.emblem} frame="gold" />
            </div>
            <h2 id="circle-result-title">{result.title}</h2>
            <p className="cr-total">
              {result.big} <small>{result.small}</small>
            </p>
            {result.lines.map((line) => (
              <p key={line} className="cr-line">{line}</p>
            ))}
            <GoldButton className="mt-3" onClick={close}>إلى الحلقة الجديدة</GoldButton>
          </div>
        </BottomSheet>
      )}
    </>
  );
};
