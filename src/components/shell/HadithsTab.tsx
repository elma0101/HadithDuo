/**
 * الأحاديث tab (docs/design/tabs): all 42 hadiths, one board per volume, with a search field. A row opens
 * the hadith sheet.
 */
import React, { useId, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { groupPathByVolume, type PathNode } from '../../logic/manuscriptMap';
import { starImages } from '../../logic/pathView';
import { PixelIcon } from '../ui/PixelIcon';
import { HADITH_ROW_LABEL, hadithRowStatus, matchesHadithSearch } from '../../logic/hadithList';
import { formatNumber } from '../../logic/numbers';

interface HadithsTabProps {
  nodes: PathNode[];
  onOpenHadith: (hadithId: string) => void;
}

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
    <div className="ui-column tb-px ui-safe-top pb-6" data-testid="hadiths-tab">
      <header className="tb-head">
        <h1 className="tb-h1 tb-ink">الأحاديث</h1>
      </header>
      <div className="tb-find">
        <label htmlFor={searchId} className="sr-only">
          ابحث عن حديث
        </label>
        <input
          id={searchId}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          placeholder="ابحث عن حديث"
          data-testid="hadith-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query ? (
          <button type="button" aria-label="مسح البحث" data-testid="hadith-search-clear" onClick={() => setQuery('')}>
            <X aria-hidden="true" className="w-6 h-6" strokeWidth={2.6} />
          </button>
        ) : (
          <PixelIcon name="i-find" />
        )}
      </div>

      {volumes.length === 0 ? (
        <p className="tb-board mx-4 mt-4 px-4 py-6 text-center font-semibold" role="status" data-testid="hadith-search-empty">
          لا يوجد حديث بهذا الاسم
        </p>
      ) : (
        volumes.map((volume) => (
          <section key={volume.volume} aria-label={volume.title} data-testid={`hadiths-volume-${volume.volume}`}>
            <h2 className="tb-volume tb-ink">{volume.title}</h2>
            <div className="tb-board tb-rows">
              {volume.nodes.map((node) => {
                const status = hadithRowStatus(node);
                // The mastered star has a crown and no room for a number: the row says «متقن».
                const star = starImages(status === 'mastered' ? 'learned' : status);
                return (
                  <button
                    key={node.hadith.id}
                    type="button"
                    className="tb-row"
                    data-testid={`hadith-row-${node.hadith.order}`}
                    data-sound="open"
                    data-status={status}
                    data-off={status === 'locked' || status === 'coming_soon' || undefined}
                    onClick={() => onOpenHadith(node.hadith.id)}
                  >
                    <span className="tb-star">
                      <i aria-hidden="true" style={{ backgroundImage: `url(${star.face}), url(${star.base})` }} />
                      <b>{formatNumber(node.hadith.order)}</b>
                    </span>
                    <span className="tb-name">{node.hadith.title}</span>
                    {status === 'locked' ? (
                      <>
                        <PixelIcon name="i-lock" />
                        <span className="sr-only">مقفل</span>
                      </>
                    ) : (
                      <em>{HADITH_ROW_LABEL[status]}</em>
                    )}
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
