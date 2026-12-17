// Open the memory folder in Obsidian (classic openObsidian L1479-1484). The header button (WP E, PARITY E38) runs it.
// Mac and Windows apps: the native shell gets the vault path as seen on this computer. Web: an obsidian:// link.
import { getInfo } from '../../api/endpoints';
import { isNativeApp } from '../../config';
import { nativeOpenObsidian } from '../../bridge/native';
import { registerHeaderAction } from '../../shell/headerActions';
import { showToast } from '../../components/Toast';

export async function openObsidian(): Promise<void> {
  try {
    const info = await getInfo();
    if (isNativeApp) {
      nativeOpenObsidian(info.vaultHost || info.vault);
      return;
    }
    location.href = info.obsidian
      ? `obsidian://open?vault=${info.obsidian}`
      : `obsidian://open?path=${encodeURIComponent(info.vault + '/wiki/index.md')}`;
  } catch (e) {
    showToast(e instanceof Error ? e.message : String(e));
  }
}

// Registered when this module loads (SettingsPage imports it, so the app has it from the start).
registerHeaderAction('obsidian', { run: () => void openObsidian() });
