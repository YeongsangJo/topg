// Settings > Defaults (classic drawDefaults L1900-1919; save 1983-2015 sends chat and war; empty current chat gets the new defaults, L2003).
import * as stylex from '@stylexjs/stylex';
import { Selector } from '@astryxdesign/core/Selector';
import { t } from '../../i18n';
import { LANG } from '../../config';
import { ICONS } from '../../components/icons';
import { Icon } from '../../components/Icon';
import { fieldStyles } from '../plugins/fields';
import { pillFont } from '../plugins/pill';
import { useSettings, refreshSettings } from '../../state/resources';
import { patchSettings, patchChat } from '../../api/endpoints';
import { chats, chatOf } from '../../state/chats';
import { Card, Row, SaveButton, SettingsTitle, styles as shared } from './shared';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Menu } from '../../components/Menu';
import { useModelCatalog } from '../../chat/composer/conversation';
import { modelTree } from '../../chat/composer/Chips';
import { brainOn, defaultEffort, effortFor, effortName, modelName, type ModelCatalog } from '../../chat/composer/models';
import type { Settings } from '../../api/types';
import { drop, useKept } from '../../lib/kept';

// Classic .perm.model (L276-280), .member chips (L270-273, 537), .add-agent (L274-275). Latin text in Porsche.
const porsche = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif';
const local = stylex.create({
  members: { display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end', minWidth: 0 },
  // .member: 30px pill-like chip with a 1px line border (3px corners in the classic !important list)
  chip: {
    display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%', minWidth: 0,
    height: 30, paddingInline: 4, paddingBlock: 0, borderRadius: 8, boxSizing: 'border-box',
    borderTopWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderLeftWidth: 1, borderStyle: 'solid',
    borderTopColor: 'var(--color-border)', borderRightColor: 'var(--color-border)', borderBottomColor: 'var(--color-border)', borderLeftColor: 'var(--color-border)',
    fontSize: 13, whiteSpace: 'nowrap',
  },
  chipName: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: porsche },
  letterEn: { letterSpacing: '.05em' },   // classic :lang(en) .member > span and .perm (L33)
  // classic `.page .set .row small` (L539): system font, 12px, no letter-spacing; mute colour from `.member small`
  chipEffort: { marginLeft: 4, fontFamily: '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif', fontSize: 12, letterSpacing: 0, color: 'var(--color-text-secondary)' },
  avatar: {
    width: 22, height: 22, borderRadius: '50%', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 11, backgroundColor: 'transparent', color: 'var(--color-text-primary)',
  },
  mark: { width: 12, height: 12, display: 'flex' },
  remove: {
    width: 20, height: 20, flex: 'none', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
    borderWidth: 0, padding: 0, backgroundColor: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer',
    ':hover': { backgroundColor: { default: null, ':hover': 'var(--color-background-muted)' } },
  },
  // .perm.model: no border, 30px, 3px corners, muted text
  permModel: {
    display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%', minWidth: 0, height: 30, paddingInline: 10, paddingBlock: 0,
    borderRadius: 8, borderWidth: 0, backgroundColor: 'transparent', color: 'var(--color-text-secondary)', fontFamily: porsche, fontSize: 13, cursor: 'pointer',
  },
  permSmall: { fontFamily: '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif', fontSize: 12, letterSpacing: 0, opacity: 0.7 },
  // .add-agent: dashed outline, 30px, Porsche 12px bold capitals
  addAgent: {
    display: 'inline-flex', alignItems: 'center', height: 30, paddingInline: 12, paddingBlock: 0, borderRadius: 8,
    borderWidth: 1, borderStyle: 'dashed', borderColor: 'var(--color-border)', backgroundColor: 'transparent', color: 'var(--color-text-secondary)',
    fontFamily: porsche, fontSize: 13, fontWeight: 500, letterSpacing: 'normal', textTransform: 'none', whiteSpace: 'nowrap', cursor: 'pointer',
  },
});

// Brand mark for a War Room member (classic avatar(), L888-889; icons from components/icons.ts).
function brandOf(model: string, provider?: string): string {
  if (provider) return provider;
  return model.startsWith('gpt') ? 'gpt' : model.startsWith('gemini') ? 'gemini' : 'claude';
}
function Member({ agent, cat, onRemove }: { agent: Agent; cat: ModelCatalog; onRemove: () => void }) {
  const brand = brandOf(agent.model);
  const mark = brand === 'gpt' ? 'icon_openai' : brand === 'gemini' ? 'icon_gemini' : 'icon_claude';
  return (
    <span {...stylex.props(local.chip)}>
      <span {...stylex.props(local.avatar)} aria-hidden="true">
        <span className="rise-icon" style={{ width: 16, height: 16 }} dangerouslySetInnerHTML={{ __html: ICONS[mark] ?? '' }} />
      </span>
      <span {...stylex.props(local.chipName, LANG === 'en' && local.letterEn)}>{agent.name} <small {...stylex.props(local.chipEffort)}>{effortName(agent.model, effortFor(cat, agent.model, agent.effort))}</small></span>
      <IconButton variant="ghost" size="sm" label={`${agent.name} ${t('빼기')}`} icon={<Icon name="x" />} xstyle={local.remove} onClick={onRemove} />
    </span>
  );
}

interface Agent { model: string; effort: string; name: string }


