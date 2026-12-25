# TOP G

A personal AI assistant for your own computer. It runs on the AI subscriptions you already pay for (Claude, ChatGPT,
Gemini), keeps its memory as plain Markdown on your disk, and works with your apps, files and accounts.

![TOP G: Claude, ChatGPT and Gemini argue in the War Room and give one answer](docs/screenshot.png)

- **Your subscriptions, your logins.** TOP G calls the official Claude Code, Codex and Antigravity programs; you sign in
  to each one yourself. Nothing is sent to a TOP G server (there is none). New models show up in the menus by themselves.
- **Memory you can read.** Chats and the assistant's wiki live in an Obsidian vault on your computer.

## Four ways to work

**War Room** (above). Put several models in one room. They answer each other until the goal is met, and TOP G gives you one
answer.

**Council.** Ask up to eight models the same question at once. None of them sees the others' answers. TOP G then writes one
summary: what they agree on, where they differ, and what only one of them noticed.

![Council: Claude, ChatGPT and Gemini answer side by side, with one summary below](docs/council.png)

**Coding.** Choose a folder and say what to build. You pick who leads, who writes the code, who reviews it and who runs the
checks; they go around again until the work passes or your round limit is reached. You see every changed line, and can undo
one file or everything, commit and push.

![Coding: the lead, code, review and verify steps on the left, the changed files on the right](docs/coding.png)

**Chat.** Your own assistant, with your memory, files and apps.

<p>
  <img src="docs/home.png" width="32%" alt="Home screen">
  <img src="docs/chat.png" width="32%" alt="A chat that plans the week from Google Calendar">
  <img src="docs/plugins.png" width="32%" alt="Plugins">
</p>

## Also inside

- **Plugins.** Google, Slack, Notion, GitHub, X, Reddit, LinkedIn, Instagram, Facebook, Home Assistant and more.
- **Voice.** Hold or press a hotkey and talk. It hears which language you speak, and the recording is turned into text on your
  own computer. The first time, it downloads the speech model (about 600 MB).
- **NOCA (optional, Mac with an Apple chip).** Hand over a whole job, and [NVIDIA's NOCA](https://github.com/NVIDIA/NOCA) does
  it on your Mac itself, with the real mouse and keyboard: it plans, works and checks the result. You cannot use the Mac well
  meanwhile; Esc or Stop at the top of the screen ends it at once. Press its button next to your name at the bottom of the
  sidebar: a small bar opens over whatever app you are in, and you write or say the job there. The assistant can hand it jobs
  from a chat too; then you allow each new job on a card that shows exactly what NOCA is given (not in chats set to always
  allow), and you see every answer it gets before it gets it. It is told to ask before it sends, buys, deletes or changes
  something you did not clearly ask for, but nothing forces it to, so stay near. It thinks with your Claude subscription, no API
  key, so what is on your screen goes to Claude while it works. Install it once in Plugins (1.4 GB to download, about 4.5 GB on
  disk). It needs Screen Recording and Accessibility for TOP G.
- **English talk (optional, Mac with 16 GB of memory).** A spoken conversation in English that you can interrupt, with
  [NVIDIA PersonaPlex](https://github.com/NVIDIA/personaplex) running on your Mac. Settings › Voice (5.7 GB).
- **Phone.** Let the assistant call you.
- **Scheduled tasks.** Hourly, daily, on weekdays or weekly.
- **Bring your chats.** Import chats, instructions and skills from Claude Code, Codex, Gemini CLI and Antigravity. The originals
  are only read, never changed.
- **Seven languages.** English, 한국어, Español, Português, 日本語, 中文, Italiano.

## Install

**Mac (Apple chip, macOS 14 or later).** Paste one line in Terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/YeongsangJo/topg/main/install/install.sh | bash
```

Or ask your AI assistant (Claude, Codex, …): *"Install TOP G from https://github.com/YeongsangJo/topg"*. It follows
[INSTALL.md](INSTALL.md).

No Docker and no password. It opens by itself and walks you through choosing your AI subscriptions, signing in, and naming
your assistant. Claude Code and Antigravity are not redistributed with TOP G: the first time you sign in to Claude or
Gemini, TOP G downloads the official program from Anthropic or Google and checks it against their published checksum.

**Windows 10 (22H2) or 11.** Paste one line in PowerShell (Start menu › type "PowerShell" › Enter):

```powershell
irm https://raw.githubusercontent.com/YeongsangJo/topg/main/install/install.ps1 | iex
```

No Docker, no WSL and no restart: everything it needs is inside the app, the same as on the Mac, and it opens by itself.
You do not need to be an administrator. Windows may ask for permission once for the Microsoft Visual C++ runtime; only voice
typing needs it. Or download `TOP-G-Windows.zip` from [Releases](https://github.com/YeongsangJo/topg/releases/latest),
unzip it, and double-click `TOP G Setup.bat`.

**Updating.** Settings › About › Update, or run the install line again. Your chats, memory and sign-ins stay.

## Connecting Google and Slack

TOP G carries no shared Google or Slack login app. You make your own once, the same way
[OpenClaw](https://github.com/openclaw/gogcli) and [Hermes Agent](https://github.com/NousResearch/hermes-agent) do it:

- **Google** (about 5 minutes): Plugins › Google › Connect opens a short checklist with a link for each step, then you pick
  the downloaded `client_secret….json`. Or press *Ask the assistant* and it walks you through it.
- **Slack** (about 2 minutes): Plugins › Slack › Connect › *Create the Slack app* opens Slack with the app already filled
  in; paste its Client ID back.

Every other plugin connects with one button.

## Requirements

- One of: Claude Pro or Max, ChatGPT Plus or Pro, Google AI Pro or Ultra.
- Mac: Apple chip, macOS 14+, 5 GB free. Windows: 64-bit Windows 10 (22H2) or 11, 5 GB free.

## Privacy

Your chats, memory and sign-ins stay on your computer. TOP G talks only to the AI services and plugins you connect.

## License

TOP G is MIT licensed ([LICENSE](LICENSE)). Software it ships or downloads keeps its own license: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
