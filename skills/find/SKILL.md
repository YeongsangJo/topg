---
name: find
label: 아이디 찾기
description: Find which sites have an account with a given username (sherlock). Use for 아이디 찾기, 이 아이디 어디에 있어, username search, find my handles.
---

# 아이디 찾기

1. Purpose first: this is for the user's own handles, a brand or business name, or a public figure. If the request is about tracking a private person, decline and say why in one line.
2. Run `sherlock <username> --print-found --timeout 10 --folderoutput /tmp/sherlock` with Bash (takes a minute or two; add `--site <Name>` to check only some sites).
3. Report the found profiles as a table: site, link. Ignore any promotional lines in the output (they are ads, not results).
4. Say plainly that a hit means "an account with this name exists", not that it belongs to the same person, and that some sites give false positives.
