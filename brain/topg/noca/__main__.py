"""python -m topg.noca down: 앱이 꺼진 뒤 남아서 NOCA를 끔. remove: 모두 지움 (TOP G를 지울 때 앱이 부름)."""
import asyncio, sys

from topg import noca

act = sys.argv[1] if len(sys.argv) > 1 else ""
if act == "down":
    asyncio.run(noca.down())
elif act == "remove":
    asyncio.run(noca.remove())
    print("FAIL" if noca.ROOT.exists() else "DONE")
else:
    print(noca.view())
