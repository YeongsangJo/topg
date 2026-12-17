// Attachment chips above the input (B7): an image thumbnail, or a file card with its extension. "빼기" removes.
// Port of classic renderAtts (L2267) and fileCard (L833).
import * as stylex from '@stylexjs/stylex';
import { Icon } from '../../components/Icon';
import { t } from '../../i18n';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { removeAttachment, type Attachment } from './attachments';
import { styles } from './styles';

const extOf = (name: string): string => (name.includes('.') ? name.split('.').pop() ?? '' : t('파일')).toUpperCase().slice(0, 6);

export function AttachmentList({ items }: { items: Attachment[] }) {
  return (
    <div {...stylex.props(styles.atts)}>
      {items.map(i => (i.preview ? (
        <Tooltip key={i.key} content={i.name}>
          <div {...stylex.props(styles.thumb)}>
            <img src={i.preview} alt="" {...stylex.props(styles.thumbImg)} />
            {!i.path && (
              <span {...stylex.props(styles.cover)}>
                <Spinner size="sm" shade="onMedia" aria-label={t('올리는 중…')} xstyle={styles.spin} />
              </span>
            )}
            <IconButton label={t('빼기')} variant="ghost" size="sm" onClick={() => removeAttachment(i.key)} xstyle={styles.rm} icon={<span {...stylex.props(styles.inkOnAccent)}><Icon name="x" /></span>} />
          </div>
        </Tooltip>
      ) : (
        <Tooltip key={i.key} content={i.name}>
          <div {...stylex.props(styles.file)}>
            <div {...stylex.props(styles.fileIcon)}><Icon name="file" /></div>
            <div {...stylex.props(styles.fileMeta)}>
              <b {...stylex.props(styles.fileName)}>{i.name}</b>
              <span {...stylex.props(styles.fileSub)}>{i.path ? extOf(i.name) : t('올리는 중…')}</span>
            </div>
            <IconButton label={t('빼기')} variant="ghost" size="sm" onClick={() => removeAttachment(i.key)} xstyle={styles.rm} icon={<span {...stylex.props(styles.inkOnAccent)}><Icon name="x" /></span>} />
          </div>
        </Tooltip>
      )))}
    </div>
  );
}
