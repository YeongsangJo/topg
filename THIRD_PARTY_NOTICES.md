# Third-party notices

TOP G itself is MIT licensed (see [LICENSE](LICENSE)). It ships or uses the software below, each under its own license.
Each license text travels with the component (the path in the last column) unless noted.

## Shipped in the Mac app (`runtime-mac-arm64`)

| Component | License | Where the license is |
|---|---|---|
| Python 3.12 (python-build-standalone) | PSF-2.0 and the licenses of its bundled libraries | `python/lib/python3.12/LICENSE.txt` |
| Node.js 22 | MIT and the licenses of its bundled libraries | `node/LICENSE` |
| Codex CLI (OpenAI) | Apache-2.0 | https://github.com/openai/codex |
| ripgrep | MIT / Unlicense | https://github.com/BurntSushi/ripgrep |
| agent-browser (Vercel Labs) | Apache-2.0 | https://github.com/vercel-labs/agent-browser |
| Python packages in `site/` (FastAPI, Claude Agent SDK, MuJoCo, markitdown and others) | MIT, BSD, Apache-2.0, PSF, MPL-2.0 (certifi), ZPL-2.1 (zope.interface) | each package's `*.dist-info/` folder |
| whisper.cpp (speech to text) | MIT | `LICENSE-whisper.cpp.txt` in the app |
| xterm.js | MIT | `app/term/LICENSE-xterm` |
| noVNC | MPL-2.0 | `brain/topg/novnc/COPYRIGHT` |
| React, StyleX, Astryx (Meta) in `brain/topg/ui-dist` | MIT | https://github.com/facebook/react, https://github.com/facebook/stylex, https://github.com/meta/astryx |
| Audiowide font by Astigmatic (renamed `TopG Display` / `topg-display.ttf`: stretched 1.3x wide, lowercase drawn as capitals, hinting removed) | SIL OFL 1.1 | `brain/topg/fonts/LICENSE-audiowide-OFL.txt` |

## Also shipped in both apps (Mac and Windows)

| Component | License | Where the license is |
|---|---|---|
| GitHub CLI | MIT | https://github.com/cli/cli/blob/trunk/LICENSE |
| daily_stock_analysis (data part only) | MIT | `runtime/extras/dsa/LICENSE` |
| sherlock, agent-reach and the stock-data packages | MIT, BSD, Apache-2.0 and others | each package's `*.dist-info/` folder in `runtime/extras/` |

## Shipped in the Windows app only (`runtime-win-x64`)

The Windows app has the same parts as the Mac table above in their Windows builds, plus:

| Component | License | Where the license is |
|---|---|---|
| Git for Windows 2.56.1 (bash, git, GNU tools), unmodified | GPL-2.0 and the licenses of its parts | `runtime/git/LICENSE.txt`; source: https://github.com/git-for-windows/git/releases/tag/v2.56.1.windows.2 |
| pywinpty | MIT | `runtime/site/pywinpty-*.dist-info/` |
| psutil | BSD-3-Clause | `runtime/site/psutil-*.dist-info/` |

### FFmpeg (GPL)

The app includes an unmodified FFmpeg 9.0 program, inside the `imageio-ffmpeg` package
(`site/imageio_ffmpeg/binaries/`). That build is configured with `--enable-gpl`, so it is licensed under the
GNU General Public License v3.0. TOP G only runs it as a separate program and does not link to it.

- Source code: https://ffmpeg.org/releases/ffmpeg-9.0.tar.xz
- Build used: the macOS build that `imageio-ffmpeg` 0.8.1 downloads (https://github.com/imageio/imageio-ffmpeg)
- License: https://www.gnu.org/licenses/gpl-3.0.html

## Downloaded at first use, not shipped

Claude Code (Anthropic, all rights reserved) and Antigravity (Google, proprietary) are not redistributed. The first
Claude or Gemini sign-in downloads them from Anthropic or Google and checks the official checksum
(`brain/topg/clis.py`). Their use is governed by each company's own terms.

The voice model (Qwen3-TTS, Apache-2.0) is downloaded from Hugging Face the first time the app speaks.

### Only for people who turn them on (Mac)

**NOCA** (Plugins › NOCA) downloads these from their makers, at fixed versions with fixed checksums, into `~/.topg-noca`:

| Component | License | Where the license is |
|---|---|---|
| NOCA 0.0.2 (NVIDIA): CLI, agent image and Mac controllers | Apache-2.0, and the licenses of its parts (some GPL and LGPL programs in the controllers) | `~/.topg-noca/NOCA-LICENSE`, `NOCA-NOTICE`, `NOCA-THIRD-PARTY.txt` |
| OpenShell 0.1.4 (NVIDIA), downloaded by NOCA | Apache-2.0 | https://github.com/NVIDIA/OpenShell |
| Lima 2.3.2 | Apache-2.0 | https://github.com/lima-vm/lima |
| Colima 0.10.3 | MIT | https://github.com/abiosoft/colima |
| Docker CLI 29.10.2 | Apache-2.0 | https://github.com/docker/cli |
| cosign 3.1.3 | Apache-2.0 | https://github.com/sigstore/cosign |

TOP G changes two settings of NOCA's agent on your Mac after the download: it clears old screenshots, and starts at 18 MB
instead of 20 MB (`brain/topg/noca/__init__.py`, `CLEAR` and `CLEAR_AT`). The programs that control the Mac are run with a small
library of TOP G (`brain/topg/noca/loop.c`) that keeps them reachable from this Mac only and sets the size of their screenshots.

**English talk** (Settings › Voice) downloads into the `talk` folder of TOP G:

| Component | License | Where the license is |
|---|---|---|
| PersonaPlex-7B-v1 (NVIDIA), packed to 4 bits by [samttran](https://huggingface.co/samttran/personaplex-7b-v1-mlx-q4) | **Licensed by NVIDIA Corporation under the NVIDIA Open Model License**; built on Kyutai's Moshi (CC-BY-4.0) | `talk/LICENSE-NVIDIA-Open-Model-License.txt`, `talk/NOTICE` |
| MLX, NumPy, rustymimi, SentencePiece | MIT, BSD-3-Clause, MIT/Apache-2.0, Apache-2.0 | each package's `*.dist-info/` folder in `talk/site` |

The code that runs it (`brain/topg/talk/engine.py`, `model/`, parts of `server.py`, `ui/src/talk/worklets.js`) is from
[Goyaah](https://github.com/rawheel/goyaah) by Raheel Siddiqui, MIT, which adapts Kyutai's moshi_mlx, Apple's mlx-examples
and NVIDIA's PersonaPlex (all MIT): `brain/topg/talk/LICENSE-goyaah`.

## Bundled skills (`skills/`)

- Skills by Anthropic: Apache-2.0, `LICENSE.txt` in each folder; notices in `skills/THIRD_PARTY_NOTICES-anthropics.md`.
- Skills by Emil Kowalski (animation and design skills): MIT, `LICENSE.txt` in each folder.
- The other skills were written for TOP G and fall under its MIT license.

## Voices and logos

- Voice samples (`app/voice-ref/`) are synthetic voices made with Qwen3-TTS VoiceDesign (Apache-2.0). They are not
  recordings of a real person.
- Service logos (`brain/topg/icons/`) belong to their companies and are shown only to say which service a plugin
  connects to. Sources are listed in `brain/topg/icons/SOURCES.txt`. TOP G is not affiliated with or endorsed by them.
