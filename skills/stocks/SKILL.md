---
name: stocks
label: 주식 자료
description: Market data and a plain-language read for stock tickers (US, Korea, Japan, HK, China). Use for 주식, 종목 분석, 주가, /stocks AAPL.
---

# 주식 자료

1. Run `rise-stocks <TICKER> [<TICKER>…]` with Bash. Ticker forms: US `AAPL`; Korea `005930.KS` (KOSPI) or `247540.KQ` (KOSDAQ); Japan `7203.T`; Hong Kong `0700.HK`; mainland China six digits `600519`. A bare six-digit number means a mainland China stock, so always add `.KS` or `.KQ` for Korean ones. It returns JSON: recent daily prices with moving averages, a live quote and fundamentals, with the data source named.
2. For news and events use WebSearch (company name + recent news); check the dates.
3. Write one short card per ticker: what happened recently (price, trend against the 5/10/20-day averages, volume), key numbers, notable news with links, risks to watch. Name the data source and the date of the latest price.
4. This is information, not advice: never tell the user to buy, sell or hold, never give position sizes or target prices as recommendations, and end with one line saying so. If a field is missing or a source failed, say "no data" instead of guessing.
