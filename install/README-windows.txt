Installing TOP G (Windows)

1. Right-click the zip file > "Extract All" first, then double-click TOP G Setup.bat in the extracted folder.
   - If a "Windows protected your PC" window appears: click "More info" > "Run anyway".
   - Permission windows (User Account Control) appear a few times. Click [Yes] (they install WSL2 and Docker).
   - If WSL2 is turned on for the first time, setup asks to restart at the end. Press Y; after the restart
     TOP G opens by itself and finishes the rest.
2. When setup is done, the TOP G window opens. Follow the first steps:
   pick your AI subscriptions -> main brain -> sign in to each -> your name and photo -> your assistant's name
   -> connect your tools -> phone (optional)
3. Open TOP G any time from the shortcut on the Desktop or in the Start menu. The Obsidian button at the top right
   opens the memory graph.
4. Closing the window stops TOP G and its brain (inside Docker). Opening it starts them again.

Voice: press Ctrl+Alt+Space, talk, then press it again or Enter to send (change the keys in Settings > Voice).
  The first time, the speech-to-text engine (about 600 MB) downloads once.
Side panel: Ctrl+J. It has a browser and a terminal (PowerShell) inside the app.
PC control: the assistant can see, click and type in apps on this PC. It asks every time before it clicks or types.

You need: Windows 10 (22H2) or 11, a PC with virtualization turned on, internet, and at least one Claude, ChatGPT
or Gemini subscription.
TOP G files live in %USERPROFILE%\TOP G and the app in %LOCALAPPDATA%\Programs\TOP G. Memory (vault) and chats (data)
stay on this computer only.
