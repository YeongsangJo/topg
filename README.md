# TOP G

A personal AI assistant for your own computer. It runs on the AI subscriptions you already pay for (Claude, ChatGPT,
Gemini), keeps its memory as plain Markdown on your disk, and works with your apps, files and accounts.

![TOP G: Claude, ChatGPT and Gemini argue in the War Room and give one answer](docs/screenshot.png)

- **Your subscriptions, your logins.** TOP G calls the official Claude Code, Codex and Antigravity programs; you sign in
  to each one yourself. Nothing is sent to a TOP G server (there is none).
- **Memory you can read.** Chats and the assistant's wiki live in an Obsidian vault on your computer.
- **War Room.** Put several models in one room and let them argue a goal out, or work alone with your assistant.
- **Plugins.** Google, Slack, Notion, GitHub, X, Reddit, LinkedIn, Instagram, Facebook, Home Assistant and more.
- **Voice and phone.** Talk with a hotkey; let the assistant call your phone.
- **Seven languages.** English, 한국어, Español, Português, 日本語, 中文, Italiano.

<p>
  <img src="docs/home.png" width="32%" alt="Home screen">
  <img src="docs/chat.png" width="32%" alt="A chat that plans the week from Google Calendar">
  <img src="docs/plugins.png" width="32%" alt="Plugins">
</p>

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
Windows may ask for permission once for the Microsoft Visual C++ runtime; only voice typing needs it. Or download `TOP-G-Windows.zip` from
[Releases](https://github.com/YeongsangJo/topg/releases/latest), unzip it, and double-click `TOP G Setup.bat`.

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
