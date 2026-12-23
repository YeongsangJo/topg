// Under a coding chat's box. Alone: the model, and "Split roles". Split: lead → code → review → verify and how often it may go
// round, or until the goal is reached; each role picks its own model. The role at work is marked, and stays marked when it is stopped there:
// "Continue" starts at that role. A change made while it runs counts from the next message.
// States: alone · split · split without review or verify · running (which role, which round) · stopped at a role.
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { Menu, type MenuEntry } from '../components/Menu';
import { Icon } from '../components/Icon';
import { chats, chatOf } from '../state/chats';
import type { LoopJob, WarAgent } from '../api/types';
import { pick, pickf, t } from '../i18n';
import { Avatar } from './parts';
import { patchWarRoom } from './WarRoom';
import { modelTree } from './composer/Chips';
import { setConversationModel, type Conversation } from './composer/conversation';
import { brandOf, defaultEffort, effortFor, effortName, modelName, type ModelCatalog } from './composer/models';
import { jobName, loopAt } from './loop';

export const REVIEWERS = 3;   // loop.py REVIEWERS
const ROUNDS = [1, 2, 3, 4, 5, 0];   // loop.py TOP. 0 = until the goal is reached

const s = stylex.create({
  flow: { display: 'contents' },   // split: the roles and the folder chip share the lines under the box
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, rowGap: 8, minWidth: 0 },
  unit: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, maxWidth: '100%' },
  arrow: { flex: 'none', color: 'var(--color-text-secondary)', fontSize: 13 },
  chip: {
    height: 30, minWidth: 0, borderRadius: 8, borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', boxSizing: 'border-box',
    backgroundColor: { default: 'transparent', ':hover': 'var(--color-background-muted)' },
  },
  now: { boxShadow: '0 0 0 1.5px var(--color-accent)', backgroundColor: 'var(--color-background-muted)' },
  in: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, fontSize: 13, whiteSpace: 'nowrap' },
  job: { flex: 'none', fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)' },
  name: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 500, color: 'var(--color-text-primary)' },
  soft: { color: 'var(--color-text-secondary)', fontWeight: 400 },
  add: {
    height: 30, flex: 'none', borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: 'var(--color-border)', whiteSpace: 'nowrap',
    backgroundColor: { default: 'transparent', ':hover': 'var(--color-background-muted)' },
  },
  addText: { fontSize: 13, fontWeight: 500, color: 'var(--color-text-secondary)' },
  icon: { width: 30, height: 30, flex: 'none' },
});

const agentsNow = (): WarAgent[] => chatOf(chats.get(), chats.get().current).agents;
const same = (a: WarAgent) => ({ id: a.id });

function RoleChip({ job, model, effort, cat, now, extra, onPick }: {
  job: LoopJob; model: string; effort: string; cat: ModelCatalog; now: boolean; extra?: MenuEntry[]; onPick: (m: string, k: string) => void;
}) {
  const name = modelName(cat, model).replace(/^Claude /, '');
  const depth = effort ? effortName(model, effort) : '';
  return (
    <Menu
      items={[...modelTree(cat, model, effort, onPick), ...(extra ?? [])]}
      placement="above"
      renderTrigger={p => (
        <Button {...p} label={`${jobName(job)}: ${name}${depth ? ` · ${depth}` : ''}`} variant="ghost" size="sm" className="rise-fit" xstyle={[s.chip, now && s.now]} data-job={job} data-now={now || undefined}>
          <span {...stylex.props(s.in)}>
            <span {...stylex.props(s.job)}>{jobName(job)}</span>
            <Avatar provider={brandOf(model)} />
            <span {...stylex.props(s.name)}>{name}</span>
            <span aria-hidden="true" {...stylex.props(s.soft)}>▾</span>
          </span>
        </Button>
      )}
    />
  );
}

