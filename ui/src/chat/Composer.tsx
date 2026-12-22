// Message box at the bottom of the chat (WP B, PARITY "Package B: Composer complete"). Classic L200-229 (CSS),
// L651-690 (markup), L2441-2529 (submit, keys, highlight). Behaviour lives in ./composer/*; this file wires it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type RefObject } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Icon } from '../components/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { chats, chatOf, sendText, stopTurn, unsent } from '../state/chats';
import { settings } from '../state/settings';
import { usePlugins } from '../state/resources';
import { registerHeaderAction } from '../shell/headerActions';
import { isNativeApp, BRAND } from '../config';
import { pick, pickf, t } from '../i18n';
import { attachFiles, attachments } from './composer/attachments';
import { AttachmentList } from './composer/AttachmentChips';
import { Highlight } from './composer/Highlight';
import { input, focusInput, bindInput, placeCaret, takeCaret, setInputText, submitInput, useSkillText } from './composer/input';
import { ModelChip, PermissionChip } from './composer/Chips';
import { VoiceControls } from './composer/DictationControls';
import { currentHotkey, voice } from './composer/dictation';
import { PlusMenu } from './composer/PlusMenu';
import { SlashMenu } from './composer/SlashMenu';
import { WarMembers } from './WarRoom';
import { LoopBar } from './LoopBar';
import { QueuedList } from './QueuedList';
import { ProjectPicker } from './ProjectPicker';
import { TaskList } from './TaskList';
import { WorkChip } from './WorkChip';
import { useConversation, useModelCatalog } from './composer/conversation';
import { connectPlugin } from '../pages/plugins/flow';
import { applyMentionPick, mentionRows, refreshGithubRepos, repoOverlay, type MentionRow, type PluginInfo } from './composer/plugins';
import { commands, loadSkills, skillList, slashGroups, tagRegex, type SlashRow } from './composer/slash';
import { styles } from './composer/styles';
import { StarterChips } from './composer/StarterChips';
import { useZoomFit } from '../lib/fitText';

// Placeholder: the first of these sizes that fits the box in one line (B21, classic fitPlaceholder L948-959).
const PH = [
  { size: 14, cls: styles.ph14 },
  { size: 12, cls: styles.ph12 },
  { size: 10, cls: styles.ph10 },
] as const;

let measure: CanvasRenderingContext2D | null = null;
function textWidth(text: string, size: number, family: string): number {
  measure ??= document.createElement('canvas').getContext('2d');
  if (!measure) return 0;
  measure.font = `${size}px ${family}`;
  return measure.measureText(text).width;
}

function usePlaceholderFit(ref: RefObject<HTMLTextAreaElement | null>, full: string, short: string) {
  const [fit, setFit] = useState<{ text: string; size: number }>({ text: full, size: 14 });
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const run = () => {
      if (!node.clientWidth) return;   // not laid out yet (width 0): measuring now picked the tiniest size for a moment
      const cs = getComputedStyle(node);
      const room = node.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 10;
      for (const text of [full, short]) {
        for (const p of PH) {
          if (textWidth(text, p.size, cs.fontFamily) <= room) {
            setFit(f => (f.text === text && f.size === p.size ? f : { text, size: p.size }));
            return;
          }
        }
      }
      setFit({ text: short, size: 10 });
    };
    run();
    const ro = new ResizeObserver(run);
    ro.observe(node);
    return () => ro.disconnect();
  }, [ref, full, short]);
  return fit;
}

