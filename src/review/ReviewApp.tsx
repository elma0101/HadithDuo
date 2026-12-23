/**
 * Dev-only content review screen (`#/review`, `#/review/<id>`). Loaded lazily from
 * `main.tsx` behind `import.meta.env.DEV`, so it never reaches production bundles.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpenCheck, FilePlus2, Loader2, PenLine, RotateCcw, Sparkles } from 'lucide-react';
import { NAWAWI_THEMATIC_VOLUMES } from '../data/nawawiForty';
import { toArabicDigits } from '../logic/manuscriptMap';
import { DevApiError, reviewApi, type ContentStatusRow } from './reviewApi';
import { parseReviewRoute, reviewHash, STATUS_LABEL, type ReviewRoute } from './reviewRoute';
import { ReviewHadithScreen } from './ReviewHadithScreen';
import { NAWAWI_FORTY_HADITHS } from '../data/nawawiForty';
import type { AudioManifest } from '../content/audioManifest';
import { fetchReviewManifest, manifestEntry, PlayToggle, recordingUrl, useReviewPlayer } from './reviewAudio';

const STATUS_STYLE: Record<ContentStatusRow['status'], string> = {
  no_source: 'bg-[#22253f] text-[#989ec2] border-[#989ec2]/20',
  source_only: 'bg-[#2a2f52] text-[#c5c9e6] border-[#989ec2]/40',
  draft: 'bg-[#f2b857]/10 text-[#f2b857] border-[#f2b857]/40',
  reviewed: 'bg-[#4caf87]/15 text-[#8fe0b8] border-[#4caf87]/50',
};

export const ReviewApp: React.FC = () => {
  const [route, setRoute] = useState<ReviewRoute>(() => parseReviewRoute(window.location.hash) ?? { kind: 'list' });
  // The hadith screen reports unsaved changes; leaving it then needs a confirmation.
  const dirtyRef = useRef(false);
  const [leaveTarget, setLeaveTarget] = useState<string | null>(null);

  useEffect(() => {
    const onHash = () => {
      const next = parseReviewRoute(window.location.hash);
      if (!next) return; // main.tsx switches back to the learner app
      if (dirtyRef.current && route.kind === 'hadith' && !(next.kind === 'hadith' && next.id === route.id)) {
        setLeaveTarget(window.location.hash);
        window.history.replaceState(null, '', reviewHash(route.id));
        return;
      }
      setRoute(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [route]);

  const setDirtyFlag = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);

  const go = useCallback((hash: string) => {
    if (window.location.hash !== hash) window.location.hash = hash;
  }, []);

  const leaveAnyway = () => {
    const target = leaveTarget;
    dirtyRef.current = false;
    setLeaveTarget(null);
    if (target) {
      const next = parseReviewRoute(target);
      window.history.replaceState(null, '', target);
      if (next) setRoute(next);
      else window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  };

  return (
    <div dir="rtl" className="min-h-[100dvh] bg-[#14172b] text-[#faeccb]">
      <div className="bg-[#f2b857]/10 border-b border-[#f2b857]/20 text-[11px] text-[#f2b857] text-center py-1 font-semibold">
        شاشة مراجعة المحتوى · بيئة التطوير فقط
      </div>
      {leaveTarget && (
        <div className="sticky top-0 z-50 bg-[#3a1f24] border-b border-[#e57373]/40 px-4 py-3 flex flex-wrap items-center justify-center gap-3 text-sm">
          <span>لديك تغييرات غير محفوظة. هل تغادر دون حفظ؟</span>
          <button type="button" onClick={leaveAnyway} className="px-3 py-1 rounded-lg border border-[#e57373]/60 text-[#ffb4b4] cursor-pointer">
            المغادرة دون حفظ
          </button>
          <button type="button" onClick={() => setLeaveTarget(null)} className="px-3 py-1 rounded-lg bg-[#f2b857] text-[#151018] font-bold cursor-pointer">
            البقاء
          </button>
        </div>
      )}
      {route.kind === 'list' ? (
        <ReviewList onOpen={(id) => go(reviewHash(id))} />
      ) : (
        <ReviewHadithScreen
          key={route.id}
          hadithId={route.id}
          onBack={() => go(reviewHash())}
          onDirtyChange={setDirtyFlag}
        />
      )}
    </div>
  );
};

export default ReviewApp;

const ReviewList: React.FC<{ onOpen: (id: string) => void }> = ({ onOpen }) => {
  const [rows, setRows] = useState<ContentStatusRow[] | null>(null);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmReopen, setConfirmReopen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manifest, setManifest] = useState<AudioManifest | null>(null);
  const player = useReviewPlayer();

  useEffect(() => {
    void fetchReviewManifest().then(setManifest);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await reviewApi.list();
      setRows(res.rows);
      setAiAvailable(res.aiAvailable);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (row: ContentStatusRow) => {
    setError(null);
    if (row.status === 'no_source' || row.status === 'draft') {
      onOpen(row.id);
      return;
    }
    if (row.status === 'reviewed' && confirmReopen !== row.id) {
      setConfirmReopen(row.id);
      return;
    }
    setBusyId(row.id);
    try {
      if (row.status === 'source_only') await reviewApi.draft(row.id);
      else await reviewApi.reopen(row.id);
      setConfirmReopen(null);
      onOpen(row.id);
    } catch (err) {
      const e = err as DevApiError;
      setError([e.message, ...(e.details ?? [])].join(' · '));
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const reviewedCount = rows?.filter((r) => r.status === 'reviewed').length ?? 0;
  const volumeOf = (id: string) => NAWAWI_FORTY_HADITHS.find((h) => h.id === id)?.volume ?? 1;

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <a href="#/stages" className="inline-flex items-center gap-2 text-sm font-semibold text-[#989ec2] hover:text-[#f2b857]">
            <ArrowRight className="w-4 h-4" />
            <span>العودة إلى التطبيق</span>
          </a>
          <h1 className="text-2xl sm:text-3xl font-bold mt-2">مراجعة الأحاديث</h1>
          <p className="text-sm text-[#989ec2] mt-1">
            المصدر ← المسودة ← المراجعة ← الاعتماد. {aiAvailable ? 'المساعدة الآلية متاحة.' : 'لا مفتاح Gemini: التقسيم بالقواعد والشروح يكتبها المراجع.'}
          </p>
        </div>
        <div data-testid="review-progress" className="text-sm font-bold text-[#f2b857] bg-[#181b30] border border-[#f2b857]/25 rounded-xl px-4 py-2">
          {toArabicDigits(reviewedCount)} مراجَع من {toArabicDigits(42)}
        </div>
      </header>

      {error && <p className="text-sm text-[#ffb4b4] bg-[#3a1f24] border border-[#e57373]/40 rounded-xl px-4 py-3">{error}</p>}
      {!rows && !error && <Loader2 className="w-6 h-6 animate-spin text-[#f2b857] mx-auto" />}

      {rows &&
        NAWAWI_THEMATIC_VOLUMES.map((vol) => (
          <section key={vol.volume} className="bg-[#181b30] border border-[#f2b857]/20 rounded-2xl overflow-hidden">
            <h2 className="px-5 py-3 border-b border-[#f2b857]/15 font-bold text-[#faeccb]">
              {vol.title} <span className="text-xs text-[#989ec2] font-normal">({vol.subtitle})</span>
            </h2>
            <ul className="divide-y divide-[#f2b857]/10">
              {rows
                .filter((r) => volumeOf(r.id) === vol.volume)
                .map((row) => (
                  <li key={row.id} data-testid={`review-row-${row.id}`} className="px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <span className="w-8 text-[#989ec2] text-sm">{toArabicDigits(row.order)}</span>
                    <button type="button" onClick={() => onOpen(row.id)} className="flex-1 min-w-40 text-right font-semibold hover:text-[#f2b857] cursor-pointer">
                      {row.title}
                    </button>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border ${STATUS_STYLE[row.status]}`}>{STATUS_LABEL[row.status]}</span>
                    <span className="text-xs text-[#989ec2] w-16">{row.cardCount ? `${toArabicDigits(row.cardCount)} بطاقات` : '—'}</span>
                    <span className={`text-xs w-14 ${row.errors.length ? 'text-[#ff8a80] font-bold' : 'text-[#989ec2]'}`}>
                      {toArabicDigits(row.errors.length)} خطأ
                    </span>
                    <span className={`text-xs w-16 ${row.warnings.length ? 'text-[#f2b857]' : 'text-[#989ec2]'}`}>
                      {toArabicDigits(row.warnings.length)} تنبيه
                    </span>
                    {(() => {
                      const entry = manifestEntry(manifest, row.id);
                      return entry ? (
                        <PlayToggle
                          testId={`play-${row.id}`}
                          label="استماع"
                          playing={player.playingKey === row.id}
                          onPlay={() => player.play(row.id, recordingUrl(entry))}
                          onStop={player.stop}
                        />
                      ) : (
                        <span className="text-xs text-[#989ec2] w-16">لا تسجيل</span>
                      );
                    })()}
                    <RowAction row={row} busy={busyId === row.id} confirming={confirmReopen === row.id} onClick={() => act(row)} />
                  </li>
                ))}
            </ul>
          </section>
        ))}
    </main>
  );
};

const RowAction: React.FC<{ row: ContentStatusRow; busy: boolean; confirming: boolean; onClick: () => void }> = ({
  row,
  busy,
  confirming,
  onClick,
}) => {
  const config = {
    no_source: { label: 'كتابة المصدر', Icon: FilePlus2 },
    source_only: { label: 'إنشاء المسودة', Icon: Sparkles },
    draft: { label: 'مراجعة', Icon: PenLine },
    reviewed: { label: confirming ? 'تأكيد إعادة الفتح؟' : 'إعادة الفتح', Icon: confirming ? RotateCcw : BookOpenCheck },
  }[row.status];
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      title={row.status === 'reviewed' ? 'إعادة الفتح تغيّر بطاقات المتعلمين الذين يحفظونه' : undefined}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
        confirming ? 'border-[#e57373]/60 text-[#ffb4b4]' : 'border-[#f2b857]/40 text-[#faeccb] hover:bg-[#f2b857]/10'
      }`}
    >
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <config.Icon className="w-3.5 h-3.5" />}
      {config.label}
    </button>
  );
};
