// Plugins page (classic drawPlugins L1340-1348, CSS 335-361, 481, 521-523). Title, search, one card per row.
// Opening the page reloads the list (the moment of use). Routed from shell/AppShell for #/plugins.
import { useEffect, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Button } from '@astryxdesign/core/Button';
import { pillFont, pillXs } from './plugins/pill';
import { searchPill } from './pageStyles';
import { usePlugins, refreshPlugins } from '../state/resources';
import { t, pick } from '../i18n';
import { pageStyles as P } from './pageStyles';
import { PluginCard } from './plugins/PluginCard';
import { NocaCard } from './plugins/NocaCard';
import type { PluginInfo } from './plugins/types';

// Antigravity "Customizations": title left with an All / Connected switch on the right, a full-width pill search,
// then a two-column list of frameless rows (one column when narrow).
const styles = stylex.create({
  seg: { display: 'flex', gap: 2, flex: 'none' },
  // Unselected half of the All / Connected switch: a quiet text pill (the selected half is pillXs.secondary).
  segOff: {
    height: 30, paddingInline: 14, paddingBlock: 0, borderRadius: 999, borderWidth: 0, fontWeight: 500, fontSize: 13,
    letterSpacing: 'normal', textTransform: 'none', backgroundColor: 'transparent', color: 'var(--color-text-secondary)',
  },
  search: { width: '100%', minWidth: 0, marginBottom: 18 },
  list: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))', columnGap: 16, rowGap: 4, alignItems: 'start', minWidth: 0 },
});

export function PluginsPage() {
  const plugins = usePlugins();
  const [query, setQuery] = useState('');
  const [mine, setMine] = useState(false);
  useEffect(() => { void refreshPlugins(); }, []);
  const list = plugins.data as PluginInfo[];
  const f = query.trim().toLowerCase();
  const shown = list.filter(p => (!mine || p.connected) && (!f || `${p.name} ${p.id}`.toLowerCase().includes(f)));
  return (
    <div {...stylex.props(P.page)} data-page="plugins">
      <div {...stylex.props(P.inner)}>
        <div {...stylex.props(P.head)}>
          <div role="heading" aria-level={2} {...stylex.props(P.title)}>{t('플러그인')}</div>
          <div role="group" aria-label={t('플러그인')} {...stylex.props(styles.seg)}>
            <Button variant={!mine ? "secondary" : "ghost"} size="sm" label={pick("전체", "All")} aria-pressed={!mine} xstyle={!mine ? pillXs.secondary : styles.segOff} style={pillFont} onClick={() => setMine(false)} />
            <Button variant={mine ? "secondary" : "ghost"} size="sm" label={pick("연결됨", "Connected")} aria-pressed={mine} xstyle={mine ? pillXs.secondary : styles.segOff} style={pillFont} onClick={() => setMine(true)} />
          </div>
        </div>
        <div {...stylex.props(styles.search)}>
          <TextInput
            label={t('검색')}
            isLabelHidden
            type="search"
            placeholder={t('검색')}
            value={query}
            onChange={setQuery}
            controlStyle={searchPill}
          />
        </div>
        <div {...stylex.props(styles.list)}>
          {shown.map(p => (p.noca ? <NocaCard key={p.id} desc={p.desc} /> : <PluginCard key={p.id} plugin={p} flat />))}
        </div>
        {plugins.loaded && shown.length === 0 && <div {...stylex.props(P.empty)}>{t('아무것도 없음')}</div>}
      </div>
    </div>
  );
}
