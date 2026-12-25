// In-chat connect card, as in Grok Bot (chunk-connector-card): when a request needs a plugin that is not connected, the
// agent calls connect_plugin and this card appears in the chat: "<assistant> can use <plugin>", the reason, Connect, and
// "Browse more". The agent waits on the card (wait: true): once the sign-in finishes it picks up where it left off
// (agent.wait_plugin), Not now lets it go on without the plugin. Older cards (no wait) keep the classic two buttons.
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { usePlugins } from '../../state/resources';
import { navigate } from '../../state/route';
import { t } from '../../i18n';
import { PluginLogo, PasteRow } from './PluginCard';
import { NocaConnect } from './NocaCard';
import { pillFont, pillXs } from './pill';
import { pluginFlow, connectPlugin } from './flow';
import { pluginCardSkip } from '../../api/endpoints';
import { chats } from '../../state/chats';
import { settings } from '../../state/settings';
import { BRAND } from '../../config';
import { fill } from '../onboarding/copy';
import type { PluginInfo } from './types';

const s = stylex.create({
  card: {
    borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)',
    borderRadius: 14,
    padding: '10px 12px',
    maxWidth: '100%',
    backgroundColor: 'var(--color-background-card)',
    boxSizing: 'border-box',
  },
  head: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, fontSize: 14 },
  name: { fontWeight: 600, color: 'var(--color-text-primary)', minWidth: 0, overflowWrap: 'anywhere' },
  sub: { color: 'var(--color-text-secondary)', fontSize: 13, whiteSpace: 'nowrap' },
  reason: { marginTop: 6, fontSize: 13, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere' },
  row: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  done: { marginTop: 10, fontSize: 13, color: 'var(--color-text-accent)' },
  note: { marginTop: 8, fontSize: 12, color: 'var(--color-text-secondary)' },
  more: { marginLeft: 'auto', borderWidth: 0, padding: 0, backgroundColor: 'transparent', color: 'var(--color-text-secondary)', fontSize: 13, cursor: 'pointer',
          ':hover': { color: 'var(--color-text-primary)' } },
});

export interface ConnectCardProps {
  plugin: string;    // plugin id, e.g. 'notion'
  reason?: string;   // why the agent asks (event field)
  card?: string;     // card id: the agent waits on this card (agent.wait_plugin)
  wait?: boolean;
  state?: 'connected' | 'skip' | 'timeout';   // how the wait ended
}

export function ConnectCard({ plugin, reason, card, wait, state }: ConnectCardProps) {
  const plugins = usePlugins();
  const info = (plugins.data as PluginInfo[]).find(x => x.id === plugin);
  const name = info?.name ?? plugin;
  const connected = !!info?.connected;
  const done = pluginFlow.useStore(f => !!f.done[plugin]);
  const ask = pluginFlow.useStore(f => f.ask === plugin);
  const signingIn = pluginFlow.useStore(f => f.waiting === plugin);
  const assistant = settings.useStore(x => x.data?.assistant) || BRAND;
  const live = !!(wait && card && !state);   // the agent is waiting on this card right now
  const skip = () => { if (card) void pluginCardSkip(chats.get().current, card).catch(() => undefined); };

  let body;
  if (state === 'connected' || ((live || !wait) && (connected || done))) {
    body = <div {...stylex.props(s.done)}>✓ {t('연결됨')}</div>;
  } else if (state === 'skip') {
    body = <div {...stylex.props(s.note)}>{t('나중에')}</div>;
  } else if (info?.noca) {   // installed here, not signed in to
    body = <NocaConnect live={live} onSkip={skip} />;
  } else if (ask) {
    body = <PasteRow id={plugin} />;
  } else {
    body = (
      <>
        <div {...stylex.props(s.row)}>
          <Button label={signingIn ? t('다시 열기') : t('연결')} variant="primary" size="sm" xstyle={pillXs.primary} style={pillFont}
            onClick={() => void connectPlugin(plugin, name)} />
          {live && <Button label={t('나중에')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} onClick={skip} />}
          <Button variant="ghost" size="sm" label={`${t('더 찾아보기')} →`} xstyle={s.more} style={pillFont} onClick={() => navigate('plugins')} />
        </div>
        {signingIn && <div {...stylex.props(s.note)}>{fill('{name} 인증 대기 중…', { name })}</div>}
        {live && !signingIn && <div {...stylex.props(s.note)}>{t('로그인을 마치면 멈췄던 곳부터 이어서 진행합니다.')}</div>}
      </>
    );
  }

  return (
    <div {...stylex.props(s.card)} data-pl={plugin}>
      <div {...stylex.props(s.head)}>
        <PluginLogo id={plugin} />
        <span {...stylex.props(s.name)}>{fill('{assistant}이(가) {name}을(를) 사용할 수 있게 합니다', { assistant, name })}</span>
      </div>
      {reason && <div {...stylex.props(s.reason)}>{reason}</div>}
      {body}
    </div>
  );
}
