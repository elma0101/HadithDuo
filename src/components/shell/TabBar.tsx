import React from 'react';
import { TAB_VIEWS, type TabView } from '../../logic/viewRouting';

const TABS: Record<TabView, { label: string; art: string }> = {
  stages: { label: 'المسار', art: 'path' },
  hadiths: { label: 'الأحاديث', art: 'book' },
  circle: { label: 'الحلقة', art: 'circle' },
  progress: { label: 'تقدّمي', art: 'lamp' },
};

export const tabPanelId = (tab: TabView) => `tab-panel-${tab}`;

/** Four tabs, from the right: المسار, الأحاديث, الحلقة, تقدّمي. A cut-corner plate slides to the open one. */
export const TabBar: React.FC<{ active: TabView; onSelect: (tab: TabView) => void }> = ({ active, onSelect }) => (
  <nav
    className="ui-tabbar"
    role="tablist"
    aria-label="التنقل الرئيسي"
    data-testid="tab-bar"
    style={{ '--tab-index': TAB_VIEWS.indexOf(active) } as React.CSSProperties}
  >
    <div className="ui-tab-pill" aria-hidden="true">
      <i />
    </div>
    {TAB_VIEWS.map((tab) => {
      const { label, art } = TABS[tab];
      return (
        <button
          key={tab}
          type="button"
          role="tab"
          id={`tab-${tab}`}
          aria-selected={tab === active}
          aria-controls={tabPanelId(tab)}
          data-testid={`tab-${tab}`}
          data-sound={tab === active ? 'none' : 'tab'}
          className="ui-tab"
          onClick={() => onSelect(tab)}
        >
          {/* Both pictures stay loaded, so the open one never blinks. */}
          <span aria-hidden="true">
            <i style={{ backgroundImage: `url(/ui/tab-${art}.png)` }} />
            <i data-lit="" style={{ backgroundImage: `url(/ui/tab-${art}-on.png)` }} />
          </span>
          {label}
        </button>
      );
    })}
  </nav>
);
