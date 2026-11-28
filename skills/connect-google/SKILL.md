---
name: connect-google
description: Walk the user through making their own Google login app (OAuth client) so the Google plugin (Gmail, Drive, Calendar, Docs, Sheets, Slides, Contacts, Tasks) can connect. Use when the user wants to connect Google or the Google plugin says it needs a login app.
---

# Connect Google with the user's own login app

This program carries no shared Google login app. Each user makes one in their own Google Cloud account, once, about 5 minutes.
The app stays private to them: Google shows it only to the people who sign in with it.

Go one step at a time. Give the link, say what to click in plain words, and wait until the user says it is done before
the next step. Never ask for passwords. The user does every click; do not fill Google Cloud forms for them.

1. **Make a project.** Open https://console.cloud.google.com/projectcreate , name it anything (for example the assistant's
   name), press Create. Make sure that project is selected at the top of the page afterwards.
2. **Turn on the APIs.** Open
   https://console.cloud.google.com/flows/enableapi?apiid=gmail.googleapis.com,drive.googleapis.com,calendar-json.googleapis.com,docs.googleapis.com,sheets.googleapis.com,slides.googleapis.com,people.googleapis.com,tasks.googleapis.com
   and press Next, then Enable.
3. **Consent screen.** Open https://console.cloud.google.com/auth/overview and press Get started. App name: anything.
   Support email: their email. Audience: External. Contact email: their email. Agree and Create.
4. **Publish it** (otherwise Google signs them out every 7 days). Open https://console.cloud.google.com/auth/audience ,
   press Publish app, then Confirm. It does not need Google's review for their own use.
5. **Make the client.** Open https://console.cloud.google.com/auth/clients/create . Application type: **Desktop app**.
   Name: anything. Create, then **Download JSON**.
6. **Give it to the program.** Plugins › Google › Connect opens "Google 연결 준비". Press 파일 고르기 and choose the
   downloaded file (named like `client_secret_….json`). The Google sign-in page opens.
7. **Sign in.** Google warns that the app is not verified because it is their own new app: press Advanced, then
   Go to (app name), then allow every box. When the plugin shows the account, it is done.

If something fails: "access blocked" or a 403 means step 4 was skipped or the wrong project was selected in step 2;
"redirect_uri_mismatch" means the client is not a Desktop app (make a new Desktop client, step 5).
