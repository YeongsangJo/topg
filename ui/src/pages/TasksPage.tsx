// Scheduled tasks (Codex "Scheduled tasks" / Grok Bot "Routines"): RISE starts a chat with a prompt on a schedule.
// The list shows each task's schedule and next run, with Run now, Pause / Resume, Edit and Delete, and its recent runs
// (open the chat of a run). The assistant can also set one up from chat (tool schedule_task). Brain: tasks.py.
// Loads when the page opens and after each action (no timer); a finished run arrives through /api/live.
import { useCallback, useEffect, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Selector } from '@astryxdesign/core/Selector';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TimeInput, type ISOTimeString } from '@astryxdesign/core/TimeInput';
import { Button } from '@astryxdesign/core/Button';
import { ToggleButton, ToggleButtonGroup } from '@astryxdesign/core/ToggleButton';
import { pillFont, pillXs } from './plugins/pill';
import { pageStyles as P } from './pageStyles';
import { api } from '../api/client';
import { confirmAction } from '../components/Confirm';
import { showToast } from '../components/Toast';
import { t } from '../i18n';
import { LOCALE } from '../config';
import { navigate } from '../state/route';
import { refreshList } from '../state/chats';
import { fieldStyles } from './plugins/fields';
import { onLive } from '../state/live';
import { drop, useKept } from '../lib/kept';

export interface Task {
  id: string; name: string; prompt: string; freq: 'hourly' | 'daily' | 'weekdays' | 'weekly'; time: string; days: number[];
  mode: 'new' | 'same'; paused: boolean; next: number | null; last?: number; chat?: string;
  runs: { at: number; chat: string; status: string; manual?: boolean }[];
}
const listTasks = () => api.get<Task[]>('/api/tasks');
const saveTask = (body: Partial<Task> & { run?: boolean }) => api.post<Task>('/api/tasks', body);

const s = stylex.create({
  danger: { color: 'var(--rise-danger)' },
  card: { borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', borderRadius: 12, overflow: 'hidden', minWidth: 0, marginBottom: 16,
          backgroundColor: 'var(--color-background-card)' },
  row: { display: 'flex', alignItems: 'flex-start', gap: 12, paddingBlock: 12, paddingInline: 16, borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--color-border)',
         ':first-child': { borderTopWidth: 0 }, flexWrap: 'wrap', minWidth: 0 },
  main: { flex: '1 1 240px', minWidth: 0 },
  name: { fontWeight: 500, fontSize: 14, overflowWrap: 'anywhere' },
  sub: { fontSize: 12, lineHeight: 1.5, color: 'var(--color-text-secondary)', marginTop: 2, overflowWrap: 'anywhere' },
  acts: { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' },
  runs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 },
  run: { fontSize: 12, color: 'var(--color-text-secondary)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', borderRadius: 999,
         paddingInline: 8, paddingBlock: 1, backgroundColor: 'transparent', cursor: 'pointer', height: 'auto', minHeight: 0, fontWeight: 400, letterSpacing: 0, textTransform: 'none' },
  form: { display: 'flex', flexDirection: 'column', gap: 12, padding: 16 },
  line: { display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' },
  label: { width: 96, flex: 'none', fontSize: 13, fontWeight: 500 },
  area: { width: '100%', boxSizing: 'border-box', fontSize: 14, lineHeight: 1.6, padding: 10, borderRadius: 10, borderWidth: 1, borderStyle: 'solid',
          borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background-card)', color: 'var(--color-text-primary)', fontFamily: 'inherit' },
  day: { width: 34, height: 30, borderRadius: 8, fontSize: 13 },
  time: { height: 30, borderRadius: 8, fontSize: 14 },
});

