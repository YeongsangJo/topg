// Approval card: a tool call waiting for allow, always allow or deny. Port of classic askText, askCard, decide and
// decided (index.html L2175-2213). Native or web notification when the window is not focused (A43).
import * as stylex from '@stylexjs/stylex';
import { useEffect, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import * as ep from '../api/endpoints';
import { t, pick, pickf } from '../i18n';
import { isNativeApp, isWinApp, BRAND } from '../config';
import { nativeNotify } from '../bridge/native';
import { chats } from '../state/chats';
import { settings } from '../state/settings';
import { fileChange } from './diff';
import { DiffView, StatPair } from './ToolRow';

const s = stylex.create({
  card: {
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--color-border)',
    borderRadius: 6,   // classic `.ask` (the Porsche block sets 6 px)
    paddingTop: 14,
    paddingBottom: 14,
    paddingLeft: 16,
    paddingRight: 16,
    boxShadow: '0 2px 12px var(--rise-shadow-ink), 0 0 0 1px var(--rise-ring-ink)',   // classic `.ask` --shadow
    backgroundColor: 'var(--color-background-card)',
    boxSizing: 'border-box',
    minWidth: 0,
  },
  head: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif', fontWeight: 600, fontSize: 15 },
  small: { fontWeight: 400, color: 'var(--color-text-secondary)' },
  sub: {
    color: 'var(--color-text-secondary)',
    fontSize: 13,
    marginTop: 2,
    marginBottom: 8,
    overflowWrap: 'anywhere',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  pre: {
    marginTop: 8,
    marginBottom: 12,
    maxHeight: 240,
    overflow: 'auto',
    backgroundColor: 'var(--rise-code)',
    paddingTop: 10,
    paddingBottom: 10,
    paddingLeft: 12,
    paddingRight: 12,
    borderRadius: 10,
    fontFamily: 'var(--font-family-code)',
    fontSize: 13,
    lineHeight: 1.5,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  },
  actions: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  done: { color: 'var(--color-text-secondary)', fontSize: 14 },
  error: { color: 'var(--color-error)', fontSize: 14, marginTop: 8, overflowWrap: 'anywhere' },
});

interface AskText { title: string; sub: string; body: string }

// Title, subline and body per tool (classic askText L2165-2174).
export function askText(tool: string, a: Record<string, any>): AskText {
  if (tool === 'Write') {
    return { title: pick('파일 만들기', 'Create file'), sub: a.file_path ?? '', body: String(a.content ?? '').split('\n').slice(0, 40).join('\n') };
  }
  if (tool === 'Edit') {
    return { title: pick('파일 고치기', 'Edit file'), sub: a.file_path ?? '', body: `- ${a.old_string || ''}\n+ ${a.new_string || ''}` };
  }
  if (tool === 'Bash') {
    return { title: pick('명령 실행', 'Run command'), sub: a.description || '', body: a.command || '' };
  }
  if (tool === 'mcp__mac__peekaboo') {
    const args = Array.isArray(a.args) ? a.args.join(' ') : '';
    return {
      title: isWinApp ? pick('PC 화면 조작', 'PC control') : pick('Mac 화면 조작', 'Mac control'),
      sub: '',
      body: (isWinApp ? '' : 'peekaboo ') + args,
    };
  }
  if (tool === 'mcp__mac__browser') {
    const id = a.id != null ? ` #${a.id}` : '';
    const text = a.text ? ` “${a.text}”` : '';
    const key = a.key ? ` ${a.key}` : '';
    return { title: pick('브라우저 조작', 'Browser action'), sub: a.url || '', body: `${a.action}${id}${text}${key}` };
  }
  if (tool === 'mcp__mac__computer') {
    return { title: pick('컴퓨터 조작', 'Computer control'), sub: '', body: JSON.stringify(a, null, 2) };
  }
  return { title: tool, sub: '', body: JSON.stringify(a, null, 2) };
}

// Notified approvals in this page load, so a card that re-mounts (room switch, re-render) does not ring twice.
const notified = new Set<string>();

// Classic notifyApprove (L2195-2201): native notification in the app, otherwise the web one when permission is granted.
export function notifyApproval(id: string, tool: string, input: unknown, room = chats.get().current): void {
  if (notified.has(id)) return;
  notified.add(id);
  if (settings.get().data?.notifyApprovals === false) return;   // Settings > Notifications: approval requests off
  const { title, sub, body } = askText(tool, (input ?? {}) as Record<string, any>);
  const roomTitle = chats.get().list.find(x => x.id === room)?.title;
  const agent = settings.get().data?.assistant || BRAND;
  const head = pickf('{agent} 승인 요청', '{agent} approval', { agent }) + (roomTitle ? ` · ${roomTitle}` : '');
  const text = `${title} ${sub || body}`.slice(0, 120);
  if (isNativeApp) {
    nativeNotify(head, text);
    return;
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    const n = new Notification(head, { body: text });
    n.onclick = () => { window.focus(); n.close(); };
  }
}

export interface ApprovalCardProps {
  id: string;
  tool: string;
  input?: unknown;
  always?: boolean;
  who?: string;
  decided?: 'allow' | 'always' | 'deny' | 'timeout';
}

export function ApprovalCard({ id, tool, input, always, who, decided }: ApprovalCardProps) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const a = (input ?? {}) as Record<string, any>;
  const { title, sub, body } = askText(tool, a);
  const change = fileChange(tool, a);

  // Ring once when a live approval shows up while the window is in the background.
  useEffect(() => {
    if (!decided && typeof document !== 'undefined' && !document.hasFocus()) notifyApproval(id, tool, input);
  }, [id]);

  const answer = (v: 'allow' | 'always' | 'deny') => {
    setSending(true);
    setError(undefined);
    ep.approve(id, v).catch((err: Error) => {
      setSending(false);
      setError(pick('승인 전송 오류: ', "Couldn't send approval: ") + err.message);
    });
  };

  const doneText = decided && {
    allow: t('허용됨'),
    always: t('계속 허용됨 · 이 대화에서는 묻지 않음'),
    deny: t('거부됨'),
    timeout: t('10분 동안 응답이 없어 취소됨'),
  }[decided];

  return (
    <div {...stylex.props(s.card)}>
      <div {...stylex.props(s.head)}>
        {who && <span>{who} ·</span>}
        <span>{title}</span>
        <small {...stylex.props(s.small)}>{t('· 승인 필요')}</small>
      </div>
      {(sub || change) && (
        <div {...stylex.props(s.sub)}>
          {sub && <span>{sub}</span>}
          {change && <StatPair add={change.add} del={change.del} />}
        </div>
      )}
      {change ? <DiffView rows={change.rows} /> : (
        <CodeBlock
          code={body}
          language="plaintext"
          container="section"
          hasCopyButton={false}
          hasLanguageLabel={false}
          isWrapped
          width="100%"
          maxHeight={240}
          xstyle={s.pre}
        />
      )}
      {doneText ? (
        <div {...stylex.props(s.done)}>{doneText}</div>
      ) : (
        <div {...stylex.props(s.actions)}>
          <Button label={t('허용')} variant="primary" size="sm" isDisabled={sending} onClick={() => answer('allow')} />
          {always && <Button label={t('계속 허용')} variant="secondary" size="sm" isDisabled={sending} onClick={() => answer('always')} />}
          <Button label={t('거부')} variant="secondary" size="sm" isDisabled={sending} onClick={() => answer('deny')} />
        </div>
      )}
      {error && <div {...stylex.props(s.error)}>{error}</div>}
    </div>
  );
}
