// Words of the coding loop (brain loop.py): role names, what each one is doing, verdicts and the result of a run.
import { pick } from '../i18n';
import type { ChatEvent, LoopJob, LoopResult, LoopVerdict } from '../api/types';

export const jobName = (j: LoopJob): string => ({
  lead: pick('지휘', 'Lead'), code: pick('코딩', 'Code'), review: pick('검토', 'Review'), verify: pick('검증', 'Verify'), report: pick('보고', 'Report'),
}[j]);

// The waiting line while that role works.
export const jobDoing = (j: LoopJob): string => ({
  lead: pick('지휘하는 중', 'Planning the work'), code: pick('코딩하는 중', 'Writing code'), review: pick('검토하는 중', 'Reviewing'),
  verify: pick('검증하는 중', 'Verifying'), report: pick('보고 쓰는 중', 'Writing the report'),
}[j]);

export const verdictName = (v?: LoopVerdict): string => (!v ? '' : {
  OK: pick('문제 없음', 'No problems'), FIX: pick('고칠 것 있음', 'Needs fixes'), PASS: pick('통과', 'Passed'), FAIL: pick('실패', 'Failed'),
  UNSURE: pick('확인 못 함', 'Not proven'), CODE: '', STOP: pick('답이 필요함', 'Needs an answer'), ANSWER: '',
}[v]);

export const resultName = (r: LoopResult): string => ({
  pass: pick('검증 통과', 'Verified'), reviewed: pick('검토 통과 · 실행해 보지는 않음', 'Reviewed · not run'), unsure: pick('검증하지 못함', 'Not verified'),
  fail: pick('통과하지 못함', 'Did not pass'), ask: pick('답이 필요함', 'Needs an answer'), coded: pick('검토·검증 없이 작성', 'Written · not checked'),
}[r]);

// Where a running loop is now.
export function loopAt(events: ChatEvent[]): { step: LoopJob; round: number; rounds: number } | null {
  for (let i = events.length - 1; i >= 0; i--) { const e = events[i]; if (e.type === 'loop') return e; }
  return null;
}

// "VERDICT: PASS" is for the app (loop.py reads it); the screen shows it as a label instead.
export const withoutVerdict = (text: string): string => text.replace(/[ \t*_`#>-]*VERDICT:[ \t*_`]*[A-Z]+[ \t*_`.]*$/gm, '').trimEnd();
