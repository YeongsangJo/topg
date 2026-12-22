// Right-hand panel slot (PARITY S3). WP G registers each panel once and it is drawn after the main column, in
// `order` (lowest first). A panel that is not registered takes no space.
//   const off = registerRightPanel({ id: 'files', order: 1, render: () => <FilesPanel /> });   // off() unregisters
import type { ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { createStore } from '../state/store';
import { usePanels } from './usePanels';

export interface RightPanelSpec {
  id: string;
  order?: number;
  render: () => ReactNode;
}

const panels = createStore<{ list: RightPanelSpec[] }>({ list: [] });

export function registerRightPanel(spec: RightPanelSpec): () => void {
  panels.set(s => ({ list: [...s.list.filter(p => p.id !== spec.id), spec] }));
  return () => { panels.set(s => ({ list: s.list.filter(p => p.id !== spec.id) })); };
}

const styles = stylex.create({
  slot: { display: 'flex', flex: '0 1 auto', minWidth: 0, height: '100%', minHeight: 0 },   // gives way to the chat's own minimum (AppShell body)
  one: { display: 'contents' },
});

export function RightPanels() {
  usePanels(registerRightPanel);
  const list = panels.useStore(s => s.list);
  if (list.length === 0) return null;
  const sorted = [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return (
    <div data-slot="right-panels" {...stylex.props(styles.slot)}>
      {sorted.map(p => <div key={p.id} data-panel={p.id} {...stylex.props(styles.one)}>{p.render()}</div>)}
    </div>
  );
}
