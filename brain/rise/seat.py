"""에이전트 컴퓨터 자리 (Linux 한 대, Mac 한 대): 화면을 직접 조작(클릭·타이핑·키·끌기·스크롤·주소 열기·프로그램 띄우기)하는
대화는 한 번에 하나. 잡은 대화는 그 답이 끝날 때까지 갖고, 조작이 HOLD 초 없으면 저절로 풀림. 다른 대화는 그동안 기다림.
화면 보기(screenshot)·명령 실행(run)·에이전트 브라우저(대화마다 자기 탭)는 자리를 잡지 않음."""
import asyncio, time

HOLD = 120
_seats = {}            # "linux" | "mac" → {"chat": 대화 id, "t": 마지막 조작 시각}
_changed = asyncio.Event()


def holder(target):
    s = _seats.get(target)
    return s["chat"] if s and time.monotonic() - s["t"] < HOLD else None


async def take(target, chat, on_wait=None):
    """자리를 잡음 (이미 내 것이면 시각만 갱신). 다른 대화가 쓰는 중이면 풀릴 때까지 기다림. 기다린 초를 돌려줌."""
    chat = chat or "?"
    start = time.monotonic()
    while (h := holder(target)) and h != chat:
        if on_wait:
            await on_wait()
            on_wait = None
        _changed.clear()
        try:
            await asyncio.wait_for(_changed.wait(), 5)   # 풀리면 바로, 아니면 5초마다 HOLD가 지났는지 다시 봄
        except asyncio.TimeoutError:
            pass
    _seats[target] = {"chat": chat, "t": time.monotonic()}
    return round(time.monotonic() - start)


def release(chat):
    """대화의 답이 끝나면 그 대화가 잡은 자리를 모두 내놓음."""
    for k in [k for k, v in _seats.items() if v["chat"] == chat]:
        del _seats[k]
    _changed.set()


if __name__ == "__main__":   # 자체 확인: B는 A가 놓을 때까지 기다림
    async def demo():
        await take("linux", "A")
        order = []
        async def b():
            await take("linux", "B", on_wait=lambda: asyncio.sleep(0, order.append("B waits")))
            order.append("B has it")
        t = asyncio.create_task(b())
        await asyncio.sleep(0.2)
        assert order == ["B waits"] and holder("linux") == "A"
        release("A")
        await asyncio.wait_for(t, 2)
        assert order == ["B waits", "B has it"] and holder("linux") == "B"
        assert await take("mac", "A") == 0   # 다른 컴퓨터는 따로
        print("ok")
    asyncio.run(demo())
