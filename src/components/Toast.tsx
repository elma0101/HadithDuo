import React, { useEffect } from 'react';
import { Snowflake, X } from 'lucide-react';

interface ToastProps {
  message: string;
  onClose: () => void;
  /** Auto-hide delay in ms. */
  durationMs?: number;
  testId?: string;
}

/** A small one-line notice at the bottom of the screen (no pop-up, no blocking). */
export const Toast: React.FC<ToastProps> = ({ message, onClose, durationMs = 6000, testId = 'toast' }) => {
  useEffect(() => {
    const id = window.setTimeout(onClose, durationMs);
    return () => window.clearTimeout(id);
  }, [onClose, durationMs]);

  return (
    <div
      role="status"
      data-testid={testId}
      className="fixed z-[80] inset-x-4 bottom-[calc(1.25rem+var(--safe-bottom))] mx-auto max-w-sm rounded-2xl border border-[#9fd3f2]/40 bg-[#181b30]/96 backdrop-blur-md px-4 py-3 shadow-[0_18px_40px_rgba(5,7,16,0.7)] flex items-center gap-3 text-sm font-semibold text-[#cfeaf8]"
    >
      <Snowflake className="w-4 h-4 shrink-0 text-[#9fd3f2]" aria-hidden="true" />
      <span className="flex-1">{message}</span>
      <button type="button" data-sound="back" aria-label="إغلاق" onClick={onClose} className="p-1 rounded-lg text-[#989ec2] hover:text-[#faeccb] cursor-pointer">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
