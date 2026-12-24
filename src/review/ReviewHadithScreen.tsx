/** `#/review/<id>`: review one hadith (dev only). Logic lives in src/content/reviewEdits.ts. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  Loader2,
  Lock,
  PenLine,
  RefreshCw,
  RotateCcw,
  Save,
  Shuffle,
  Sparkles,
  Swords,
} from 'lucide-react';
import { boundariesFromCards } from '../content/cardSplitter';
import { resolveChainBossLinks, resolveHadithCards } from '../content/exerciseGenerator';
import { findingsByWord, replaceText, reviewBlockers, toggleBoundary } from '../content/reviewEdits';
import style from '../content/style.json';
import { checkHadithText, checkSourceLine, type HonorificStyle, type TextFinding } from '../content/textChecks';
import type { CardContent, HadithContent } from '../content/types';
import { validateHadithDetailed } from '../content/validate';
import { getLocalDateIso } from '../logic/dates';
import { toArabicDigits } from '../logic/manuscriptMap';
import { splitDisplayWords } from '../logic/arabicText';
import { DevApiError, reviewApi, type HadithDescription, type RegenerableField } from './reviewApi';
import { ReviewPreview, type PreviewTarget } from './ReviewPreview';
import { PlayToggle, RecordingBar, useHadithRecording, useReviewPlayer, wordRangeWindow, type RecordingState, type ReviewPlayer } from './reviewAudio';
import { STATUS_LABEL } from './reviewRoute';

const HONORIFIC_STYLE = (style as { honorificStyle: HonorificStyle | null }).honorificStyle;
const input =
  'w-full bg-[#11142a] border border-[#989ec2]/25 rounded-lg px-3 py-2 text-sm text-[#faeccb] focus:outline-none focus:border-[#f2b857]/70 disabled:opacity-60';
const smallButton =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

function textFindingsOf(h: Pick<HadithContent, 'text' | 'source'>): TextFinding[] {
  return [...checkHadithText(h.text, { honorificStyle: HONORIFIC_STYLE }), ...checkSourceLine(h.source)];
}

function errorText(err: unknown): string {
  const e = err as DevApiError;
  return [e.message, ...(e.details ?? [])].join('\n');
}

interface Props {
  hadithId: string;
  onBack: () => void;
  onDirtyChange: (dirty: boolean) => void;
}

export const ReviewHadithScreen: React.FC<Props> = ({ hadithId, onBack, onDirtyChange }) => {
  const [desc, setDesc] = useState<HadithDescription | null>(null);
  const [draft, setDraft] = useState<HadithContent | null>(null);
  const [dirty, setDirtyState] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const dirtyRef = useRef(false);
  // Kept in a ref: a new callback from the parent must never re-run the loading effect
  // (that would replace unsaved edits with the saved file).
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;

  const setDirty = useCallback((value: boolean) => {
    dirtyRef.current = value;
    setDirtyState(value);
    onDirtyChangeRef.current(value);
  }, []);

  const applyDescription = useCallback(
    (next: HadithDescription) => {
      setDesc(next);
      setDraft(next.hadith ? structuredClone(next.hadith) : null);
      setDirty(false);
    },
    [setDirty]
  );

  useEffect(() => {
    reviewApi.get(hadithId).then(applyDescription, (err) => setMessage({ kind: 'error', text: errorText(err) }));
  }, [hadithId, applyDescription]);

  // Unsaved changes: the browser asks before closing or reloading the page.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const edit = (next: HadithContent) => {
    setDraft(next);
    setDirty(true);
    setMessage(null);
  };

  const run = async (label: string, action: () => Promise<HadithDescription>, ok?: string) => {
    setBusy(label);
    setMessage(null);
    try {
      applyDescription(await action());
      if (ok) setMessage({ kind: 'ok', text: ok });
      return true;
    } catch (err) {
      setMessage({ kind: 'error', text: errorText(err) });
      return false;
    } finally {
      setBusy(null);
    }
  };

  // Saving clears the dirty flag first: a dev-server reload triggered by the file write
  // must not ask "leave page?".
  const save = async () => {
    if (!draft) return false;
    const snapshot = draft;
    setDirty(false);
    const saved = await run('save', () => reviewApi.save(snapshot), 'حُفظ.');
    if (!saved) setDirty(true);
    return saved;
  };
  const saveIfDirty = async () => (dirtyRef.current ? save() : true);

  const readOnly = draft?.reviewStatus === 'reviewed';
  const liveValidation = useMemo(() => (draft ? validateHadithDetailed(draft) : null), [draft]);
  const liveFindings = useMemo(() => (draft ? textFindingsOf(draft) : []), [draft]);
  const blockers = useMemo(
    () => (draft && !readOnly ? reviewBlockers(draft, liveFindings, getLocalDateIso()) : []),
    [draft, readOnly, liveFindings]
  );
  const recording = useHadithRecording(hadithId, draft?.text ?? '');
  const player = useReviewPlayer();
  const cardStarts = useMemo(() => {
    if (!draft) return null;
    try {
      return boundariesFromCards(draft.cards);
    } catch {
      return null;
    }
  }, [draft]);
  const resolved = useMemo(() => {
    if (!draft || (liveValidation?.errors.length ?? 0) > 0) return null;
    try {
      return { cards: resolveHadithCards(draft), links: resolveChainBossLinks(draft) };
    } catch {
      return null;
    }
  }, [draft, liveValidation]);

  if (!desc) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-10">
        {message ? <Banner message={message} /> : <Loader2 className="w-6 h-6 animate-spin text-[#f2b857] mx-auto" />}
      </main>
    );
  }

  if (!draft) {
    return (
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <BackLink onBack={onBack} />
        <SourceForm
          desc={desc}
          busy={busy === 'draft'}
          message={message}
          onSubmit={(body) => run('draft', () => reviewApi.draft(hadithId, body), 'أُنشئت المسودة.')}
        />
      </main>
    );
  }

  const updateCard = (index: number, patch: Partial<CardContent>) =>
    edit({ ...draft, cards: draft.cards.map((c, i) => (i === index ? { ...c, ...patch } : c)) });

  const regenerate = async (index: number, field: RegenerableField) => {
    if (!(await saveIfDirty())) return;
    await run(`regen-${index}-${field}`, () => reviewApi.regenerate(hadithId, index, [field]), 'وُلِّد اقتراح جديد؛ راجعه ثم اعتمد البطاقة.');
  };

  const markReviewed = async () => {
    if (!(await saveIfDirty())) return;
    await run('review', () => reviewApi.review(hadithId), 'اعتُمد الحديث وأصبح مراجَعًا.');
  };

  const reopen = async () => {
    setConfirmReopen(false);
    await run('reopen', () => reviewApi.reopen(hadithId), 'أُعيد فتح الحديث مسودةً.');
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5 pb-24">
      <BackLink onBack={onBack} />

      {/* Header: metadata, findings, actions */}
      <section className="bg-[#181b30] border border-[#f2b857]/20 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">
              {toArabicDigits(draft.order)}. {draft.title}
            </h1>
            <p className="text-xs text-[#989ec2] mt-1">
              {STATUS_LABEL[desc.status.status]}
              {draft.reviewedAt ? ` · ${draft.reviewedAt}` : ''} · {toArabicDigits(draft.cards.length)} بطاقات
              {dirty && <span className="text-[#f2b857] font-bold"> · تغييرات غير محفوظة</span>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!readOnly && (
              <button type="button" data-testid="review-save" disabled={!dirty || busy !== null} onClick={save} className={`${smallButton} border-[#f2b857]/50 text-[#faeccb]`}>
                {busy === 'save' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} حفظ
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                data-testid="review-mark-reviewed"
                disabled={blockers.length > 0 || busy !== null}
                title={blockers.join('\n')}
                onClick={markReviewed}
                className={`${smallButton} bg-[#f2b857] border-[#f2b857] text-[#151018]`}
              >
                {busy === 'review' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} اعتماد الحديث
              </button>
            )}
            {readOnly && !confirmReopen && (
              <button type="button" data-testid="review-reopen" onClick={() => setConfirmReopen(true)} className={`${smallButton} border-[#e57373]/50 text-[#ffb4b4]`}>
                <RotateCcw className="w-3.5 h-3.5" /> إعادة الفتح
              </button>
            )}
          </div>
        </div>

        {readOnly && (
          <p className="flex items-center gap-2 text-xs text-[#8fe0b8]">
            <Lock className="w-3.5 h-3.5" /> حديث مراجَع: للقراءة فقط. لتعديله أعد فتحه.
          </p>
        )}
        {confirmReopen && (
          <div className="bg-[#3a1f24] border border-[#e57373]/40 rounded-xl p-4 text-sm space-y-3">
            <p className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-[#ff8a80]" />
              إعادة الفتح تجعل الحديث مسودة وتلغي اعتماد كل البطاقات. وتغيير حدود البطاقات بعدها يغيّر بطاقات المتعلمين الذين يحفظون هذا الحديث.
            </p>
            <div className="flex gap-2">
              <button type="button" data-testid="review-reopen-confirm" onClick={reopen} className={`${smallButton} border-[#e57373]/60 text-[#ffb4b4]`}>
                {busy === 'reopen' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />} نعم، أعد الفتح
              </button>
              <button type="button" onClick={() => setConfirmReopen(false)} className={`${smallButton} border-[#989ec2]/30 text-[#989ec2]`}>
                إلغاء
              </button>
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="العنوان">
            <input className={input} disabled={readOnly} value={draft.title} onChange={(e) => edit({ ...draft, title: e.target.value })} />
          </Field>
          <Field label="الراوي">
            <input className={input} disabled={readOnly} value={draft.narrator} onChange={(e) => edit({ ...draft, narrator: e.target.value })} />
          </Field>
          <Field label="التخريج (source)">
            <input className={input} disabled={readOnly} value={draft.source} onChange={(e) => edit({ ...draft, source: e.target.value })} />
          </Field>
          <Field label="الطبعة (edition)">
            <input
              className={input}
              disabled={readOnly}
              value={draft.edition ?? ''}
              onChange={(e) => {
                const { edition: _old, ...rest } = draft;
                edit(e.target.value.trim() ? { ...rest, edition: e.target.value } : (rest as HadithContent));
              }}
            />
          </Field>
        </div>

        <Findings validation={liveValidation} findings={liveFindings} blockers={readOnly ? [] : blockers} />
        {message && <Banner message={message} />}
      </section>

      <TextPanel
        hadith={draft}
        findings={liveFindings}
        readOnly={readOnly}
        recording={recording}
        player={player}
        onToggleGap={(wordIndex) => edit(toggleBoundary(draft, wordIndex))}
        onReplaceText={(text) => edit(replaceText(draft, text))}
      />

      {/* Card list */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">البطاقات</h2>
          <button
            type="button"
            data-testid="preview-chain"
            disabled={!resolved || resolved.links.length === 0}
            onClick={() => resolved && setPreview({ kind: 'chain', links: resolved.links })}
            className={`${smallButton} border-[#f2b857]/40 text-[#faeccb]`}
          >
            <Swords className="w-3.5 h-3.5" />
            {resolved && resolved.links.length === 0 ? 'لا تحدّي للسلسلة' : `معاينة تحدّي السلسلة (${toArabicDigits(resolved?.links.length ?? 0)})`}
          </button>
        </div>
        {draft.cards.map((card, index) => (
          <CardEditor
            key={card.id}
            card={card}
            index={index}
            readOnly={readOnly}
            aiAvailable={desc.aiAvailable}
            busy={busy}
            resolvedCard={resolved?.cards[index] ?? null}
            onChange={(patch) => updateCard(index, patch)}
            onRegenerate={(field) => regenerate(index, field)}
            onPreview={() => resolved && setPreview({ kind: 'card', card: resolved.cards[index], hadithId: draft.id })}
            listen={
              recording.kind === 'ready' && cardStarts
                ? {
                    playing: player.playingKey === `card-${index}`,
                    play: () => {
                      const end = (cardStarts[index + 1] ?? recording.recording.words.length) - 1;
                      const w = wordRangeWindow(recording.recording, cardStarts[index], end);
                      player.play(`card-${index}`, recording.recording.url, w.startSec, w.endSec, recording.recording.words);
                    },
                    stop: player.stop,
                  }
                : null
            }
          />
        ))}
      </section>

      {preview && <ReviewPreview target={preview} title={draft.title} onClose={() => setPreview(null)} />}
    </main>
  );
};

const BackLink: React.FC<{ onBack: () => void }> = ({ onBack }) => (
  <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm font-semibold text-[#989ec2] hover:text-[#f2b857] cursor-pointer">
    <ArrowRight className="w-4 h-4" />
    <span>كل الأحاديث</span>
  </button>
);

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block space-y-1">
    <span className="text-[11px] font-semibold text-[#989ec2]">{label}</span>
    {children}
  </label>
);

const Banner: React.FC<{ message: { kind: 'error' | 'ok'; text: string } }> = ({ message }) => (
  <p
    data-testid="review-message"
    className={`whitespace-pre-line text-sm rounded-xl px-4 py-3 border ${
      message.kind === 'error' ? 'text-[#ffb4b4] bg-[#3a1f24] border-[#e57373]/40' : 'text-[#8fe0b8] bg-[#4caf87]/10 border-[#4caf87]/40'
    }`}
  >
    {message.text}
  </p>
);

const Findings: React.FC<{
  validation: { errors: string[]; warnings: string[] } | null;
  findings: TextFinding[];
  blockers: string[];
}> = ({ validation, findings, blockers }) => {
  const errors = [...(validation?.errors ?? []), ...findings.filter((f) => f.severity === 'error').map((f) => f.message)];
  const warnings = [...(validation?.warnings ?? []), ...findings.filter((f) => f.severity === 'warning').map((f) => f.message)];
  const unapproved = blockers.find((b) => b.startsWith('cards not approved'));
  if (errors.length === 0 && warnings.length === 0 && !unapproved) {
    return <p className="text-xs text-[#8fe0b8]">لا أخطاء ولا تنبيهات.</p>;
  }
  return (
    <details open={errors.length > 0} className="text-xs space-y-1" data-testid="review-findings">
      <summary className="cursor-pointer text-[#989ec2]">
        <span className={errors.length ? 'text-[#ff8a80] font-bold' : ''}>{toArabicDigits(errors.length)} خطأ</span> ·{' '}
        <span className={warnings.length ? 'text-[#f2b857]' : ''}>{toArabicDigits(warnings.length)} تنبيه</span>
        {unapproved && <span> · بطاقات لم تُعتمد بعد</span>}
      </summary>
      <ul className="mt-2 space-y-1">
        {errors.map((e, i) => (
          <li key={`e${i}`} className="text-[#ff8a80]" dir="auto">✖ {e}</li>
        ))}
        {warnings.map((w, i) => (
          <li key={`w${i}`} className="text-[#f2b857]" dir="auto">! {w}</li>
        ))}
      </ul>
    </details>
  );
};

const TextPanel: React.FC<{
  hadith: HadithContent;
  findings: TextFinding[];
  readOnly: boolean;
  onToggleGap: (wordIndex: number) => void;
  onReplaceText: (text: string) => void;
  recording: RecordingState;
  player: ReviewPlayer;
}> = ({ hadith, findings, readOnly, onToggleGap, onReplaceText, recording, player }) => {
  const [editing, setEditing] = useState<string | null>(null);
  const words = useMemo(() => splitDisplayWords(hadith.text), [hadith.text]);
  const marks = useMemo(() => findingsByWord(hadith.text, findings), [hadith.text, findings]);
  const starts = useMemo(() => {
    try {
      return boundariesFromCards(hadith.cards);
    } catch {
      return [0];
    }
  }, [hadith.cards]);

  return (
    <section className="bg-[#181b30] border border-[#f2b857]/20 rounded-2xl p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">النص وحدود البطاقات</h2>
        {!readOnly && editing === null && (
          <button type="button" onClick={() => setEditing(hadith.text)} className={`${smallButton} border-[#e57373]/40 text-[#ffb4b4]`}>
            <PenLine className="w-3.5 h-3.5" /> تعديل النص
          </button>
        )}
      </div>
      {editing === null && <RecordingBar state={recording} player={player} />}
      {editing !== null ? (
        <div className="space-y-3">
          <p className="flex items-start gap-2 text-xs text-[#ffb4b4] bg-[#3a1f24] border border-[#e57373]/40 rounded-xl p-3">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            النص يُنقل من الطبعة كما هو. لا تعدّله إلا لتصحيح خطأ في النقل، ولا تكتب شيئًا من الحفظ. إن تغيّر عدد الكلمات أعيد تقسيم البطاقات، وكل تعديل يلغي اعتماد البطاقات.
          </p>
          <textarea dir="rtl" className={`${input} font-hadith text-lg leading-loose min-h-40`} value={editing} onChange={(e) => setEditing(e.target.value)} />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                onReplaceText(editing);
                setEditing(null);
              }}
              className={`${smallButton} border-[#e57373]/60 text-[#ffb4b4]`}
            >
              تطبيق التعديل
            </button>
            <button type="button" onClick={() => setEditing(null)} className={`${smallButton} border-[#989ec2]/30 text-[#989ec2]`}>
              إلغاء
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-[11px] text-[#989ec2]">
            {readOnly ? 'الحدود مقفلة في الحديث المراجَع.' : 'انقر الفراغ بين كلمتين لإضافة حدّ بطاقة أو إزالته.'}
          </p>
          <div dir="rtl" className="font-hadith text-xl leading-[2.6] flex flex-wrap items-center" data-testid="review-text">
            {words.map((word, i) => {
              const cardNumber = starts.indexOf(i);
              const boundary = i > 0 && cardNumber > 0;
              return (
                <React.Fragment key={i}>
                  {i === 0 && <CardTag n={1} />}
                  {i > 0 && (
                    <button
                      type="button"
                      disabled={readOnly}
                      data-testid={`gap-${i}`}
                      aria-label={boundary ? `إزالة الحد قبل الكلمة ${i + 1}` : `إضافة حد قبل الكلمة ${i + 1}`}
                      onClick={() => onToggleGap(i)}
                      className={`self-stretch flex items-center ${readOnly ? 'cursor-default' : 'cursor-pointer group'} ${boundary ? 'px-1' : 'w-3'}`}
                    >
                      {boundary ? (
                        <span className="flex items-center gap-1">
                          <span className="w-0.5 h-8 bg-[#f2b857] rounded" />
                          <CardTag n={cardNumber + 1} />
                        </span>
                      ) : (
                        <span className="w-0.5 h-6 mx-auto rounded bg-transparent group-hover:bg-[#f2b857]/50" />
                      )}
                    </button>
                  )}
                  <span
                    data-testid={`word-${i}`}
                    onClick={
                      recording.kind === 'ready'
                        ? () => {
                            const { words: timed, url } = recording.recording;
                            const w = wordRangeWindow(recording.recording, i, timed.length - 1);
                            player.play(`from-${i}`, url, w.startSec, w.endSec, timed);
                          }
                        : undefined
                    }
                    className={[
                      marks[i] === 'error'
                        ? 'bg-[#e57373]/25 underline decoration-[#ff8a80] decoration-wavy'
                        : marks[i] === 'warning'
                          ? 'underline decoration-[#f2b857] decoration-dotted'
                          : '',
                      recording.kind === 'ready' ? 'cursor-pointer hover:text-[#f2b857] rounded transition-colors' : '',
                      player.currentWord === i ? 'bg-[#f2b857]/30 text-[#fff4d6]' : '',
                    ]
                      .filter(Boolean)
                      .join(' ') || undefined}
                    title={marks[i] ? findings.filter((f) => f.start < hadith.text.length).map((f) => f.message).join('\n') : undefined}
                  >
                    {word}
                  </span>
                </React.Fragment>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
};

const CardTag: React.FC<{ n: number }> = ({ n }) => (
  <span className="font-sans text-[10px] font-bold text-[#151018] bg-[#f2b857] rounded-full w-5 h-5 inline-flex items-center justify-center ml-1">
    {toArabicDigits(n)}
  </span>
);

const CardEditor: React.FC<{
  card: CardContent;
  index: number;
  readOnly: boolean;
  aiAvailable: boolean;
  busy: string | null;
  resolvedCard: ReturnType<typeof resolveHadithCards>[number] | null;
  onChange: (patch: Partial<CardContent>) => void;
  onRegenerate: (field: RegenerableField) => void;
  onPreview: () => void;
  /** Plays this card's words from the bundled recording (null: no usable recording). */
  listen: { playing: boolean; play: () => void; stop: () => void } | null;
}> = ({ card, index, readOnly, aiAvailable, busy, resolvedCard, onChange, onRegenerate, onPreview, listen }) => {
  const comp = card.comprehension;
  const setComp = (patch: Partial<CardContent['comprehension']>) => onChange({ comprehension: { ...comp, ...patch } });
  const regen = (field: RegenerableField) => (
    <button
      type="button"
      data-testid={`regen-${index}-${field}`}
      disabled={readOnly || !aiAvailable || busy !== null}
      title={aiAvailable ? 'توليد اقتراح جديد بالذكاء الاصطناعي' : 'لا مفتاح Gemini'}
      onClick={() => onRegenerate(field)}
      className="inline-flex items-center gap-1 text-[11px] text-[#f2b857] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
    >
      {busy === `regen-${index}-${field}` ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />} توليد
    </button>
  );
  const label = (text: string, field: RegenerableField) => (
    <span className="flex items-center justify-between text-[11px] font-semibold text-[#989ec2]">
      {text} {!readOnly && regen(field)}
    </span>
  );

  return (
    <article
      data-testid={`card-${index}`}
      className={`bg-[#181b30] border rounded-2xl p-5 space-y-3 ${card.approved ? 'border-[#4caf87]/50' : 'border-[#f2b857]/20'}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-sm">
          البطاقة {toArabicDigits(index + 1)} <span className="text-[#989ec2] font-normal text-xs">({card.id} · {toArabicDigits(splitDisplayWords(card.text).length)} كلمة)</span>
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {listen && (
            <PlayToggle testId={`listen-${index}`} label="استماع" playing={listen.playing} onPlay={listen.play} onStop={listen.stop} />
          )}
          <button type="button" data-testid={`preview-${index}`} disabled={!resolvedCard} onClick={onPreview} className={`${smallButton} border-[#f2b857]/40 text-[#faeccb]`}>
            <Eye className="w-3.5 h-3.5" /> معاينة
          </button>
          {!readOnly && (
            <button
              type="button"
              data-testid={`variant-${index}`}
              onClick={() => onChange({ generatorSalt: (card.generatorSalt ?? 0) + 1 })}
              title="كلمة فراغ أخرى وترتيب آخر وخيارات أخرى (مع بقاء النتيجة ثابتة)"
              className={`${smallButton} border-[#989ec2]/30 text-[#c5c9e6]`}
            >
              <Shuffle className="w-3.5 h-3.5" /> نسخة أخرى{card.generatorSalt ? ` (${toArabicDigits(card.generatorSalt)})` : ''}
            </button>
          )}
          {!readOnly && (
            <label className={`${smallButton} ${card.approved ? 'border-[#4caf87]/60 text-[#8fe0b8] bg-[#4caf87]/10' : 'border-[#989ec2]/30 text-[#c5c9e6]'}`}>
              <input
                type="checkbox"
                data-testid={`approve-${index}`}
                checked={card.approved === true}
                onChange={(e) => onChange({ approved: e.target.checked })}
                className="accent-[#4caf87]"
              />
              اعتماد البطاقة
            </label>
          )}
        </div>
      </header>

      <p className="font-hadith text-lg leading-loose bg-[#11142a] rounded-xl px-4 py-3">{card.text}</p>

      {/* Characters: only an explicit "no" lets the teacher appear on this card (owner's decision, never AI). */}
      <label className="flex flex-wrap items-center gap-2 text-xs text-[#c5c9e6]">
        <input
          type="checkbox"
          data-testid={`describes-person-${index}`}
          disabled={readOnly}
          checked={card.describesPerson !== false}
          onChange={(e) => onChange({ describesPerson: e.target.checked })}
          className="accent-[#f2b857]"
        />
        يصف هذا المقطع شخصًا (لا يظهر المعلّم)
        {card.describesPerson === undefined && (
          <span data-testid={`describes-person-unset-${index}`} className="text-[#f2b857]">
            · لم يُحدَّد بعد: يظهر الطالب بدل المعلّم
          </span>
        )}
      </label>

      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block space-y-1">
          {label('عنوان الموضوع (topicCue)', 'topicCue')}
          <input className={input} disabled={readOnly} value={card.topicCue} data-testid={`cue-${index}`} onChange={(e) => onChange({ topicCue: e.target.value })} />
        </label>
        <label className="block space-y-1">
          {label('المعنى (meaning)', 'meaning')}
          <input className={input} disabled={readOnly} value={card.meaning} data-testid={`meaning-${index}`} onChange={(e) => onChange({ meaning: e.target.value })} />
        </label>
      </div>
      <div className="space-y-2">
        {label('سؤال الفهم (comprehension)', 'comprehension')}
        <input className={input} disabled={readOnly} placeholder="السؤال" value={comp.question} onChange={(e) => setComp({ question: e.target.value })} />
        <input
          className={`${input} border-[#4caf87]/40`}
          disabled={readOnly}
          placeholder="الجواب الصحيح"
          value={comp.correct}
          onChange={(e) => setComp({ correct: e.target.value })}
        />
        <div className="grid sm:grid-cols-3 gap-2">
          {comp.distractors.map((d, k) => (
            <input
              key={k}
              className={input}
              disabled={readOnly}
              placeholder={`خيار خاطئ ${toArabicDigits(k + 1)}`}
              value={d}
              onChange={(e) => {
                const next = [...comp.distractors] as CardContent['comprehension']['distractors'];
                next[k] = e.target.value;
                setComp({ distractors: next });
              }}
            />
          ))}
        </div>
      </div>
      {resolvedCard && (
        <p className="text-[11px] text-[#989ec2] flex flex-wrap gap-x-4 gap-y-1">
          <span>
            <RefreshCw className="w-3 h-3 inline" /> الفراغ: <b className="text-[#faeccb] font-hadith text-sm">{resolvedCard.fillBlank?.correctAnswer ?? '—'}</b>
          </span>
          <span>الترتيب: {toArabicDigits(resolvedCard.wordOrder?.correctTokens.length ?? 0)} مجموعات</span>
          <span>الربط: {resolvedCard.spotBridge ? <b className="text-[#faeccb] font-hadith text-sm">{resolvedCard.spotBridge.correctAnswer}</b> : '— (آخر بطاقة)'}</span>
        </p>
      )}
    </article>
  );
};

const SourceForm: React.FC<{
  desc: HadithDescription;
  busy: boolean;
  message: { kind: 'error' | 'ok'; text: string } | null;
  onSubmit: (body: { text: string; source: string; edition: string }) => void;
}> = ({ desc, busy, message, onSubmit }) => {
  const [text, setText] = useState(desc.source?.text ?? '');
  const [source, setSource] = useState(desc.source?.source ?? '');
  const [edition, setEdition] = useState(desc.source?.edition ?? '');
  const findings = useMemo(() => (text.trim() ? textFindingsOf({ text, source }) : []), [text, source]);
  const blocking = findings.some((f) => f.severity === 'error');
  return (
    <section className="bg-[#181b30] border border-[#f2b857]/20 rounded-2xl p-5 space-y-4">
      <header>
        <h1 className="text-2xl font-bold">{desc.status.title}</h1>
        <p className="text-sm text-[#989ec2] mt-1">
          {desc.source ? 'ملف المصدر موجود. راجعه ثم أنشئ المسودة.' : 'لا ملف مصدر بعد. الصق النص من الطبعة المعتمدة، لا من الحفظ.'}
        </p>
      </header>
      {desc.sourceError && <Banner message={{ kind: 'error', text: desc.sourceError }} />}
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="التخريج (source)">
          <input className={input} data-testid="source-line" value={source} onChange={(e) => setSource(e.target.value)} placeholder="رواه البخاري ومسلم" />
        </Field>
        <Field label="الطبعة (edition)">
          <input className={input} data-testid="source-edition" value={edition} onChange={(e) => setEdition(e.target.value)} placeholder="اسم الطبعة، الجزء/الصفحة" />
        </Field>
      </div>
      <Field label="نص الحديث كما في الطبعة">
        <textarea dir="rtl" data-testid="source-text" className={`${input} font-hadith text-lg leading-loose min-h-48`} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      {findings.length > 0 && (
        <ul className="text-xs space-y-1">
          {findings.map((f, i) => (
            <li key={i} className={f.severity === 'error' ? 'text-[#ff8a80]' : 'text-[#f2b857]'}>
              {f.severity === 'error' ? '✖' : '!'} {f.message}
            </li>
          ))}
        </ul>
      )}
      {message && <Banner message={message} />}
      <button
        type="button"
        data-testid="source-draft"
        disabled={busy || blocking || !text.trim() || !source.trim()}
        onClick={() => onSubmit({ text, source, edition })}
        className={`${smallButton} bg-[#f2b857] border-[#f2b857] text-[#151018] text-sm px-4 py-2`}
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        {busy ? (desc.aiAvailable ? 'يُعدّ المساعد المسودة… قد يستغرق دقيقتين' : 'جارٍ الإنشاء…') : 'حفظ المصدر وإنشاء المسودة'}
      </button>
    </section>
  );
};