export function DefaultsTab() {
  const { data } = useSettings();
  if (!data) return <Spinner label={t('불러오는 중…')} xstyle={shared.state} />;
  return <DefaultsForm key={JSON.stringify(data.chat) + JSON.stringify(data.war)} data={data} />;
}

function DefaultsForm({ data }: { data: Settings }) {
  const cat = useModelCatalog();
  const [chat, setChat] = useKept('draft:defaults/chat', data.chat);   // changed and not saved yet: still here after a visit to another tab
  const [war, setWar] = useKept<{ agents: Agent[]; full: boolean }>('draft:defaults/war', { agents: data.war.agents, full: data.war.full });
  const [style, setStyle] = useKept('draft:defaults/style', data.style ?? { preset: '', custom: '' });

  const newest = cat.claude.find(m => m.isDefault)?.model ?? data.defaultModel;   // what "always the newest" means today for this account
  const onSave = async () => {
    // Automatic goes as an empty model: the brain then follows the account's recommended model. The War Room list is sent only
    // when it was changed here, or saving another setting would freeze it on today's models.
    const d = await patchSettings({
      chat: { ...chat, model: chat.auto ? '' : chat.model },
      ...(JSON.stringify(war) !== JSON.stringify({ agents: data.war.agents, full: data.war.full }) ? { war: { agents: war.agents, full: war.full } } : {}),
      style,
    }) as unknown as Settings;
    // The empty current chat takes the new defaults too (classic L2003).
    const id = chats.get().current;
    const c = chatOf(chats.get(), id);
    // Only a chat we have loaded: an unloaded chat reads as an empty normal chat, and a War Room must never take these values.
    if (c && c.loaded && !c.messages.length && c.kind !== 'war') {
      await patchChat(id, { full: d.chat.full, model: d.defaultModel || d.chat.model, effort: d.chat.effort }).catch(() => undefined);   // classic L2007 sends defaultModel
    }
    await refreshSettings();
    drop('draft:defaults/*');
  };

  return (
    <div>
      <SettingsTitle>Defaults</SettingsTitle>
      <Card>
        <Row label="새 대화 모델">
          <Menu
            items={[
              { label: '항상 최신 모델', hint: chat.auto ? '✓' : undefined, onSelect: () => setChat({ ...chat, auto: true, model: newest, effort: defaultEffort(cat, newest) }) },
              'divider',
              ...modelTree(cat, chat.auto ? '' : chat.model, chat.auto ? '' : chat.effort, (model, effort) => setChat({ ...chat, auto: false, model, effort })),
            ]}
            renderTrigger={p => (
              <Button {...p} variant="ghost" size="sm" label={modelName(cat, chat.model)} xstyle={[local.permModel, LANG === 'en' && local.letterEn]} style={pillFont}>
                {chat.auto ? `${t('항상 최신 모델')} · ` : ''}{modelName(cat, chat.model)} <small {...stylex.props(local.permSmall)}>{effortName(chat.model, effortFor(cat, chat.model, chat.effort))}</small> ▾
              </Button>
            )}
          />
        </Row>
        <Row label="새 대화 권한">
          <Selector label={t('새 대화 권한')} isLabelHidden size="sm" value={chat.full ? '1' : '0'}
            options={[{ value: '0', label: t('Default') }, { value: '1', label: t('Full access') }]}
            onChange={v => setChat({ ...chat, full: v === '1' })} controlXstyle={fieldStyles.select} />
        </Row>
        <Row label="War Room 멤버">
          <div {...stylex.props(local.members)}>
            {war.agents.map((a, i) => brainOn(cat, brandOf(a.model)) && (   // a disconnected brain's member waits until it is connected again
              <Member key={`${a.model}-${i}`} agent={a} cat={cat} onRemove={() => setWar({ ...war, agents: war.agents.filter((_, j) => j !== i) })} />
            ))}
            <Menu
              items={modelTree(cat, '', '', (model, effort) => setWar({ ...war, agents: [...war.agents, { model, effort, name: modelName(cat, model) }] }))}
              renderTrigger={p => <Button {...p} variant="secondary" size="sm" label={`+ ${t('에이전트 부르기')}`} xstyle={local.addAgent} style={pillFont} />}
            />
          </div>
        </Row>
        <Row label="War Room 권한">
          <Selector label={t('War Room 권한')} isLabelHidden size="sm" value={war.full ? '1' : '0'}
            options={[{ value: '0', label: t('Default') }, { value: '1', label: t('Full access') }]}
            onChange={v => setWar({ ...war, full: v === '1' })} controlXstyle={fieldStyles.select} />
        </Row>
      </Card>
      <Card>
        <Row label="답 스타일">
          <Selector label={t('답 스타일')} isLabelHidden size="sm" value={style.preset}
            options={[{ value: '', label: t('기본') }, { value: 'concise', label: t('간결') }, { value: 'detailed', label: t('자세히') }, { value: 'explanatory', label: t('설명형') }]}
            onChange={v => setStyle({ ...style, preset: v })} controlXstyle={fieldStyles.select} />
        </Row>
        <Row label="직접 입력">
          <TextInput label={t('직접 입력')} isLabelHidden size="sm" placeholder={t('예: 표로 정리')} value={style.custom}
            onChange={v => setStyle({ ...style, custom: v })} controlXstyle={fieldStyles.input} />
        </Row>
      </Card>
      <SaveButton onSave={onSave} />
    </div>
  );
}
