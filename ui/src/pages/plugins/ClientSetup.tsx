// "연결 준비": Google and Slack need the user's own login app when the program carries none (the public TOP G, like
// OpenClaw and Hermes). The brain sends the pages to open (plugins.py setup_info); the user opens them in order, then
// gives the app back here (Google: the downloaded JSON file; Slack: the Client ID) and the normal sign-in starts.
// "비서에게 묻기" opens a new chat with the connect-google / connect-slack skill, which walks through the same steps.
import * as stylex from '@stylexjs/stylex';
import { useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Modal } from '../../components/Modal';
import { showToast } from '../../components/Toast';
import { t } from '../../i18n';
import { navigate } from '../../state/route';
import { newChatId, sendText } from '../../state/chats';
import { connectPlugin, pluginFlow } from './flow';

const s = stylex.create({
  body: { display: 'flex', flexDirection: 'column', gap: 10, paddingInline: 22, paddingBlockStart: 14, paddingBlockEnd: 20 },
  row: { display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 },
  num: { flex: 'none', width: 20, color: 'var(--color-text-secondary)', fontSize: 13 },
  label: { flex: 1, minWidth: 0, fontSize: 14, color: 'var(--color-text-primary)', overflowWrap: 'anywhere' },
  code: { fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 13, color: 'var(--color-text-secondary)' },
  foot: { display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 6, flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: 0 },
});

const close = () => pluginFlow.set({ setup: null });

// Google's downloaded client file: {"installed": {...}} for a desktop app ({"web": {...}} also works).
function readGoogleClient(text: string): { client_id: string; client_secret: string } | null {
  try {
    const j = JSON.parse(text);
    const g = j.installed ?? j.web;
    return g?.client_id ? { client_id: String(g.client_id), client_secret: String(g.client_secret ?? '') } : null;
  } catch {
    return null;
  }
}

export function ClientSetupHost() {
  const setup = pluginFlow.useStore(x => x.setup);
  const file = useRef<HTMLInputElement>(null);
  const [clientId, setClientId] = useState('');
  if (!setup) return null;
  const { id, name, info } = setup;
  const google = info.service === 'google';
  const finish = (body: Record<string, string>) => {
    close();
    setClientId('');
    void connectPlugin(id, name, body);
  };
  const ask = () => {
    close();
    navigate(`c/${newChatId()}`);
    void sendText(google ? '/connect-google' : '/connect-slack');
  };
  const steps = info.steps ?? [];
  return (
    <Modal isOpen onClose={close} title={google ? 'Google 연결 준비' : 'Slack 연결 준비'} width={520}>
      <div {...stylex.props(s.body)}>
        {steps.map((st, i) => (
          <div key={st.url} {...stylex.props(s.row)}>
            <span {...stylex.props(s.num)}>{i + 1}</span>
            <span {...stylex.props(s.label)}>{t(st.label)}</span>
            <Button label={t('열기')} variant="secondary" size="sm" onClick={() => window.open(st.url, '_blank')} />
          </div>
        ))}
        {google ? (
          <div {...stylex.props(s.row)}>
            <span {...stylex.props(s.num)}>{steps.length + 1}</span>
            <span {...stylex.props(s.label)}>{t('JSON 파일 넣기')}</span>
            <input
              ref={file}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async e => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                const c = readGoogleClient(await f.text());
                if (c) finish(c);
                else showToast(t('Google 클라이언트 파일이 아니에요'));
              }}
            />
            <Button label={t('파일 고르기')} variant="primary" size="sm" onClick={() => file.current?.click()} />
          </div>
        ) : (
          <div {...stylex.props(s.row)}>
            <span {...stylex.props(s.num)}>{steps.length + 1}</span>
            <div {...stylex.props(s.grow)}>
              <TextInput label="Client ID" isLabelHidden placeholder="Client ID" value={clientId} onChange={setClientId}
                onEnter={() => { if (clientId.trim()) finish({ client_id: clientId.trim() }); }} />
            </div>
            <Button label={t('연결')} variant="primary" size="sm" isDisabled={!clientId.trim()}
              onClick={() => finish({ client_id: clientId.trim() })} />
          </div>
        )}
        {info.redirect && (
          <div {...stylex.props(s.row)}>
            <span {...stylex.props(s.num)} />
            <span {...stylex.props(s.code)}>{info.redirect}</span>
          </div>
        )}
        <div {...stylex.props(s.foot)}>
          <Button label={t('비서에게 묻기')} variant="ghost" size="sm" onClick={ask} />
          <Button label={t('닫기')} variant="secondary" size="sm" onClick={close} />
        </div>
      </div>
    </Modal>
  );
}
