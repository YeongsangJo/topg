---
name: connect-phone
label: 전화 연결하기
description: Connect real phone calls (US numbers only) through Bland with one login, using connect_phone, so you can call the user's US mobile and, with Bland's Agent Phone Plan, get your own US number they can call. Use when the user wants phone calls set up.
---

# 전화 연결하기 (미국 번호, Bland)

Goal: you can call the user's US mobile, and with your own US number they can call you. Korean or other non-US numbers are not
supported. Only one account is needed (Bland); no Twilio.

0. Ask for the user's own US mobile number (+1…) if the message didn't include it.
1. Call connect_phone with to = their number. Show the link it returns as a clickable link, in one or two lines:
   open it, sign up or log in to Bland, check the code, approve. To get your own number, choose 'Agent Phone Plan'
   ($9.99 the first month, then $19.99/month, unlimited US calls). They pay themselves; free credits work too but then
   you can only call out and have no number of your own.
2. RISE receives the key by itself when they approve. You never see or ask for keys. Don't open the link yourself.
3. When they say it's done, tell them to check Settings › 전화: your phone number is shown there, and 시험 전화 places a test call.
   If the login expired (15 minutes), call connect_phone again.
