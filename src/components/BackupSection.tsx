import React, { useRef } from 'react';
import { FileDown, FileUp, Undo2 } from 'lucide-react';
import type { BackupSummary } from '../logic/backup';
import { isTouchDevice } from '../platform';
import { BottomSheet } from './ui/BottomSheet';
import { formatNumber } from '../logic/numbers';

/** «25 ديسمبر 2026» from a local date (`YYYY-MM-DD`) or an ISO date and time. */
export function arabicDate(iso: string): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

interface BackupSectionProps {
  lastBackupAt: string | null;
  canExport: boolean;
  busy: boolean;
  message: { text: string; isError: boolean } | null;
  canUndo: boolean;
  onExport: () => void;
  onPickFile: (file: File) => void;
  onUndo: () => void;
}

/** «النسخ الاحتياطي», at the top of the advanced sheet. */
export const BackupSection: React.FC<BackupSectionProps> = ({
  lastBackupAt,
  canExport,
  busy,
  message,
  canUndo,
  onExport,
  onPickFile,
  onUndo,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <section aria-labelledby="backup-title" data-testid="backup-section" className="mb-5">
      <h3 id="backup-title" className="ui-label px-1! pt-0!">النسخ الاحتياطي</h3>
      <div className="ui-group tb-board mx-0!">
        <button type="button" className="ui-row" data-testid="backup-export" disabled={!canExport || busy} onClick={onExport}>
          <FileUp aria-hidden="true" />
          <span className="ui-row-label">تصدير نسختي</span>
        </button>
        <button type="button" className="ui-row" data-testid="backup-import" disabled={busy} onClick={() => inputRef.current?.click()}>
          <FileDown aria-hidden="true" />
          <span className="ui-row-label">استيراد نسخة</span>
        </button>
        {canUndo && (
          <button type="button" className="ui-row" data-testid="backup-undo" data-sound="open" disabled={busy} onClick={onUndo}>
            <Undo2 aria-hidden="true" />
            <span className="ui-row-label">تراجع عن الاستيراد</span>
          </button>
        )}
      </div>
      <p className="px-1 pt-2 text-[14px] text-[var(--ui-soft)]" data-testid="backup-last">
        {lastBackupAt ? `آخر نسخة: ${arabicDate(lastBackupAt)}` : 'لم تُصدَّر أي نسخة بعد'}
      </p>
      <p
        role="status"
        className={`px-1 text-[15px] font-semibold ${message?.isError ? 'text-[var(--ui-danger)]' : 'text-[var(--ui-cream)]'}`}
        data-testid="backup-message"
      >
        {message?.text}
      </p>
      {/* Phones grey out .json files when a type is given (Drive reports another one). */}
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={isTouchDevice() ? undefined : '.json,application/json'}
        data-testid="backup-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // the same file can be picked again
          if (file) onPickFile(file);
        }}
      />
    </section>
  );
};

export interface PendingReplacement {
  kind: 'import' | 'undo';
  /** Export date of the file (import only). */
  exportedAt: string | null;
  summary: BackupSummary;
}

interface ReplaceSheetProps {
  open: boolean;
  pending: PendingReplacement | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

/** What will replace the current progress. Nothing changes without the explicit tap. */
export const ReplaceProgressSheet: React.FC<ReplaceSheetProps> = ({ open, pending, busy, onClose, onConfirm }) => {
  const isUndo = pending?.kind === 'undo';
  const rows: [string, string][] = pending
    ? [
        ...(pending.exportedAt ? [['تاريخ النسخة', arabicDate(pending.exportedAt)] as [string, string]] : []),
        ['النقاط', formatNumber(pending.summary.xp)],
        ['أيام السلسلة', formatNumber(pending.summary.streak)],
        ['الأحاديث المحفوظة', formatNumber(pending.summary.learned)],
        ['الأحاديث المتقنة', formatNumber(pending.summary.mastered)],
      ]
    : [];
  return (
    <BottomSheet open={open} onClose={onClose} labelledBy="replace-sheet-title" testId="replace-sheet">
      <h2 id="replace-sheet-title" className="ui-title mb-4">{isUndo ? 'تراجع عن الاستيراد' : 'استيراد نسخة'}</h2>
      <dl className="ui-group tb-board mx-0!" data-testid="replace-summary">
        {rows.map(([label, value]) => (
          <div key={label} className="ui-row min-h-[46px]!">
            <dt className="ui-row-label">{label}</dt>
            <dd className="ui-row-value tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[16px] text-[var(--ui-cream)] my-4">سيحلّ هذا محلّ تقدّمك الحالي</p>
      <button type="button" className="ui-gold" data-testid="replace-confirm" data-sound="main" disabled={busy} onClick={onConfirm}>
        {isUndo ? 'استعد تقدّمي السابق' : 'استورد هذه النسخة'}
      </button>
      <button type="button" className="ui-secondary w-full mt-4" data-testid="replace-cancel" data-sound="back" onClick={onClose}>
        إلغاء
      </button>
    </BottomSheet>
  );
};
