import React from 'react';
import { BookOpen, ChartNoAxesColumn, Route } from 'lucide-react';
import { TAB_VIEWS, type TabView } from '../../logic/viewRouting';

const TABS: Record<TabView, { label: string; Icon: typeof Route }> = {
  stages: { label: 'المسار', Icon: Route },
  hadiths: { label: 'الأحاديث', Icon: BookOpen },
  progress: { label: 'تقدّمي', Icon: ChartNoAxesColumn },
};

export const tabPanelId = (tab: TabView) => `tab-panel-${tab}`;

/** Three tabs, from the right: المسار, الأحاديث, تقدّمي. A gold pill slides to the open one. */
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
      const { label, Icon } = TABS[tab];
      return (
        <button
          key={tab}
          type="button"
          role="tab"
          id={`tab-${tab}`}
          aria-selected={tab === active}
          aria-controls={tabPanelId(tab)}
          data-testid={`tab-${tab}`}
          className="ui-tab"
          onClick={() => onSelect(tab)}
        >
          <span>
            <Icon aria-hidden="true" strokeWidth={2.1} />
          </span>
          {label}
        </button>
      );
    })}
  </nav>
);
