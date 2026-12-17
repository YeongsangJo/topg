// What the onboarding buttons do (classic next(), obGo, pickPhoto L1843, openObsidian L1481, language L1614-1615).
// Each save goes through obSave (state.ts), so checking mode never writes the owner's settings.
import { ob, obGo, obSave, OB_RESUME, type ObPlace } from './state';
import { getInfo, uploadProfilePhoto } from '../../api/endpoints';
import { settings } from '../../state/settings';
import { navigate } from '../../state/route';
import { chats } from '../../state/chats';
import { LANG, saveLang, t } from '../../i18n';
import { isNativeApp, type Lang } from '../../config';
import { nativeOpenObsidian, nativeMacPerm, nativeSetLang, nativePlace } from '../../bridge/native';
import { showToast } from '../../components/Toast';
import type { PhoneFormHandle } from '../settings/PhoneForm';

// The phone step registers its handle while it is on screen (classic ob.phone).
let phone: PhoneFormHandle | null = null;
export function setPhoneHandle(h: PhoneFormHandle | null): void {
  phone = h;
}

// Back: close any login box and go one step back.
export function obBack(): void {
  obGo(-1);
}

// Next: save this step's answers, then move on (classic next(), L1639-1647). Failures show a toast and stay here.
export async function obNext(): Promise<void> {
  const s = ob.get();
  if (s.busy) return;
  ob.set({ busy: true });
  try {
    switch (s.step) {
      case 'subs': {
        const brain = s.subs.length === 1 ? s.subs[0] : s.subs.includes(s.brain) ? s.brain : '';
        ob.set({ brain });
        await obSave({ subs: s.subs, ...(brain ? { brain } : {}) });
        break;
      }
      case 'main':
        await obSave({ brain: s.brain });
        break;
      case 'me':
        await obSave({ name: s.me.realname.trim().slice(0, 20), profile: s.me });
        break;
      case 'agent':
        await obSave({ assistant: s.assistant.trim(), answer: s.answer });
        break;
      case 'phone':
        if (phone?.chosen()) await phone.save();
        break;
      case 'done':
        await obFinish();
        return;
      default:
        break;
    }
    if (ob.get().step === s.step) obGo(1);   // pressed Back while saving: stay where the user went
  } catch (err) {
    showToast(t('저장 실패: ') + (err as Error).message);
  } finally {
    ob.set({ busy: false });
  }
}

// The last step: onboarded = true. Checking mode just closes the card and returns to the chat.
export async function obFinish(): Promise<void> {
  if (ob.get().preview) {
    ob.set({ active: false, preview: false });
    navigate(`c/${chats.get().current}`);
    return;
  }
  await obSave({ onboarded: true });
  ob.set({ active: false });
}

// Language on the first card (classic L1614-1615): save, tell the shell, reload.
export async function obPickLang(v: Lang): Promise<void> {
  if (v === LANG) return;
  saveLang(v);
  try {
    await obSave({ lang: v });
  } catch { /* the page reloads in the language it saved on this machine */ }
  nativeSetLang(v);
  location.reload();
}

// Profile photo: crop the middle square to 256 px JPEG and upload it (classic pickPhoto, L1843-1861).
export function obPickPhoto(): void {
  if (ob.get().preview) return;   // checking mode does not change the owner's photo
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/*';
  inp.onchange = () => {
    const f = inp.files?.[0];
    if (!f) return;
    const img = new Image();
    const url = URL.createObjectURL(f);
    img.onload = async () => {
      const n = Math.min(img.naturalWidth, img.naturalHeight);
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 256;
      cv.getContext('2d')?.drawImage(img, (img.naturalWidth - n) / 2, (img.naturalHeight - n) / 2, n, n, 0, 0, 256, 256);
      URL.revokeObjectURL(url);
      const blob = await new Promise<Blob | null>(r => cv.toBlob(r, 'image/jpeg', 0.9));
      if (!blob) return;
      try {
        const d = await uploadProfilePhoto(blob);
        settings.set(st => ({ data: st.data ? { ...st.data, photo: d.photo } : st.data }));
      } catch (err) {
        showToast(t('사진 변경 실패: ') + (err as Error).message);
      }
    };
    img.onerror = () => showToast(t('이 사진을 열 수 없음'));
    img.src = url;
  };
  inp.click();
}

// Obsidian vault (classic openObsidian, L1481-1484): the Mac and Windows apps open it themselves; the web opens the URL.
export async function obOpenObsidian(): Promise<void> {
  let info: Awaited<ReturnType<typeof getInfo>>;
  try {
    info = await getInfo();
  } catch (e) {
    showToast(e instanceof Error ? e.message : t('오류'));   // not "connected" when nothing opened
    return;
  }
  if (isNativeApp) nativeOpenObsidian(info.vaultHost || info.vault);
  else location.href = info.obsidian ? `obsidian://open?vault=${info.obsidian}` : `obsidian://open?path=${encodeURIComponent(`${info.vault}/wiki/index.md`)}`;
  ob.set({ obsidian: true });
}

export function obMacPerm(action: 'open' | 'check'): void {
  nativeMacPerm(action);
}

// Place step: the app opens a folder picker, moves the app folder or the vault there and restarts the brain.
// Checking mode only shows the paths (moving would change the owner's install).
export function obPickPlace(what: 'home' | 'vault'): void {
  const s = ob.get();
  if (s.preview || !s.place || s.place.moving) return;
  try { sessionStorage.setItem(OB_RESUME, 'place'); } catch { /* no storage */ }
  nativePlace(what);
}

// The app's answer (risePlace): new paths, a move that started or ended, or why it could not move.
export function obPlaceAnswer(v: { home?: string; vault?: string; user?: string; moving?: string; error?: string }): void {
  const cur = ob.get().place;
  if (!v.home && !cur) return;
  const moving = v.moving === 'home' || v.moving === 'vault' ? v.moving : v.moving === 'busy' ? (cur?.moving ?? '') : '';
  const place: ObPlace = { home: v.home ?? cur?.home ?? '', vault: v.vault ?? cur?.vault ?? '', user: v.user ?? cur?.user ?? '', moving };
  ob.set({ place });
  if (!moving) {
    try { sessionStorage.removeItem(OB_RESUME); } catch { /* no storage */ }
  }
  if (v.error) showToast(v.error);
}