export function Composer() {
  const cat = useModelCatalog();
  const conv = useConversation(cat);
  const isWar = conv.kind === 'war';
  const isCode = conv.kind === 'code';
  const isCouncil = conv.kind === 'council';
  const running = chats.useStore(s => chatOf(s, s.current).running);
  // Classic body.empty (CSS L245-246): a chat with no messages and nothing running puts the dock in the middle.
  const emptyChat = chats.useStore(s => { const c = chatOf(s, s.current); return c.messages.length === 0 && !c.running; });
  const text = input.useStore(s => s.text);
  const items = attachments.useStore(s => s.items);
  const vstate = voice.useStore(s => s.state);
  const hotkeyLabel = voice.useStore(s => s.hotkey);
  const skills = skillList.useStore(s => s.items);
  const repos = repoOverlay.useStore(s => s.repos);
  const assistant = settings.useStore(s => s.data?.assistant) || BRAND;
  const plugins = usePlugins().data as PluginInfo[];
  const mentions: MentionRow[] = useMemo(() => mentionRows(plugins, repos), [plugins, repos]);
  const cmds = useMemo(() => commands(), []);

  const boxRef = useRef<HTMLTextAreaElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  useZoomFit(barRef, 0.6, [emptyChat, isCode, isWar, conv.full, running]);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [caret, setCaret] = useState(0);
  const [sel, setSel] = useState(0);
  const [menuOff, setMenuOff] = useState(false);
  const [dragging, setDragging] = useState(false);

  const groups = menuOff ? [] : slashGroups(text, caret, skills, mentions, cmds);
  const flat: SlashRow[] = groups.flatMap(g => g.rows);
  const idx = Math.min(sel, Math.max(flat.length - 1, 0));
  const mention = useMemo(() => tagRegex(skills, mentions.map(r => r.name)), [skills, mentions]);
  const tagged = !!mention && [...text.matchAll(mention)].length > 0;

  const full = isCouncil
    ? pick('모두에게 질문하기  ·  각자 답하고 하나로 정리', 'Ask them all  ·  separate answers, one summary')
    : isCode
    ? pick('만들 것 입력  ·  Coding', 'What to build  ·  coding')
    : isWar
    ? pick('목표 입력  ·  에이전트 토론', 'Set the target  ·  agents fight it out')
    : pickf('무엇이든 시켜 보세요  ·  / 스킬  ·  @ 플러그인', 'Give {assistant} your orders  ·  / for skills  ·  @ for plugins', { assistant });
  const short = isCouncil
    ? pick('모두에게 질문하기', 'Ask them all')
    : isCode
    ? pick('만들 것 입력', 'What to build')
    : isWar
    ? pick('목표 입력', 'Set the target')
    : pickf('무엇이든 시켜 보세요', 'Give {assistant} your orders', { assistant });
  const ph = usePlaceholderFit(boxRef, full, short);

  // Load on first use: the skills list (the + and / menus read it) and the brief header button (classic L2509).
  useEffect(() => { void loadSkills(); }, []);
  // Stopped with queued messages not yet taken: they come back here to edit and send again (like Claude Code).
  useEffect(() => unsent.subscribe(() => {
    const back = unsent.get().text, now = input.get().text;
    setInputText(now.trim() ? `${back}\n${now}` : back);
    focusInput();
  }), []);
  useEffect(() => {
    registerHeaderAction('brief', { run: () => void sendText('/brief') });
    focusInput();
  }, []);

  // Grow with the text up to 200 px (classic grow, L2452) and apply a caret set by a pick.
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    // Measure without letting the row collapse: it used to shrink to one line for a moment on every render, the thread
    // above grew by that much, and WebKit (the Mac app) cut the thread's scroll position to fit, so a room with a long
    // draft stopped following its newest answer. The row keeps its height while the input is measured at height 0.
    const row = el.parentElement;
    if (row) row.style.minHeight = `${row.offsetHeight}px`;
    el.style.height = text ? '0px' : '';
    if (text) el.style.height = `${Math.min(el.scrollHeight, 188)}px`;   // 188 + the box's 12 px padding = 200 (classic)
    if (row) row.style.minHeight = '';
    // The tag layer must wrap and scroll exactly like the input: a scrollbar that takes room (mouse users, "always show
    // scroll bars") narrows the input's lines, so the layer gives up the same width, then follows the scroll position.
    const ov = overlayRef.current;
    if (ov) {
      ov.style.paddingRight = `${4 + el.offsetWidth - el.clientWidth}px`;
      ov.scrollTop = el.scrollTop;
    }
    const at = takeCaret();
    if (at != null) el.setSelectionRange(at, at);
  });

  // Files dragged over the window (B8). Counts nested drags like classic (dragDepth).
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); if (depth++ === 0) setDragging(true); };
    const leave = () => { if (--depth <= 0) { depth = 0; setDragging(false); } };
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length) void attachFiles(files);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const change = (value: string, at: number) => {
    setInputText(value);
    setCaret(at);
    setSel(0);
    setMenuOff(false);
  };

  // A pick from the / or @ menu (classic pickSlash, L2356-2380).
  const pickRow = (row: SlashRow) => {
    if (row.kind === 'skill') {
      // Replace only the "/typed" word at the caret; the rest of the sentence stays.
      const v = input.get().text, c = caret;
      const start = v.slice(0, c).lastIndexOf('/');
      const next = `${v.slice(0, start)}${row.name} ${v.slice(c).replace(/^\S*\s?/, '')}`;
      setInputText(next);
      placeCaret(start + row.name.length + 1);
      setMenuOff(true);
      focusInput();
      return;
    }
    if (row.kind === 'command') {
      setInputText('');
      setMenuOff(true);
      row.run?.();
      return;
    }
    const p: MentionRow | undefined = row.plugin;
    if (!p) return;
    const r = applyMentionPick(text, caret, p);
    setInputText(r.text);
    placeCaret(r.caret);
    setCaret(r.caret);
    setSel(0);
    setMenuOff(!r.more);
    if (r.more) {
      if (p.gh) void refreshGithubRepos();
    } else if (!p.connected) {
      void connectPlugin(p.id, p.name);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const composing = e.nativeEvent.isComposing || e.keyCode === 229;   // Korean composition: Enter ends it, never sends (classic L2471)
    if (flat.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel((idx + 1) % flat.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSel((idx - 1 + flat.length) % flat.length); return; }
      if ((e.key === 'Enter' || e.key === 'Tab') && !composing) { e.preventDefault(); pickRow(flat[idx]); return; }
      if (e.key === 'Escape') { setMenuOff(true); return; }
    }
    if (e.key === 'Enter' && e.shiftKey && (e.metaKey || e.ctrlKey) && !composing) {   // Codex: the opposite of the follow-up setting, once
      e.preventDefault();
      submitInput(true);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !composing) {
      e.preventDefault();
      submitInput();
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...(e.clipboardData?.files ?? [])];
    if (files.length) {
      e.preventDefault();
      void attachFiles(files);
    }
  };

  const hk = hotkeyLabel || currentHotkey();
  const listening = vstate !== 'idle';
  const empty = !text.trim() && !items.length;

  const strip = emptyChat && !isWar && !isCouncil;   // a new conversation or coding chat: the project strip sits on top of the box (Antigravity)
  return (
    <div {...stylex.props(styles.dock, emptyChat && styles.dockEmpty)}>
      {strip && !isCode && <StarterChips />}
      {!isWar && !isCouncil && <TaskList />}
      <div {...stylex.props(styles.frame, strip && styles.frameStrip)}>
      {strip && (
        <div {...stylex.props(styles.strip)}>
          <ProjectPicker code={isCode} />
        </div>
      )}
      <form
        {...stylex.props(styles.form, strip && styles.formInFrame)}
        onSubmit={e => { e.preventDefault(); submitInput(); }}
      >
        {groups.length > 0 && <SlashMenu groups={groups} sel={idx} onPick={pickRow} below={false} />}
        <QueuedList />
        {items.length > 0 && <AttachmentList items={items} />}
        {!listening && (
          <div {...stylex.props(styles.qbox)}>
            {/* Only while a tag exists: without one the input draws its own text, and a second copy behind it
                showed through as doubled lines whenever the two wrapped or scrolled differently. */}
            {tagged && (
              <Highlight
                text={text}
                skillTag={null}
                mention={mention}
                scrollRef={el => { overlayRef.current = el; }}
              />
            )}
            <textarea
              ref={el => { boxRef.current = el; bindInput(el); }}
              rows={1}
              value={text}
              placeholder={ph.text}
              aria-label={t('메시지')}
              {...stylex.props(styles.textarea, PH.find(p => p.size === ph.size)?.cls, tagged && styles.textareaTagged)}
              onChange={e => change(e.target.value, e.target.selectionStart)}
              onSelect={e => setCaret(e.currentTarget.selectionStart)}
              onScroll={e => { if (overlayRef.current) overlayRef.current.scrollTop = e.currentTarget.scrollTop; }}
              onBlur={() => setMenuOff(true)}
              onPaste={onPaste}
              onKeyDown={onKeyDown}
            />
          </div>
        )}
        <div ref={barRef} {...stylex.props(styles.tools)}>
          {!listening && (
            <PlusMenu
              onFiles={() => fileRef.current?.click()}
              onSkill={name => { useSkillText(name); placeCaret(input.get().text.length); focusInput(); }}
            />
          )}
          {!listening && <span {...stylex.props(styles.toolsGap)} />}
          {!listening && !isCouncil && <PermissionChip conv={conv} />}
          <VoiceControls state={vstate} />
          {!listening && running && (
            <IconButton
              label={t('멈추기')}
              tooltip={t('멈추기')}
              variant="primary"
              onClick={() => void stopTurn()}
              xstyle={[styles.round, styles.send]}
              icon={<span {...stylex.props(styles.inkOnAccent)}><Icon name="stop" size={16} /></span>}
            />
          )}
          {!listening && (
            <IconButton
              type="submit"
              label={t('보내기')}
              tooltip={t('보내기')}
              variant="primary"
              isDisabled={empty}
              xstyle={[styles.round, empty ? styles.sendOff : styles.send]}
              icon={<span {...stylex.props(styles.inkOnAccent, empty && styles.inkOff)}><Icon name="send" size={16} /></span>}
            />
          )}
        </div>
      </form>
      </div>
      {/* Who answers: under the box, so the models never take room from the message. */}
      <div {...stylex.props(styles.models)} data-models>
        {isCode ? <><LoopBar conv={conv} cat={cat} /><WorkChip /></> : isWar || isCouncil ? <WarMembers /> : <div {...stylex.props(styles.modelAlone)}><ModelChip conv={conv} cat={cat} /></div>}
      </div>
      {isNativeApp && (
        <div {...stylex.props(styles.hint)}>
          {pickf('{hk} 말하기 · Enter 보내기 · esc 취소', '{hk} to talk · Enter to send · esc to cancel', { hk })}
        </div>
      )}
      {dragging && (
        <div {...stylex.props(styles.dropOverlay)}>
          <div {...stylex.props(styles.dropBox)}>{t('여기에 놓아 첨부')}</div>
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        multiple
        hidden
        onChange={e => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) void attachFiles(files);
        }}
      />
    </div>
  );
}
