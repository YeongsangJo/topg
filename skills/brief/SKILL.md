---
name: brief
label: 브리핑
description: Daily briefing: the user's projects and work, conversations, deadlines, news in their field. Use when asked for 브리핑, 오늘 정리, what changed.
---

# 브리핑

Focus on the projects, work and people that memory says matter most to the user.

1. Development: run `rise-changes` (recent commits of every Desktop repo and recently changed files, read-only).
2. Work files: look into the folders of those projects on the Desktop for what changed, plans, deadlines and people.
3. Web, where it helps: news about their field, companies or people they care about. Make sure results are really about
   them; drop same-name results.
4. Read today's and yesterday's chat logs (raw/chats in the memory folder), the user's new notes (raw/notes), and any deadlines or todos in the wiki.
5. Watchlist: if memory lists stocks the user follows, run `rise-stocks <tickers>` and add a 관심 종목 section (price, change, one line each; information only, never buy or sell advice).
6. Do not repeat yourself: read the previous briefing in raw/chats and leave out items already reported unless something changed (then say what changed).
7. Say what you could not read: end with one line naming any source that failed or was skipped, instead of leaving it out silently.
8. Answer with short sections, a few bullets each (one per project, then 할 일·마감, 소식, 대화).
   Lead with the single most important item.
