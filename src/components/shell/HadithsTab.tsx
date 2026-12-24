/**
 * الأحاديث tab (mobile UI §3): all 42 hadiths by volume, with a search field. A row opens
 * the hadith sheet.
 */
import React, { useId, useMemo, useState } from 'react';
import { Crown, Lock, Search, X } from 'lucide-react';
import { groupPathByVolume, toArabicDigits, type PathNode } from '../../logic/manuscriptMap';
import { HADITH_ROW_LABEL, hadithRowStatus, matchesHadithSearch } from '../../logic/hadithList';

interface HadithsTabProps {
  nodes: PathNode[];
  onOpenHadith: (hadithId: string) => void;
}

const NUMBER_STYLE: Record<string, string> = {
  mastered: 'bg-[var(--ui-gold)] text-[var(--ui-ink)]',
  learned: 'bg-[var(--ui-gold)] text-[var(--ui-ink)]',
  current: 'bg-[var(--ui-gold-now)] text-[var(--ui-ink)]',
  learning: 'bg-[var(--ui-gold-now)] text-[var(--ui-ink)]',
  locked: 'bg-[var(--ui-raise)] text-[var(--ui-mute)]',
  coming_soon: 'bg-transparent border-2 border-dashed border-[var(--ui-edge)] text-[var(--ui-mute)]',
};

export const HadithsTab: React.FC<HadithsTabProps> = ({ nodes, onOpenHadith }) => {
  const [query, setQuery] = useState('');
  const searchId = useId();
  const volumes = useMemo(
    () =>
      groupPathByVolume(nodes)
        .map((v) => ({ ...v, nodes: v.nodes.filter((n) => matchesHadithSearch(n.hadith, query)) }))
        .filter((v) => v.nodes.length > 0),
    [nodes, query]
  );

  return (
    <div className="ui-column pb-6" data-testid="hadiths-tab">
      <header className="ui-safe-top px-[18px] pt-[18px] pb-2.5">
        <h1 className="ui-title">الأحاديث</h1>
      </header>
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          ابحث عن حديث
        </label>
        <input
          id={searchId}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          className="ui-search"
          placeholder="ابحث عن حديث"
          data-testid="hadith-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query ? (
          <button
            type="button"
            aria-label="مسح البحث"
            data-testid="hadith-search-clear"
            className="ui-icon-btn absolute left-[calc(var(--ui-gutter)+2px)] top-[2px]"
            onClick={() => setQuery('')}
          >
            <X aria-hidden="true" />
          </button>
        ) : (
          <Search
            aria-hidden="true"
            className="absolute left-[calc(var(--ui-gutter)+14px)] top-[13px] w-[22px] h-[22px] text-[var(--ui-mute)] pointer-events-none"
          />
        )}
      </div>

      {volumes.length === 0 ? (
        <p className="ui-label text-center" role="status" data-testid="hadith-search-empty">
          لا يوجد حديث بهذا الاسم
        </p>
      ) : (
        volumes.map((volume) => (
          <section key={volume.volume} aria-label={volume.title} data-testid={`hadiths-volume-${volume.volume}`}>
            <h2 className="ui-label pt-2">{volume.title}</h2>
            <div className="ui-group">
              {volume.nodes.map((node) => {
                const status = hadithRowStatus(node);
                const dim = status === 'locked' || status === 'coming_soon';
                return (
                  <button
                    key={node.hadith.id}
                    type="button"
                    className={`ui-row ${dim ? 'text-[var(--ui-mute)]!' : ''}`}
                    data-testid={`hadith-row-${node.hadith.order}`}
                    data-status={status}
                    onClick={() => onOpenHadith(node.hadith.id)}
                  >
                    <b
                      className={`w-[34px] h-[34px] flex-none rounded-[11px] grid place-items-center text-[15px] font-bold ${NUMBER_STYLE[status]}`}
                    >
                      {toArabicDigits(node.hadith.order)}
                    </b>
                    <span className="ui-row-label">{node.hadith.title}</span>
                    <span className="ui-row-value inline-flex items-center gap-1">
                      {status === 'mastered' && <Crown aria-hidden="true" className="w-4 h-4 text-[var(--ui-gold)]" />}
                      {status === 'locked' ? (
                        <>
                          <Lock aria-hidden="true" className="w-4 h-4" />
                          <span className="sr-only">مقفل</span>
                        </>
                      ) : (
                        HADITH_ROW_LABEL[status]
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
};
