/** Settings: the row «الحلقة» of a learner who joined, and leaving it, with one confirmation. */
import React, { useState } from 'react';
import { UsersRound } from 'lucide-react';
import { circleNameText } from '../../logic/circleNames';
import { CIRCLE_PROBLEM_TEXT } from '../../logic/circleView';
import { leaveCircle } from '../../utils/circle';
import { BottomSheet } from '../ui/BottomSheet';
import { ListGroup, ListRow } from '../ui/ListGroup';
import { useCircleProfile } from './CircleTab';

export const CircleSettings: React.FC = () => {
  const profile = useCircleProfile();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'about' | 'confirm' | 'left'>('about');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const leave = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const res = await leaveCircle();
    setBusy(false);
    if ('problem' in res) setProblem(`${CIRCLE_PROBLEM_TEXT[res.problem]} لم يتأكد حذف بياناتك. حاول مرة أخرى لاحقًا.`);
    else setStep('left');
  };

  return (
    <>
      {profile && (
        <ListGroup className="pt-5" testId="settings-group-circle">
          <ListRow
            testId="circle-settings-row"
            icon={<UsersRound aria-hidden="true" />}
            label="الحلقة"
            value={circleNameText(profile)}
            onClick={() => {
              setStep('about');
              setProblem(null);
              setOpen(true);
            }}
          />
        </ListGroup>
      )}
      <BottomSheet open={open} onClose={() => setOpen(false)} labelledBy="circle-settings-title" testId="circle-settings-sheet">
        <h2 id="circle-settings-title" className="ui-title">
          {step === 'confirm' ? 'الخروج من الحلقة' : step === 'left' ? 'خرجتَ من الحلقة' : 'الحلقة'}
        </h2>
        <p className="text-[16px] leading-relaxed mt-2 mb-5" role="status" data-testid="circle-settings-text">
          {step === 'about'
            ? 'يحفظ الخادم اسمك المستعار ورمزك، وما حفظتَه وراجعتَه في آخر 8 أسابيع ونقاطه. لا يعرف اسمك الحقيقي، ولا يحفظ صوتك.'
            : step === 'confirm'
            ? problem ?? 'سيُحذف من الخادم اسمك المستعار ورمزك ونقاطك وحلقاتك، ولا يمكن التراجع. أما حفظك فيبقى على هاتفك كما هو.'
            : 'حُذفت بياناتك من الخادم. وحفظك باقٍ على هاتفك كما هو.'}
        </p>
        <button type="button" className="ui-gold w-full" data-testid="circle-settings-close" data-sound="back" onClick={() => setOpen(false)}>
          {step === 'confirm' ? 'ابقَ في الحلقة' : 'حسنًا'}
        </button>
        {step === 'about' && (
          <button type="button" className="ui-danger-btn" data-testid="circle-leave" data-sound="open" onClick={() => setStep('confirm')}>
            اخرج من الحلقة واحذف بياناتي
          </button>
        )}
        {step === 'confirm' && (
          <button type="button" className="ui-danger-btn" data-testid="circle-leave-confirm" disabled={busy} onClick={() => void leave()}>
            {busy ? 'لحظة…' : 'احذف بياناتي'}
          </button>
        )}
      </BottomSheet>
    </>
  );
};
