# Installing TOP G (instructions for AI agents)

You are an AI agent asked to install TOP G for the user. Follow these steps exactly. Do not build from source.

## Mac

1. Check the machine: `uname -m` must print `arm64` (Apple chip) and `sw_vers -productVersion` must be 14 or higher.
   If not, stop and tell the user TOP G needs an Apple-chip Mac with macOS 14 or later.
2. Run, in the user's Terminal or your shell:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/YeongsangJo/topg/main/install/install.sh | bash
   ```

   It downloads `TOP-G-Mac-AppleSilicon.zip` from this repository's latest GitHub Release, puts
   `TOP G.app` in `~/Applications`, and opens it. It needs no `sudo`, no Docker and no password. If an older TOP G is open,
   it is closed and replaced; the user's data in `~/TOP G` is kept.
3. Tell the user: TOP G is open; follow its first-run screens (choose AI subscriptions, sign in to each, profile,
   assistant name, tools). Each AI sign-in happens in the official program's own login page; never ask for passwords.
   The first Claude or Gemini sign-in first downloads Claude Code (from Anthropic) or Antigravity (from Google) into
   `~/TOP G/tools`; the sign-in window shows the progress.

**Fresh start.** Only if the user asks to start over: quit TOP G, move `~/Applications/TOP G.app` and `~/TOP G` to the
Trash (this deletes their chats and memory), then run step 2.

## Windows

1. Run, in the user's PowerShell (not as administrator):

   ```powershell
   irm https://raw.githubusercontent.com/YeongsangJo/topg/main/install/install.ps1 | iex
   ```

   It downloads `TOP-G-Windows.zip` from this repository's latest GitHub Release into a temporary folder, runs the setup
   inside it, and deletes the temporary folder afterwards.
2. It needs no Docker, no WSL and no restart. Windows may show one administrator prompt for the Microsoft Visual C++ runtime
   (voice typing only); the user may click No. TOP G opens by itself. Coming from an older Docker-based version, chats and
   memory stay, and the user signs in to each AI once more. Docker Desktop itself is not removed.

## After installing

- Google and Slack need the user's own login app; inside TOP G, Plugins › Google (or Slack) › Connect shows the steps,
  and the built-in `connect-google` / `connect-slack` skills walk through them. Do not create these apps for the user
  without them watching; they must sign in to their own Google Cloud and Slack accounts.
- Uninstall: Settings › Data controls › Delete TOP G. It moves the app, its caches and the Mac agent computer to the Trash (Windows: the Recycle Bin, plus containers an older Docker-based version left). Tick "Also delete chats and memory" to remove the TOP G folder too. A memory vault you picked outside the TOP G folder stays.