export function LoopBar({ conv, cat }: { conv: Conversation; cat: ModelCatalog }) {
  const agents = chats.useStore(x => chatOf(x, x.current).agents);
  const rounds = chats.useStore(x => chatOf(x, x.current).rounds ?? 3);
  const running = chats.useStore(x => chatOf(x, x.current).running);
  const events = chats.useStore(x => chatOf(x, x.current).events);
  const stopped = chats.useStore(x => chatOf(x, x.current).at);
  const at = (running ? loopAt(events) : null) ?? stopped ?? null;
  const step = at?.step === 'report' ? 'lead' : at?.step;
  const lead = <RoleChip job="lead" model={conv.model} effort={conv.effort} cat={cat} now={step === 'lead'} onPick={(m, k) => void setConversationModel(conv.id, m, k)} />;

  if (!agents.length) {
    const depth = conv.effort ? effortName(conv.model, conv.effort) : '';
    return (
      <div {...stylex.props(s.row)} data-loop="off">
        <Menu
          items={modelTree(cat, conv.model, conv.effort, (m, k) => void setConversationModel(conv.id, m, k))}
          placement="above"
          renderTrigger={p => (
            <Button {...p} label={t('모델 · 생각 깊이')} variant="ghost" size="sm" className="rise-fit" xstyle={s.chip}>
              <span {...stylex.props(s.in)}>
                <Avatar provider={brandOf(conv.model)} />
                <span {...stylex.props(s.name)}>{modelName(cat, conv.model)}{depth && <span {...stylex.props(s.soft)}> {depth}</span>}</span>
                <span aria-hidden="true" {...stylex.props(s.soft)}>▾</span>
              </span>
            </Button>
          )}
        />
        <Tooltip content={pick('지휘 → 코딩 → 검토 → 검증. 통과할 때까지 다시 고쳐요.', 'Lead → code → review → verify. It goes round until it passes.')}>
          <Button label={pick('역할 나누기', 'Split roles')} variant="ghost" size="sm" xstyle={s.add} onClick={() => void patchWarRoom({ loop: true })}>
            <span {...stylex.props(s.addText)}>+ {pick('역할 나누기', 'Split roles')}</span>
          </Button>
        </Tooltip>
      </div>
    );
  }

  const setOne = (id: string) => (model: string, effort: string) => void patchWarRoom(() => ({
    agents: agentsNow().map(a => (a.id === id ? { id, model, effort, name: modelName(cat, model) } : same(a))),
  }));
  const drop = (id: string) => void patchWarRoom(() => ({ agents: agentsNow().filter(a => a.id !== id).map(same) }));
  const add = (role: LoopJob) => (model: string, effort: string) => void patchWarRoom(() => ({
    agents: [...agentsNow().map(same), { role, model, effort: effort || defaultEffort(cat, model), name: modelName(cat, model) }],
  }));
  const reviewers = agents.filter(a => a.role === 'review');
  const chip = (a: WarAgent, job: LoopJob) => {
    const extra: MenuEntry[] = job === 'code' ? [] : [{
      title: jobName(job),
      items: [
        ...(job === 'review' && reviewers.length < REVIEWERS
          ? [{ label: pick('검토자 더 부르기', 'Add another reviewer'), icon: 'newChat', items: modelTree(cat, '', '', add('review')) }] : []),
        { label: pick('이 역할 빼기', 'Remove this role'), icon: 'icon_x', onSelect: () => drop(a.id) },
      ],
    }];
    return <RoleChip key={a.id} job={job} model={a.model} effort={effortFor(cat, a.model, a.effort)} cat={cat} now={step === job} extra={extra} onPick={setOne(a.id)} />;
  };
  const missing = (job: 'review' | 'verify') => (
    <Menu
      items={modelTree(cat, '', '', add(job))}
      placement="above"
      renderTrigger={p => (
        <Button {...p} label={`${pick('역할 추가', 'Add role')}: ${jobName(job)}`} variant="ghost" size="sm" xstyle={s.add}>
          <span {...stylex.props(s.addText)}>+ {jobName(job)}</span>
        </Button>
      )}
    />
  );
  const arrow = <span aria-hidden="true" {...stylex.props(s.arrow)}>→</span>;
  const role = (job: 'code' | 'review' | 'verify') => agents.filter(a => a.role === job);
  return (
    <div {...stylex.props(s.flow)} data-loop="on">
      {lead}
      {(['code', 'review', 'verify'] as const).flatMap(job => {
        const mine = role(job);
        if (!mine.length) return job === 'code' ? [] : [<span key={job} {...stylex.props(s.unit)}>{arrow}{missing(job)}</span>];
        return mine.map((a, i) => <span key={a.id} {...stylex.props(s.unit)}>{i === 0 && arrow}{chip(a, job)}</span>);
      })}
      <span {...stylex.props(s.unit)}>
        <Menu
          items={[{ title: pick('통과할 때까지 최대', 'Until it passes, at most'), items: ROUNDS.map(n => ({ label: n ? pickf('{n}바퀴', n > 1 ? '{n} rounds' : '{n} round', { n }) : pick('목표를 달성할 때까지', 'No limit: until the goal is reached'), hint: n === rounds ? '✓' : undefined, onSelect: () => void patchWarRoom({ rounds: n }) })) }]}
          placement="above"
          renderTrigger={p => (
            <Button {...p} label={rounds ? pickf('최대 {n}바퀴', 'At most {n} rounds', { n: rounds }) : pick('목표를 달성할 때까지', 'No limit: until the goal is reached')} variant="ghost" size="sm" xstyle={s.chip}>
              <span {...stylex.props(s.in, s.soft)}><Icon name="icon_retry" size={13} />{at && at.round > 0 ? (rounds ? `${at.round}/${rounds}` : `${at.round} · ${pick('목표까지', 'Until done')}`) : rounds ? pickf('최대 {n}바퀴', 'Max {n}', { n: rounds }) : pick('목표까지', 'Until done')}</span>
            </Button>
          )}
        />
        <IconButton label={pick('혼자 하기로 돌아가기', 'Back to one model')} tooltip={pick('혼자 하기로 돌아가기', 'Back to one model')} variant="ghost" size="sm" xstyle={s.icon} icon={<Icon name="icon_x" size={13} />} onClick={() => void patchWarRoom({ loop: false })} />
      </span>
    </div>
  );
}
