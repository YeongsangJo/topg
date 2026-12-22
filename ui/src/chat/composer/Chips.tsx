// The chips under the input (B28-B33): model and effort, and permission. Per conversation (S12).
// Port of classic renderBar (L1225-1237), modelMenu (L1257-1260), modelTree (L1261-1277), permMenu (L1217-1224).
// Tooltips are not drawn: rule 4.2 (labels and states only).
import * as stylex from '@stylexjs/stylex';
import { Icon } from '../../components/Icon';
import { Button } from '@astryxdesign/core/Button';
import { Menu, type MenuEntry } from '../../components/Menu';
import { t, LANG } from '../../i18n';
import { setConversationFull, setConversationModel, setConversationPlan, type Conversation } from './conversation';
import { brandOf, defaultEffort, effortName, effortsOf, modelGroups, modelName, type Brand, type ModelCatalog } from './models';
import { styles } from './styles';

const COMPANY: Record<Brand, string> = { claude: 'Claude', gpt: 'GPT · Codex', gemini: 'Gemini · Antigravity' };
const COMPANY_ICON: Record<Brand, string> = { claude: 'claude', gpt: 'openai', gemini: 'gemini' };

// Company > model > effort tree (classic modelTree, L1263-1277). onPick runs with the chosen model and effort.
export function modelTree(cat: ModelCatalog, model: string, effort: string, onPick: (m: string, k: string) => void): MenuEntry[] {
  const groups = modelGroups(cat);
  return [{
    title: '모델',
    items: groups.map(g => ({
      label: COMPANY[g.brand],
      icon: COMPANY_ICON[g.brand],
      hint: brandOf(model) === g.brand ? modelName(cat, model) : undefined,
      items: g.models.length
        ? g.models.map(m => {
          const row = { label: modelName(cat, m), icon: COMPANY_ICON[g.brand], hint: m === model ? (effort ? `${effortName(m, effort)} ✓` : '✓') : undefined };
          const ks = effortsOf(cat, m);
          if (!ks.length) return { ...row, onSelect: () => onPick(m, '') };   // Gemini: the thinking level is in the model name
          return {
            ...row,
            items: ks.map(k => {
              const isDefault = k === defaultEffort(cat, m);
              const isNow = m === model && k === effort;
              const hint = isDefault && isNow ? '기본 ✓' : isDefault ? '기본' : isNow ? '✓' : undefined;
              return { label: effortName(m, k), hint, onSelect: () => onPick(m, k) };
            }),
          };
        })
        : [{ label: '모델 목록 불러오기 실패', disabled: true }],
    })),
  }];
}

export function ModelChip({ conv, cat }: { conv: Conversation; cat: ModelCatalog }) {
  const { model, effort } = conv;
  const menu = modelTree(cat, model, effort, (m, k) => void setConversationModel(conv.id, m, k));
  const name = modelName(cat, model);
  return (
    <div {...stylex.props(styles.chipWrap)}>
    <Menu
      items={menu}
      placement="above"
      renderTrigger={p => (
        <Button {...p} label={t('모델 · 생각 깊이')} variant="ghost" size="sm" xstyle={styles.chip}>
          <span {...stylex.props(styles.chipText, LANG === 'en' && styles.chipEn)}>
            <Icon name={COMPANY_ICON[brandOf(model)]} size={14} />
            <span {...stylex.props(styles.chipLabel, styles.chipLabelMain)}>{name}</span>
            {effort && <span {...stylex.props(styles.chipSmall)}>{effortName(model, effort)}</span>}
            <span aria-hidden="true" {...stylex.props(styles.chipCaret)}>▾</span>
          </span>
        </Button>
      )}
    />
    </div>
  );
}

// first: no model chip sits before it (War Room), so this chip takes the right-hand auto margin itself.
export function PermissionChip({ conv }: { conv: Conversation; first?: boolean }) {
  const { full, plan } = conv;
  const set = (f: boolean, p: boolean) => { if (conv.kind === 'code' && p !== plan) void setConversationPlan(conv.id, p); if (!p && f !== full) void setConversationFull(conv.id, f); };
  const menu: MenuEntry[] = [{
    title: 'Permissions',
    items: [
      ...(conv.kind === 'code' ? [{ label: '계획 모드', icon: 'icon_plan', hint: plan ? '사용 중 · 읽기만' : '읽기만 하고 계획', onSelect: () => set(full, true) }] : []),
      // GPT and Gemini edit the chosen folder without asking (their programs take no question mid-answer); undo covers it.
      { label: 'Default', icon: 'shield', hint: (conv.kind === 'code' && brandOf(conv.model) !== 'claude' ? (!full && !plan ? '사용 중 · 폴더 안은 바로' : '폴더 안은 바로') : !full && !plan ? '사용 중 · 매번 승인' : '매번 승인'), onSelect: () => set(false, false) },
      { label: 'Full access', icon: 'bolt', hint: full && !plan ? '사용 중 · 묻지 않음' : '묻지 않고 진행', onSelect: () => set(true, false) },
    ],
  }];
  return (
    <div {...stylex.props(styles.chipWrap)}>
    <Menu
      items={menu}
      placement="above"
      renderTrigger={p => (
        <Button {...p} label={t(plan ? '계획 모드' : full ? 'Full access' : 'Default')} variant="ghost" size="sm" xstyle={styles.chip}>
          <span {...stylex.props(styles.chipText, LANG === 'en' && styles.chipEn, (full || plan) && styles.chipFull)}>
            <Icon name={plan ? 'icon_plan' : full ? 'bolt' : 'shield'} size={14} />
            <span {...stylex.props(styles.chipLabel)}>{t(plan ? '계획 모드' : full ? 'Full access' : 'Default')}</span>
            <span aria-hidden="true" {...stylex.props(styles.chipCaret)}>▾</span>
          </span>
        </Button>
      )}
    />
    </div>
  );
}
