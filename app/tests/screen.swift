// 실제 화면에서 진짜 마우스로 NOCA 막대를 눌러 봄: ./app/test.sh screen
// 화면 밖에서는 못 잡는 것만: 다른 앱과 섞여 쓸 때. TOP G를 켜 두고, NOCA가 설치되어 있고, 이 터미널에 손쉬운 사용이 허용되어 있어야 함.
// 8초 동안 아무도 Mac을 만지지 않으면 시작하고, 사람이 만지면 바로 멈춤. 글을 쓰지 않으므로 NOCA에게 일이 가지 않음
import AppKit

func stop(_ why: String, _ code: Int32) -> Never { print(why); exit(code) }

// ---------- 사람 ----------
var touched = Date(), touches = 0   // 만든 프로세스가 없는(0) 입력이 사람의 것
let watched: CGEventMask = [CGEventType.keyDown, .leftMouseDown, .rightMouseDown, .mouseMoved, .scrollWheel, .leftMouseDragged].reduce(0) { $0 | (1 << $1.rawValue) }
guard let tap = CGEvent.tapCreate(tap: .cghidEventTap, place: .headInsertEventTap, options: .listenOnly, eventsOfInterest: watched, callback: { _, _, e, _ in
    if e.getIntegerValueField(.eventSourceUnixProcessID) == 0 { touched = Date(); touches += 1 }
    return Unmanaged.passUnretained(e)
}, userInfo: nil) else { stop("이 터미널에 손쉬운 사용을 허용해야 함", 2) }
CFRunLoopAddSource(CFRunLoopGetMain(), CFMachPortCreateRunLoopSource(nil, tap, 0), .commonModes)
var started = false

func rest(_ s: Double) {
    let end = Date().addingTimeInterval(s)
    while Date() < end {
        RunLoop.main.run(until: Date().addingTimeInterval(0.02))
        if started && touches > 4 { stop("멈춤: 사람이 Mac을 만졌음", 3) }
    }
}
func wait(_ s: Double, until done: () -> Bool) -> Bool {
    let end = Date().addingTimeInterval(s)
    while !done() && Date() < end { rest(0.1) }
    return done()
}

// ---------- 손 ----------
func mouse(_ t: CGEventType, _ p: CGPoint) { CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap) }
func click(_ p: CGPoint) { mouse(.mouseMoved, p); rest(0.25); mouse(.leftMouseDown, p); rest(0.06); mouse(.leftMouseUp, p); rest(0.2) }

// ---------- 눈 ----------
guard let topg = NSRunningApplication.runningApplications(withBundleIdentifier: "local.rise.friends").first else { stop("TOP G를 먼저 켜야 함", 2) }
func value<T>(_ e: AXUIElement, _ name: String) -> T? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v as? T : nil }
func frame(_ e: AXUIElement) -> CGRect {
    var p: CFTypeRef?, s: CFTypeRef?, r = CGRect.zero
    guard AXUIElementCopyAttributeValue(e, kAXPositionAttribute as CFString, &p) == .success, AXUIElementCopyAttributeValue(e, kAXSizeAttribute as CFString, &s) == .success else { return r }
    AXValueGetValue(p as! AXValue, .cgPoint, &r.origin)
    AXValueGetValue(s as! AXValue, .cgSize, &r.size)
    return r
}
func find(_ e: AXUIElement, _ depth: Int = 0, _ wanted: (AXUIElement) -> Bool) -> AXUIElement? {
    if wanted(e) { return e }
    guard depth < 45 else { return nil }
    for c in (value(e, kAXChildrenAttribute) as [AXUIElement]?) ?? [] { if let hit = find(c, depth + 1, wanted) { return hit } }
    return nil
}
func bar() -> CGRect? {   // 화면에 떠 있는 막대
    let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
    return all.filter { $0[kCGWindowOwnerPID as String] as? pid_t == topg.processIdentifier && $0[kCGWindowLayer as String] as? Int == 25 }
        .compactMap { ($0[kCGWindowBounds as String] as? NSDictionary).flatMap { CGRect(dictionaryRepresentation: $0) } }.first { $0.width == 480 }
}
func front() -> String { NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "" }

func openBar() {
    if bar() != nil { return }
    topg.activate()
    _ = wait(5) { front() == "local.rise.friends" }
    var button: AXUIElement?
    _ = wait(8) {
        button = find(AXUIElementCreateApplication(topg.processIdentifier)) { value($0, kAXRoleAttribute) == "AXCheckBox" && ((value($0, kAXDescriptionAttribute) as String?) ?? "").contains("NOCA") }
        return button != nil
    }
    guard let button else { stop("NOCA 단추가 없음 (설치되어 있는지, 옆 목록이 열려 있는지)", 2) }
    click(CGPoint(x: frame(button).midX, y: frame(button).midY))
    guard wait(4, until: { bar() != nil }) else { stop("FAIL the button opens the bar", 1) }
}

// ---------- 시험 ----------
print("8초 동안 Mac을 만지지 않으면 시작함")
let begun = Date()
while Date().timeIntervalSince(touched) < 8 { rest(0.2); if Date().timeIntervalSince(begun) > 90 { stop("시작하지 못함: 계속 쓰는 중", 3) } }
started = true
touches = 0
let before = NSWorkspace.shared.frontmostApplication

openBar()
NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first?.activate()
guard wait(5, until: { front() == "com.apple.finder" }), let place = bar() else { stop("Finder를 앞에 두지 못함", 2) }
click(CGPoint(x: place.maxX - 25, y: place.minY + 28))   // × 단추
let ok = wait(2) { bar() == nil }
print(ok ? "ok  " : "FAIL", "one click on a button of the bar works while another app is in front")

if !ok { click(CGPoint(x: place.maxX - 25, y: place.minY + 28)) }   // 막대를 띄운 채 두지 않음
before?.activate()
exit(ok ? 0 : 1)
