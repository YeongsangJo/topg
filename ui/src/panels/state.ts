// Right-hand panel state (WP G). Files and Computer open one at a time. The Computer view URLs carry a password from the
// server: keep them in memory only, never log or display them.
import { createStore } from '../state/store';

export type VmOs = 'linux' | 'mac';

const OS_KEY = 'rise-vm-target';   // classic vmShow (L2430-2431): the same key, so the choice carries over

function readOs(): VmOs {
  let v: string | null = null;
  try { v = localStorage.getItem(OS_KEY); } catch { /* no storage */ }
  return v === 'mac' ? 'mac' : 'linux';
}

export const gState = createStore({
  filesOpen: false,
  filesAt: null as { path: string } | null,   // open Files at this folder (a new object each time it is asked)
  filesStarted: false,           // the /files iframe is created on the first open and kept after that (classic)
  vmOpen: false,
  vmStarted: false,              // the Computer iframe is created on the first open (classic sets vframe.src then)
  vmAvailable: false,            // header button shown only when /api/vm says available
  vmUser: false,                 // true = the user has taken over (shield off)
  vmView: '',                    // Linux computer view URL
  vmMac: '',                     // macOS computer view URL, '' when the Mac VM is not available
  vmLinux: true,                 // /api/vm linux: false in the build without Docker (only the Mac VM exists there)
  vmLinuxOn: true,              // /api/vm on: the Linux computer is running (off = its container is stopped)
  vmMacAvail: false,            // /api/vm mac.available: the Linux | Mac switch shows only with the Linux computer too (classic L2433)
  vmMacInstalled: null as boolean | null,   // the Mac VM exists on this Mac's disk (riseMacState). null = not known (web, or an older app)
  vmMacPartial: false,          // only downloaded pieces exist (an install that was cancelled or failed)
  vmOs: readOs(),
  native: { tab: '', open: false } as { tab: string; open: boolean },   // risePanel(tab, open) from the Mac app
});