const DAYS = ['월', '화', '수', '목', '금', '토', '일'];
const fmt = (sec?: number | null) => (sec ? new Date(sec * 1000).toLocaleString(LOCALE, { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '-');
export function scheduleLabel(x: Pick<Task, 'freq' | 'time' | 'days'>): string {
  if (x.freq === 'hourly') return `${t('매시간')} · ${x.time.slice(3)}${t('분')}`;
  if (x.freq === 'daily') return `${t('매일')} ${x.time}`;
  if (x.freq === 'weekdays') return `${t('평일')} ${x.time}`;
  return `${t('매주')} ${x.days.map(d => t(DAYS[d])).join('·')} ${x.time}`;
}

const BLANK: Partial<Task> = { name: '', prompt: '', freq: 'daily', time: '09:00', days: [0], mode: 'new' };

function Editor({ v, setV, onDone }: { v: Partial<Task>; setV: (v: Partial<Task>) => void; onDone: (saved: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const ok = !!v.name?.trim() && !!v.prompt?.trim() && (v.freq !== 'weekly' || (v.days?.length ?? 0) > 0);
  const save = async (run: boolean) => {
    setBusy(true);
    try { await saveTask({ ...v, run }); onDone(true); if (run) void refreshList(); }
    catch (e) { showToast(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  return (
    <div {...stylex.props(s.card)}>
      <div {...stylex.props(s.form)}>
        <div {...stylex.props(s.line)}><span {...stylex.props(s.label)}>{t('이름')}</span>
          <div style={{ flex: 1, minWidth: 180 }}><TextInput label={t('이름')} isLabelHidden value={v.name ?? ''} onChange={x => setV({ ...v, name: x })} /></div></div>
        <div>
          <div {...stylex.props(s.label)} style={{ marginBottom: 6 }}>{t('할 일')}</div>
          <TextArea label={t('할 일')} isLabelHidden rows={4} width="100%" controlXstyle={s.area} value={v.prompt ?? ''} onChange={x => setV({ ...v, prompt: x })} />
        </div>
        <div {...stylex.props(s.line)}><span {...stylex.props(s.label)}>{t('반복')}</span>
          <Selector label={t('반복')} isLabelHidden size="sm" value={v.freq ?? 'daily'} controlXstyle={fieldStyles.select}
            options={[{ value: 'hourly', label: t('매시간') }, { value: 'daily', label: t('매일') }, { value: 'weekdays', label: t('평일') }, { value: 'weekly', label: t('매주') }]}
            onChange={x => setV({ ...v, freq: x as Task['freq'] })} />
          {v.freq === 'hourly'
            ? <Selector label={t('분')} isLabelHidden size="sm" value={(v.time ?? '09:00').slice(3)} controlXstyle={fieldStyles.select}
                options={['00', '05', '10', '15', '20', '30', '45'].map(m => ({ value: m, label: `${m}${t('분')}` }))}
                onChange={x => setV({ ...v, time: `00:${x ?? '00'}` })} />
            : <TimeInput label={t('시간')} isLabelHidden size="md" controlXstyle={s.time} value={(v.time ?? '09:00') as ISOTimeString} onChange={x => setV({ ...v, time: x ?? '' })} />}
        </div>
        {v.freq === 'weekly' && (
          <div {...stylex.props(s.line)}><span {...stylex.props(s.label)}>{t('요일')}</span>
            <ToggleButtonGroup label={t('요일')} type="multiple" size="sm" value={(v.days ?? []).map(String)}
              onChange={x => setV({ ...v, days: (x as string[]).map(Number).sort() })}>
              {DAYS.map((d, i) => (
                <ToggleButton key={d} label={t(d)} value={String(i)} size="sm" xstyle={s.day}>{t(d)}</ToggleButton>
              ))}
            </ToggleButtonGroup>
          </div>
        )}
        <div {...stylex.props(s.line)}><span {...stylex.props(s.label)}>{t('실행 위치')}</span>
          <Selector label={t('실행 위치')} isLabelHidden size="sm" value={v.mode ?? 'new'} controlXstyle={fieldStyles.select}
            options={[{ value: 'new', label: t('실행할 때마다 새 채팅') }, { value: 'same', label: t('실행할 때마다 같은 채팅 사용') }]}
            onChange={x => setV({ ...v, mode: x as Task['mode'] })} />
        </div>
        <div {...stylex.props(s.line)} style={{ justifyContent: 'flex-end' }}>
          <Button variant="secondary" size="sm" label={t('취소')} xstyle={pillXs.secondary} style={pillFont} onClick={() => onDone(false)} />
          <Button variant="secondary" size="sm" label={t('저장 후 지금 실행')} xstyle={pillXs.secondary} style={pillFont} isDisabled={!ok || busy} onClick={() => void save(true)} />
          <Button variant="primary" size="sm" label={t('저장')} xstyle={pillXs.primary} style={pillFont} isDisabled={!ok || busy} onClick={() => void save(false)} />
        </div>
      </div>
    </div>
  );
}

export function TasksPage() {
  const [items, setItems] = useState<Task[] | null>(null);
  const [edit, setEdit] = useKept<Partial<Task> | null>('draft:task', null);   // the open form, also after a visit to another tab
  const load = useCallback(() => { listTasks().then(setItems).catch(() => setItems([])); }, []);
  useEffect(() => { load(); return onLive('task', load); }, [load]);

  const act = async (f: () => Promise<unknown>, done?: string) => {
    try { await f(); if (done) showToast(done); } catch (e) { showToast(e instanceof Error ? e.message : String(e)); }
    load();
  };
  const del = async (x: Task) => {
    if (!(await confirmAction({ title: '작업 삭제', text: x.name, ok: '삭제', danger: true }))) return;
    void act(() => api.del(`/api/tasks/${x.id}`));
  };

  return (
    <div {...stylex.props(P.page)} data-page="tasks">
      <div {...stylex.props(P.inner)}>
        <div {...stylex.props(P.head)}>
          <div role="heading" aria-level={2} {...stylex.props(P.title)}>{t('예약된 작업')}</div>
          {!edit && <Button variant="secondary" size="sm" label={`+ ${t('작업 예약')}`} xstyle={pillXs.secondary} style={pillFont} onClick={() => setEdit({ ...BLANK })} />}
        </div>
        {edit && <Editor v={edit} setV={setEdit} onDone={saved => { drop('draft:task'); if (saved) load(); }} />}
        {items && items.length === 0 && !edit && <div {...stylex.props(P.empty)}>{t('예약된 작업 없음')}</div>}
        {items && items.length > 0 && (
          <div {...stylex.props(s.card)}>
            {items.map(x => (
              <div key={x.id} {...stylex.props(s.row)} data-task={x.id}>
                <div {...stylex.props(s.main)}>
                  <div {...stylex.props(s.name)}>{x.name}</div>
                  <div {...stylex.props(s.sub)}>{scheduleLabel(x)} · {x.paused ? t('일시 중지됨') : `${t('다음 실행')}: ${fmt(x.next)}`}</div>
                  <div {...stylex.props(s.sub)}>{x.prompt.length > 120 ? `${x.prompt.slice(0, 120)}…` : x.prompt}</div>
                  {x.runs.length > 0 && (
                    <div {...stylex.props(s.runs)}>
                      {x.runs.slice(0, 5).map(r => (
                        <Button key={`${r.at}`} variant="ghost" size="sm" label={fmt(r.at)} xstyle={s.run} style={pillFont} onClick={() => navigate(`c/${r.chat}`)}
                          tooltip={r.status === 'skipped' ? t('건너뜀') : t('채팅 열기')}>
                          {fmt(r.at)}{r.status === 'skipped' ? ` · ${t('건너뜀')}` : ''}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
                <div {...stylex.props(s.acts)}>
                  <Button variant="secondary" size="sm" label={t('지금 실행')} xstyle={pillXs.secondary} style={pillFont} onClick={() => void act(() => api.post(`/api/tasks/${x.id}/run`).then(() => refreshList()), t('실행 시작'))} />
                  <Button variant="secondary" size="sm" label={x.paused ? t('재개') : t('일시 중지')} xstyle={pillXs.secondary} style={pillFont} onClick={() => void act(() => api.post(`/api/tasks/${x.id}/pause`, { paused: !x.paused }))} />
                  <Button variant="secondary" size="sm" label={t('작업 편집')} xstyle={pillXs.secondary} style={pillFont} onClick={() => setEdit(x)} />
                  <Button variant="destructive" size="sm" label={t('삭제')} xstyle={[pillXs.secondary, s.danger]} style={pillFont} onClick={() => void del(x)} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
