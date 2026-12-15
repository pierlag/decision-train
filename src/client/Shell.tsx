import { useCallback } from 'react';
import { mapApi, runner, ui } from './app';
import { useI18n } from './i18n';
import { Diorama } from './map/Diorama';
import { IncidentDock, SelectionCard, ToastView, ViewControls } from './ui/Overlays';
import { Tabs } from './ui/Tabs';
import { TopBar } from './ui/TopBar';
import { HumanDesk } from './ui/HumanDesk';
import { useUi } from './ui/hooks';

export function Shell() {
  const s = useUi();
  const { t } = useI18n();

  const onSelect = useCallback((idx: number) => {
    const cur = ui.get();
    ui.patch({ selected: idx, follow: idx < 0 ? false : cur.follow, tab: idx >= 0 && cur.tab === 'network' ? 'trains' : cur.tab });
  }, []);
  const onManual = useCallback(() => ui.patch({ follow: false }), []);

  return (
    <div className="app">
      <TopBar />
      {s.desk && <HumanDesk/>}
      <main className="stage">
        <section className="map-wrap" aria-label={t('app.mapRegion')}>
          <Diorama runner={runner} selected={s.selected} follow={s.follow} tags={s.tags} onSelect={onSelect} onManual={onManual} apiRef={mapApi} />
          <SelectionCard />
          <ViewControls />
          <ToastView />
          <IncidentDock />
        </section>
        <aside className="side" aria-label={t('app.sideRegion')}>
          <Tabs />
        </aside>
      </main>
    </div>
  );
}
