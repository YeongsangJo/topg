// Settings > Voice: English talk (PersonaPlex). An optional download with its own states (brain/topg/talk view()):
//   too little memory: words only · off: Download (asks with the size) · installing: progress, Cancel
//   partial: Continue, Delete · failed: Try again, Delete · ready: Start talking, Delete · loading / talking: Open · removing: words only
import * as stylex from '@stylexjs/stylex';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { pick, pickf, t } from '../../i18n';
import type { TalkInfo } from '../../api/types';
import { installTalk, removeTalk, talkAct, useTalk } from '../../state/addons';
import { openTalk } from '../../talk/call';
import { Card, Row, RowButton } from './shared';

const s = stylex.create({
  gap: { marginTop: 16 },
  bar: { width: '100%', paddingInline: 14, paddingBottom: 14, boxSizing: 'border-box' },
});

const GB = (n: number) => (n / 1e9).toFixed(1);
function line(i: TalkInfo): string {
  if (i.small) return pick('메모리 16GB 이상인 Mac에서 쓸 수 있어요', 'Needs a Mac with 16 GB of memory or more');
  switch (i.state) {
    case 'installing': return pickf('받는 중 · {done} / {size}GB', 'Downloading · {done} / {size} GB', { done: GB(i.done), size: GB(i.size) });
    case 'partial': return pick('받기가 끝나지 않았어요', 'The download did not finish');
    case 'failed': return `${pick('받지 못했어요', 'Could not download')}: ${i.error}`;
    case 'removing': return pick('삭제하는 중', 'Deleting');
    case 'loading': case 'talking': return pick('대화 중', 'Talking now');
    default: return pick('영어로 자연스럽게 주고받는 대화. 중간에 끼어들 수 있어요 (NVIDIA PersonaPlex)', 'A natural spoken conversation in English. You can cut in at any time (NVIDIA PersonaPlex)');
  }
}

export function TalkCard() {
  const i = useTalk();
  if (!i?.supported) return null;
  const del = <RowButton label={t('삭제')} onClick={() => void removeTalk()} />;
  return (
    <div {...stylex.props(s.gap)} data-talk-card={i.state}>
      <Card>
        <Row label={pick('영어 수다', 'English talk')} small={line(i)}>
          {!i.small && i.state === 'off' && <RowButton label={pick('받기', 'Download')} onClick={() => void installTalk()} />}
          {!i.small && i.state === 'partial' && <><RowButton variant="primary" label={pick('이어서 받기', 'Continue')} onClick={() => void talkAct('install')} />{del}</>}
          {i.state === 'failed' && <><RowButton variant="primary" label={t('다시 시도')} onClick={() => void talkAct('install')} />{del}</>}
          {i.state === 'installing' && <RowButton label={t('취소')} onClick={() => void talkAct('cancel')} />}
          {i.state === 'ready' && <>{del}<RowButton variant="primary" label={pick('대화 시작', 'Start talking')} onClick={openTalk} /></>}
        </Row>
        {i.state === 'installing' && <div {...stylex.props(s.bar)}><ProgressBar label={line(i)} isLabelHidden value={Math.min(100, i.done / i.size * 100)} /></div>}
      </Card>
    </div>
  );
}
