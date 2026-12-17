// Follow-up queue above the input, as in Codex (QueuedMessageList): messages sent while a turn runs wait here and go
// one per turn when it ends. Each row: drag handle (reorder), the text on one line (click to see all of it), Steer (into
// the running turn now, without stopping it), delete, and a menu with Edit (the text goes back into the input) and
// Turn off queueing. After a stop the queue pauses until Resume. Server-side queue: chats.py queue_add / after_turn.
import { useState, type DragEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Icon } from '../components/Icon';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Menu } from '../components/Menu';
import { showToast } from '../components/Toast';
import { t } from '../i18n';
import { chats, chatOf, reorderQueue, resumeQueue, steerQueued, unqueue } from '../state/chats';
import { settings } from '../state/settings';
import { patchSettings } from '../api/endpoints';
import { refreshSettings } from '../state/resources';
import { input, setInputText, focusInput, placeCaret } from './composer/input';

const s = stylex.create({
  wrap: { flexBasis: '100%', display: 'flex', flexDirection: 'column', gap: 1, maxHeight: '30dvh', overflowX: 'hidden', overflowY: 'auto', paddingInline: 2, paddingBottom: 4, minWidth: 0 },
  paused: { display: 'flex', alignItems: 'center', gap: 8, paddingInline: 8, paddingBlock: 6, fontSize: 13, color: 'var(--color-text-secondary)' },
  pausedText: { flex: 1, minWidth: 0 },
  row: { display: 'flex', alignItems: 'flex-start', gap: 6, paddingInline: 4, paddingBlock: 4, borderRadius: 6, minWidth: 0,
         ':hover': { backgroundColor: 'var(--color-background-muted)' } },
  over: { boxShadow: 'inset 0 2px 0 var(--color-text-secondary)' },
  grip: { flex: 'none', width: 16, height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'grab', color: 'var(--color-text-secondary)', opacity: 0.6 },
  text: { flex: 1, minWidth: 0, alignSelf: 'center', textAlign: 'start', borderWidth: 0, padding: 0, backgroundColor: 'transparent', color: 'var(--color-text-secondary)',
          fontSize: 14, lineHeight: '20px', cursor: 'pointer', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  textOpen: { whiteSpace: 'pre-wrap', wordBreak: 'break-word', overflow: 'visible', cursor: 'text', userSelect: 'text' },
  act: { flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 4, height: 24, paddingInline: 8, borderRadius: 6, borderWidth: 1, borderStyle: 'solid',
         borderColor: 'var(--color-border)', backgroundColor: 'transparent', color: 'var(--color-text-primary)', fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap',
         ':hover': { backgroundColor: 'var(--color-background-surface)' } },
  icon: { flex: 'none', width: 24, height: 24, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderWidth: 0, borderRadius: 6, padding: 0,
          backgroundColor: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer', ':hover': { backgroundColor: 'var(--color-background-surface)', color: 'var(--color-text-primary)' } },
});

async function setQueueing(on: boolean) {
  try { await patchSettings({ followUp: on ? 'queue' : 'steer' }); void refreshSettings(); }
  catch { showToast(t('후속 메시지 처리 방식을 저장하지 못했습니다')); }
}

// Edit: out of the queue and into the input (Codex beginEdit). What is typed already stays after it.
async function edit(qid: string) {
  const text = await unqueue(qid);
  if (text == null) { showToast(t('이미 보낸 메시지')); return; }
  const cur = input.get().text;
  const next = cur.trim() ? `${text}\n${cur}` : text;
  setInputText(next);
  placeCaret(text.length);
  focusInput();
}

const NONE: never[] = [];

export function QueuedList() {
  const id = chats.useStore(c => c.current);
  const queue = chats.useStore(c => chatOf(c, id).queue ?? NONE);
  const paused = chats.useStore(c => !!chatOf(c, id).queuePaused);
  const queueing = settings.useStore(x => x.data?.followUp !== 'steer');
  const [open, setOpen] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  if (!queue.length) return null;

  const drop = (e: DragEvent, target: string) => {
    e.preventDefault();
    setOver(null);
    if (!drag || drag === target) return;
    const ids = queue.map(q => q.id).filter(x => x !== drag);
    ids.splice(ids.indexOf(target), 0, drag);
    setDrag(null);
    void reorderQueue(ids);
  };

  return (
    <div {...stylex.props(s.wrap)} aria-label={t('대기열')}>
      {paused && (
        <div {...stylex.props(s.paused)}>
          <Icon name="pause" size={16} />
          <span {...stylex.props(s.pausedText)}>{t('중단해서 대기열이 일시 중지되었습니다')}</span>
          <Button label={t('재개')} variant="secondary" size="sm" onClick={() => void resumeQueue()} xstyle={s.act} />
        </div>
      )}
      {queue.map((q, i) => (
        <div
          key={q.id}
          {...stylex.props(s.row, over === q.id && s.over)}
          onDragOver={e => { if (drag) { e.preventDefault(); setOver(q.id); } }}
          onDragLeave={() => setOver(o => (o === q.id ? null : o))}
          onDrop={e => drop(e, q.id)}
        >
          {queue.length > 1 && (
            <span
              draggable
              onDragStart={e => { setDrag(q.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', q.id); }}
              onDragEnd={() => { setDrag(null); setOver(null); }}
              {...stylex.props(s.grip)}
              aria-hidden
            >
              <Icon name="grip" size={14} />
            </span>
          )}
          <Button
            label={`${t('대기열의 메시지 미리보기')} ${i + 1}: ${q.text}`}
            variant="ghost"
            size="sm"
            aria-expanded={open === q.id}
            onClick={() => setOpen(o => (o === q.id ? null : q.id))}
            xstyle={[s.text, open === q.id && s.textOpen]}
            className="rise-row"
          >
            {q.text}
          </Button>
          <Button
            label={t('현재 작업 조정')}
            variant="secondary"
            size="sm"
            tooltip={t('모델 중단 없이 제출')}
            icon={<Icon name="steer" size={14} />}
            onClick={() => void steerQueued(q.id)}
            xstyle={s.act}
          />
          <IconButton
            label={t('대기열에 있는 메시지 삭제')}
            tooltip={t('대기열에 있는 메시지 삭제')}
            variant="ghost"
            size="sm"
            icon={<Icon name="icon_trash" size={14} />}
            onClick={() => void unqueue(q.id)}
            xstyle={s.icon}
          />
          <Menu
            alignment="end"
            placement="above"
            items={[
              { label: '메시지 편집', icon: 'icon_edit', onSelect: () => void edit(q.id) },
              { label: queueing ? '큐잉 끄기' : '대기열 켜기', icon: 'pause', onSelect: () => void setQueueing(!queueing) },
            ]}
            renderTrigger={p => (
              <IconButton {...p} label={t('대기열에 있는 메시지 액션')} variant="ghost" size="sm" icon={<Icon name="icon_more" size={14} />} xstyle={s.icon} />
            )}
          />
        </div>
      ))}
    </div>
  );
}
