// Tags behind the input (B15, B20): a leading saved skill and each @plugin mention are drawn in the skill colour.
// The textarea turns transparent while tags exist (Composer adds styles.textareaTagged). Port of classic hlSkill (L2441-2452).
import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { styles } from './styles';

export function Highlight({ text, skillTag, mention, scrollRef }: {
  text: string;
  skillTag: string | null;
  mention: RegExp | null;
  scrollRef: (el: HTMLDivElement | null) => void;
}) {
  const nodes: ReactNode[] = [];
  let rest = text;
  if (skillTag) {
    nodes.push(<span key="skill" {...stylex.props(styles.tag)}>{skillTag}</span>);
    rest = text.slice(skillTag.length);
  }
  let last = 0;
  let k = 0;
  if (mention) {
    for (const m of rest.matchAll(mention)) {
      const start = (m.index ?? 0) + m[1].length;
      nodes.push(rest.slice(last, start));
      nodes.push(<span key={`m${k++}`} {...stylex.props(styles.tag)}>{m[2]}</span>);
      last = start + m[2].length;
    }
  }
  nodes.push(rest.slice(last));
  nodes.push('\n');   // a trailing line break keeps the layer as tall as the textarea (classic L2456)
  return <div ref={scrollRef} aria-hidden="true" {...stylex.props(styles.highlight)}>{nodes}</div>;
}
