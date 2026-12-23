// Settings › Data controls: import from other AIs, the imported chats, the standing instructions and the MCP servers.
import { useEffect, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { TextArea } from '@astryxdesign/core/TextArea';
import { getImport, removeImportedMcp, runImport, saveInstructions, type ImportState } from '../../api/endpoints';
import { Modal } from '../../components/Modal';
import { confirmAction } from '../../components/Confirm';
import { showToast } from '../../components/Toast';
import { refreshList } from '../../state/chats';
import { pick, pickf, t } from '../../i18n';
import { Card, Row, RowButton, errText } from '../settings/shared';
import { drop, useKept } from '../../lib/kept';
import { closeImport, ImportPanel } from './ImportPanel';

// The line under "Import from other AIs": which programs, or what is going on there.
function news(st: ImportState): string {
  const n = st.total ? ` · ${st.done ?? 0} / ${st.total}` : '';
  if (st.phase === 'scan') return pick('이 컴퓨터에서 찾는 중', 'Looking on this computer') + n;
  if (st.phase === 'import') return pick('가져오는 중', 'Importing') + n;
  if (st.phase === 'done' && st.result) return `${pick('가져왔어요', 'Imported')} · ${pickf('대화 {n}개 · 설정 {m}개', '{n} chats · {m} settings', { n: st.result.added + st.result.updated, m: st.result.settings })}`;
  if (st.phase === 'error') return `${t('오류')}${st.error ? `: ${st.error}` : ''}`;
  return 'Claude Code · Codex · Gemini CLI · Antigravity';
}

export function ImportCard() {
  const [st, setSt] = useState<ImportState | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useKept<string | null>('draft:instructions', null);   // the instructions being edited, null = closed
  const closeText = () => drop('draft:instructions');
  const load = () => void getImport().then(setSt).catch(() => undefined);
  useEffect(load, []);
  const busy = st?.phase === 'scan' || st?.phase === 'import';
  useEffect(() => {   // the line below says how far it is, also when its window is closed
    if (!busy || open) return;
    const i = setInterval(load, 1000);
    return () => clearInterval(i);
  }, [busy, open]);
  const close = () => { setOpen(false); void closeImport().then(setSt).catch(() => undefined); };
  const run = (p: Promise<ImportState>, said: string) => p.then(x => { setSt(x); showToast(said); return true; }, e => { showToast(t('저장 실패: ') + errText(e)); return false; });
  if (!st) return null;

  const undo = async () => {
    const ok = await confirmAction({
      title: pick('가져온 대화를 뺄까요?', 'Remove the imported chats?'),
      text: pickf('대화 {n}개를 아카이브로 옮겨요. 이어서 쓴 대화는 남아요.', '{n} chats go to Archive. Chats you continued here stay.', { n: st.imported }),
      ok: pick('빼기', 'Remove'), danger: true,
    });
    if (ok && await run(runImport('undo'), t('아카이브로 보냄'))) void refreshList();
  };
  return (
    <>
      <Card>
        {st.available && (
          <Row label={pick('다른 AI에서 가져오기', 'Import from other AIs')} small={news(st)}>
            <RowButton variant="secondary" label={busy || st.phase === 'done' || st.phase === 'error' ? pick('보기', 'View') : pick('가져오기', 'Import')} onClick={() => setOpen(true)} />
          </Row>
        )}
        {st.imported > 0 && (
          <Row label={pick('가져온 대화', 'Imported chats')} small={String(st.imported)}>
            <RowButton variant="danger" label={pick('빼기', 'Remove')} onClick={() => void undo()} />
          </Row>
        )}
        <Row label={pick('내 지침', 'My instructions')} small={st.own ? st.own.split('\n').find(x => x.trim())?.slice(0, 80) : pick('모든 대화에 적용돼요', 'Used in every chat')}>
          <RowButton variant="secondary" label={pick('편집', 'Edit')} onClick={() => setText(st.own)} />
        </Row>
        {st.mcpOn.map(n => (
          <Row key={n} label={`MCP · ${n}`}>
            <RowButton variant="danger" label={pick('빼기', 'Remove')} onClick={() => void run(removeImportedMcp(n), t('저장 완료'))} />
          </Row>
        ))}
      </Card>
      <div style={{ height: 16 }} />
      <Modal isOpen={open} onClose={close} title={pick('다른 AI에서 가져오기', 'Import from other AIs')} width={600}>
        <div style={{ padding: '14px 22px 20px' }}>{open && <ImportPanel onClose={close} />}</div>
      </Modal>
      <Modal isOpen={text !== null} onClose={closeText} title={pick('내 지침', 'My instructions')} width={600}>
        <div style={{ padding: '14px 22px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <TextArea label={pick('내 지침', 'My instructions')} isLabelHidden rows={14} value={text ?? ''} onChange={v => setText(v)} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button size="sm" variant="secondary" label={t('취소')} onClick={closeText} />
            <Button size="sm" variant="primary" label={t('저장')} onClick={() => void run(saveInstructions(text ?? ''), t('저장 완료')).then(ok => { if (ok) closeText(); })} />
          </div>
        </div>
      </Modal>
    </>
  );
}
