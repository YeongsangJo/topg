"""NOCA 막대의 화면: 진짜 두뇌가 내주는 진짜 화면을 보이지 않는 Chrome으로 열어 사람처럼 누르고 씀.
가짜는 바깥 둘뿐: Mac 앱(화면이 보내는 말을 적어 둠)과 Claude 로그인. 설치된 NOCA는 프로그램이 없는 빈 것이라, 맡긴 일은 켜다가 실패함.
cd brain && uv run --frozen --with playwright python tests/test_noca_bar.py [시험 이름만 골라서]
못 잡는 것: Mac 창 자체 (app/tests). UI_DIST: 다른 곳에 빌드한 화면으로"""
import json, os, pathlib, socket, sys, tempfile, threading, time

TMP = pathlib.Path(tempfile.mkdtemp(prefix="topg-bar-"))
for d in ("home", "vault", "data", "n"):
    (TMP / d).mkdir()
with socket.socket() as s:
    s.bind(("127.0.0.1", 0))
    PORT = s.getsockname()[1]
os.environ.update(HOST_HOME=str(TMP), RISE_VAULT=str(TMP / "vault"), RISE_DATA=str(TMP / "data"), RISE_HOME=str(TMP), RISE_NATIVE="1", HOME=str(TMP / "home"), TOPG_NOCA_HOME=str(TMP / "n"),
                  RISE_PORT=str(PORT), RISE_BRAIN_PORT=str(PORT), RISE_LANG="en")
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import uvicorn
from playwright.sync_api import sync_playwright
from topg import app, chats, noca

if not noca.OK:
    print("Apple 칩 Mac에서만"); sys.exit(0)
(TMP / "n/ready.json").write_text(json.dumps({"rev": noca.REV}))
chats.connected = lambda: ["claude"]
if os.environ.get("UI_DIST"):
    app.UI = pathlib.Path(os.environ["UI_DIST"])
MAC_APP = "window.told = []; window.webkit = {messageHandlers: {rise: {postMessage: m => window.told.push(m)}}}"


def open_bar(browser):
    page = browser.new_page(viewport={"width": 480, "height": 420})
    page.add_init_script(MAC_APP)
    page.goto(f"http://127.0.0.1:{PORT}/noca-bar")
    page.get_by_role("textbox").wait_for()
    return page


def test_clicking_an_empty_place_keeps_the_cursor_in_the_box(browser):
    page = open_bar(browser)
    page.get_by_text("It uses the mouse and keyboard itself").click()
    page.keyboard.type("open my notes")
    assert page.get_by_role("textbox").input_value() == "open my notes"


def test_esc_closes_the_bar_after_a_click_on_the_result(browser):
    page = open_bar(browser)
    page.keyboard.type("tidy my Desktop")
    page.keyboard.press("Enter")
    page.get_by_text("Could not finish").click()
    page.keyboard.press("Escape")
    assert {"kind": "bar", "action": "hide"} in page.evaluate("window.told")


server = uvicorn.Server(uvicorn.Config(app.app, host="127.0.0.1", port=PORT, log_level="error"))
threading.Thread(target=server.run, daemon=True).start()
while not server.started:
    time.sleep(0.05)
failed = 0
with sync_playwright() as p:
    chrome = p.chromium.launch(channel="chrome", headless=True)
    for name, test in [(k, v) for k, v in globals().items() if k.startswith("test_")]:
        if sys.argv[1:] and name not in sys.argv[1:]:
            continue
        try:
            test(chrome)
            print("ok  ", name, flush=True)
        except Exception as e:
            failed += 1
            print("FAIL", name, "-", f"{type(e).__name__}: {e}".strip().splitlines()[0][:200], flush=True)
    chrome.close()
server.should_exit = True
sys.exit(bool(failed))
