// NOCA 막대의 Mac 창(Popout)을 화면에 띄우지 않고 시험. ./app/test.sh
// 가짜는 macOS가 하는 일뿐: 창을 끌고 다니는 것(performDrag)과 마우스 단추의 상태(held).
// 못 잡는 것: 다른 앱과 섞여 쓸 때 (첫 클릭, 글자가 어느 앱으로 가는가). 띄우지 않은 창에는 클릭이 안쪽 화면까지 가지 않음: screen.swift
import AppKit
import WebKit

let delegate = App()   // TOPG.swift 가 이 이름을 씀. 켜지는 않음
_ = NSApplication.shared.setActivationPolicy(.prohibited)

final class Page: NSObject, WKScriptMessageHandler, WKUIDelegate {
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {}
}

final class Bar: Popout {
    var moved: [NSEvent.EventType] = []
    override func performDrag(with event: NSEvent) { moved.append(event.type) }
}

func bar() -> Bar { Bar(page: URL(string: "about:blank")!, handler: Page()) }

func mouse(_ t: NSEvent.EventType, _ w: NSWindow) -> NSEvent {
    NSEvent.mouseEvent(with: t, location: NSPoint(x: 20, y: 10), modifierFlags: [], timestamp: 0, windowNumber: w.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)!
}

var failed = 0
func test(_ name: String, _ ok: () -> Bool) {
    let good = ok()
    print(good ? "ok  " : "FAIL", name)
    if !good { failed += 1 }
}

test("a press moves the bar even when other events came in between") {
    let b = bar()
    b.held = { true }
    b.sendEvent(mouse(.leftMouseDown, b))
    b.sendEvent(mouse(.mouseMoved, b))
    b.drag()
    return b.moved == [.leftMouseDown]
}

exit(failed == 0 ? 0 : 1)
