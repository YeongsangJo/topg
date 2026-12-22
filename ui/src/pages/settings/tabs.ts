// The eight settings tabs (classic SET_TABS, index.html L1920-1954) and their search words (classic L1957-1965).
// Icons are classic SVG markup (static strings). Route: #/settings/<id>.
import { ICONS } from '../../components/icons';

const SVG = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const TAB_ICON: Readonly<Record<string, string>> = {
  general: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>',   // classic SET_TABS general icon (index.html L1920)
  defaults: ICONS['icon_spark'] ?? '',
  brains: SVG('<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3h0V4Zm6 0a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3h0V4Z"/>'),
  phone: SVG('<path d="M6.6 3.5h2.6l1.6 4-2 1.3a11 11 0 0 0 6.4 6.4l1.3-2 4 1.6v2.6a2 2 0 0 1-2.2 2A17 17 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2Z"/>'),
  voice: ICONS['icon_speak'] ?? '',
  notify: SVG('<path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  keys: SVG('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>'),
  memory: SVG('<path d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
  data: SVG('<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4"/>'),
  about: ICONS['icon_file'] ?? '',
};

export interface TabDef {
  id: string;
  label: string;        // classic SET_TABS label (English source; Korean via t() is not needed, the nav shows this)
  words: string;        // extra search words, both languages (classic searched tab names and the text in each tab)
}

export const TABS: readonly TabDef[] = [
  { id: 'general', label: 'General', words: '이름 name 비서 assistant 휴대폰 phone 번호 number 사진 photo 언어 language 테마 theme 강조 accent 하이라이트 highlight 색 color 왼쪽 메뉴 사이드바 sidebar' },
  { id: 'defaults', label: 'Defaults', words: '새 대화 new chat 모델 model 생각 effort 권한 permission war room 멤버 member 에이전트 agent' },
  { id: 'brains', label: 'Brains', words: '두뇌 brain claude gpt chatgpt gemini 로그인 login 연결 connect 주 main' },
  { id: 'phone', label: 'Phone', words: '전화 call bland rise 앱 번호 number 목소리 voice 예약 scheduled 시험 test' },
  { id: 'voice', label: 'Voice', words: '음성 dictation 단축키 hotkey 소리 reply 답하기' },
  { id: 'notify', label: 'Notifications', words: '알림 notification 작업 완료 done 권한 approval 승인 소리' },
  { id: 'keys', label: 'Shortcuts', words: '단축키 keyboard shortcut 키' },
  { id: 'memory', label: '기억', words: '기억 memory 사실 fact 위키 wiki 수정 edit 삭제 delete 추가 add 프로필 profile' },
  { id: 'data', label: 'Data controls', words: 'data 기억 memory obsidian 아카이브 archive 삭제 delete 리셋 reset 대화 chats 가져오기 import claude code codex gemini 지침 instructions mcp 스킬 skill' },
  { id: 'about', label: 'About', words: '정보 info 버전 version 두뇌 화면 screen' },
];

export function tabOf(route: string): string {
  const id = route.split('/')[1] ?? '';
  return TABS.some(x => x.id === id) ? id : 'general';
}
