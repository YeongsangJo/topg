// Settings > 기억: the facts RISE keeps about the user. Each "- " line in a wiki page is one fact. Edit inline, delete (asks
// first), add to a page. Writes go through /api/memory, which only touches the wiki folder (brain/topg/memory.py).
// Loads on open and after each change; no timer.
import { useEffect, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Spinner } from '@astryxdesign/core/Spinner';
import { t } from '../../i18n';
import { ApiError } from '../../api/client';
import { listMemory, addFact, editFact, deleteFact } from '../../api/endpoints';
import type { MemoryPage } from '../../api/types';
import { showToast } from '../../components/Toast';
import { confirmAction } from '../../components/Confirm';
import { Card, Row, RowButton, SettingsTitle, errText, styles as shared } from './shared';
import { openObsidian } from './obsidian';
import { drop, useKept } from '../../lib/kept';

const local = stylex.create({
  page: { marginTop: 22 },
  pageHead: { fontSize: 15, fontWeight: 600, marginBottom: 8, color: 'var(--color-text-primary)', overflowWrap: 'anywhere' },
  fact: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 1.6, overflowWrap: 'anywhere', color: 'var(--color-text-primary)', '@media (max-width: 760px)': { flexBasis: '100%' } },
  // The Astryx field wraps the text box: the wrapper takes the flex and the wrap rule, the control box the classic look.
  inputField: {
    flex: 1,
    minWidth: 0,
    '@media (max-width: 760px)': { flexBasis: '100%' },
  },
  input: {
    height: 36,
    paddingBlock: 5,
    paddingInline: 8,
    boxSizing: 'border-box',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--color-border)',
    borderRadius: 8,
    backgroundColor: 'var(--rise-bubble)',
    color: 'inherit',
    fontSize: 14,
  },
  controls: { display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end', flex: 'none', minWidth: 0 },
});

interface Edit { page: string; old: string; text: string }

export function MemoryTab() {
  const [pages, setPages] = useState<MemoryPage[] | null>(null);
  const [edit, setEdit] = useKept<Edit | null>('draft:memory/edit', null);   // typed and not saved yet: still here after a visit to another tab
  const [adds, setAdds] = useKept<Record<string, string>>('draft:memory/adds', {});
  const closeEdit = () => drop('draft:memory/edit');

  const load = () => listMemory().then(r => setPages(r.pages)).catch(e => showToast(errText(e)));
  useEffect(() => { void load(); }, []);

  // Each write returns the whole list again, so the screen always shows what the brain holds.
  const done = (r: { pages: MemoryPage[] }) => { setPages(r.pages); closeEdit(); };
  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.status === 409) {   // the line changed or is gone: show the current list
      showToast(t('이미 바뀜. 새로 불러옴'));
      void load();
      return;
    }
    showToast(t('저장 실패: ') + errText(e));
  };

  const saveEdit = async () => {
    if (!edit || !edit.text.trim()) return;
    try { done(await editFact(edit.page, edit.old, edit.text.trim())); } catch (e) { fail(e); }
  };

  const add = async (page: string) => {
    const text = (adds[page] ?? '').trim();
    if (!text) return;
    try {
      done(await addFact(page, text));
      if (Object.keys(adds).every(k => k === page || !adds[k])) drop('draft:memory/adds'); else setAdds(a => ({ ...a, [page]: '' }));
    } catch (e) { fail(e); }
  };

  const remove = async (page: string, old: string) => {
    const ok = await confirmAction({ title: '삭제할까요?', ok: '삭제', danger: true });
    if (!ok) return;
    try { done(await deleteFact(page, old)); } catch (e) { fail(e); }
  };

  return (
    <div>
      <SettingsTitle>기억</SettingsTitle>
      <Card>
        <Row label="Obsidian">
          <RowButton variant="secondary" label={t('Obsidian에서 열기')} onClick={() => void openObsidian()} />
        </Row>
      </Card>
      {!pages && <Spinner label={t('불러오는 중…')} xstyle={shared.state} />}
      {pages?.map(p => (
        <div key={p.page} {...stylex.props(local.page)}>
          <div {...stylex.props(local.pageHead)}>{p.page.replace(/\.md$/, '')}</div>
          <Card>
            {p.facts.length === 0 && (
              <div {...stylex.props(shared.row)}><span {...stylex.props(shared.state)}>{t('비어 있음')}</span></div>
            )}
            {p.facts.map((f, i) => {
              const editing = edit?.page === p.page && edit.old === f;
              return (
                <div key={`${i}-${f}`} {...stylex.props(shared.row)}>
                  {editing ? (
                    <>
                      <TextInput label={t('기억')} isLabelHidden size="sm" hasAutoFocus value={edit.text} containerXstyle={local.inputField} controlXstyle={local.input}
                        onChange={v => setEdit({ ...edit, text: v })}
                        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void saveEdit(); if (e.key === 'Escape') closeEdit(); }} />
                      <div {...stylex.props(local.controls)}>
                        <RowButton variant="secondary" label={t('취소')} onClick={closeEdit} />
                        <RowButton variant="primary" label={t('저장')} onClick={() => void saveEdit()} />
                      </div>
                    </>
                  ) : (
                    <>
                      <div {...stylex.props(local.fact)}>{f}</div>
                      <div {...stylex.props(local.controls)}>
                        <RowButton variant="secondary" label={t('수정')} onClick={() => setEdit({ page: p.page, old: f, text: f })} />
                        <RowButton variant="danger" label={t('삭제')} onClick={() => void remove(p.page, f)} />
                      </div>
                    </>
                  )}
                </div>
              );
            })}
            <div {...stylex.props(shared.row)}>
              <TextInput label={t('새 기억')} isLabelHidden size="sm" placeholder={t('새 기억')} value={adds[p.page] ?? ''} containerXstyle={local.inputField} controlXstyle={local.input}
                onChange={v => setAdds(a => ({ ...a, [p.page]: v }))}
                onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void add(p.page); }} />
              <div {...stylex.props(local.controls)}>
                <RowButton variant="secondary" label={t('추가')} onClick={() => void add(p.page)} />
              </div>
            </div>
          </Card>
        </div>
      ))}
    </div>
  );
}
