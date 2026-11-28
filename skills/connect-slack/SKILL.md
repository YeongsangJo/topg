---
name: connect-slack
description: Walk the user through making their own Slack app so the Slack plugin can connect to their workspace. Use when the user wants to connect Slack or the Slack plugin says it needs a login app.
---

# Connect Slack with the user's own Slack app

This program carries no shared Slack app. Each user makes one for their own workspace, once, about 2 minutes.

Go one step at a time and wait for the user after each step. Never ask for passwords or tokens in chat.

1. **Open the setup.** Plugins › Slack › Connect opens "Slack 연결 준비". Press 열기 on "Slack 앱 만들기": Slack opens with
   the app already filled in (name, permissions, return address).
2. **Make the app.** Pick their workspace, press Next, then Create. If the workspace admin must approve apps, tell the user
   their admin has to allow it.
3. **Copy the Client ID.** In the new app: Basic Information › App Credentials › Client ID. Copy it.
4. **Give it to the program.** Paste the Client ID into the "Slack 연결 준비" box and press 연결. Slack's sign-in page opens:
   press Allow. When the plugin shows the workspace, it is done.

If Slack refuses the return address, check that OAuth & Permissions › Redirect URLs lists exactly the address shown
under the Client ID box in "Slack 연결 준비".
