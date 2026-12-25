// RISE Mac 앱: Docker 안의 RISE 두뇌(127.0.0.1:8765) 화면을 창에 띄움.
// 승인 요청은 Mac 알림으로, 단축키(기본 ⌃⌥Space, 메뉴 → 음성에서 변경)를 누른 채 말하면 음성으로 묻고 소리로 답을 듣고,
// Opus의 화면 조작(Peekaboo)은 이 앱이 Mac에서 대신 실행함. 만들기: ./app/build.sh
import AVFoundation
import Carbon
import Cocoa
import CommonCrypto
import CryptoKit
import SQLite3
import Contacts
import LocalAuthentication
import UserNotifications
import WebKit

var riseURL = URL(string: UserDefaults.standard.string(forKey: "riseURL") ?? "http://127.0.0.1:8765")!  // 다른 포트로 설치했으면 설치 프로그램이 적어 둠
// 앱 글자 영어판 (설정 → General → Language). 키는 한국어 그대로
let enUI: [String: String] = [
    "확인": "OK", "취소": "Cancel", "Chrome에서 로그인 가져오기…": "Import logins from Chrome…", "로그인 필요": "Sign-in required", "로그인": "Sign in", "아이디": "Username", "비밀번호": "Password",
    "저장한 비밀번호를 바꿀까요?": "Update the saved password?", "로그인 정보를 저장할까요?": "Save this login?", "바꾸기": "Update", "저장": "Save",
    "이번엔 안 함": "Not now", "이 사이트는 저장 안 함": "Never for this site", "더 보기": "More", "페이지에서 찾기": "Find on page",
    "찾기": "Find", "원래 크기": "Actual size", "저장된 비밀번호…": "Saved passwords…", "저장된 비밀번호": "Saved password", "저장된 비밀번호 복사": "copy a saved password",
    "이 사이트의 쿠키·데이터 지우기": "Clear cookies and data for this site", "모든 사이트의 쿠키·데이터 지우기": "Clear cookies and data for all sites",
    "인앱 브라우저의 모든 로그인이 풀립니다.": "This signs you out of every site in the in-app browser.", "지우기": "Clear",
    "설정…": "Settings…", "RISE 숨기기": "Hide RISE", "RISE 종료": "Quit RISE", "편집": "Edit", "실행 취소": "Undo",
    "다시 실행": "Redo", "오려두기": "Cut", "복사하기": "Copy", "붙여넣기": "Paste", "전체 선택": "Select All", "보기": "View",
    "목록 열기·닫기": "Toggle Sidebar", "채팅 검색": "Search Chats", "새 대화": "New Chat", "오른쪽 패널 열고 닫기": "Toggle Right Panel",
    "브라우저": "Browser", "터미널": "Terminal", "새로고침": "Reload", "Mac 조작 권한…": "Mac Control Permissions…", "이전 탭": "Previous Tab", "다음 탭": "Next Tab", "이전 대화": "Previous Chat", "다음 대화": "Next Chat", "확대": "Zoom In", "축소": "Zoom Out", "실제 크기": "Actual Size", "음성": "Voice", "음성 단축키": "Voice Shortcut", "듣는 중… 다시 누르거나 Enter로 보내기 · esc 취소": "Listening… press again or Enter to send · esc to cancel",
    "음성 설정…": "Voice Settings…", "윈도우": "Window", "닫기": "Close", "최소화": "Minimize", "듣는 중…": "Listening…",
    "받아쓰는 중…": "Transcribing…", "받아쓰기 실패": "Couldn't transcribe", "마이크 권한 필요": "Microphone access needed", "마이크 열기 실패": "Couldn't open the microphone",
    "음성 준비 중…": "Getting voice ready…", "(처음 한 번, 약 600MB)": "(first time, about 600MB)",
    "음성 엔진 받기 실패 · 인터넷 확인": "Couldn't get the voice engine · check the internet",
    "음성 준비 완료 · 다시 눌러 말하기": "Voice ready · press again to talk", "뒤로": "Back", "앞으로": "Forward",
    "기본 브라우저에서 열기": "Open in Default Browser", "주소 또는 검색어": "Address or search", "패널 닫기": "Close Panel", "새 탭": "New Tab", "탭 닫기": "Close Tab", "새 브라우저 탭": "New Browser Tab", "새 터미널": "New Terminal",
    "TOP G 삭제됨": "TOP G deleted", "휴지통으로 옮김": "Moved to the Trash", "지우지 못함: ": "Couldn't delete: ", "옮기는 중": "Moving",
    "옮기지 못함: ": "Couldn't move: ", "같은 이름의 폴더가 이미 있음": "A folder with that name already exists", "이 폴더는 고를 수 없음": "This folder can't be used", "여기에 쓸 수 없음": "Can't write here",
    "RISE 시작 중…": "Starting RISE…", "첨부": "Attach", "선택": "Choose", "홈 폴더 안의 폴더를 골라 주세요": "Choose a folder inside your home folder", "Obsidian 기억 그래프": "Obsidian Memory Graph", "RISE 시작 중… Docker가 켜지면 자동으로 열림": "Waking RISE… it opens once Docker is up.", "Docker를 찾을 수 없음": "Docker not found",
    "NOCA가 이 Mac을 쓰는 중": "NOCA is using this Mac", "멈추기 (esc)": "Stop (esc)",
    "[셸 종료됨. 아무 키나 누르면 새로 열기]": "[Shell exited. Press any key to start a new one]",
]
/// 보이는 프로그램 이름: Info.plist의 이름 (원본 RISE, 배포용 TOP G). 글자 속 'RISE'는 이 이름으로 바꿔 보여 줌
let APP = Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as? String ?? "TOP G"
func tr(_ s: String) -> String { ((UserDefaults.standard.string(forKey: "lang") ?? "en") == "en" ? (enUI[s] ?? s) : s).replacingOccurrences(of: "RISE", with: APP) }

var wakeProblem = ""   // 두뇌를 켜다 막힌 마지막 이유 한 줄 (대기 화면 아래에 작게)
var waking: String {
    let esc = wakeProblem.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
    return """
<html><body style="margin:0;height:100vh;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;
font:15px -apple-system;background:#0c0a09;color:#a8a29e"><div>\(tr(bundledRuntime != nil ? "RISE 시작 중…" : "RISE 시작 중… Docker가 켜지면 자동으로 열림"))</div>
<div style="font-size:12px;color:#78716c;max-width:80%;text-align:center">\(esc)</div></body></html>
"""
}

// 지인 Mac에는 Homebrew가 없음: 받아쓰기 엔진(whisper-server)은 앱에 넣어 두고, 모델과 화면 조작 도구(Peekaboo)는 TOP G 폴더로 받음
var riseHome = UserDefaults.standard.string(forKey: "riseDir") ?? NSHomeDirectory() + "/" + APP   // 처음 안내에서 옮길 수 있음 (place)
/// 기억(Obsidian vault): 처음 안내에서 고른 곳, 아니면 TOP G 폴더 안의 vault
var vaultHome: String { UserDefaults.standard.string(forKey: "vaultDir") ?? riseHome + "/vault" }
var placeMoving = ""   // 옮기는 중인 것 (home·vault): 그동안 두뇌를 다시 켜지 않음 (옛 자리에서 켜지면 옮기던 파일을 씀)
let whisperBin = Bundle.main.path(forResource: "whisper-server", ofType: nil)
    ?? ["/opt/homebrew/bin/whisper-server", "/usr/local/bin/whisper-server"].first { FileManager.default.isExecutableFile(atPath: $0) } ?? ""
var whisperModel: String { riseHome + "/whisper/ggml-large-v3-turbo-q5_0.bin" }   // 처음 말할 때 받음 (약 600MB)
var vadModel: String { riseHome + "/whisper/ggml-silero-v5.1.2.bin" }  // 말소리 구간만 받아쓰게 (조용한 곳에서 말을 지어내지 않게)
let whisperModelURL = URL(string: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin")!
let vadModelURL = URL(string: "https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin")!
// Peekaboo: 명령이 판마다 달라서 확인한 판으로 고정 (공식 배포 파일, 받은 뒤 지문 확인)
let peekabooURL = "https://github.com/openclaw/Peekaboo/releases/download/v4.9.7/peekaboo-macos-universal.tar.gz"
let peekabooSHA = "8a4136b9efd4c3a5591840375b024009a3cfb1b5fe994f62268cc755fb37744c"
let peekabooLock = NSLock()
let whisperURL = URL(string: "http://127.0.0.1:8178/inference")!
let wavURL = URL(fileURLWithPath: NSTemporaryDirectory() + "rise-voice.wav")
// 음성 단축키 후보 (⌥Space는 ChatGPT가 씀). 고른 번호는 UserDefaults "hotkey"에 저장
let hotkeys: [(label: String, key: Int, mods: Int)] = [
    ("⌃⌥ Space", kVK_Space, controlKey | optionKey), ("⇧⌥ Space", kVK_Space, shiftKey | optionKey),
    ("⌥ R", kVK_ANSI_R, optionKey), ("⌥ Space", kVK_Space, optionKey),
]
var hotkey: (label: String, key: Int, mods: Int) { hotkeys[min(UserDefaults.standard.integer(forKey: "hotkey"), hotkeys.count - 1)] }

/// 명령을 실행하고 (출력, 종료 코드)를 돌려줌
func capture(_ path: String, _ args: [String], env: [String: String]? = nil, timeout: Double = 0) -> (String, Int32) {
    let p = Process(), pipe = Pipe()
    p.executableURL = URL(fileURLWithPath: path)
    p.arguments = args
    p.standardInput = FileHandle.nullDevice
    if let env { p.environment = env }
    p.standardOutput = pipe
    p.standardError = pipe
    do { try p.run() } catch { return ("실행 실패: \(error.localizedDescription)", -1) }
    if timeout > 0 { DispatchQueue.global().asyncAfter(deadline: .now() + timeout) { if p.isRunning { p.terminate() } } }  // 멈춘 명령은 끊음
    let out = pipe.fileHandleForReading.readDataToEndOfFile()  // 기다리기 전에 읽어야 출력이 많아도 안 멈춤
    p.waitUntilExit()
    let cut = p.terminationReason == .uncaughtSignal ? "\n(\(Int(timeout))초 안에 끝나지 않아 멈춤)" : ""
    return (String(decoding: out, as: UTF8.self) + cut, p.terminationStatus)
}

/// RISE 두뇌로 JSON 보내기
func post(_ path: String, _ obj: [String: Any]) {
    var req = URLRequest(url: riseURL.appendingPathComponent(path))
    req.httpMethod = "POST"
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.setValue("1", forHTTPHeaderField: "X-Rise")   // 이 앱이 보낸 것
    req.httpBody = try? JSONSerialization.data(withJSONObject: obj)
    URLSession.shared.dataTask(with: req).resume()
}

var handingOff = false
/// Docker 없이 도는 판: 앱 안에 실행 환경(Resources/runtime)과 프로그램(Resources/program)이 들어 있음.
/// 있으면 두뇌를 앱이 직접 켜고 끔 (Docker·터미널·설치 과정 없음: 앱을 열면 바로 씀). 없으면 예전처럼 Docker로
let bundledRuntime: String? = {
    let p = (Bundle.main.resourcePath ?? "") + "/runtime"
    return FileManager.default.isExecutableFile(atPath: p + "/bin/brain") ? p : nil
}()
let bundledProgram = (Bundle.main.resourcePath ?? "") + "/program"
var brainProc: Process?

/// 이 컴퓨터의 그 포트를 누가 쓰고 있나 (직접 열어 봄)
func portBusy(_ port: Int) -> Bool {
    let fd = socket(AF_INET, SOCK_STREAM, 0)
    if fd < 0 { return true }
    defer { close(fd) }
    var one: Int32 = 1
    setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &one, socklen_t(MemoryLayout<Int32>.size))
    var a = sockaddr_in()
    a.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
    a.sin_family = sa_family_t(AF_INET)
    a.sin_port = in_port_t(port).bigEndian
    a.sin_addr.s_addr = inet_addr("127.0.0.1")
    return withUnsafePointer(to: &a) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { Darwin.bind(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) } } != 0
}
var dockerCLI: String? {   // 매번 찾음: 앱을 켠 뒤에 Docker를 깔아도 앱을 다시 켤 필요 없게
    ["/usr/local/bin/docker", "/opt/homebrew/bin/docker", "/Applications/Docker.app/Contents/Resources/bin/docker"]
        .first { FileManager.default.isExecutableFile(atPath: $0) }
}

@discardableResult
func run(_ path: String, _ args: [String]) -> Int32 {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: path)
    p.arguments = args
    // Finder에서 연 앱은 PATH가 /usr/bin 정도뿐이라 docker가 docker-credential-desktop을 못 찾아 빌드가 실패함
    var env = ProcessInfo.processInfo.environment
    env["PATH"] = "/usr/local/bin:/opt/homebrew/bin:/Applications/Docker.app/Contents/Resources/bin:" + (env["PATH"] ?? "/usr/bin:/bin:/usr/sbin:/sbin")
    p.environment = env
    do { try p.run() } catch { return -1 }
    p.waitUntilExit()
    return p.terminationStatus
}

/// 예전 판에 준 허용이 설정 목록에는 켜져 있는데, macOS가 "지금 앱과 서명이 다르다"며 안 쳐 주는 경우가 있음 (다시 만든 판을 깔았을 때).
/// 그 낡은 줄을 지워, 바로 뒤의 요청이 지금 앱으로 새 줄을 올리게 함. 허용이 실제로 없을 때만, 켜 있는 동안 종류마다 한 번만
var droppedPermissions = Set<String>()
func dropStalePermission(_ service: String) {
    guard !droppedPermissions.contains(service), let id = Bundle.main.bundleIdentifier else { return }
    droppedPermissions.insert(service)
    run("/usr/bin/tccutil", ["reset", service, id])
}

/// 음성 파형: 최근 소리 크기를 막대로 그림
final class Wave: NSView {
    var levels = [CGFloat](repeating: 0.06, count: 30)
    func push(_ v: CGFloat) {
        levels.removeFirst()
        levels.append(max(0.06, min(1, v)))
        needsDisplay = true
    }
    override func draw(_ r: NSRect) {
        let w = bounds.width / CGFloat(levels.count)
        NSColor.white.withAlphaComponent(0.92).setFill()
        for (i, l) in levels.enumerated() {
            let h = max(4, l * bounds.height)
            NSBezierPath(roundedRect: NSRect(x: CGFloat(i) * w + w * 0.22, y: (bounds.height - h) / 2, width: w * 0.56, height: h),
                         xRadius: w * 0.28, yRadius: w * 0.28).fill()
        }
    }
}

/// 화면 위에 뜨는 작은 창: 듣는 중 → 받아쓰는 중 → 받아쓴 말 → 말하는 중. 다른 앱(전체 화면 포함) 위에도 뜸
final class HUD {
    let panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 420, height: 100),
                        styleMask: [.nonactivatingPanel, .borderless], backing: .buffered, defer: false)
    let wave = Wave(frame: NSRect(x: 30, y: 44, width: 360, height: 40))
    let label = NSTextField(labelWithString: "")
    var token = 0

    init() {
        panel.level = .statusBar
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.ignoresMouseEvents = true
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        let bg = NSVisualEffectView(frame: NSRect(x: 0, y: 0, width: 420, height: 100))
        bg.material = .hudWindow
        bg.appearance = NSAppearance(named: .vibrantDark)   // 밝은 테마에서도 어두운 바탕 (흰 글자가 밝은 화면 위에서 안 보이지 않게)
        bg.state = .active
        // 둥근 모서리는 maskImage로: layer의 cornerRadius는 창 뒤를 흐리는 바탕을 못 잘라서 모서리에 네모가 남음 (그림자도 이 모양을 따름)
        let mask = NSImage(size: NSSize(width: 49, height: 49), flipped: false) { NSColor.black.setFill(); NSBezierPath(roundedRect: $0, xRadius: 24, yRadius: 24).fill(); return true }
        mask.capInsets = NSEdgeInsets(top: 24, left: 24, bottom: 24, right: 24)
        mask.resizingMode = .stretch
        bg.maskImage = mask
        label.frame = NSRect(x: 20, y: 12, width: 380, height: 24)
        label.alignment = .center
        label.textColor = .white
        label.font = .systemFont(ofSize: 15, weight: .medium)
        label.lineBreakMode = .byTruncatingTail
        bg.addSubview(wave)
        bg.addSubview(label)
        panel.contentView = bg
    }

    func show(_ text: String) {
        token += 1
        label.stringValue = text
        var size: CGFloat = 15   // 긴 글은 자르지 않고 글자를 줄여서 한 줄에
        while size > 9, (text as NSString).size(withAttributes: [.font: NSFont.systemFont(ofSize: size, weight: .medium)]).width > label.frame.width - 4 { size -= 0.5 }
        label.font = .systemFont(ofSize: size, weight: .medium)
        if !panel.isVisible, let f = NSScreen.main?.visibleFrame {
            panel.setFrameOrigin(NSPoint(x: f.midX - 210, y: f.maxY - 130))
            panel.orderFrontRegardless()
        }
    }

    func hide(after delay: Double = 0) {
        let t = token
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { if self.token == t { self.panel.orderOut(nil) } }
    }
}

/// NOCA가 이 Mac의 마우스와 키보드를 쓰는 동안 화면 맨 위에 떠 있는 표시와 멈추기 단추. 어느 앱을 보고 있든 esc로도 멈춤.
/// hands: NOCA의 조작 프로그램들의 프로세스 묶음. 그것이 만든 입력은 사람 것이 아니므로 esc로 치지 않고, TOP G 자신의 창에는 닿지 않게 버림
/// (NOCA가 자기에게 온 허락 카드를 스스로 누르지 못하게).
final class HandsBar: NSObject {
    let panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 330, height: 40), styleMask: [.nonactivatingPanel, .borderless], backing: .buffered, defer: false)
    let label = NSTextField(labelWithString: "")
    let button = NSButton(title: "", target: nil, action: nil)
    var hands: Set<pid_t> = [], ended: Set<pid_t> = [], monitors: [Any] = [], timer: Timer?
    let halt: () -> Void
    let covered: () -> Bool   // NOCA의 막대가 떠 있음: 멈추기가 거기 있으므로 이 표시는 내지 않음 (esc는 그대로)

    init(halt: @escaping () -> Void, covered: @escaping () -> Bool = { false }) {
        self.halt = halt
        self.covered = covered
        super.init()
        panel.level = .statusBar
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.hidesOnDeactivate = false
        panel.isMovableByWindowBackground = true
        panel.sharingType = .none   // NOCA가 보는 화면에는 나오지 않게
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        let bg = NSVisualEffectView(frame: NSRect(x: 0, y: 0, width: 330, height: 40))
        bg.material = .hudWindow
        bg.appearance = NSAppearance(named: .vibrantDark)
        bg.state = .active
        let mask = NSImage(size: NSSize(width: 41, height: 41), flipped: false) { NSColor.black.setFill(); NSBezierPath(roundedRect: $0, xRadius: 20, yRadius: 20).fill(); return true }
        mask.capInsets = NSEdgeInsets(top: 20, left: 20, bottom: 20, right: 20)
        mask.resizingMode = .stretch
        bg.maskImage = mask
        label.textColor = .white
        label.font = .systemFont(ofSize: 13, weight: .medium)
        button.target = self
        button.action = #selector(stop)
        button.controlSize = .small
        button.bezelStyle = .rounded
        let row = NSStackView(views: [label, button])
        row.spacing = 14
        row.translatesAutoresizingMaskIntoConstraints = false
        bg.addSubview(row)
        NSLayoutConstraint.activate([row.centerXAnchor.constraint(equalTo: bg.centerXAnchor), row.centerYAnchor.constraint(equalTo: bg.centerYAnchor)])
        panel.contentView = bg
    }

    /// 두뇌가 적어 두는 파일을 1초마다 봄: 화면(웹)이 다시 불러오는 중이거나 멎어 있어도 표시와 esc는 있어야 함
    func watch(_ file: String) {
        let t = Timer(timeInterval: 1, repeats: true) { [weak self] _ in
            guard let self else { return }
            let pids = FileManager.default.contents(atPath: file).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [Int] } ?? []
            self.show(pids.filter { !self.ended.contains(pid_t($0)) && getpgid(pid_t($0)) == pid_t($0) })
        }
        t.tolerance = 0.3
        RunLoop.main.add(t, forMode: .common)
        timer = t
    }

    /// 손을 여기서 바로 끝내고(두뇌가 멎어 있어도 멈추게) 두뇌에도 알림
    @objc func stop() {
        hands.forEach { killpg($0, SIGTERM) }
        ended.formUnion(hands)
        show([])
        halt()
    }

    /// 이 입력을 NOCA가 만들었는가. 사람의 마우스와 키보드에서 온 것은 만든 프로세스가 없음(0)
    func fromHands(_ e: NSEvent) -> Bool {
        guard let pid = e.cgEvent?.getIntegerValueField(.eventSourceUnixProcessID), pid > 0 else { return false }
        return hands.contains(pid_t(pid)) || hands.contains(getpgid(pid_t(pid)))
    }

    /// 빈 목록이면 거둠
    func show(_ pids: [Int]) {
        hands = Set(pids.map { pid_t($0) })
        let up = !hands.isEmpty && !covered()
        if up && !panel.isVisible {
            label.stringValue = tr("NOCA가 이 Mac을 쓰는 중")
            button.title = tr("멈추기 (esc)")
            if let f = NSScreen.main?.visibleFrame { panel.setFrameOrigin(NSPoint(x: f.midX - 165, y: f.maxY - 48)) }
            panel.orderFrontRegardless()
        } else if !up && panel.isVisible { panel.orderOut(nil) }
        guard !hands.isEmpty else {
            monitors.forEach(NSEvent.removeMonitor)
            monitors = []
            return
        }
        guard monitors.isEmpty else { return }
        let esc: (NSEvent) -> Bool = { [weak self] e in
            guard let self, e.type == .keyDown, e.keyCode == UInt16(kVK_Escape), !self.fromHands(e) else { return false }
            self.stop()
            return true
        }
        if let m = NSEvent.addGlobalMonitorForEvents(matching: .keyDown, handler: { _ = esc($0) }) { monitors.append(m) }   // 다른 앱을 보고 있을 때
        if let m = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .keyUp, .leftMouseDown, .leftMouseUp, .leftMouseDragged, .rightMouseDown, .rightMouseUp, .otherMouseDown, .scrollWheel],
                                                    handler: { [weak self] e in self?.fromHands(e) == true || esc(e) ? nil : e }) { monitors.append(m) }
    }
}

/// NOCA의 막대: 목록 맨 아래 프로필 옆 단추로 여는 작은 창. 다른 앱 위에 떠 있고, 여기에 쓰거나 말하면 NOCA가 이 Mac에서 바로 일함.
/// 보이는 것과 상태는 안의 웹 화면(ui/src/noca/Bar.tsx)이 맡고, 여기서는 띄우기·크기·글자 입력만 맡음.
class Popout: NSPanel, WKNavigationDelegate {
    /// 다른 앱을 쓰다가 막대를 누르면 그 첫 클릭부터 통하게. 보통은 첫 클릭이 창을 고르는 데만 쓰여, 입력칸을 두 번 눌러야 했음 (2026-12-24 실제 화면에서 확인)
    final class Page: WKWebView { override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true } }
    var pressed: NSEvent?   // 마지막으로 누른 것: 화면이 "끌기"라고 알려 올 때는 이미 다른 이벤트가 지나가 있을 수 있음
    override func sendEvent(_ e: NSEvent) {
        if e.type == .leftMouseDown { pressed = e }
        super.sendEvent(e)
    }
    var held = { NSEvent.pressedMouseButtons & 1 == 1 }   // 마우스 단추를 지금 누르고 있는가
    func drag() { if let e = pressed, held() { performDrag(with: e) } }
    static let width: CGFloat = 480
    let web: WKWebView, page: URL
    var changed: (Bool) -> Void = { _ in }   // 뜨거나 거둠
    var chat = ""   // 지금 보이는 일의 대화
    var busy = false   // NOCA가 일하는 중: 글자를 받지 않음. NOCA가 치는 글자는 일하는 앱으로 가야 하는데, 이 창이 받고 있으면 여기로 옴
    override var canBecomeKey: Bool { !busy }

    init(page: URL, handler: WKScriptMessageHandler & WKUIDelegate) {
        let c = WKWebViewConfiguration()
        c.userContentController.add(handler, name: "rise")
        self.page = page
        let r = NSRect(x: 0, y: 0, width: Popout.width, height: 78)
        web = Page(frame: r, configuration: c)
        super.init(contentRect: r, styleMask: [.nonactivatingPanel, .borderless], backing: .buffered, defer: false)
        level = .statusBar
        isOpaque = false
        backgroundColor = .clear
        hasShadow = true
        hidesOnDeactivate = false
        canHide = false   // TOP G의 창이 비켜도 (aside) 막대는 남음
        isReleasedWhenClosed = false
        sharingType = .none   // NOCA가 보는 화면에는 나오지 않게
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        title = "NOCA"
        let box = NSView(frame: r)
        box.wantsLayer = true
        box.layer?.cornerRadius = 18
        box.layer?.masksToBounds = true
        web.autoresizingMask = [.width, .height]
        web.navigationDelegate = self
        web.uiDelegate = handler
        box.addSubview(web)
        contentView = box
        web.load(URLRequest(url: page))
    }

    /// focus: 바로 글자를 칠 수 있게 (사용자가 단추로 열었을 때). 물음이나 결과로 저절로 다시 뜰 때는 쓰던 앱의 입력을 뺏지 않음
    func show(focus: Bool) {
        if !isVisible, let f = NSScreen.main?.visibleFrame { setFrameOrigin(NSPoint(x: f.midX - frame.width / 2, y: f.maxY - 10 - frame.height)) }
        orderFrontRegardless()
        if focus && !busy {
            makeKey()
            makeFirstResponder(web)
        }
        changed(true)
    }

    func putAway() {
        orderOut(nil)
        changed(false)
    }

    /// 윗변은 그 자리에 두고 아래로 늘고 줆. 화면 아래로는 나가지 않음
    func resize(_ height: CGFloat) {
        let top = frame.maxY, room = top - (screen?.visibleFrame.minY ?? 0) - 10
        let h = min(max(56, height), max(56, room))
        guard h != frame.height else { return }
        setFrame(NSRect(x: frame.minX, y: top - h, width: frame.width, height: h), display: true)
        invalidateShadow()
    }

    func work(_ on: Bool) {
        busy = on
        if on && isKeyWindow {   // 글자 입력을 놓음: 한 번 거두면 쓰던 앱의 창이 다시 받음
            orderOut(nil)
            orderFrontRegardless()
        }
    }

    // 두뇌가 다시 켜지는 중이면 뜰 때까지 다시. 이 화면 밖의 주소로는 가지 않음 (답의 링크는 기본 브라우저로)
    func webView(_ w: WKWebView, didFailProvisionalNavigation nav: WKNavigation!, withError error: Error) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { w.load(URLRequest(url: self.page)) }
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.load(URLRequest(url: page)) }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping (WKNavigationActionPolicy) -> Void) {
        d(a.request.url?.host == page.host && a.request.url?.port == page.port ? .allow : .cancel)
    }
}

struct Fail: LocalizedError {
    let errorDescription: String?
    init(_ s: String) { errorDescription = s }
}

func symbolButton(_ symbol: String, _ tip: String, _ target: AnyObject?, _ action: Selector) -> NSButton {
    let b = NSButton(image: NSImage(systemSymbolName: symbol, accessibilityDescription: tip)!, target: target, action: action)
    b.isBordered = false
    b.bezelStyle = .regularSquare
    b.toolTip = tr(tip)
    b.contentTintColor = .secondaryLabelColor
    b.widthAnchor.constraint(equalToConstant: 28).isActive = true
    return b
}

/// 웹 화면의 파일 고르기(<input type=file>)에 Mac 파일 창을 띄움. 이게 없으면 WKWebView에서 + 버튼이 아무것도 안 함
func chooseFiles(_ p: WKOpenPanelParameters, _ window: NSWindow?, _ done: @escaping ([URL]?) -> Void) {
    let panel = NSOpenPanel()
    panel.allowsMultipleSelection = p.allowsMultipleSelection
    panel.canChooseDirectories = false
    panel.canChooseFiles = true
    panel.prompt = tr("첨부")
    if let window {
        panel.beginSheetModal(for: window) { done($0 == .OK ? panel.urls : nil) }
    } else {
        done(panel.runModal() == .OK ? panel.urls : nil)
    }
}

/// 자식 뷰를 부모의 위아래·양옆에 붙임 (top을 주면 그 아래부터)
func pin(_ v: NSView, in p: NSView, below top: NSView? = nil, height: CGFloat? = nil) {
    v.translatesAutoresizingMaskIntoConstraints = false
    p.addSubview(v)
    var c = [v.leadingAnchor.constraint(equalTo: p.leadingAnchor), v.trailingAnchor.constraint(equalTo: p.trailingAnchor),
             v.topAnchor.constraint(equalTo: top?.bottomAnchor ?? p.topAnchor)]
    if let height { c.append(v.heightAnchor.constraint(equalToConstant: height)) } else {
        c.append(v.bottomAnchor.constraint(equalTo: p.bottomAnchor))
    }
    NSLayoutConstraint.activate(c)
}

// 인앱 브라우저에서 Opus가 쓰는 도구. 페이지 스크립트와 떨어진 세계(WKContentWorld)에서 돌고, 화면에 움직이는 포인터를 그림
let pageTools = #"""
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SEL = 'a[href],button,input:not([type=hidden]),textarea,select,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=option],[role=combobox],[role=textbox],[role=switch],[contenteditable=""],[contenteditable="true"],[onclick]';
const shown = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
const name = el => (el.getAttribute('aria-label') || el.innerText || el.value || el.placeholder || el.title || el.getAttribute('alt') || el.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
const where = () => `${Math.round(scrollY)} / ${Math.max(0, document.documentElement.scrollHeight - innerHeight)}`;
function pointer() {
  let p = document.querySelector('[data-rise-pointer]');
  if (!p) {
    p = document.createElement('div');
    p.setAttribute('data-rise-pointer', '');
    p.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;width:26px;height:26px;transition:left .5s cubic-bezier(.25,.8,.25,1),top .5s cubic-bezier(.25,.8,.25,1);filter:drop-shadow(0 2px 4px rgba(0,0,0,.35))';
    p.style.left = innerWidth / 2 + 'px'; p.style.top = innerHeight / 2 + 'px';
    p.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M5 3v16.5l4.3-4.1 2.8 6.3 2.9-1.3-2.8-6.2H18.2L5 3Z" fill="#0d0d0d" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(p);
    p.getBoundingClientRect();
  }
  return p;
}
async function moveTo(x, y) { const p = pointer(); p.style.left = (x - 5.4) + 'px'; p.style.top = (y - 3.2) + 'px'; await sleep(550); }
function ripple(x, y) {
  const r = document.createElement('div');
  r.style.cssText = `position:fixed;z-index:2147483646;pointer-events:none;left:${x - 16}px;top:${y - 16}px;width:32px;height:32px;border-radius:50%;background:rgba(10,132,255,.35);transition:transform .45s ease-out,opacity .45s ease-out`;
  document.documentElement.appendChild(r);
  requestAnimationFrame(() => { r.style.transform = 'scale(1.9)'; r.style.opacity = '0'; });
  setTimeout(() => r.remove(), 500);
}
function find(id) {
  const el = document.querySelector(`[data-rise-id="${Number(id)}"]`);
  if (!el) throw new Error(`#${id} 요소 없음. read로 번호를 다시 받으세요.`);
  return el;
}
async function aim(el) {
  el.scrollIntoView({ block: 'center', inline: 'nearest' });
  await sleep(80);
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  await moveTo(x, y);
  return [x, y];
}
const R = {
  read() {
    document.querySelectorAll('[data-rise-id]').forEach(e => e.removeAttribute('data-rise-id'));
    const items = [];
    for (const el of document.querySelectorAll(SEL)) {
      if (items.length >= 300) break;
      if (el.disabled || !shown(el)) continue;
      const n = items.length + 1, tag = el.tagName.toLowerCase();
      el.setAttribute('data-rise-id', n);
      let d = `[${n}] ${el.getAttribute('role') || tag}${tag === 'input' ? ':' + el.type : ''} "${name(el)}"`;
      if (tag === 'a') d += ` -> ${el.href.slice(0, 120)}`;
      if ((tag === 'input' || tag === 'textarea') && el.type !== 'password' && el.value) d += ` 값="${el.value.slice(0, 60)}"`;
      if (tag === 'select') d += ` 선택="${el.selectedOptions[0]?.text || ''}"`;
      if (el.checked) d += ' (체크됨)';
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) d += ' (화면 밖)';
      items.push(d);
    }
    const body = (document.body ? document.body.innerText : '').replace(/\n{3,}/g, '\n\n').trim();
    return `제목: ${document.title}\n주소: ${location.href}\n스크롤: ${where()}\n\n[본문]\n${body.slice(0, 12000)}${body.length > 12000 ? '\n…(이하 생략: scroll 뒤 다시 read)' : ''}\n\n[누를 수 있는 것 ${items.length}개]\n${items.join('\n')}`;
  },
  async click(id) {
    const el = find(id), label = name(el), [x, y] = await aim(el);
    ripple(x, y);
    const o = { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button: 0 };
    el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new MouseEvent('mousedown', o));
    if (el.focus) el.focus();
    el.dispatchEvent(new PointerEvent('pointerup', o)); el.dispatchEvent(new MouseEvent('mouseup', o));
    el.click();
    return `#${id} "${label}" 누름`;
  },
  async type(id, text, submit) {
    const el = find(id), [x, y] = await aim(el);
    ripple(x, y);
    el.focus();
    if (el.tagName === 'SELECT') {
      const opts = [...el.options], opt = opts.find(o => o.text.trim() === text || o.value === text) || opts.find(o => o.text.includes(text));
      if (!opt) throw new Error(`"${text}" 선택지 없음: ${opts.map(o => o.text.trim()).join(', ').slice(0, 300)}`);
      el.value = opt.value;
    } else if (el.isContentEditable) {
      document.execCommand('selectAll', false); document.execCommand('insertText', false, text);
    } else {   // 한 글자씩 보이게 입력 (페이지와 떨어진 세계라 기본 값 설정이 바로 쓰여 React 같은 화면도 알아챔)
      const step = Math.max(1, Math.ceil(text.length / 40));
      for (let i = step; i < text.length; i += step) { el.value = text.slice(0, i); el.dispatchEvent(new Event('input', { bubbles: true })); await sleep(25); }
      el.value = text;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    if (submit) await R.press('Enter', el);
    return `#${id}에 "${text.slice(0, 80)}" 입력함${submit ? ' (+ Enter)' : ''}`;
  },
  async press(key, target) {
    const el = target || document.activeElement || document.body;
    const codes = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Space: 32, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, PageDown: 34, PageUp: 33, Home: 36, End: 35 };
    const k = key === 'Space' ? ' ' : key, c = codes[key] || (k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0);
    const o = { key: k, code: k.length === 1 && k !== ' ' ? 'Key' + k.toUpperCase() : key, keyCode: c, which: c, bubbles: true, cancelable: true };
    const go = el.dispatchEvent(new KeyboardEvent('keydown', o));
    if (k.length === 1 || key === 'Enter') el.dispatchEvent(new KeyboardEvent('keypress', o));
    el.dispatchEvent(new KeyboardEvent('keyup', o));
    if (key === 'Enter' && go && el.form) { if (el.form.requestSubmit) el.form.requestSubmit(); else el.form.submit(); }
    return `${key} 누름`;
  },
  async scroll(dy) {
    const before = scrollY;
    await moveTo(innerWidth / 2, innerHeight * (dy > 0 ? 0.7 : 0.3));
    scrollBy({ top: dy, behavior: 'smooth' });
    await sleep(550);
    if (scrollY === before) {   // 창 대신 안쪽 칸이 스크롤되는 페이지
      let e = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      while (e && !(e.scrollHeight > e.clientHeight + 10 && /(auto|scroll)/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
      if (e) { e.scrollBy({ top: dy, behavior: 'smooth' }); await sleep(550); return `안쪽 칸 스크롤: ${Math.round(e.scrollTop)} / ${e.scrollHeight - e.clientHeight}`; }
    }
    return `스크롤: ${where()}`;
  },
};
"""#

/// 오른쪽 패널의 브라우저: 사용자가 직접 쓰고, Opus도 같은 창을 포인터로 조작 (사용자가 지켜봄)
final class Browser: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    let web: WKWebView
    let view = NSView()
    let field = NSTextField()
    var back: NSButton!, forward: NSButton!
    var watch: [NSKeyValueObservation] = []
    let world = WKContentWorld.world(name: "rise")
    var started = false
    var onTitle: ((String) -> Void)?  // 탭 머리에 페이지 제목
    var onNewTab: ((URLRequest) -> Void)?  // 새 창으로 여는 링크는 새 탭으로

    override init() {
        let c = WKWebViewConfiguration()
        c.applicationNameForUserAgent = "Version/18.0 Safari/605.1.15"  // 일부 사이트가 Safari로 알아보게
        if #available(macOS 12.3, *) { c.preferences.isElementFullscreenEnabled = true }
        // 로그인 저장: 비밀번호 칸이 있는 폼을 보내면 알려 주는 글 (페이지와도, AI 조작 도구와도 다른 칸막이에서 돎)
        c.userContentController.addUserScript(WKUserScript(source: loginScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: Browser.pwWorld))
        web = WKWebView(frame: .zero, configuration: c)
        super.init()
        c.userContentController.add(self, contentWorld: Browser.pwWorld, name: "risePw")
        if #available(macOS 13.3, *) { web.isInspectable = true }  // 오른쪽 클릭 › 요소 검사 (개발자 도구)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        back = symbolButton("chevron.left", "뒤로", web, #selector(WKWebView.goBack(_:)))
        forward = symbolButton("chevron.right", "앞으로", web, #selector(WKWebView.goForward(_:)))
        let reload = symbolButton("arrow.clockwise", "새로고침", web, #selector(WKWebView.reload(_:)))
        let outside = symbolButton("safari", "기본 브라우저에서 열기", self, #selector(openOutside))
        let more = symbolButton("ellipsis.circle", "더 보기", self, #selector(moreMenu(_:)))
        field.placeholderString = tr("주소 또는 검색어")
        field.bezelStyle = .roundedBezel
        field.lineBreakMode = .byTruncatingTail
        field.usesSingleLineMode = true
        field.cell?.isScrollable = true
        field.target = self
        field.action = #selector(go)
        field.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)  // 긴 주소가 패널을 밀어 넓히지 않게
        field.setContentHuggingPriority(.defaultLow, for: .horizontal)
        let bar = NSStackView(views: [back, forward, reload, field, outside, more])
        bar.spacing = 4
        bar.edgeInsets = NSEdgeInsets(top: 0, left: 8, bottom: 0, right: 8)
        pin(bar, in: view, height: 40)
        let line = NSBox()
        line.boxType = .separator
        pin(line, in: view, below: bar, height: 1)
        pin(web, in: view, below: line)
        watch = [web.observe(\.url) { [weak self] w, _ in self?.field.stringValue = w.url?.absoluteString ?? "" },
                 web.observe(\.title) { [weak self] w, _ in self?.onTitle?(w.title ?? "") },
                 web.observe(\.canGoBack) { [weak self] w, _ in self?.back.isEnabled = w.canGoBack },
                 web.observe(\.canGoForward) { [weak self] w, _ in self?.forward.isEnabled = w.canGoForward }]
        back.isEnabled = false
        forward.isEnabled = false
    }

    func startIfEmpty() {
        if !started { started = true; if web.url == nil { open("https://www.google.com") } }
    }

    static func url(_ text: String) -> URL? {
        let t = text.trimmingCharacters(in: .whitespaces)
        if t.isEmpty { return nil }
        if t.hasPrefix("http://") || t.hasPrefix("https://") || t.hasPrefix("file://") { return URL(string: t) }
        if t.contains(".") && !t.contains(" ") { return URL(string: "https://" + t) }
        var q = URLComponents(string: "https://www.google.com/search")!
        q.queryItems = [URLQueryItem(name: "q", value: t)]
        return q.url
    }

    func open(_ text: String) {
        started = true
        if let u = Browser.url(text) { web.load(URLRequest(url: u)) }
    }

    @objc func go() { open(field.stringValue); web.window?.makeFirstResponder(web) }
    @objc func openOutside() { if let u = web.url { NSWorkspace.shared.open(u) } }

    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo,
                 completionHandler done: @escaping ([URL]?) -> Void) {
        chooseFiles(p, w.window, done)
    }

    // 새 창으로 여는 링크(target=_blank)는 새 탭으로 (탭을 못 열면 이 창에서)
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction,
                 windowFeatures f: WKWindowFeatures) -> WKWebView? {
        if let onNewTab { onNewTab(a.request) } else { w.load(a.request) }
        return nil
    }

    // ---------- 진짜 브라우저처럼: 확인 창·내려받기·로그인 저장·권한·기본 인증·사이트 데이터 ----------
    static let pwWorld = WKContentWorld.world(name: "rise-login")
    var downloads: [ObjectIdentifier: URL] = [:]
    var askedLogin = ""   // 같은 로그인을 연달아 묻지 않게

    /// 창 위에 붙는 알림 (화면을 멈추지 않음). 창이 없으면 그냥 띄움
    func sheet(_ a: NSAlert, _ done: @escaping (NSApplication.ModalResponse) -> Void) {
        if let w = web.window { a.beginSheetModal(for: w, completionHandler: done) } else { done(a.runModal()) }
    }
    func alert(_ title: String, _ text: String, _ buttons: [String]) -> NSAlert {
        let a = NSAlert(); a.messageText = title; a.informativeText = text
        buttons.forEach { a.addButton(withTitle: tr($0)) }
        return a
    }

    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping () -> Void) {
        sheet(alert(f.securityOrigin.host, m, ["확인"])) { _ in done() }
    }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping (Bool) -> Void) {
        sheet(alert(f.securityOrigin.host, m, ["확인", "취소"])) { done($0 == .alertFirstButtonReturn) }
    }
    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt p: String, defaultText d: String?, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping (String?) -> Void) {
        let a = alert(f.securityOrigin.host, p, ["확인", "취소"])
        let t = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24)); t.stringValue = d ?? ""; a.accessoryView = t
        sheet(a) { done($0 == .alertFirstButtonReturn ? t.stringValue : nil) }
    }

    // 카메라·마이크: macOS가 사용자에게 물음
    @available(macOS 12.0, *)
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo,
                 type: WKMediaCaptureType, decisionHandler d: @escaping (WKPermissionDecision) -> Void) { d(.prompt) }

    // 사이트의 기본 인증(아이디·비밀번호 창): 사용자가 직접 넣음
    func webView(_ w: WKWebView, didReceive ch: URLAuthenticationChallenge, completionHandler done: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        let m = ch.protectionSpace.authenticationMethod
        guard m == NSURLAuthenticationMethodHTTPBasic || m == NSURLAuthenticationMethodHTTPDigest, ch.previousFailureCount < 3 else {
            done(.performDefaultHandling, nil); return
        }
        let a = alert(ch.protectionSpace.host, tr("로그인 필요"), ["로그인", "취소"])
        let u = NSTextField(frame: NSRect(x: 0, y: 30, width: 260, height: 24)), pw = NSSecureTextField(frame: NSRect(x: 0, y: 0, width: 260, height: 24))
        u.placeholderString = tr("아이디"); pw.placeholderString = tr("비밀번호")
        let box = NSView(frame: NSRect(x: 0, y: 0, width: 260, height: 54)); box.addSubview(u); box.addSubview(pw); a.accessoryView = box
        sheet(a) { r in done(r == .alertFirstButtonReturn ? .useCredential : .cancelAuthenticationChallenge,
                             r == .alertFirstButtonReturn ? URLCredential(user: u.stringValue, password: pw.stringValue, persistence: .forSession) : nil) }
    }

    // 내려받기: 보여 줄 수 없는 파일·첨부로 오는 파일은 ~/Downloads 로 (이름이 겹치면 (1), (2)…), 끝나면 Finder에서 보여 줌
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping (WKNavigationActionPolicy) -> Void) {
        if #available(macOS 11.3, *), a.shouldPerformDownload { d(.download); return }
        d(.allow)
    }
    func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse, decisionHandler d: @escaping (WKNavigationResponsePolicy) -> Void) {
        let attach = ((r.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition") ?? "").lowercased().hasPrefix("attachment")
        if #available(macOS 11.3, *), r.isForMainFrame, !r.canShowMIMEType || attach { d(.download); return }
        d(.allow)
    }
    @available(macOS 11.3, *)
    func webView(_ w: WKWebView, navigationResponse: WKNavigationResponse, didBecome dl: WKDownload) { dl.delegate = self }
    @available(macOS 11.3, *)
    func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome dl: WKDownload) { dl.delegate = self }

    // 로그인 저장: 폼을 보낼 때 macOS 키체인에 저장할지 묻고, 다음에 그 사이트를 열면 채워 줌
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard m.frameInfo.isMainFrame, let d = m.body as? [String: Any], let host = d["host"] as? String else { return }
        if d["pick"] as? Bool == true { return pickLogin(host, d["x"] as? Double ?? 0, d["y"] as? Double ?? 0) }
        guard let pw = d["pw"] as? String, !pw.isEmpty else { return }
        let user = d["user"] as? String ?? ""
        let key = host + "\u{1}" + user + "\u{1}" + pw
        if key == askedLogin || Keychain.find(host)?.contains(where: { $0.user == user && $0.pw == pw }) == true { return }
        if (UserDefaults.standard.stringArray(forKey: "neverSave") ?? []).contains(host) { return }
        askedLogin = key
        let known = Keychain.find(host)?.contains(where: { $0.user == user }) == true
        sheet(alert(host, tr(known ? "저장한 비밀번호를 바꿀까요?" : "로그인 정보를 저장할까요?") + (user.isEmpty ? "" : "\n\(user)"),
                    [known ? "바꾸기" : "저장", "이번엔 안 함", "이 사이트는 저장 안 함"])) { r in
            if r == .alertFirstButtonReturn { Keychain.save(host, user, pw) }
            if r == .alertThirdButtonReturn {
                UserDefaults.standard.set((UserDefaults.standard.stringArray(forKey: "neverSave") ?? []) + [host], forKey: "neverSave")
            }
        }
    }
    func webView(_ w: WKWebView, didFinish nav: WKNavigation!) {
        guard let u = w.url, u.scheme == "https", let host = u.host, let logins = Keychain.find(host), !logins.isEmpty else { return }
        let one = logins.count == 1 ? logins[0] : nil   // 계정이 하나면 바로 채우고, 여럿이면 아이디만 알려 주고 칸을 누를 때 고르게 함
        w.callAsyncJavaScript("window.__riseLogins && window.__riseLogins(names, user, pw)",
                              arguments: ["names": logins.map(\.user), "user": one?.user ?? "", "pw": one?.pw ?? ""],
                              in: nil, in: Browser.pwWorld, completionHandler: nil)
    }

    @objc func moreMenu(_ b: NSButton) {
        let m = NSMenu()
        m.addItem(withTitle: tr("페이지에서 찾기"), action: #selector(findInPage), keyEquivalent: "").target = self
        m.addItem(withTitle: tr("확대"), action: #selector(zoomIn), keyEquivalent: "").target = self
        m.addItem(withTitle: tr("축소"), action: #selector(zoomOut), keyEquivalent: "").target = self
        m.addItem(withTitle: tr("원래 크기"), action: #selector(zoomReset), keyEquivalent: "").target = self
        m.addItem(.separator())
        m.addItem(withTitle: tr("Chrome에서 로그인 가져오기…"), action: #selector(importCookies), keyEquivalent: "").target = self
        m.addItem(withTitle: tr("저장된 비밀번호…"), action: #selector(openLogins), keyEquivalent: "").target = self
        m.addItem(withTitle: tr("이 사이트의 쿠키·데이터 지우기"), action: #selector(clearSite), keyEquivalent: "").target = self
        m.addItem(withTitle: tr("모든 사이트의 쿠키·데이터 지우기"), action: #selector(clearAll), keyEquivalent: "").target = self
        m.popUp(positioning: nil, at: NSPoint(x: 0, y: b.bounds.height + 4), in: b)
    }
    @objc func zoomIn() { web.pageZoom = min(web.pageZoom + 0.1, 3) }
    @objc func zoomOut() { web.pageZoom = max(web.pageZoom - 0.1, 0.5) }
    @objc func zoomReset() { web.pageZoom = 1 }
    @objc func findInPage() {
        let a = alert(web.url?.host ?? "", tr("페이지에서 찾기"), ["찾기", "취소"])
        let t = NSTextField(frame: NSRect(x: 0, y: 0, width: 260, height: 24)); a.accessoryView = t
        sheet(a) { [weak self] r in
            guard r == .alertFirstButtonReturn, !t.stringValue.isEmpty, let self else { return }
            if #available(macOS 13.0, *) {
                let c = WKFindConfiguration(); c.wraps = true
                self.web.find(t.stringValue, configuration: c) { _ in }
            }
        }
    }
    @objc func importCookies() {   // 고르기 창은 대화 화면에 뜸 (RISE 브라우저에 넣기가 기본)
        (NSApp.delegate as? App)?.web.evaluateJavaScript("window.riseKey && riseKey('cookies')")
    }
    @objc func openLogins() {   // 목록은 대화 화면에 뜸 (사이트·아이디만, 비밀번호는 복사할 때만 앱이 꺼냄)
        (NSApp.delegate as? App)?.web.evaluateJavaScript("window.riseKey && riseKey('logins')")
    }
    /// 계정이 여럿인 사이트: 로그인 칸을 누르면 저장된 아이디를 고르게 함 (Chrome처럼)
    func pickLogin(_ host: String, _ x: Double, _ y: Double) {
        guard let logins = Keychain.find(host), !logins.isEmpty else { return }
        let m = NSMenu()
        for l in logins {
            let i = m.addItem(withTitle: l.user.isEmpty ? tr("저장된 비밀번호") : l.user, action: #selector(fillPicked(_:)), keyEquivalent: "")
            i.target = self; i.representedObject = l.user
        }
        m.addItem(.separator())
        m.addItem(withTitle: tr("저장된 비밀번호…"), action: #selector(openLogins), keyEquivalent: "").target = self
        m.popUp(positioning: nil, at: NSPoint(x: x * web.pageZoom, y: y * web.pageZoom), in: web)
    }
    @objc func fillPicked(_ i: NSMenuItem) {
        guard let host = web.url?.host, let user = i.representedObject as? String,
              let l = Keychain.find(host)?.first(where: { $0.user == user }) else { return }
        web.callAsyncJavaScript("window.__riseFill && window.__riseFill(user, pw)", arguments: ["user": l.user, "pw": l.pw],
                                in: nil, in: Browser.pwWorld, completionHandler: nil)
    }
    @objc func clearSite() {
        guard let h = web.url?.host else { return }
        let store = web.configuration.websiteDataStore, kinds = WKWebsiteDataStore.allWebsiteDataTypes()
        store.fetchDataRecords(ofTypes: kinds) { [weak self] recs in
            let mine = recs.filter { h == $0.displayName || h.hasSuffix("." + $0.displayName) }
            store.removeData(ofTypes: kinds, for: mine) { self?.web.reload() }
        }
    }
    @objc func clearAll() {
        sheet(alert(tr("모든 사이트의 쿠키·데이터 지우기"), tr("인앱 브라우저의 모든 로그인이 풀립니다."), ["지우기", "취소"])) { [weak self] r in
            guard r == .alertFirstButtonReturn else { return }
            WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) { self?.web.reload() }
        }
    }

    // ---------- Opus의 조작 ----------
    func js(_ call: String, _ args: [String: Any] = [:]) async throws -> String {
        try await withCheckedThrowingContinuation { (k: CheckedContinuation<String, Error>) in
            web.callAsyncJavaScript(pageTools + "\n" + call, arguments: args, in: nil, in: world) { r in
                switch r {
                case .success(let v): k.resume(returning: v as? String ?? "\(v)")
                case .failure(let e):
                    let msg = (e as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? e.localizedDescription
                    k.resume(throwing: Fail(msg))
                }
            }
        }
    }

    /// 페이지가 바뀌는 중이면 끝날 때까지 (최대 15초)
    func settle(_ first: Double = 0.4) async {
        try? await Task.sleep(nanoseconds: UInt64(first * 1e9))
        var waited = 0.0
        while web.isLoading && waited < 15 {
            try? await Task.sleep(nanoseconds: 200_000_000)
            waited += 0.2
        }
        try? await Task.sleep(nanoseconds: 300_000_000)
    }

    var here: String { "지금: \(web.title ?? "") (\(web.url?.absoluteString ?? "빈 페이지"))" }

    func perform(_ a: [String: Any]) async throws -> (String, String?) {
        let id = (a["id"] as? NSNumber)?.intValue ?? -1
        switch a["action"] as? String ?? "" {
        case "open":
            guard let u = a["url"] as? String, Browser.url(u) != nil else { throw Fail("url 필요") }
            open(u)
            await settle(0.6)
            return (try await js("return R.read()"), nil)
        case "read":
            return (try await js("return R.read()"), nil)
        case "click":
            let r = try await js("return await R.click(id)", ["id": id])
            await settle(0.8)
            return (r + "\n" + here, nil)
        case "type":
            let submit = a["submit"] as? Bool ?? false
            let r = try await js("return await R.type(id, text, submit)", ["id": id, "text": a["text"] as? String ?? "", "submit": submit])
            if submit { await settle(0.8) }
            return (r + "\n" + here, nil)
        case "press":
            let r = try await js("return await R.press(key)", ["key": a["key"] as? String ?? "Enter"])
            await settle(0.6)
            return (r + "\n" + here, nil)
        case "scroll":
            return (try await js("return await R.scroll(dy)", ["dy": (a["dy"] as? NSNumber)?.intValue ?? 600]), nil)
        case "back":
            guard web.canGoBack else { throw Fail("뒤로 갈 페이지 없음") }
            web.goBack()
            await settle()
            return ("뒤로 이동함. " + here, nil)
        case "screenshot":
            let image = try await shot()
            return ("화면 캡처함. " + here, image)
        default:
            throw Fail("모르는 동작")
        }
    }

    func shot() async throws -> String {
        try await withCheckedThrowingContinuation { (k: CheckedContinuation<String, Error>) in
            let cfg = WKSnapshotConfiguration()
            cfg.snapshotWidth = NSNumber(value: Double(min(web.bounds.width, 1280)))
            web.takeSnapshot(with: cfg) { img, err in
                guard let img, let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
                      let jpg = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.7]) else {
                    k.resume(throwing: Fail(err?.localizedDescription ?? "화면 캡처 실패"))
                    return
                }
                k.resume(returning: jpg.base64EncodedString())
            }
        }
    }
}

/// 오른쪽 패널의 터미널: 사용자의 로그인 셸(zsh)을 PTY로 열고 xterm.js 화면과 이어 줌
@available(macOS 11.3, *)
extension Browser: WKDownloadDelegate {
    func download(_ dl: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String, completionHandler done: @escaping (URL?) -> Void) {
        let dir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let base = (name as NSString).deletingPathExtension, ext = (name as NSString).pathExtension
        var url = dir.appendingPathComponent(name), i = 1
        while FileManager.default.fileExists(atPath: url.path) {
            url = dir.appendingPathComponent(base + " (\(i))" + (ext.isEmpty ? "" : "." + ext)); i += 1
        }
        downloads[ObjectIdentifier(dl)] = url
        done(url)
    }
    func downloadDidFinish(_ dl: WKDownload) {
        if let u = downloads.removeValue(forKey: ObjectIdentifier(dl)) { NSWorkspace.shared.activateFileViewerSelecting([u]) }
    }
    func download(_ dl: WKDownload, didFailWithError e: Error, resumeData: Data?) { downloads.removeValue(forKey: ObjectIdentifier(dl)) }
}

/// 인앱 브라우저의 로그인 정보: macOS 키체인(로그인 키체인)의 인터넷 암호로. 사이트(host)마다, 계정(아이디)마다
enum Keychain {
    static func base(_ host: String) -> [String: Any] {
        [kSecClass as String: kSecClassInternetPassword, kSecAttrServer as String: host, kSecAttrLabel as String: "\(APP) · \(host)"]
    }
    static func find(_ host: String) -> [(user: String, pw: String)]? {
        var q = base(host)
        q[kSecMatchLimit as String] = kSecMatchLimitAll; q[kSecReturnAttributes as String] = true; q[kSecReturnData as String] = true
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let items = out as? [[String: Any]] else { return nil }
        return items.compactMap { i in
            guard let d = i[kSecValueData as String] as? Data, let pw = String(data: d, encoding: .utf8) else { return nil }
            return (i[kSecAttrAccount as String] as? String ?? "", pw)
        }
    }
    static func save(_ host: String, _ user: String, _ pw: String) {
        var q = base(host); q[kSecAttrAccount as String] = user
        let data = Data(pw.utf8)
        if SecItemUpdate(q as CFDictionary, [kSecValueData as String: data] as CFDictionary) == errSecItemNotFound {
            q[kSecValueData as String] = data
            SecItemAdd(q as CFDictionary, nil)
        }
    }
    @discardableResult
    static func delete(_ host: String, _ user: String) -> Bool {
        var q = base(host); q[kSecAttrAccount as String] = user
        let st = SecItemDelete(q as CFDictionary)
        return st == errSecSuccess || st == errSecItemNotFound
    }
    /// 저장된 로그인 전부 (사이트·아이디만: 비밀번호는 읽지 않음, 그래서 macOS가 묻지 않음)
    static func all() -> [(host: String, user: String)] {
        let q: [String: Any] = [kSecClass as String: kSecClassInternetPassword, kSecMatchLimit as String: kSecMatchLimitAll, kSecReturnAttributes as String: true]
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let items = out as? [[String: Any]] else { return [] }
        return items.compactMap { i -> (host: String, user: String)? in
            guard let h = i[kSecAttrServer as String] as? String, i[kSecAttrLabel as String] as? String == "\(APP) · \(h)" else { return nil }
            return (h, i[kSecAttrAccount as String] as? String ?? "")
        }.sorted { $0.host == $1.host ? $0.user < $1.user : $0.host < $1.host }
    }
}

/// 로그인 저장용 글 (rise-login 칸막이: 페이지 글·AI 조작 도구와 섞이지 않음). https 페이지만
let loginScript = #"""
(() => {
  if (location.protocol !== "https:") return;
  const vis = x => x.offsetParent !== null;
  const userField = scope => [...scope.querySelectorAll('input[autocomplete~="username"],input[type=email],input[type=text],input[type=tel],input:not([type])')]
    .filter(vis);
  // 아이디만 받는 첫 단계 (구글 등): 그 칸만 골라 기억했다가 다음 단계의 비밀번호와 함께 저장
  const ID = 'input[autocomplete~="username"],input[type=email],input[name*=user i],input[name*=email i],input[name*=login i],input[name*=identifier i],input[id*=identifier i],input[id*=email i],input[id*=user i]';
  const KEY = "__rise_login_user";
  const idField = () => [...document.querySelectorAll(ID)].filter(x => vis(x) && x.type !== "password" && x.type !== "hidden");
  const pwField = () => [...document.querySelectorAll("input[type=password]")].filter(vis);
  const grab = () => {
    const p = [...document.querySelectorAll("input[type=password]")].find(x => x.value);
    if (!p) {
      const u = idField().filter(x => x.value).pop();
      if (u) try { sessionStorage.setItem(KEY, u.value); } catch {}
      return;
    }
    const u = userField(p.form || document).filter(x => x.value).pop();
    let user = u ? u.value : "";
    if (!user) try { user = sessionStorage.getItem(KEY) || ""; } catch {}
    webkit.messageHandlers.risePw.postMessage({ host: location.host, user, pw: p.value });
  };
  document.addEventListener("submit", grab, true);
  document.addEventListener("click", e => { if (e.target.closest && e.target.closest('button,input[type=submit],[role=button]')) setTimeout(grab, 0); }, true);
  document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.tagName === "INPUT") grab(); }, true);
  const set = (el, v) => {   // React 같은 화면도 값이 바뀐 줄 알게
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  let names = [], pending = null;
  const fillNow = () => {
    if (!pending) return;
    const p = pwField()[0];
    if (!p) {   // 아이디만 받는 단계
      const u = idField()[0];
      if (u && pending.user && !u.value) set(u, pending.user);
      return;
    }
    if (p.value) return;
    const u = userField(p.form || document).pop();
    if (u && pending.user && !u.value) set(u, pending.user);
    set(p, pending.pw); pending = null;
  };
  window.__riseFill = (user, pw) => { pending = { user, pw }; fillNow(); setTimeout(() => { pending = null; }, 60000); };
  window.__riseLogins = (list, user, pw) => { names = list || []; if (pw) window.__riseFill(user, pw); };
  new MutationObserver(() => { if (pending) fillNow(); }).observe(document.documentElement, { childList: true, subtree: true });   // 늦게 그려지는 로그인 칸
  // 계정이 여럿이면 빈 로그인 칸을 누를 때 앱이 고르는 메뉴를 띄움
  document.addEventListener("pointerdown", e => {
    const f = e.target;
    if (names.length < 2 || !f.matches || f.value || !(f.type === "password" || f.matches(ID))) return;
    const r = f.getBoundingClientRect();
    webkit.messageHandlers.risePw.postMessage({ host: location.host, pick: true, x: r.left, y: r.bottom + 2 });
  }, true);
})();
"""#

/// 사용자의 Chrome 계열 브라우저에서 로그인(쿠키) 가져오기 (Codex 앱의 인앱 브라우저처럼).
/// 사이트 목록은 이름만 읽고, 값은 사용자가 고른 사이트만 풂. 푸는 열쇠는 macOS 키체인의 "<브라우저> Safe Storage"
/// (처음에 macOS가 사용자에게 허락을 물음). Chrome이 켜져 있어도 읽게 쿠키 파일을 임시로 복사해서 읽고 바로 지움.
enum ChromeCookies {
    struct Browser { let id, name, dir, service, account: String }
    struct Cookie { let host, name, value, path: String; let expires: Double; let secure, httpOnly: Bool; let sameSite: Int }
    static let home = NSHomeDirectory() + "/Library/Application Support/"
    static let all = [
        Browser(id: "chrome", name: "Chrome", dir: home + "Google/Chrome", service: "Chrome Safe Storage", account: "Chrome"),
        Browser(id: "brave", name: "Brave", dir: home + "BraveSoftware/Brave-Browser", service: "Brave Safe Storage", account: "Brave"),
        Browser(id: "edge", name: "Edge", dir: home + "Microsoft Edge", service: "Microsoft Edge Safe Storage", account: "Microsoft Edge"),
        Browser(id: "arc", name: "Arc", dir: home + "Arc/User Data", service: "Arc Safe Storage", account: "Arc"),
        Browser(id: "chromium", name: "Chromium", dir: home + "Chromium", service: "Chromium Safe Storage", account: "Chromium"),
    ]

    /// 이 Mac에 있는 브라우저와 프로필 (프로필 이름은 Local State에서)
    static func browsers() -> [[String: Any]] {
        all.compactMap { b in
            let names = ((try? JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: b.dir + "/Local State"))))
                as? [String: Any]).flatMap { ($0["profile"] as? [String: Any])?["info_cache"] as? [String: Any] } ?? [:]
            // 폴더 목록을 못 읽어도(macOS가 막음) Local State의 프로필 이름과 Default로 찾아봄
            let listed = (try? FileManager.default.contentsOfDirectory(atPath: b.dir)) ?? (["Default"] + Array(names.keys))
            let dirs = Array(Set(listed)).filter { $0 == "Default" || $0.hasPrefix("Profile ") }.sorted()
            let profiles = dirs.filter { cookieFile(b, $0) != nil }.map { d in
                ["id": d, "name": ((names[d] as? [String: Any])?["name"] as? String) ?? d] }
            return profiles.isEmpty ? nil : ["id": b.id, "name": b.name, "profiles": profiles]
        }
    }

    /// 있는데 읽지 못하는 브라우저 (macOS 개인정보 보호가 막음: 시스템 설정 › 전체 디스크 접근 권한에서 RISE를 켜야 함)
    static func blocked() -> [String] {
        all.filter { b in
            FileManager.default.fileExists(atPath: b.dir)
                && (try? FileManager.default.contentsOfDirectory(atPath: b.dir)) == nil
        }.map(\.name)
    }

    static func cookieFile(_ b: Browser, _ profile: String) -> String? {
        guard !profile.contains("/"), !profile.contains("..") else { return nil }
        for f in ["/\(profile)/Network/Cookies", "/\(profile)/Cookies"] where FileManager.default.fileExists(atPath: b.dir + f) { return b.dir + f }
        return nil
    }

    /// 쿠키 파일을 임시로 복사해 열고 닫은 뒤 지움
    static func withDB<T>(_ file: String, _ body: (OpaquePointer) -> T) -> T? {
        let tmp = NSTemporaryDirectory() + "rise-ck-\(UUID().uuidString).db"
        defer { try? FileManager.default.removeItem(atPath: tmp) }
        guard (try? FileManager.default.copyItem(atPath: file, toPath: tmp)) != nil else { return nil }
        var db: OpaquePointer?
        guard sqlite3_open_v2(tmp, &db, SQLITE_OPEN_READONLY, nil) == SQLITE_OK, let db else { return nil }
        defer { sqlite3_close(db) }
        return body(db)
    }

    static func text(_ st: OpaquePointer, _ i: Int32) -> String { sqlite3_column_text(st, i).map { String(cString: $0) } ?? "" }

    /// 사이트(host_key)별 쿠키 수. 값은 읽지 않음. 파일을 읽지 못하면(macOS가 막음) nil
    static func hosts(_ b: Browser, _ profile: String) -> [[String: Any]]? {
        guard let f = cookieFile(b, profile) else { return [] }
        return withDB(f) { db in
            var st: OpaquePointer?, out: [String: Int] = [:]
            guard sqlite3_prepare_v2(db, "SELECT host_key, count(*) FROM cookies GROUP BY host_key", -1, &st, nil) == SQLITE_OK else { return [] }
            defer { sqlite3_finalize(st) }
            while sqlite3_step(st) == SQLITE_ROW {
                let h = text(st!, 0).trimmingCharacters(in: CharacterSet(charactersIn: "."))
                let site = h.split(separator: ".").suffix(2).joined(separator: ".")   // 같은 사이트는 한 줄로 (accounts.google.com → google.com)
                out[site, default: 0] += Int(sqlite3_column_int(st, 1))
            }
            return out.sorted { $0.value > $1.value }.map { ["host": $0.key, "count": $0.value] }
        }
    }

    /// 키체인의 브라우저 열쇠 (처음에 macOS가 허락을 물음)
    static func secret(_ b: Browser) -> String? {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: b.service,
                                kSecAttrAccount as String: b.account, kSecReturnData as String: true]
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }

    static func aesKey(_ password: String) -> Data {
        var key = Data(count: kCCKeySizeAES128)
        let salt = Array("saltysalt".utf8)
        _ = key.withUnsafeMutableBytes { k in
            CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2), password, password.utf8.count, salt, salt.count,
                                 CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA1), 1003, k.bindMemory(to: UInt8.self).baseAddress, kCCKeySizeAES128)
        }
        return key
    }

    /// v10 값 풀기 (AES-128-CBC, iv = 공백 16개). 새 Chrome은 앞 32바이트가 사이트 이름의 SHA-256이라 떼어 냄
    static func decrypt(_ enc: Data, key: Data, host: String) -> String? {
        guard enc.count > 3, enc.prefix(3) == Data("v10".utf8) else { return nil }
        let body = enc.dropFirst(3), iv = Data(repeating: 0x20, count: 16)
        let cap = body.count + kCCBlockSizeAES128
        var out = Data(count: cap), n = 0
        let st = out.withUnsafeMutableBytes { o in body.withUnsafeBytes { i in key.withUnsafeBytes { k in iv.withUnsafeBytes { v in
            CCCrypt(CCOperation(kCCDecrypt), CCAlgorithm(kCCAlgorithmAES128), CCOptions(kCCOptionPKCS7Padding),
                    k.baseAddress, key.count, v.baseAddress, i.baseAddress, body.count, o.baseAddress, cap, &n) } } } }
        guard st == kCCSuccess else { return nil }
        var plain = out.prefix(n)
        if plain.count >= 32, plain.prefix(32) == Data(SHA256.hash(data: Data(host.utf8))) { plain = plain.dropFirst(32) }
        return String(data: plain, encoding: .utf8)
    }

    /// 고른 사이트(그 하위 주소 포함)의 쿠키를 풀어서 돌려줌. 열쇠를 못 받으면 nil
    static func export(_ b: Browser, _ profile: String, sites: Set<String>) -> [Cookie]? {
        guard let f = cookieFile(b, profile), let pw = secret(b) else { return nil }
        let key = aesKey(pw)
        return withDB(f) { db -> [Cookie] in
            var st: OpaquePointer?, out: [Cookie] = []
            let sql = "SELECT host_key, name, value, encrypted_value, path, expires_utc, is_secure, is_httponly, samesite FROM cookies"
            guard sqlite3_prepare_v2(db, sql, -1, &st, nil) == SQLITE_OK else { return [] }
            defer { sqlite3_finalize(st) }
            while sqlite3_step(st) == SQLITE_ROW {
                let host = text(st!, 0), bare = host.trimmingCharacters(in: CharacterSet(charactersIn: "."))
                guard sites.contains(where: { bare == $0 || bare.hasSuffix("." + $0) }) else { continue }
                var value = text(st!, 2)
                if value.isEmpty, let p = sqlite3_column_blob(st, 3) {
                    let enc = Data(bytes: p, count: Int(sqlite3_column_bytes(st, 3)))
                    guard let v = decrypt(enc, key: key, host: host) else { continue }
                    value = v
                }
                let utc = Double(sqlite3_column_int64(st, 5))   // 1601년부터 마이크로초
                out.append(Cookie(host: host, name: text(st!, 1), value: value, path: text(st!, 4),
                                  expires: utc > 0 ? utc / 1e6 - 11644473600 : 0, secure: sqlite3_column_int(st, 6) != 0,
                                  httpOnly: sqlite3_column_int(st, 7) != 0, sameSite: Int(sqlite3_column_int(st, 8))))
            }
            return out
        }
    }
}

final class Term: NSObject, WKScriptMessageHandler {
    let web: WKWebView
    var fd: Int32 = -1
    var pid: pid_t = 0
    var size = winsize(ws_row: 24, ws_col: 80, ws_xpixel: 0, ws_ypixel: 0)
    var folder = ""   // 시작할 폴더 ("" = 홈)

    override init() {
        let c = WKWebViewConfiguration()
        web = WKWebView(frame: .zero, configuration: c)
        super.init()
        c.userContentController.add(self, name: "term")
        if let dir = Bundle.main.resourceURL?.appendingPathComponent("term") {
            web.loadFileURL(dir.appendingPathComponent("term.html"), allowingReadAccessTo: dir)
        }
    }

    func focus() {
        web.window?.makeFirstResponder(web)
        web.evaluateJavaScript("window.termFocus && termFocus()")
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let d = m.body as? [String: Any] else { return }
        switch d["kind"] as? String {
        case "ready", "resize":
            size.ws_col = UInt16((d["cols"] as? NSNumber)?.intValue ?? 80)
            size.ws_row = UInt16((d["rows"] as? NSNumber)?.intValue ?? 24)
            if fd < 0 { start() } else { _ = ioctl(fd, 0x8008_7467, &size) }  // TIOCSWINSZ
        case "input":
            if fd < 0 { start(); return }
            let bytes = Array((d["data"] as? String ?? "").utf8)
            _ = bytes.withUnsafeBytes { write(fd, $0.baseAddress, $0.count) }
        default: break
        }
    }

    func start() {
        let shell = String(cString: getpwuid(getuid()).pointee.pw_shell)
        var env = ProcessInfo.processInfo.environment
        env["TERM"] = "xterm-256color"
        env["COLORTERM"] = "truecolor"
        env["TERM_PROGRAM"] = "TOPG"
        env["LANG"] = env["LANG"] ?? "ko_KR.UTF-8"
        // fork 뒤 자식에서는 메모리를 새로 잡으면 안 돼서, 넘길 문자열을 미리 만들어 둠
        var isDir: ObjCBool = false
        let at = !folder.isEmpty && FileManager.default.fileExists(atPath: folder, isDirectory: &isDir) && isDir.boolValue ? folder : NSHomeDirectory()
        let path = strdup(shell), home = strdup(at)   // 코딩 대화에서 열면 그 프로젝트 폴더에서 시작
        let argv = UnsafeMutablePointer<UnsafeMutablePointer<CChar>?>.allocate(capacity: 2)
        argv[0] = strdup("-" + (shell as NSString).lastPathComponent)  // 앞에 - = 로그인 셸 (PATH 등을 사용자 설정대로)
        argv[1] = nil
        let pairs = env.map { "\($0.key)=\($0.value)" }
        let envp = UnsafeMutablePointer<UnsafeMutablePointer<CChar>?>.allocate(capacity: pairs.count + 1)
        for (i, s) in pairs.enumerated() { envp[i] = strdup(s) }
        envp[pairs.count] = nil
        var master: Int32 = -1
        let child = forkpty(&master, nil, nil, &size)
        if child == 0 {
            chdir(home)
            execve(path, argv, envp)
            _exit(127)
        }
        free(path); free(home); free(argv[0]); argv.deallocate()
        for i in 0..<pairs.count { free(envp[i]) }
        envp.deallocate()
        guard child > 0 else { return }
        fd = master
        pid = child
        let src = DispatchSource.makeReadSource(fileDescriptor: master, queue: .global())
        src.setEventHandler { [weak self] in
            var buf = [UInt8](repeating: 0, count: 65536)
            let n = read(master, &buf, buf.count)
            if n <= 0 { src.cancel(); return }
            let b64 = Data(buf[0..<n]).base64EncodedString()
            DispatchQueue.main.async { self?.web.evaluateJavaScript("termWrite('\(b64)')") }
        }
        src.setCancelHandler { [weak self] in
            close(master)
            var status: Int32 = 0
            waitpid(child, &status, 0)
            DispatchQueue.main.async {
                guard let self else { return }
                self.fd = -1
                let msg = Data("\r\n\u{1b}[2m\(tr("[셸 종료됨. 아무 키나 누르면 새로 열기]"))\u{1b}[0m\r\n".utf8).base64EncodedString()
                self.web.evaluateJavaScript("termWrite('\(msg)')")
            }
        }
        src.resume()
    }

    func stop() { if pid > 0 { kill(pid, SIGHUP) } }
}

/// 탭 머리: Codex처럼 둥근 칸 하나 안에 아이콘·제목·× (×가 칸 밖으로 나오지 않게)
final class TabHead: NSView {
    let label = NSTextField(labelWithString: "")
    let x = NSButton()
    var onSelect: (() -> Void)?
    var selected = false { didSet { needsDisplay = true; setAccessibilityValue(selected) } }
    private var hover = false { didSet { needsDisplay = true } }
    override var wantsUpdateLayer: Bool { true }

    init(symbol: String, target: AnyObject, close: Selector) {
        super.init(frame: .zero)
        wantsLayer = true
        layer?.cornerRadius = 8
        let icon = NSImageView(image: NSImage(systemSymbolName: symbol, accessibilityDescription: nil)!)
        icon.symbolConfiguration = .init(pointSize: 11, weight: .regular)
        icon.contentTintColor = .secondaryLabelColor
        label.font = .systemFont(ofSize: 12)
        label.lineBreakMode = .byTruncatingTail
        label.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        x.image = NSImage(systemSymbolName: "xmark", accessibilityDescription: tr("탭 닫기"))
        x.symbolConfiguration = .init(pointSize: 9, weight: .semibold)
        x.isBordered = false
        x.contentTintColor = .secondaryLabelColor
        x.toolTip = tr("탭 닫기")
        x.target = target
        x.action = close
        let row = NSStackView(views: [icon, label, NSView(), x])
        row.spacing = 6
        row.edgeInsets = NSEdgeInsets(top: 0, left: 10, bottom: 0, right: 6)
        pin(row, in: self)
        NSLayoutConstraint.activate([heightAnchor.constraint(equalToConstant: 28), widthAnchor.constraint(equalToConstant: 180),
                                     x.widthAnchor.constraint(equalToConstant: 16), x.heightAnchor.constraint(equalToConstant: 16)])
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeInActiveApp, .inVisibleRect], owner: self))
        setAccessibilityElement(true)
        setAccessibilityRole(.radioButton)
    }

    required init?(coder: NSCoder) { fatalError() }

    var title: String {
        get { label.stringValue }
        set { label.stringValue = newValue; toolTip = newValue; setAccessibilityLabel(newValue) }
    }

    override func updateLayer() {  // 테마가 바뀌어도 색이 따라오게 여기서 칠함
        let c = NSColor.labelColor
        layer?.backgroundColor = (selected ? c.withAlphaComponent(0.08) : hover ? c.withAlphaComponent(0.04) : .clear).cgColor
        layer?.borderColor = c.withAlphaComponent(0.1).cgColor
        layer?.borderWidth = selected ? 1 : 0
    }

    override func hitTest(_ point: NSPoint) -> NSView? {  // ×만 따로, 나머지는 어디를 눌러도 탭 선택
        guard let v = super.hitTest(point) else { return nil }
        return v === x ? x : self
    }

    override func mouseDown(with event: NSEvent) { onSelect?() }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }  // 창이 뒤에 있어도 첫 클릭에 탭이 바뀜
    override func accessibilityPerformPress() -> Bool { onSelect?(); return true }
    override func mouseEntered(with event: NSEvent) { hover = true }
    override func mouseExited(with event: NSEvent) { hover = false }
}

/// 오른쪽 패널의 탭 하나: 브라우저 또는 터미널
final class PanelTab {
    let kind: String  // browser | terminal
    let browser: Browser?
    let term: Term?
    let head: TabHead
    var view: NSView { browser?.view ?? term!.web }

    init(kind: String, target: AnyObject, close: Selector) {
        self.kind = kind
        browser = kind == "browser" ? Browser() : nil
        term = kind == "terminal" ? Term() : nil
        head = TabHead(symbol: kind == "terminal" ? "terminal" : "globe", target: target, close: close)
    }
}

/// 창 오른쪽에 펼치는 패널: 탭 여러 개 (Codex처럼 +로 브라우저·터미널을 더 엶)
final class Panel: NSView {
    var tabs: [PanelTab] = []
    var current: PanelTab?
    let strip = NSStackView()
    var add: NSButton!, close: NSButton!
    let body = NSView()
    weak var owner: App?
    var terms = 0
    var tab: String { current?.kind ?? "browser" }

    /// Opus의 브라우저 조작: 보고 있는 브라우저 탭, 없으면 마지막 브라우저 탭, 그것도 없으면 새로
    var browser: Browser {
        let t = current?.kind == "browser" ? current! : (tabs.last { $0.kind == "browser" } ?? newTab("browser"))
        if t !== current { show(t) }
        return t.browser!
    }

    init(owner: App, closeAction: Selector) {
        super.init(frame: .zero)
        self.owner = owner
        add = symbolButton("plus", "새 탭", self, #selector(addMenu(_:)))
        close = symbolButton("xmark", "패널 닫기", owner, closeAction)
        strip.spacing = 4
        let scroll = NSScrollView()
        scroll.hasHorizontalScroller = false
        scroll.drawsBackground = false
        scroll.documentView = strip
        strip.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([strip.leadingAnchor.constraint(equalTo: scroll.contentView.leadingAnchor),
                                     strip.topAnchor.constraint(equalTo: scroll.contentView.topAnchor),
                                     strip.bottomAnchor.constraint(equalTo: scroll.contentView.bottomAnchor)])
        scroll.setContentHuggingPriority(.defaultLow, for: .horizontal)
        add.widthAnchor.constraint(equalToConstant: 28).isActive = true
        strip.addArrangedSubview(add)  // Codex처럼 + 는 마지막 탭 바로 뒤
        let head = NSStackView(views: [scroll, close])
        head.edgeInsets = NSEdgeInsets(top: 0, left: 8, bottom: 0, right: 8)
        pin(head, in: self, height: 40)
        let line = NSBox()
        line.boxType = .separator
        pin(line, in: self, below: head, height: 1)
        pin(body, in: self, below: line)
    }

    required init?(coder: NSCoder) { fatalError() }

    @discardableResult
    func newTab(_ kind: String, load: URLRequest? = nil, folder: String = "") -> PanelTab {
        let t = PanelTab(kind: kind, target: self, close: #selector(closeClicked(_:)))
        if kind == "terminal" { terms += 1 }
        t.term?.folder = folder
        t.head.title = kind == "terminal" ? (folder.isEmpty ? tr("터미널") + (terms > 1 ? " \(terms)" : "") : (folder as NSString).lastPathComponent) : tr("새 탭")
        t.head.onSelect = { [weak self, weak t] in if let t { self?.show(t) } }
        strip.insertArrangedSubview(t.head, at: strip.arrangedSubviews.count - 1)
        pin(t.view, in: body)
        tabs.append(t)
        if let b = t.browser {
            b.onTitle = { [weak t] title in if !title.isEmpty { t?.head.title = title } }
            b.onNewTab = { [weak self] req in self?.newTab("browser", load: req) }
            if let load { b.started = true; b.web.load(load) }
        }
        show(t)
        return t
    }

    func show(_ t: PanelTab) {
        current = t
        for x in tabs {
            x.view.isHidden = x !== t
            x.head.selected = x === t
        }
        t.browser?.startIfEmpty()
        if t.kind == "terminal" { t.term?.focus() }
        owner?.panelChanged()
    }

    /// 그 종류 탭을 보여 줌: 지금 탭이 그 종류면 그대로, 아니면 마지막 그 종류 탭, 없으면 새로
    func select(_ kind: String) {
        if current?.kind == kind { return show(current!) }
        if let t = tabs.last(where: { $0.kind == kind }) { show(t) } else { newTab(kind) }
    }

    /// 코딩 대화의 터미널: 그 프로젝트 폴더에서 연 터미널이 있으면 그것, 없으면 거기서 새로
    func terminal(at folder: String) {
        if let t = tabs.last(where: { $0.term?.folder == folder }) { show(t) } else { newTab("terminal", folder: folder) }
    }

    @objc func closeClicked(_ b: NSButton) {
        guard let t = tabs.first(where: { $0.head.x === b }) else { return }
        t.term?.stop()
        t.head.removeFromSuperview()
        t.view.removeFromSuperview()
        tabs.removeAll { $0 === t }
        if tabs.isEmpty { current = nil; owner?.closePanel() } else if current === t { show(tabs.last!) }
    }

    @objc func addMenu(_ b: NSButton) {
        let m = NSMenu()
        m.addItem(withTitle: tr("새 브라우저 탭"), action: #selector(addBrowser), keyEquivalent: "").target = self
        m.addItem(withTitle: tr("새 터미널"), action: #selector(addTerminal), keyEquivalent: "").target = self
        m.popUp(positioning: nil, at: NSPoint(x: 0, y: b.bounds.height + 4), in: b)
    }

    @objc func addBrowser() { newTab("browser") }
    @objc func addTerminal() { newTab("terminal") }

    func step(_ d: Int) {  // ⌃Tab / ⌃⇧Tab: 옆 탭으로 (끝에서 돌아감)
        guard let c = current, let i = tabs.firstIndex(where: { $0 === c }), tabs.count > 1 else { return }
        show(tabs[(i + d + tabs.count) % tabs.count])
    }

    func stopAll() { tabs.forEach { $0.term?.stop() } }

    func relabel() {  // 화면 언어가 바뀌면
        for t in tabs where t.kind == "browser" { t.browser?.field.placeholderString = tr("주소 또는 검색어") }
        add.toolTip = tr("새 탭")
        close.toolTip = tr("패널 닫기")
    }
}

/// 창이 화면보다 넓거나 높아지지 않게 함. 예전에 저장된 크기로 돌아갈 때(앱을 켤 때, 전체 채우기를 풀 때,
/// 패널을 닫으며 원래 폭으로 돌릴 때) 화면보다 크면 오른쪽이 화면 밖으로 나갔음
final class FitWindow: NSWindow {
    override func setFrame(_ r: NSRect, display: Bool) {
        var r = r
        // 전체 화면은 화면 전체를 씀 (메뉴 막대 아래로 줄이면 위에 검은 띠가 남음)
        if !styleMask.contains(.fullScreen), let s = (screen ?? NSScreen.main)?.visibleFrame {
            r.size.width = min(r.width, s.width)
            r.size.height = min(r.height, s.height)
            if r.maxX > s.maxX { r.origin.x = max(s.minX, s.maxX - r.width) }
            if r.minX < s.minX { r.origin.x = s.minX }   // 왼쪽으로 화면 밖 (큰 모니터에서 노트북 화면으로 바뀐 뒤 등)
            if r.maxY > s.maxY { r.origin.y = max(s.minY, s.maxY - r.height) }
            if r.minY < s.minY { r.origin.y = s.minY }
        }
        super.setFrame(r, display: display)
    }
}

final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler,
    UNUserNotificationCenterDelegate, AVAudioPlayerDelegate, NSSplitViewDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var wakingUp = false
    var macvmBusy = false
    var awakeToken: NSObjectProtocol?   // 답하는 동안 잠들지 않게 잡아 둔 것 (keepAwake)
    var macvmProc: Process?   // 돌고 있는 macvm/start.sh (취소하려고 잡아 둠)

    /// 설치된 프로그램 폴더 (~/TOP G)
    var programDir: String { bundledRuntime != nil ? bundledProgram : riseHome }   // Docker 없는 판: 프로그램(가상 머신 스크립트 등)은 앱 안에 있음

    /// Mac 가상 머신 켜기 (화면의 "Mac 켜기"): macvm/start.sh 가 처음이면 내려받아 설치하고 켬. 진행은 한 줄씩 화면으로
    func startMacVM() {
        if macvmBusy { return }
        let script = programDir + "/macvm/start.sh"
        guard FileManager.default.fileExists(atPath: script) else { macStep("fail:missing", 0); return }
        let p = Process(), pipe = Pipe()
        p.executableURL = URL(fileURLWithPath: "/bin/bash")
        p.arguments = [script]
        var env = ProcessInfo.processInfo.environment
        env["RISE_PORT"] = String(riseURL.port ?? 8765)
        env["RISE_DIR"] = riseHome   // 가상 머신과 파일이 오가는 share 폴더가 있는 곳
        p.environment = env
        p.standardInput = FileHandle.nullDevice
        p.standardOutput = pipe
        p.standardError = FileHandle.nullDevice
        do { try p.run() } catch { macStep("fail:start", 0); return }
        macvmBusy = true
        macvmProc = p
        Task { @MainActor in
            var ended = false
            do { for try await line in pipe.fileHandleForReading.bytes.lines {
                let w = line.split(separator: " ").map(String.init)
                switch w.first {
                case "STEP": macStep(w.count > 1 ? w[1] : "start", Int(w.count > 2 ? w[2] : "0") ?? 0)
                case "DONE": macStep("done", 100); ended = true
                case "FAIL": macStep("fail:" + (w.count > 1 ? w[1] : "start"), 0); ended = true
                default: break
                }
            } } catch {}
            if !ended { macStep("fail:start", 0) }
            macvmBusy = false
            macvmProc = nil
            macState()
        }
    }

    /// 쿠키 가져오기 (화면의 고르기 창과 주고받음). list: 브라우저·프로필·사이트 목록. import: 고른 사이트를 RISE 브라우저·에이전트 컴퓨터로
    func cookies(_ d: [String: Any]) {
        let action = d["action"] as? String ?? "list", wantB = d["browser"] as? String ?? "", wantP = d["profile"] as? String ?? ""
        if action == "settings" {   // 막혀 있을 때: 전체 디스크 접근 권한 화면을 엶 (켜는 것은 사용자가)
            NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles")!)
            return
        }
        let reply = { [weak self] (fn: String, obj: [String: Any]) in
            guard let data = try? JSONSerialization.data(withJSONObject: obj), let json = String(data: data, encoding: .utf8) else { return }
            DispatchQueue.main.async { self?.web.evaluateJavaScript("window.\(fn) && \(fn)(\(json))") }
        }
        DispatchQueue.global().async {
            let list = ChromeCookies.browsers()
            let have = Set(list.compactMap { $0["id"] as? String })
            guard let b = ChromeCookies.all.first(where: { $0.id == wantB && have.contains($0.id) }) ?? ChromeCookies.all.first(where: { have.contains($0.id) }) else {
                return reply("riseCookies", ["browsers": [], "hosts": [], "blocked": ChromeCookies.blocked()])
            }
            let profiles = (list.first { ($0["id"] as? String) == b.id }?["profiles"] as? [[String: Any]]) ?? []
            let p = profiles.contains { ($0["id"] as? String) == wantP } ? wantP : (profiles.first?["id"] as? String ?? "Default")
            if action == "list" {
                let hs = ChromeCookies.hosts(b, p)
                return reply("riseCookies", ["browsers": list, "browser": b.id, "profile": p, "hosts": hs ?? [], "blocked": hs == nil ? [b.name] : []])
            }
            let targets = Set(d["targets"] as? [String] ?? [])
            guard let got = ChromeCookies.export(b, p, sites: Set(d["hosts"] as? [String] ?? [])) else {
                return reply("riseCookiesDone", ["error": "key"])   // 키체인 허락을 받지 못함
            }
            var vm = 0
            if targets.contains("vm") {
                let same = ["None", "Lax", "Strict"]
                let body: [String: Any] = ["cookies": got.map { c -> [String: Any] in
                    ["name": c.name, "value": c.value, "domain": c.host, "path": c.path.isEmpty ? "/" : c.path, "expires": c.expires,
                     "secure": c.secure, "httpOnly": c.httpOnly, "sameSite": (0...2).contains(c.sameSite) ? same[c.sameSite] : ""] }]
                var req = URLRequest(url: riseURL.appendingPathComponent("api/vm/cookies"))
                req.httpMethod = "POST"
                req.setValue("application/json", forHTTPHeaderField: "Content-Type")
                req.setValue("1", forHTTPHeaderField: "X-Rise")
                req.httpBody = try? JSONSerialization.data(withJSONObject: body)
                req.timeoutInterval = 700
                let sem = DispatchSemaphore(value: 0)
                URLSession.shared.dataTask(with: req) { data, _, _ in
                    vm = ((data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any])?["ok"] as? Int) ?? 0
                    sem.signal()
                }.resume()
                sem.wait()
            }
            guard targets.contains("app") else { return reply("riseCookiesDone", ["app": 0, "vm": vm, "total": got.count]) }
            DispatchQueue.main.async {
                let store = WKWebsiteDataStore.default().httpCookieStore, group = DispatchGroup()
                var app = 0
                for c in got {
                    var props: [HTTPCookiePropertyKey: Any] = [.domain: c.host, .path: c.path.isEmpty ? "/" : c.path, .name: c.name, .value: c.value]
                    if c.secure { props[.secure] = "TRUE" }
                    if c.expires > 0 { props[.expires] = Date(timeIntervalSince1970: c.expires) }
                    if c.httpOnly { props[HTTPCookiePropertyKey("HttpOnly")] = "TRUE" }
                    if c.sameSite == 1 { props[.sameSitePolicy] = HTTPCookieStringPolicy.sameSiteLax }
                    if c.sameSite == 2 { props[.sameSitePolicy] = HTTPCookieStringPolicy.sameSiteStrict }
                    guard let cookie = HTTPCookie(properties: props) else { continue }
                    group.enter()
                    store.setCookie(cookie) { app += 1; group.leave() }
                }
                group.notify(queue: .main) { reply("riseCookiesDone", ["app": app, "vm": vm, "total": got.count]) }
            }
        }
    }

    /// 저장된 비밀번호 (인앱 브라우저가 키체인에 저장한 것): 목록은 사이트·아이디만. 복사는 Mac 암호·Touch ID를 확인한 뒤 클립보드로
    func logins(_ d: [String: Any]) {
        let host = d["host"] as? String ?? "", user = d["user"] as? String ?? ""
        let send = { [weak self] (obj: [String: Any]) in
            guard let data = try? JSONSerialization.data(withJSONObject: obj), let json = String(data: data, encoding: .utf8) else { return }
            self?.web.evaluateJavaScript("window.riseLogins && riseLogins(\(json))")
        }
        switch d["action"] as? String {
        case "copy":
            LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: tr("저장된 비밀번호 복사")) { ok, _ in
                DispatchQueue.main.async {
                    guard ok, let pw = Keychain.find(host)?.first(where: { $0.user == user })?.pw else { return }
                    let pb = NSPasteboard.general
                    pb.clearContents()
                    pb.setString(pw, forType: .string)
                    pb.setString("", forType: NSPasteboard.PasteboardType("org.nspasteboard.ConcealedType"))   // 클립보드 기록 앱이 남기지 않게
                    send(["copied": true])
                }
            }
            return
        case "delete":
            if !Keychain.delete(host, user) { send(["error": "delete"]) }   // 키체인이 막음: 화면이 알림
        case "unblock":
            UserDefaults.standard.set((UserDefaults.standard.stringArray(forKey: "neverSave") ?? []).filter { $0 != host }, forKey: "neverSave")
        default: break
        }
        send(["items": Keychain.all().map { ["host": $0.host, "user": $0.user] }, "never": UserDefaults.standard.stringArray(forKey: "neverSave") ?? []])
    }

    /// 에이전트 컴퓨터 켜기·끄기 (컴퓨터 패널의 ⋯): Linux는 desktop 컨테이너만 (docker compose), Mac 끄기는 macvm/stop.sh. 끝나면 riseVmPower
    func vmPower(_ d: [String: Any]) {
        let target = d["target"] as? String == "mac" ? "mac" : "linux", start = d["action"] as? String == "start"
        if target == "mac" && start { return startMacVM() }
        // 취소: start.sh에 끝내라고 알림 (스스로 내려받기·설치를 멈추고 "FAIL cancel"을 보냄). 삭제: 받은 것을 모두 지움
        if target == "mac" && d["action"] as? String == "cancel" { macvmProc?.terminate(); return }
        if target == "mac" && d["action"] as? String == "delete" { return deleteMacVM() }
        if target == "mac" && d["action"] as? String == "reinstall" { return deleteMacVM(thenInstall: true) }   // 지우고 바로 새로 설치
        if target == "mac" && d["action"] as? String == "status" { return macState() }
        web.evaluateJavaScript("window.riseVmPower && riseVmPower({target: '\(target)', ack: true})")   // 받았음 (화면은 이게 없으면 예전 앱으로 봄)
        let dir = programDir, port = String(riseURL.port ?? 8765)
        DispatchQueue.global().async {
            var ok = false
            if target == "mac" {
                let p = Process()
                p.executableURL = URL(fileURLWithPath: "/bin/bash")
                p.arguments = [dir + "/macvm/stop.sh"]
                var env = ProcessInfo.processInfo.environment   // HOME 이 있어야 ~/.agent-mac 을 찾음
                env["RISE_PORT"] = port
                p.environment = env
                p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
                if (try? p.run()) != nil { p.waitUntilExit(); ok = p.terminationStatus == 0 }
            } else if let docker = dockerCLI {
                let compose = FileManager.default.fileExists(atPath: dir + "/compose.yaml")
                if run(docker, ["info"]) != 0 {   // Docker가 꺼져 있음: 켤 때는 Docker부터 켜고 기다림 (사용자가 따로 켜지 않아도), 끌 때는 이미 꺼진 것
                    if !start { ok = true }
                    else {
                        run("/usr/bin/open", ["-ga", "Docker"])
                        for i in 0..<60 {   // 3분까지
                            if run(docker, ["info"]) == 0 { break }
                            if i == 30 { run("/usr/bin/open", ["-a", "Docker"]) }   // 1분 반이 지나도 안 되면 Docker가 뭔가 묻고 있을 수 있어 그 창을 앞으로
                            sleep(3)
                        }
                    }
                }
                if !(ok && !start) {
                    ok = run(docker, compose ? ["compose", "--project-directory", dir] + (start ? ["up", "-d", "desktop"] : ["stop", "desktop"])
                                             : [start ? "start" : "stop", "topg-desktop"]) == 0
                }
            }
            let on = start == ok
            DispatchQueue.main.async {
                self.web.evaluateJavaScript("window.riseVmPower && riseVmPower({target: '\(target)', on: \(on)\(ok ? "" : ", error: 'fail'")})")
            }
        }
    }

    /// Mac 가상 머신 지우기 (컴퓨터 패널 ⋯ › Mac 삭제): macvm/delete.sh 가 돌던 내려받기·설치를 멈추고 ~/.agent-mac 을 지움
    func deleteMacVM(thenInstall: Bool = false) {
        let script = programDir + "/macvm/delete.sh"
        guard FileManager.default.fileExists(atPath: script) else { macStep("fail:missing", 0); return }
        macStep("delete", 0)
        let port = String(riseURL.port ?? 8765)
        DispatchQueue.global().async {
            let p = Process()
            p.executableURL = URL(fileURLWithPath: "/bin/bash")
            p.arguments = [script]
            var env = ProcessInfo.processInfo.environment
            env["RISE_PORT"] = port
            p.environment = env
            p.standardInput = FileHandle.nullDevice
            p.standardOutput = FileHandle.nullDevice
            p.standardError = FileHandle.nullDevice
            let ran = (try? p.run()) != nil
            if ran { p.waitUntilExit() }
            let ok = ran && p.terminationStatus == 0
            DispatchQueue.main.async {
                self.macState()
                if ok && thenInstall { self.startMacVM() } else { self.macStep(ok ? "" : "fail:delete", 0) }
            }
        }
    }

    /// 이 Mac의 디스크에 Mac 가상 머신이 있는지 화면에 알림 (설치됨 / 받다 만 것만 있음 / 없음). 화면은 이에 맞는 버튼만 보여 줌:
    /// 없으면 "설치", 있으면 "켜기·재설치·삭제". 설치가 끝나면 설치 파일을 지우므로, 설치 파일이 남아 있으면 만들다 만 것
    func macState() {
        let fm = FileManager.default, r = NSHomeDirectory() + "/.agent-mac"
        var isDir: ObjCBool = false
        let vm = fm.fileExists(atPath: r + "/vm/rise-mac", isDirectory: &isDir) && isDir.boolValue
        let installed = vm && !fm.fileExists(atPath: r + "/macos.ipsw")
        let partial = !installed && fm.fileExists(atPath: r)
        web.evaluateJavaScript("window.riseMacState && riseMacState(\(installed), \(partial))")
    }

    func macStep(_ step: String, _ pct: Int) {
        web.evaluateJavaScript("window.riseMacVM && riseMacVM('\(step)', \(pct))")
    }

    /// 앱을 끄면 Mac 가상 머신도 끔 (메모리 6GB를 돌려줌). 기다리지 않음
    func stopMacVM() {
        let script = programDir + "/macvm/stop.sh"
        guard FileManager.default.fileExists(atPath: NSHomeDirectory() + "/.agent-mac/vm"), FileManager.default.fileExists(atPath: script) else { return }
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/bin/bash")
        p.arguments = [script]
        var env = ProcessInfo.processInfo.environment   // HOME 이 있어야 ~/.agent-mac 을 찾음 (없으면 끄지 못했음)
        env["RISE_PORT"] = String(riseURL.port ?? 8765)
        p.environment = env
        try? p.run()
    }
    var whisper: Process?
    var modelTask: URLSessionDownloadTask?   // 받아쓰기 모델을 받는 중이면
    var modelWatch: NSKeyValueObservation?
    var recorder: AVAudioRecorder?
    var recordStart = Date()
    var vadAsked = false   // 말소리 구간 모델을 이번에 켠 뒤 받아 봤는지
    var fromApp = false  // 화면의 마이크 버튼(받아쓰기)이면 true, 단축키(음성 대화)면 false
    var loudest: Float = -160  // 녹음 중 가장 큰 소리(dB). 말이 없으면 Whisper가 "Thank you" 같은 말을 지어내서 걸러냄
    var hotKey: EventHotKeyRef?
    var escKey: EventHotKeyRef?  // 듣는 동안만 잡는 esc (취소)
    var enterKey: EventHotKeyRef?  // 듣는 동안만 잡는 Enter (받아써서 바로 보내기)
    weak var ear: WKWebView?   // 받아쓴 글을 받을 화면: 대화 화면 또는 NOCA의 막대
    var sendAfter = false  // Enter로 끝냈으면 받아쓰기 버튼으로 시작했어도 바로 보냄
    var pressedAt = Date()  // 단축키로 듣기 시작한 때 (길게 눌렀다 떼면 바로 보냄)
    let speech = AVSpeechSynthesizer()  // 목소리 서버가 안 될 때만 씀
    var tts: Process?
    var player: AVAudioPlayer?
    let hud = HUD()
    var meter: Timer?
    var phase = 0.0
    var split: NSSplitView!
    var panel: Panel!
    var hotkeyMenu: NSMenu?  // 음성 → 누른 채 말하기 단축키 (체크 표시를 바꿈)
    var widenedFrom: CGFloat?  // 패널을 열며 창을 넓혔으면 원래 폭 (닫을 때 되돌림)
    var panelOpen: Bool { panel.superview != nil }
    var placing = false  // 앱이 경계선을 옮기는 중 (이때 바뀐 폭은 기억하지 않음)

    func applicationDidFinishLaunching(_ n: Notification) {
        signal(SIGPIPE, SIG_IGN)   // 먼저 끝난 프로그램에 글을 써도 앱이 죽지 않게
        if selfInstall() { return }
        if bundledRuntime != nil { prepareNative() }
        NSWindow.allowsAutomaticWindowTabbing = false  // 보기 메뉴의 macOS 탭 막대 항목을 없앰 (탭은 오른쪽 패널에만)
        buildMenu()
        applyTheme(UserDefaults.standard.string(forKey: "theme") ?? "light")  // 화면이 뜨기 전에 색부터
        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "rise")  // 화면 → 앱: 승인 알림, 화면 조작, 읽어 주기
        if #available(macOS 12.3, *) { config.preferences.isElementFullscreenEnabled = true }  // 채팅의 "전체 화면" (HTML·3D·PDF·영상)
        config.userContentController.addUserScript(hotkeyScript())
        web = WKWebView(frame: .zero, configuration: config)
        let z = UserDefaults.standard.double(forKey: "zoom")
        if z > 0 { web.pageZoom = CGFloat(z) }
        web.navigationDelegate = self
        web.uiDelegate = self
        window = FitWindow(contentRect: NSRect(x: 0, y: 0, width: 900, height: 760),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = APP
        panel = Panel(owner: self, closeAction: #selector(closePanel))
        split = NSSplitView()
        split.isVertical = true
        split.dividerStyle = .thin
        split.delegate = self
        split.addArrangedSubview(web)  // 패널은 열 때 붙이고 닫을 때 떼어 냄 (숨기기만 하면 경계선이 남음)
        split.setHoldingPriority(NSLayoutConstraint.Priority(250), forSubviewAt: 0)  // 창 크기를 바꾸면 대화 쪽이 늘고 줄음
        window.contentView = split
        window.delegate = self
        window.minSize = NSSize(width: 420, height: 480)
        window.center()
        window.setFrameAutosaveName("RISE")
        window.setFrame(window.frame, display: false)   // 저장된 자리가 지금 화면 밖이면 안으로 (FitWindow가 맞춤)
        NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            guard let w = self?.window, !w.styleMask.contains(.fullScreen) else { return }
            w.setFrame(w.frame, display: true)   // 모니터를 빼거나 바꿔도 창이 화면 밖에 남지 않게
        }
        window.makeKeyAndOrderFront(nil)
        UNUserNotificationCenter.current().delegate = self
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
        web.load(URLRequest(url: riseURL))
        DispatchQueue.global(qos: .utility).async { _ = self.peekaboo() }   // 화면 조작 도구가 없으면 미리 받아 둠
        handsBar.watch(NSHomeDirectory() + "/.topg-noca/acting.json")   // NOCA가 이 Mac을 쓰는 동안 (brain/topg/noca acting)
        registerHotKey()
        meter = Timer.scheduledTimer(withTimeInterval: 1.0 / 30, repeats: true) { [weak self] _ in self?.tick() }
    }

    func applicationWillTerminate(_ n: Notification) {
        whisper?.terminate()
        tts?.terminate()
        panel?.stopAll()  // 설치를 맡기고 바로 닫힐 때는 패널을 만들기 전이라 없음
        if !handingOff { stopBrain(); stopMacVM() }
    }

    /// 앱을 진짜로 끄면(⌘Q) 두뇌 컨테이너도 끔. 기다리지 않음: 앱은 바로 닫히고 끄기는 뒤에서 마저 됨. 다음에 열면 깨우기가 다시 켬
    func stopBrain() {
        if bundledRuntime != nil { brainProc?.terminate(); return }   // Docker 없는 판: 앱이 켠 두뇌를 끔 (3초 안에 정리하고 끝남)
        guard let docker = dockerCLI else { return }
        let p = Process()
        p.executableURL = URL(fileURLWithPath: docker)
        p.arguments = UserDefaults.standard.string(forKey: "riseDir").map { ["compose", "--project-directory", $0, "stop"] } ?? ["stop", "topg"]
        try? p.run()
    }

    // ---------- 오른쪽 패널 (브라우저 / 터미널) ----------
    func showPanel(_ tab: String) {
        panel.select(tab)
        if !panelOpen {
            let saved = UserDefaults.standard.double(forKey: "panelWidth")
            let w = saved > 0 ? CGFloat(saved) : 560
            var f = window.frame
            if f.width < 720 + w, let s = window.screen?.visibleFrame {  // 대화 쪽이 너무 좁아지지 않게 창을 넓힘
                widenedFrom = widenedFrom ?? f.width
                f.size.width = min(720 + w, s.width)
                if f.maxX > s.maxX { f.origin.x = max(s.minX, s.maxX - f.width) }
                window.setFrame(f, display: true, animate: true)
            }
            placing = true
            split.addArrangedSubview(panel)
            split.setHoldingPriority(NSLayoutConstraint.Priority(490), forSubviewAt: 1)  // 패널 폭은 사용자가 끌 때만 바뀜
            split.adjustSubviews()
            split.setPosition(split.bounds.width - min(w, split.bounds.width - 360), ofDividerAt: 0)
            placing = false
        }
        if tab == "terminal" { panel.current?.term?.focus() }  // 붙은 뒤에야 커서를 줄 수 있음
        panelChanged()
    }

    @objc func closePanel() {
        guard panelOpen else { return }
        split.removeArrangedSubview(panel)
        panel.removeFromSuperview()
        split.adjustSubviews()
        if let w = widenedFrom {
            var f = window.frame
            f.size.width = w
            window.setFrame(f, display: true, animate: true)
            widenedFrom = nil
        }
        window.makeFirstResponder(web)
        web.evaluateJavaScript("window.risePanel && risePanel('', false)")
    }

    // ---------- Obsidian: RISE의 기억(LLM Wiki 보관함)을 Obsidian 그래프 뷰로 ----------
    // Obsidian은 링크만으로는 새 보관함을 등록하지 않아서, 처음 한 번 Obsidian 목록(obsidian.json)에 넣음.
    // Obsidian이 켜져 있으면 끌 때 목록을 다시 써서 지워지므로, 그때만 잠깐 껐다가 다시 켬
    @objc func openObsidianMenu() {  // 메뉴·⌥⌘O: 두뇌에게 기억 폴더 위치를 물어 엶
        URLSession.shared.dataTask(with: riseURL.appendingPathComponent("api/info")) { data, _, _ in
            let vault = (data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any])?["vault"] as? String ?? ""
            DispatchQueue.main.async { self.openObsidian(vault) }
        }.resume()
    }

    func openObsidian(_ path: String) {
        let app = URL(fileURLWithPath: "/Applications/Obsidian.app")
        guard !path.isEmpty, FileManager.default.fileExists(atPath: app.path) else {
            NSWorkspace.shared.open(URL(string: "https://obsidian.md/download")!); return
        }
        let conf = URL(fileURLWithPath: NSHomeDirectory() + "/Library/Application Support/obsidian/obsidian.json")
        let vault = (path as NSString).standardizingPath
        func vaults() -> [String: Any] {
            ((try? JSONSerialization.jsonObject(with: Data(contentsOf: conf))) as? [String: Any])?["vaults"] as? [String: Any] ?? [:]
        }
        func idOf(_ v: [String: Any]) -> String? {
            v.first { (($0.value as? [String: Any])?["path"] as? String).map { ($0 as NSString).standardizingPath } == vault }?.key
        }
        let open = { (id: String) in NSWorkspace.shared.open(URL(string: "obsidian://open?vault=\(id)")!) }
        if let id = idOf(vaults()) { _ = open(id); return }
        let running = NSRunningApplication.runningApplications(withBundleIdentifier: "md.obsidian")
        running.forEach { $0.terminate() }
        DispatchQueue.global().async {
            for _ in 0..<50 where running.contains(where: { !$0.isTerminated }) { Thread.sleep(forTimeInterval: 0.2) }
            var root = ((try? JSONSerialization.jsonObject(with: Data(contentsOf: conf))) as? [String: Any]) ?? [:]
            var v = root["vaults"] as? [String: Any] ?? [:]
            let id = idOf(v) ?? String(UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased().prefix(16))
            if let old = try? Data(contentsOf: conf) { try? old.write(to: conf.appendingPathExtension("rise-backup")) }  // 처음 등록 전 원래 목록
            v[id] = ["path": vault, "ts": Int(Date().timeIntervalSince1970 * 1000), "open": true]
            root["vaults"] = v
            try? FileManager.default.createDirectory(at: conf.deletingLastPathComponent(), withIntermediateDirectories: true)
            if let data = try? JSONSerialization.data(withJSONObject: root) { try? data.write(to: conf) }
            DispatchQueue.main.async { _ = open(id) }
        }
    }

    func togglePanel(_ tab: String) {
        if panelOpen && panel.tab == tab { closePanel() } else { showPanel(tab) }
    }

    func panelChanged() {  // 머리의 브라우저·터미널 버튼 표시를 지금 탭에 맞춤
        web?.evaluateJavaScript("window.risePanel && risePanel('\(panel.tab)', \(panelOpen))")
    }
    @objc func newBrowserTab() { showPanel("browser"); panel.newTab("browser") }
    @objc func newTerminalTab() { showPanel("terminal"); panel.newTab("terminal") }
    @objc func togglePanelKey() { if panelOpen { closePanel() } else { showPanel(panel.tab) } }  // ⌘J: 마지막에 본 탭으로
    @objc func showBrowser() { showPanel("browser") }
    @objc func showTerminal() { showPanel("terminal") }
    @objc func toggleSide() { web.evaluateJavaScript("window.riseKey && riseKey('sidebar')") }
    @objc func searchChats() { web.evaluateJavaScript("window.riseKey && riseKey('search')") }
    @objc func newChat() { web.evaluateJavaScript("window.riseKey && riseKey('newChat')") }
    @objc func navBack() { web.evaluateJavaScript("window.riseKey && riseKey('back')") }   // Codex처럼 ⌘[ ⌘]
    @objc func navForward() { web.evaluateJavaScript("window.riseKey && riseKey('forward')") }
    @objc func prevChat() { web.evaluateJavaScript("window.riseKey && riseKey('prevChat')") }  // Codex처럼 목록의 위·아래 대화로
    @objc func nextChat() { web.evaluateJavaScript("window.riseKey && riseKey('nextChat')") }
    @objc func prevTab() { if panelOpen { panel.step(-1) } }
    @objc func nextTab() { if panelOpen { panel.step(1) } }
    @objc func zoomIn() { setZoom(web.pageZoom + 0.1) }  // 화면 글자 크기 (다음에 켜도 그대로)
    @objc func zoomOut() { setZoom(web.pageZoom - 0.1) }
    @objc func zoomReset() { setZoom(1) }
    func setZoom(_ z: CGFloat) {
        web.pageZoom = min(2, max(0.6, (z * 10).rounded() / 10))
        UserDefaults.standard.set(Double(web.pageZoom), forKey: "zoom")
    }

    func splitView(_ s: NSSplitView, constrainMinCoordinate p: CGFloat, ofSubviewAt i: Int) -> CGFloat { 360 }
    func splitView(_ s: NSSplitView, constrainMaxCoordinate p: CGFloat, ofSubviewAt i: Int) -> CGFloat { s.bounds.width - 320 }
    func splitView(_ s: NSSplitView, canCollapseSubview v: NSView) -> Bool { false }
    func splitViewDidResizeSubviews(_ n: Notification) {  // 사용자가 경계선을 끌어 바꾼 폭만 기억
        if n.userInfo?["NSSplitViewDividerIndex"] != nil, panelOpen, !placing {
            UserDefaults.standard.set(Double(panel.frame.width), forKey: "panelWidth")
        }
    }

    // Opus의 인앱 브라우저 조작: 패널을 열어 사용자가 보게 하고, 결과를 두뇌로
    func runBrowser(id: String, args: [String: Any]) {
        showPanel("browser")
        Task { @MainActor in
            var text = "", image: Any = NSNull(), failed = false
            do {
                let (t, img) = try await self.panel.browser.perform(args)
                text = t
                if let img { image = img }
            } catch {
                text = "브라우저 오류: \(error.localizedDescription)"
                failed = true
            }
            post("api/mac-result", ["id": id, "text": String(text.prefix(50000)), "image": image, "error": failed])
        }
    }

    // 파형: 듣는 중·말하는 중에는 실제 소리 크기, 받아쓰는·생각하는 중에는 잔잔한 물결
    func tick() {
        guard hud.panel.isVisible || recorder != nil else { return }
        var db: Float?
        if let r = recorder {
            r.updateMeters()
            db = r.averagePower(forChannel: 0)
            loudest = max(loudest, r.peakPower(forChannel: 0))
        } else if let p = player, p.isPlaying {
            p.updateMeters()
            db = p.averagePower(forChannel: 0)
        }
        if let db {
            let v = max(0, (db + 50) / 50)
            hud.wave.push(CGFloat(v))
            if recorder != nil { (ear ?? web).evaluateJavaScript("window.riseVoiceLevel && window.riseVoiceLevel(\(v))") }
        } else {
            phase += 0.3
            hud.wave.push(CGFloat(0.22 + 0.16 * sin(phase)))
        }
    }

    func setVoiceState(_ s: String) {  // 화면의 마이크 버튼과 입력창 파형 (listening / transcribing / idle)
        (ear ?? web).evaluateJavaScript("window.riseVoiceState && window.riseVoiceState('\(s)')")
    }

    // 상태 알림: RISE 창을 보고 있으면 입력창 애니메이션으로 충분, 다른 앱을 보고 있으면 화면 위 작은 창
    func status(_ text: String, hideAfter: Double? = nil) {
        if NSApp.isActive && window.isKeyWindow {
            hud.hide()
            return
        }
        hud.show(tr(text))
        if let hideAfter { hud.hide(after: hideAfter) }
    }

    // 닫기 = 숨기기. 대화가 그대로 남고, Dock 아이콘을 누르면 다시 보임
    /// 빨간 닫기 버튼: 앱은 계속 돌고(음성 단축키·전화·작업) 창만 숨김. Dock을 누르면 다시 보임.
    /// 전체 화면이면 숨기기가 안 먹어서 창이 그대로 남았음: 먼저 전체 화면을 빠져나온 뒤 숨김
    var hideAfterFullScreen = false
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if sender.styleMask.contains(.fullScreen) {
            hideAfterFullScreen = true
            sender.toggleFullScreen(nil)
            return false
        }
        hideWindow(sender)
        return false
    }

    /// 창을 닫으면 숨기기만 함 (다시 열면 그대로). 화면은 살아 있으므로 영어 수다는 끝내라고 알림: 마이크가 켜진 채 남지 않게
    func hideWindow(_ w: NSWindow?) {
        w?.orderOut(nil)
        web.evaluateJavaScript("window.riseEndTalk && riseEndTalk()")
    }

    func windowDidExitFullScreen(_ n: Notification) {
        if hideAfterFullScreen {
            hideAfterFullScreen = false
            hideWindow(n.object as? NSWindow)
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        window?.makeKeyAndOrderFront(nil)   // 스스로 설치하는 동안에는 창이 아직 없음
        return true
    }

    func applicationDidBecomeActive(_ n: Notification) { NSApp.dockTile.badgeLabel = nil }

    /// topg://slack?code=…&state=… : Slack 로그인이 돌아오는 곳. Slack은 지인 컴퓨터 주소(127.0.0.1)를 받지 않아서
    /// 앱 주소로 받고 두뇌의 로그인 마무리 주소로 그대로 넘김 (화면은 2초마다 연결됐는지 봄)
    func application(_ app: NSApplication, open urls: [URL]) {
        for u in urls where u.scheme == "topg" {
            var c = URLComponents(url: riseURL.appendingPathComponent("api/plugins/callback"), resolvingAgainstBaseURL: false)!
            c.percentEncodedQuery = URLComponents(url: u, resolvingAgainstBaseURL: false)?.percentEncodedQuery
            if let cb = c.url { URLSession.shared.dataTask(with: cb).resume() }
        }
        window?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    // 두뇌가 꺼져 있으면: Docker를 켜고 RISE 컨테이너를 시작한 뒤 3초마다 다시 시도
    func webView(_ w: WKWebView, didFailProvisionalNavigation nav: WKNavigation!, withError error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }   // 다른 주소로 바로 넘어가며 취소된 것: 두뇌가 꺼진 게 아님
        if let u = (error as NSError).userInfo[NSURLErrorFailingURLErrorKey] as? URL, u.host != riseURL.host {   // 바깥 링크가 안 열린 것: 두뇌를 깨울 일이 아님
            w.load(URLRequest(url: riseURL)); return
        }
        w.loadHTMLString(waking, baseURL: nil)
        if bundledRuntime != nil {   // Docker 없는 판: 두뇌가 꺼져 있으면 다시 켜고 1초 뒤 다시 엶 (보통 2-3초면 뜸)
            startNativeBrain()
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { w.load(URLRequest(url: riseURL)) }
            return
        }
        if !wakingUp {
            wakingUp = true
            let docker = dockerCLI
            DispatchQueue.global().async {
                run("/usr/bin/open", ["-ga", "Docker"])
                guard let docker else {   // Docker가 없음: 대기 화면에 그 상태를 보이고, 다음 실패 때 다시 찾음
                    DispatchQueue.main.async { wakeProblem = tr("Docker를 찾을 수 없음"); self.wakingUp = false }
                    return
                }
                let dir = UserDefaults.standard.string(forKey: "riseDir")
                // 내 폴더 연결 목록을 새로 만듦: 홈 맨 위에 새 폴더가 생겼으면 이번에 켤 때 두뇌에 연결됨 (사용자가 명령을 칠 일이 없게)
                if let d = dir, FileManager.default.fileExists(atPath: d + "/mounts.sh") { run("/bin/bash", [d + "/mounts.sh"]) }
                for i in 0..<40 {
                    var env = ProcessInfo.processInfo.environment   // run()과 같은 PATH (docker-credential-desktop을 찾게)
                    env["PATH"] = "/usr/local/bin:/opt/homebrew/bin:/Applications/Docker.app/Contents/Resources/bin:" + (env["PATH"] ?? "/usr/bin:/bin")
                    let (out, code) = capture(docker, dir.map { ["compose", "--project-directory", $0, "up", "-d"] } ?? ["start", "topg"], env: env, timeout: 900)   // 멈춘 명령에 영원히 걸리지 않게 (처음 만들 때는 몇 분 걸림)
                    if code == 0 { DispatchQueue.main.async { wakeProblem = "" }; break }
                    let last = out.split(separator: "\n").last { !$0.trimmingCharacters(in: .whitespaces).isEmpty }.map(String.init) ?? ""
                    DispatchQueue.main.async { wakeProblem = String(last.prefix(160)) }
                    if i == 10 { run("/usr/bin/open", ["-a", "Docker"]) }   // 30초가 지나도 안 되면 Docker가 뭔가 묻고 있을 수 있어 그 창을 앞으로
                    sleep(3)
                }
                DispatchQueue.main.async { self.wakingUp = false }   // 2분 안에 안 되면 다음 실패 때 처음부터 다시 (포기하지 않음)
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { w.load(URLRequest(url: riseURL)) }
    }

    func webView(_ w: WKWebView, didFinish nav: WKNavigation!) {
        if w.url?.host == "127.0.0.1" { wakingUp = false; if panel != nil { panelChanged() } }   // 새로 연 화면도 지금 열린 브라우저·터미널 패널을 알게
    }

    // 화면(index.html) → 앱: Mac 조작, 소리로 읽기, 승인 알림
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        // 두뇌 화면의 맨 바깥 틀이 보낸 것만. 미리보기 HTML(샌드박스 틀)과 다른 주소의 글도 이 통로를 부를 수 있어서 막음
        let o = m.frameInfo.securityOrigin
        guard m.frameInfo.isMainFrame, o.protocol == riseURL.scheme, o.host == riseURL.host,
              (o.port == 0 ? (o.protocol == "https" ? 443 : 80) : o.port) == (riseURL.port ?? (riseURL.scheme == "https" ? 443 : 80)) else { return }
        guard let d = m.body as? [String: Any] else { return }
        switch d["kind"] as? String {
        case "mac": runPeekaboo(id: d["id"] as? String ?? "", args: d["args"] as? [String] ?? [])
        case "usage": codexUsage()
        case "codexModels": codexModels()
        case "lang": applyLang(d["value"] as? String ?? "ko"); popout?.web.reload()   // 막대도 새 언어와 색으로
        case "theme": applyTheme(d["value"] as? String ?? "system"); popout?.web.reload()
        case "hotkey": setHotkey((d["index"] as? NSNumber)?.intValue ?? 0)
        case "codex": runCodex(id: d["id"] as? String ?? "", args: d["args"] as? [String: Any] ?? [:])
        case "browser": runBrowser(id: d["id"] as? String ?? "", args: d["args"] as? [String: Any] ?? [:])
        case "panel":
            let folder = d["cwd"] as? String ?? "", link = d["url"] as? String ?? ""
            if !folder.isEmpty {   // 코딩 대화: 프로젝트 폴더의 터미널
                panel.terminal(at: folder)
                showPanel("terminal")
            } else if let u = URL(string: link), ["http", "https"].contains(u.scheme ?? ""), ["localhost", "127.0.0.1"].contains(u.host ?? "") {   // 만든 것 미리보기: 이 컴퓨터의 주소만
                showPanel("browser")
                panel.newTab("browser", load: URLRequest(url: u))
            } else { togglePanel(d["tab"] as? String ?? "browser") }
        case "pickFolder":   // 프로젝트 폴더 고르기: Finder 창 (새 폴더도 여기서 만듦). 홈 폴더 안만 (두뇌가 볼 수 있는 곳)
            let p = NSOpenPanel()
            p.canChooseDirectories = true
            p.canChooseFiles = false
            p.canCreateDirectories = true
            p.allowsMultipleSelection = false
            p.prompt = tr("선택")
            p.directoryURL = URL(fileURLWithPath: NSHomeDirectory() + "/Desktop")
            p.beginSheetModal(for: window) { r in
                var path = r == .OK ? (p.url?.path ?? "") : ""
                if !path.isEmpty && !path.hasPrefix(NSHomeDirectory() + "/") {
                    path = ""
                    self.web.evaluateJavaScript("window.riseToast && riseToast('\(tr("홈 폴더 안의 폴더를 골라 주세요"))')")
                }
                let json = String(decoding: (try? JSONSerialization.data(withJSONObject: [path])) ?? Data(), as: UTF8.self)
                self.web.evaluateJavaScript("window.riseFolderPicked && riseFolderPicked(\(json)[0])")
            }
        case "remount":   // 코딩 프로젝트 폴더를 골랐음: 그 폴더를 쓰기 가능으로 연결해 두뇌를 다시 켬 (화면은 끊겼다 저절로 다시 붙음)
            DispatchQueue.global().async {
                guard bundledRuntime == nil, let docker = dockerCLI, let dir = UserDefaults.standard.string(forKey: "riseDir") else { return }   // Docker 없는 판: 연결할 것이 없음 (폴더를 바로 봄)
                run("/bin/bash", [dir + "/mounts.sh"])
                run(docker, ["compose", "--project-directory", dir, "up", "-d"])
            }
        case "uninstall": uninstall(d["action"] as? String ?? "status", data: d["data"] as? Bool ?? false)   // 설정 › 데이터 › TOP G 삭제
        case "place": place(d["action"] as? String ?? "status")   // 처음 안내: TOP G 폴더·Obsidian vault 위치 보기·바꾸기
        case "panelClose": if panel != nil && panelOpen { closePanel() }   // 화면이 파일·컴퓨터 패널을 열 때: 오른쪽 패널은 하나씩
        case "obsidian": openObsidian(d["path"] as? String ?? "")
        case "reveal":  // 설정 › 데이터의 저장 위치: 폴더만 파인더로 엶 (앱·파일은 실행하지 않음)
            let u = URL(fileURLWithPath: d["path"] as? String ?? "", isDirectory: true)
            var dir: ObjCBool = false
            if u.path.hasPrefix("/"), u.pathExtension != "app", FileManager.default.fileExists(atPath: u.path, isDirectory: &dir), dir.boolValue {
                NSWorkspace.shared.open(u)
            }
        case "speak": speak(d["text"] as? String ?? "")
        case "call": ringCall(d["text"] as? String ?? "")
        case "myPhone": myPhone()
        case "macvm": startMacVM()
        case "cookies": cookies(d)
        case "logins": logins(d)
        case "vm": vmPower(d)
        case "macPerm":  // 처음 안내: 손쉬운 사용(Mac 조작) 권한. macOS는 버튼 하나로 허용이 안 돼서 설정 화면을 열고, 켜졌는지 알려 줌
            if (d["action"] as? String) == "open" {
                if !AXIsProcessTrusted() { dropStalePermission("Accessibility") }  // 목록에 켜져 있는데도 안 되는 낡은 줄 지우기
                _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue(): true] as CFDictionary)  // 목록에 올려 두기
                NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!)
            }
            web.evaluateJavaScript("window.riseMacPerm && riseMacPerm(\(AXIsProcessTrusted()))")
        case "nocaPerm":  // NOCA의 카드: 빠진 허락의 설정 화면을 엶(screen·access), 지금 켜졌는지 알려 줌(늘. status면 그것만). 조작 프로그램은 두뇌가 켜므로 macOS는 TOP G의 허락으로 봄
            let need = d["need"] as? String, screen = need == "screen"
            web.evaluateJavaScript("window.riseNocaPerm && riseNocaPerm({screen: \(CGPreflightScreenCaptureAccess()), access: \(AXIsProcessTrusted())})")
            if need != "screen" && need != "access" { break }
            if screen {
                if !CGPreflightScreenCaptureAccess() { dropStalePermission("ScreenCapture") }
                _ = CGRequestScreenCaptureAccess()
            } else {
                if !AXIsProcessTrusted() { dropStalePermission("Accessibility") }
                _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue(): true] as CFDictionary)
            }
            NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_" + (screen ? "ScreenCapture" : "Accessibility"))!)
        case "bar": bar(d)
        case "voice":  // 화면의 마이크 버튼: 시작 / 완료(받아쓰기) / 취소
            switch d["action"] as? String {
            case "start": if recorder == nil { ear = m.webView; startListening(fromApp: true) }
            case "done": sendAfter = true; stopListening()  // 보내기 모양 버튼: 받아쓰고 바로 보냄
            default: stopListening(transcribe: false)
            }
        case "notify": notify(d)
        case "keepAwake":  // 설정 › 일반 › 실행 중 절전 모드 방지: 답하는 동안 Mac이 잠들지 않게 (화면은 꺼져도 됨)
            if (d["on"] as? Bool) == true {
                if awakeToken == nil { awakeToken = ProcessInfo.processInfo.beginActivity(options: [.idleSystemSleepDisabled], reason: "Answering") }
            } else if let tk = awakeToken {
                ProcessInfo.processInfo.endActivity(tk)
                awakeToken = nil
            }
        default: if d["title"] != nil || d["body"] != nil { notify(d) }   // 모르는 종류에 내용이 없으면 빈 알림을 띄우지 않음
        }
    }

    lazy var handsBar = HandsBar(halt: { post("api/noca/halt", [:]) }, covered: { [weak self] in self?.popout?.isVisible == true })

    // ---------- NOCA의 막대 ----------
    var popout: Popout?
    func bar(_ d: [String: Any]) {
        if popout == nil && (d["action"] as? String) == "toggle" {   // 처음 누를 때 만듦
            let p = Popout(page: riseURL.appendingPathComponent("noca-bar"), handler: self)
            p.changed = { [weak self, weak p] on in for w in [self?.web, p?.web] { w?.evaluateJavaScript("window.riseBar && riseBar(\(on))") } }
            popout = p
        }
        guard let p = popout else { return }
        switch d["action"] as? String {
        case "toggle": p.isVisible ? p.putAway() : p.show(focus: true)
        case "show": if !p.isVisible { p.show(focus: false) }
        case "hide": p.putAway()
        case "size": p.resize(CGFloat((d["height"] as? NSNumber)?.doubleValue ?? 0))
        case "busy": p.work((d["on"] as? Bool) == true)
        case "chat": p.chat = d["chat"] as? String ?? ""
        case "drag": p.drag()
        case "aside": if NSApp.isActive { NSApp.hide(nil) }   // TOP G의 창을 비킴: 그 아래의 앱에서 일하게
        case "open":   // TOP G를 앞으로 가져와 그 화면을 보임
            let route = d["route"] as? String ?? ""
            guard route.range(of: "^(c/[0-9a-f-]{36}|plugins|settings/brains)$", options: .regularExpression) != nil else { return }
            p.putAway()
            NSApp.unhide(nil)
            NSApp.activate(ignoringOtherApps: true)
            window.makeKeyAndOrderFront(nil)
            web.evaluateJavaScript("window.riseGo && riseGo('\(route)')")
        default: break
        }
    }

    func notify(_ d: [String: Any]) {
        if let c = d["chat"] as? String, !c.isEmpty, let p = popout, p.isVisible, p.chat == c { return }   // 막대가 눈앞에서 보여 주는 일
        let content = UNMutableNotificationContent()
        content.title = d["title"] as? String ?? APP
        content.body = d["body"] as? String ?? ""
        content.sound = .default
        UNUserNotificationCenter.current().add(
            UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
        NSApp.dockTile.badgeLabel = "!"
        NSApp.requestUserAttention(.informationalRequest)
    }

    // 알림을 누르면 RISE 창을 앞으로
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse,
                                withCompletionHandler done: @escaping () -> Void) {
        DispatchQueue.main.async {
            NSApp.activate(ignoringOtherApps: true)
            self.window.makeKeyAndOrderFront(nil)
        }
        done()
    }

    @objc func reload() { web.load(URLRequest(url: riseURL)) }

    // ---------- 화면 조작: Opus가 고른 Peekaboo 명령을 이 Mac에서 실행 (조작은 화면에서 승인된 뒤에만 옴) ----------
    func runPeekaboo(id: String, args: [String]) {
        DispatchQueue.global().async {
            var a = args, shot: String?
            let help = a.contains("--help") || a.first == "learn"
            if a.first == "see" && !help && !a.contains("--path") && !a.contains("-o") {
                shot = NSTemporaryDirectory() + "rise-see-\(id).png"
                a += ["--path", shot!]
            }
            if !help && !a.contains("--json") && !a.contains("-j") { a.append("--json") }
            let target = help ? nil : self.foregroundTarget(args)
            if let target { DispatchQueue.main.sync { self.yieldTo(target) } }  // macOS는 RISE가 양보해야 다른 앱이 앞으로 옴
            guard let tool = self.peekaboo() else {
                post("api/mac-result", ["id": id, "text": ProcessInfo.processInfo.operatingSystemVersion.majorVersion < 15
                    ? "이 Mac은 macOS가 15보다 낮아서 화면 조작(Peekaboo)을 쓸 수 없어요. 사용자에게 그렇게 알려 주세요."
                    : "화면 조작 도구(Peekaboo)를 받지 못했어요. 인터넷 연결을 확인하고 잠시 뒤 다시 해 보세요.", "image": NSNull(), "error": true])
                return
            }
            var (out, code) = capture(tool, a, timeout: a.first == "see" ? 45 : 30)
            if let target { DispatchQueue.main.sync { self.bringForward(target) } }
            if !help {  // Opus가 "됐다"고 하기 전에 확인하게: 지금 실제로 맨 앞에 있는 앱
                Thread.sleep(forTimeInterval: 0.4)
                let front = DispatchQueue.main.sync { NSWorkspace.shared.frontmostApplication?.localizedName ?? "?" }
                out += "\n[\(APP)] 지금 맨 앞 앱: \(front)"
            }
            if out.contains("PERMISSION_ERROR_SCREEN_RECORDING") {
                DispatchQueue.main.async { if !CGPreflightScreenCaptureAccess() { dropStalePermission("ScreenCapture") }; _ = CGRequestScreenCaptureAccess() }  // 처음 한 번 macOS가 허용 창을 띄움
                out += "\n[\(APP)] 화면 기록 권한이 없습니다. 사용자에게 시스템 설정 > 개인정보 보호 및 보안 > 화면 및 시스템 오디오 기록에서 \(APP)를 켜 달라고 하세요."
                code = 1
            }
            if out.range(of: "accessibility", options: .caseInsensitive) != nil && out.range(of: "permission", options: .caseInsensitive) != nil
                && !AXIsProcessTrusted() {
                DispatchQueue.main.async { dropStalePermission("Accessibility"); _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue(): true] as CFDictionary) }
                out += "\n[\(APP)] 손쉬운 사용 권한이 없습니다. 사용자에게 시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용에서 \(APP)를 켜 달라고 하세요."
            }
            var image: Any = NSNull()
            if let shot, FileManager.default.fileExists(atPath: shot) {  // Opus가 볼 수 있게 줄여서 JPEG로
                let jpg = shot + ".jpg"
                run("/usr/bin/sips", ["-Z", "1280", "-s", "format", "jpeg", shot, "--out", jpg])
                if let data = try? Data(contentsOf: URL(fileURLWithPath: jpg)) { image = data.base64EncodedString() }
                try? FileManager.default.removeItem(atPath: shot)
                try? FileManager.default.removeItem(atPath: jpg)
            }
            post("api/mac-result", ["id": id, "text": String(out.prefix(50000)), "image": image, "error": code != 0])
        }
    }

    /// 화면 조작 도구(Peekaboo) 위치. TOP G 폴더(bin/)에 없으면 공식 배포 파일을 받아 둠 (처음 한 번, 약 32MB). 못 받으면 Homebrew 것
    func peekaboo() -> String? {
        peekabooLock.lock(); defer { peekabooLock.unlock() }   // 앱을 켤 때 미리 받는 것과 첫 명령이 겹치면 기다렸다가 받은 것을 씀
        let fm = FileManager.default, dir = riseHome + "/bin", own = dir + "/peekaboo"
        if fm.isExecutableFile(atPath: own) { return own }
        if ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 15 {   // Peekaboo는 macOS 15부터
            let tgz = NSTemporaryDirectory() + "topg-peekaboo.tar.gz"
            try? fm.createDirectory(atPath: dir, withIntermediateDirectories: true)
            if run("/usr/bin/curl", ["-fsSL", "--max-time", "100", "-o", tgz, peekabooURL]) == 0,
               capture("/usr/bin/shasum", ["-a", "256", tgz]).0.hasPrefix(peekabooSHA),
               run("/usr/bin/tar", ["-xzf", tgz, "-C", dir, "--strip-components", "1"]) == 0, fm.isExecutableFile(atPath: own) {
                try? fm.removeItem(atPath: tgz)
                return own
            }
            try? fm.removeItem(atPath: tgz)
        }
        return ["/opt/homebrew/bin/peekaboo", "/usr/local/bin/peekaboo"].first { fm.isExecutableFile(atPath: $0) }
    }

    /// 메일로 받은 앱(TOP G.app): 처음 열거나 새 판이면 앱 안의 프로그램(Resources/program)을 터미널에서 설치하고 앱은 닫음.
    /// 설치가 끝나면 설치 프로그램이 ~/Applications의 앱을 엶. 프로그램이 없는 앱(원본 RISE)과 개발 폴더(.git)는 그대로
    /// Docker 없는 판의 준비 (앱을 열 때마다, 1초 안에): 폴더를 만들고, 쓸 포트를 정하고, 두뇌를 켬.
    /// 예전 Docker 판이 같은 포트에 떠 있으면 그 컨테이너를 멈추고, 다른 프로그램이 쓰는 포트면 다음 빈 포트를 고름
    func prepareNative() {
        let fm = FileManager.default
        for d in ["data", "trash", "connect", "share", "home/.claude"] { try? fm.createDirectory(atPath: riseHome + "/" + d, withIntermediateDirectories: true) }
        try? fm.createDirectory(atPath: vaultHome, withIntermediateDirectories: true)
        UserDefaults.standard.set(riseHome, forKey: "riseDir")
        var port = riseURL.port ?? 8765
        func mine(_ p: Int) -> Bool {   // 이미 떠 있는 내 두뇌인가 (앱이 죽고 두뇌만 남은 경우: 그대로 씀)
            capture("/usr/bin/curl", ["-s", "-m", "1", "http://127.0.0.1:\(p)/api/info"]).0.contains("\"native\":true")
        }
        // 앱이 죽고 남은 두뇌가 다른 판이면 (업데이트하면서 앱만 닫힘 등) 끄고 이 앱의 두뇌를 켬: 옛 화면이 계속 나오지 않게
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        if portBusy(port), mine(port), !capture("/usr/bin/curl", ["-s", "-m", "2", "http://127.0.0.1:\(port)/api/info"]).0.contains("\"version\":\"\(version)\"") {
            for i in 0..<16 where portBusy(port) {
                _ = capture("/usr/bin/pkill", [i < 12 ? "-TERM" : "-KILL", "-f", "uvicorn topg.app:app --host 127.0.0.1 --port \(port)"], timeout: 5)
                Thread.sleep(forTimeInterval: 0.5)
            }
        }
        if portBusy(port) && !mine(port) {
            if let docker = dockerCLI {   // 예전 Docker 판의 두뇌: 멈춤 (Docker가 꺼져 있으면 바로 실패하고 넘어감)
                _ = capture(docker, ["stop", "-t", "2", "topg", "topg-desktop", "topg-gate"], timeout: 20)
            }
            while portBusy(port) && !mine(port) && port < 8865 { port += 1 }
        }
        if port != (riseURL.port ?? 8765) { riseURL = URL(string: "http://127.0.0.1:\(port)")! }
        if port == 8765 { UserDefaults.standard.removeObject(forKey: "riseURL") } else { UserDefaults.standard.set(riseURL.absoluteString, forKey: "riseURL") }
        startNativeBrain()
    }

    /// 두뇌 켜기 (Docker 없는 판): 앱 안의 실행 환경으로 바로 켬. 로그인·세션은 설치 폴더의 전용 홈(home)에만 둠:
    /// 사용자가 따로 쓰는 Claude Code·Codex와 섞이지 않고, 사용자의 API 키 같은 환경 변수도 넘기지 않음
    func startNativeBrain() {
        guard let rt = bundledRuntime, brainProc?.isRunning != true, placeMoving.isEmpty else { return }
        let fm = FileManager.default, home = riseHome, port = String(riseURL.port ?? 8765)
        // 스킬: 앱 안의 skills 를 전용 홈의 ~/.claude/skills 로 이어 둠 (Claude Code가 거기서 읽음. 앱을 새 판으로 바꾸면 따라감)
        // ~/.agents/skills: ChatGPT(Codex)와 Gemini(Antigravity)는 Claude와 달리 여기서 스킬을 읽음 (2026-12-10: GPT·Gemini에게 스킬이 안 보였음)
        let skills = bundledProgram + "/skills"
        try? fm.createDirectory(atPath: home + "/home/.agents", withIntermediateDirectories: true)
        for link in [home + "/home/.claude/skills", home + "/home/.agents/skills"] where (try? fm.destinationOfSymbolicLink(atPath: link)) != skills {
            if (try? fm.destinationOfSymbolicLink(atPath: link)) != nil { try? fm.removeItem(atPath: link) }   // 예전 판을 가리키는 연결만 지움
            try? fm.createSymbolicLink(atPath: link, withDestinationPath: skills)
        }
        prepareKeychain(home + "/home")
        let log = home + "/brain.log"   // 두뇌가 찍는 글 (문제가 생기면 여기를 봄). 5MB를 넘으면 새로 시작
        if ((try? fm.attributesOfItem(atPath: log))?[.size] as? Int ?? 0) > 5_000_000 { try? fm.removeItem(atPath: log) }
        if !fm.fileExists(atPath: log) { fm.createFile(atPath: log, contents: nil) }
        let p = Process()
        p.executableURL = URL(fileURLWithPath: rt + "/bin/brain")
        p.currentDirectoryURL = URL(fileURLWithPath: home)
        p.environment = [
            "HOME": home + "/home", "HOST_HOME": NSHomeDirectory(), "HOST_DESKTOP": NSHomeDirectory() + "/Desktop", "USER": NSUserName(),
            "RISE_HOME": home, "RISE_DATA": home + "/data", "RISE_VAULT": vaultHome, "RISE_PROG": bundledProgram, "RISE_SKILLS": skills,
            "RISE_NATIVE": "1", "RISE_BRAND": APP, "RISE_LANG": "en", "RISE_PORT": port, "RISE_BRAIN_PORT": port,
            "PATH": rt + "/bin:/usr/bin:/bin:/usr/sbin:/sbin", "TMPDIR": NSTemporaryDirectory(), "LANG": "en_US.UTF-8", "TERM": "dumb",
        ]
        p.standardInput = FileHandle.nullDevice
        if let h = FileHandle(forWritingAtPath: log) { h.seekToEndOfFile(); p.standardOutput = h; p.standardError = h }
        do { try p.run(); brainProc = p; wakeProblem = "" } catch { wakeProblem = String(error.localizedDescription.prefix(160)) }
    }

    /// 전용 홈의 키체인. Claude Code 같은 프로그램은 로그인을 macOS 키체인에 둠 (/usr/bin/security). 두뇌는 전용 홈(HOME)으로
    /// 돌아서, 그 홈에 키체인이 없으면 macOS가 "키체인을 찾을 수 없음" 창을 띄웠음 (2026-12-10 사용자: 설치할 때 키체인 경고).
    /// 전용 홈에 TOP G만 쓰는 키체인(topg.keychain-db)을 두고 켤 때마다 창 없이 풀어 둠. login.keychain-db는 그것을 가리키는 바로가기:
    /// macOS는 그 이름을 이 홈의 기본 키체인으로 읽지만, 진짜 login 이름의 키체인은 Mac 계정 암호로만 풀려서 (재부팅 뒤 암호 창) 바로가기로 둠.
    /// 암호는 고정 (이 키체인은 TOP G 폴더 안에만 있고, 없으면 Claude Code가 같은 내용을 평문 파일에 둠).
    /// 사용자의 로그인 키체인과 검색 목록은 건드리지 않음. 풀기 → 설정 순서 (잠긴 채로 설정을 바꾸면 macOS가 암호를 물음)
    func prepareKeychain(_ h: String) {
        let fm = FileManager.default, dir = h + "/Library/Keychains", kc = dir + "/topg.keychain-db", login = dir + "/login.keychain-db", pw = "topg"
        let env = ["HOME": h, "PATH": "/usr/bin:/bin"]
        try? fm.createDirectory(atPath: dir, withIntermediateDirectories: true)
        if !fm.fileExists(atPath: kc) { _ = capture("/usr/bin/security", ["create-keychain", "-p", pw, kc], env: env, timeout: 10) }
        if (try? fm.destinationOfSymbolicLink(atPath: login)) != "topg.keychain-db" {
            if fm.fileExists(atPath: login) { try? fm.trashItem(at: URL(fileURLWithPath: login), resultingItemURL: nil) }   // 예전 시험판이 만든 진짜 login 키체인
            try? fm.createSymbolicLink(atPath: login, withDestinationPath: "topg.keychain-db")
        }
        _ = capture("/usr/bin/security", ["unlock-keychain", "-p", pw, kc], env: env, timeout: 10)   // 컴퓨터를 다시 켜면 잠겨 있음
        _ = capture("/usr/bin/security", ["set-keychain-settings", kc], env: env, timeout: 10)   // 시간·잠자기로 잠기지 않게
    }

    // ---------- TOP G 삭제 (설정 › 데이터) ----------
    // status: 지울 크기를 알림 → riseUninstall({app, data}). run: 두뇌·받아쓰기·Mac 가상 머신을 끄고 휴지통으로 옮긴 뒤 앱을 닫음.
    // 늘 지움: 앱, 앱의 화면 저장소(WebKit·캐시), Mac 가상 머신(~/.agent-mac), NOCA(~/.topg-noca). data 이면 TOP G 폴더(대화·로그인·기억)와 앱 설정도.
    // 사용자가 TOP G 밖에 고른 Obsidian vault는 남김 (원래 자기 노트가 섞여 있을 수 있음). Docker 판(원본 RISE)은 답하지 않음
    var uninstalling = false
    var appLeftovers: [String] {
        let lib = NSHomeDirectory() + "/Library", id = Bundle.main.bundleIdentifier ?? "local.rise.friends"
        var a = [Bundle.main.bundlePath, NSHomeDirectory() + "/Applications/" + APP + ".app",
                 lib + "/WebKit/" + id, lib + "/Caches/" + id, lib + "/HTTPStorages/" + id, lib + "/HTTPStorages/" + id + ".binarycookies",
                 lib + "/Saved Application State/" + id + ".savedState"]
        a = a.filter { FileManager.default.fileExists(atPath: $0) }
        return a.reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
    }

    func uninstallReply(_ d: [String: Any]) {
        let json = String(decoding: (try? JSONSerialization.data(withJSONObject: d)) ?? Data("{}".utf8), as: UTF8.self)
        DispatchQueue.main.async { self.web.evaluateJavaScript("window.riseUninstall && riseUninstall(\(json))") }
    }

    /// 폴더 크기 (바이트). du -sk: 링크는 따라가지 않음
    func diskBytes(_ paths: [String]) -> Int {
        let have = paths.filter { FileManager.default.fileExists(atPath: $0) }
        guard !have.isEmpty else { return 0 }
        return capture("/usr/bin/du", ["-sk"] + have, timeout: 120).0.split(separator: "\n")
            .reduce(0) { $0 + (Int($1.split(separator: "\t").first ?? "") ?? 0) * 1024 }
    }

    func uninstall(_ action: String, data: Bool) {
        guard bundledRuntime != nil else { return }
        if action == "status" {
            DispatchQueue.global(qos: .userInitiated).async {
                let app = self.diskBytes(self.appLeftovers + [NSHomeDirectory() + "/.agent-mac", NSHomeDirectory() + "/.topg-noca"])
                self.uninstallReply(["app": app, "data": self.diskBytes([riseHome])])
            }
            return
        }
        guard action == "run", !uninstalling else { return }
        guard placeMoving.isEmpty else { uninstallReply(["error": tr("옮기는 중")]); return }
        uninstalling = true
        let home = (riseHome as NSString).standardizingPath, vault = (vaultHome as NSString).standardizingPath
        let id = Bundle.main.bundleIdentifier ?? "local.rise.friends"
        DispatchQueue.global().async {
            self.stopBrainAndWait()
            self.whisper?.terminate()
            self.tts?.terminate()
            let fm = FileManager.default
            var failed: [String] = []
            if fm.fileExists(atPath: NSHomeDirectory() + "/.agent-mac") {   // 받던 설치도 멈추고 지움 (컴퓨터 패널의 Mac 삭제와 같은 스크립트)
                let r = capture("/bin/bash", [self.programDir + "/macvm/delete.sh"], env: ["HOME": NSHomeDirectory(), "PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "RISE_PORT": String(riseURL.port ?? 8765)], timeout: 300)
                if !r.0.contains("DONE") { failed.append("~/.agent-mac") }
            }
            if fm.fileExists(atPath: NSHomeDirectory() + "/.topg-noca"), let rt = bundledRuntime {   // NOCA: 돌던 엔진을 멈추고 등록해 둔 서비스까지 지움 (brain/topg/noca)
                let r = capture(rt + "/bin/python3", ["-m", "topg.noca", "remove"], env: ["HOME": home + "/home", "HOST_HOME": NSHomeDirectory(), "RISE_HOME": home, "RISE_NATIVE": "1",
                    "RISE_PROG": bundledProgram, "PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "TMPDIR": NSTemporaryDirectory()], timeout: 300)
                if !r.0.contains("DONE") { failed.append("~/.topg-noca") }
            }
            var trash = self.appLeftovers.filter { $0 != Bundle.main.bundlePath }
            if data { trash.insert(home, at: 0) }
            for p in trash where fm.fileExists(atPath: p) {
                do { try fm.trashItem(at: URL(fileURLWithPath: p), resultingItemURL: nil) } catch { failed.append((p as NSString).lastPathComponent) }
            }
            DispatchQueue.main.async {
                if data && vault.hasPrefix(home + "/") { self.forgetObsidianVault(vault) }
                if !failed.isEmpty {   // 남은 것이 있음: 앱은 지우지 않고 화면에 알림 (다시 누르면 이어서 지움)
                    self.uninstalling = false
                    self.uninstallReply(["error": tr("지우지 못함: ") + failed.joined(separator: ", ")])
                    return
                }
                if data { UserDefaults.standard.removePersistentDomain(forName: id) }
                try? fm.trashItem(at: URL(fileURLWithPath: Bundle.main.bundlePath), resultingItemURL: nil)   // 켜진 앱도 옮길 수 있음 (닫으면 끝)
                let a = NSAlert()
                a.messageText = tr("TOP G 삭제됨")
                a.informativeText = tr("휴지통으로 옮김")
                a.addButton(withTitle: tr("확인"))
                a.runModal()
                handingOff = true   // 닫을 때 두뇌·가상 머신을 다시 건드리지 않음
                if data { UserDefaults.standard.removePersistentDomain(forName: id) }   // 닫으며 창 크기 등을 다시 쓰지 않게 한 번 더
                NSApp.terminate(nil)
            }
        }
    }

    // ---------- 저장 위치 (처음 안내의 place 단계) ----------
    // 화면이 묻고(status) 바꾸라고(home·vault) 하면 Finder 창으로 폴더를 고르게 하고, 두뇌를 끄고 옮긴 뒤 다시 켬.
    // 답은 늘 risePlace({home, vault, user, moving?, error?}). Docker 판(원본 RISE)은 답하지 않음 → 화면에 이 단계가 없음
    func placeReply(_ extra: [String: Any] = [:]) {
        let d = (["home": riseHome, "vault": vaultHome, "user": NSHomeDirectory()] as [String: Any]).merging(extra) { $1 }
        let json = String(decoding: (try? JSONSerialization.data(withJSONObject: d)) ?? Data("{}".utf8), as: UTF8.self)
        DispatchQueue.main.async { self.web.evaluateJavaScript("window.risePlace && risePlace(\(json))") }
    }

    func place(_ action: String) {
        guard bundledRuntime != nil else { return }
        guard action == "home" || action == "vault", placeMoving.isEmpty else { placeReply(placeMoving.isEmpty ? [:] : ["moving": placeMoving]); return }
        let p = NSOpenPanel()
        p.canChooseDirectories = true
        p.canChooseFiles = false
        p.canCreateDirectories = true
        p.allowsMultipleSelection = false
        p.prompt = tr("선택")
        p.message = action == "home" ? APP : "Obsidian vault"
        p.directoryURL = URL(fileURLWithPath: ((action == "home" ? riseHome : vaultHome) as NSString).deletingLastPathComponent)
        p.beginSheetModal(for: window) { r in
            guard r == .OK, let u = p.url else { self.placeReply(); return }
            if action == "home" { self.moveHome(into: u.path) } else { self.moveVault(to: u.path) }
        }
    }

    /// 고른 폴더가 쓸 수 있는 곳인지. 안 되면 화면에 보일 까닭
    func placeProblem(_ dest: String, from: String) -> String? {
        let fm = FileManager.default, parent = (dest as NSString).deletingLastPathComponent
        if dest == "/" || dest == NSHomeDirectory() || dest.hasPrefix(from + "/") || from.hasPrefix(dest + "/") { return tr("이 폴더는 고를 수 없음") }
        if !fm.isWritableFile(atPath: fm.fileExists(atPath: dest) ? dest : parent) { return tr("여기에 쓸 수 없음") }
        return nil
    }

    /// TOP G 폴더 옮기기: 고른 폴더 안에 'TOP G' 폴더로 (이미 이름이 TOP G인 빈 폴더를 골랐으면 거기로). 로그인·대화·설정·기억이 같이 감
    func moveHome(into picked: String) {
        let fm = FileManager.default, old = (riseHome as NSString).standardizingPath
        var dest = (picked as NSString).standardizingPath
        let empty = ((try? fm.contentsOfDirectory(atPath: dest)) ?? ["x"]).filter { $0 != ".DS_Store" }.isEmpty
        if !((dest as NSString).lastPathComponent == APP && empty) { dest = (dest as NSString).appendingPathComponent(APP) }
        if dest == old { placeReply(); return }
        if let why = placeProblem(dest, from: old) { placeReply(["error": why]); return }
        if fm.fileExists(atPath: dest) && !(((try? fm.contentsOfDirectory(atPath: dest)) ?? ["x"]).filter { $0 != ".DS_Store" }.isEmpty) {
            placeReply(["error": tr("같은 이름의 폴더가 이미 있음")]); return
        }
        let oldVault = vaultHome
        placeMoving = "home"
        placeReply(["moving": "home"])
        DispatchQueue.global().async {
            self.stopBrainAndWait()
            var err = ""
            do { try self.relocate(old, dest) } catch { err = error.localizedDescription }
            DispatchQueue.main.async {
                if err.isEmpty {
                    riseHome = dest
                    UserDefaults.standard.set(dest, forKey: "riseDir")
                    if let v = UserDefaults.standard.string(forKey: "vaultDir"), v.hasPrefix(old + "/") { UserDefaults.standard.set(dest + v.dropFirst(old.count), forKey: "vaultDir") }
                    if oldVault != vaultHome { self.forgetObsidianVault(oldVault) }
                }
                self.restartAfterPlace(err)
            }
        }
    }

    /// Obsidian vault 옮기기: 지금 기억을 고른 폴더에 합침 (같은 이름의 파일은 고른 폴더 것을 둠). 기본 자리(TOP G/vault)였으면 옛 것은 휴지통으로
    func moveVault(to picked: String) {
        let fm = FileManager.default, old = (vaultHome as NSString).standardizingPath, dest = (picked as NSString).standardizingPath
        let home = (riseHome as NSString).standardizingPath, inside = home + "/vault"
        if dest == old { placeReply(); return }
        if let why = placeProblem(dest, from: old) { placeReply(["error": why]); return }
        if dest == home || (dest.hasPrefix(home + "/") && dest != inside) { placeReply(["error": tr("이 폴더는 고를 수 없음")]); return }   // 로그인·설정이 있는 곳
        placeMoving = "vault"
        placeReply(["moving": "vault"])
        DispatchQueue.global().async {
            self.stopBrainAndWait()
            var err = ""
            do {
                try self.merge(old, into: dest)
                if old == inside { try fm.trashItem(at: URL(fileURLWithPath: old), resultingItemURL: nil) }   // 사용자가 고른 다른 vault였으면 그대로 둠
            } catch { err = error.localizedDescription }
            DispatchQueue.main.async {
                if err.isEmpty {
                    if dest == inside { UserDefaults.standard.removeObject(forKey: "vaultDir") } else { UserDefaults.standard.set(dest, forKey: "vaultDir") }
                    if old == inside { self.forgetObsidianVault(old) }
                }
                self.restartAfterPlace(err)
            }
        }
    }

    /// 같은 디스크면 이름만 바꿈 (바로 끝남). 다른 디스크면 복사한 뒤 옛 것을 휴지통으로 (복사가 실패하면 복사본을 휴지통으로, 옛 것은 그대로)
    func relocate(_ old: String, _ dest: String) throws {
        let fm = FileManager.default, parent = (dest as NSString).deletingLastPathComponent
        try fm.createDirectory(atPath: parent, withIntermediateDirectories: true)
        if fm.fileExists(atPath: dest) { try fm.removeItem(atPath: dest) }   // 위에서 비어 있는 것만 통과시킴
        let vol = { (p: String) in (try? URL(fileURLWithPath: p).resourceValues(forKeys: [.volumeIdentifierKey]))?.volumeIdentifier as? NSObject }
        if let a = vol(old), let b = vol(parent), a.isEqual(b) { try fm.moveItem(atPath: old, toPath: dest); return }
        do { try fm.copyItem(atPath: old, toPath: dest) } catch {
            try? fm.trashItem(at: URL(fileURLWithPath: dest), resultingItemURL: nil)
            throw error
        }
        try fm.trashItem(at: URL(fileURLWithPath: old), resultingItemURL: nil)
    }

    /// 폴더 합치기: 없는 것만 복사 (같은 이름의 파일은 받는 쪽 것을 둠, 폴더는 안으로 들어가 합침)
    func merge(_ src: String, into dst: String) throws {
        let fm = FileManager.default
        try fm.createDirectory(atPath: dst, withIntermediateDirectories: true)
        for name in try fm.contentsOfDirectory(atPath: src) {
            let s = src + "/" + name, d = dst + "/" + name
            var sd: ObjCBool = false, dd: ObjCBool = false
            let srcDir = fm.fileExists(atPath: s, isDirectory: &sd) && sd.boolValue && (try? fm.destinationOfSymbolicLink(atPath: s)) == nil
            let there = fm.fileExists(atPath: d, isDirectory: &dd) || (try? fm.destinationOfSymbolicLink(atPath: d)) != nil
            if !there { try fm.copyItem(atPath: s, toPath: d) } else if srcDir && dd.boolValue { try merge(s, into: d) }
        }
    }

    /// 두뇌를 끄고 끝날 때까지 기다림 (5초 넘으면 강제로)
    func stopBrainAndWait() {
        guard let p = brainProc, p.isRunning else { return }
        p.terminate()
        for _ in 0..<50 where p.isRunning { usleep(100_000) }
        if p.isRunning { kill(p.processIdentifier, SIGKILL); p.waitUntilExit() }
    }

    /// 옮긴 뒤(또는 실패한 뒤) 두뇌를 새 자리에서 다시 켜고, 답할 때 화면에 알림
    func restartAfterPlace(_ err: String) {
        placeMoving = ""
        let port = riseURL.port
        prepareNative()
        if riseURL.port != port { web.load(URLRequest(url: riseURL)); return }   // 다른 포트로 켜짐: 새 주소로 다시 엶 (화면이 이어서 보여 줌)
        DispatchQueue.global().async {
            for _ in 0..<60 where !capture("/usr/bin/curl", ["-s", "-m", "1", riseURL.absoluteString + "/api/info"]).0.contains("\"native\":true") { usleep(500_000) }
            self.placeReply(err.isEmpty ? [:] : ["error": tr("옮기지 못함: ") + err])
        }
    }

    /// Obsidian 목록에서 옛 vault 자리를 지움 (Obsidian이 켜져 있으면 건드리지 않음: 켜진 Obsidian이 자기 목록으로 다시 씀)
    func forgetObsidianVault(_ path: String) {
        guard NSRunningApplication.runningApplications(withBundleIdentifier: "md.obsidian").isEmpty else { return }
        let conf = URL(fileURLWithPath: NSHomeDirectory() + "/Library/Application Support/obsidian/obsidian.json")
        guard var root = (try? JSONSerialization.jsonObject(with: Data(contentsOf: conf))) as? [String: Any],
              var v = root["vaults"] as? [String: Any] else { return }
        let gone = v.filter { (($0.value as? [String: Any])?["path"] as? String).map { ($0 as NSString).standardizingPath } == (path as NSString).standardizingPath }.map(\.key)
        guard !gone.isEmpty else { return }
        gone.forEach { v.removeValue(forKey: $0) }
        root["vaults"] = v
        try? JSONSerialization.data(withJSONObject: root).write(to: conf, options: .atomic)
    }

    func selfInstall() -> Bool {
        if bundledRuntime != nil {
            // Docker 없는 판: 설치할 것이 없음 (앱 하나에 다 들어 있음). 받은 폴더에서 바로 열었으면 응용 프로그램 폴더로 옮겨 거기서 다시 엶
            let fm = FileManager.default, apps = NSHomeDirectory() + "/Applications", dest = apps + "/" + APP + ".app", src = Bundle.main.bundlePath
            if src == dest || src.hasPrefix("/Applications/") { return false }
            for a in NSRunningApplication.runningApplications(withBundleIdentifier: Bundle.main.bundleIdentifier ?? "") where a != NSRunningApplication.current { a.terminate() }
            try? fm.createDirectory(atPath: apps, withIntermediateDirectories: true)
            try? fm.removeItem(atPath: dest)
            guard (try? fm.copyItem(atPath: src, toPath: dest)) != nil else { return false }   // 못 옮기면 여기서 그대로 씀
            run("/usr/bin/xattr", ["-dr", "com.apple.quarantine", dest])
            run("/usr/bin/open", ["-n", dest])
            handingOff = true
            DispatchQueue.main.async { NSApp.terminate(nil) }
            return true
        }
        guard let prog = Bundle.main.resourceURL?.appendingPathComponent("program"),
              let ver = try? String(contentsOf: prog.appendingPathComponent("VERSION"), encoding: .utf8) else { return false }
        let dir = UserDefaults.standard.string(forKey: "riseDir") ?? NSHomeDirectory() + "/" + APP
        if FileManager.default.fileExists(atPath: dir + "/.git")
            || (try? String(contentsOfFile: dir + "/.version", encoding: .utf8)) == ver { return false }
        // 앱부터 제자리(~/Applications)에 둠: 내려받은 폴더에서 바로 연 앱은 macOS가 임시 위치(App Translocation)에서 돌리는데,
        // 설치는 앱이 닫힌 뒤에도 몇 분~십몇 분 그 안의 파일을 쓰므로 사라질 수 있는 위치에 기대지 않게
        let fm = FileManager.default, apps = NSHomeDirectory() + "/Applications", dest = apps + "/" + APP + ".app"
        var src = Bundle.main.bundlePath
        if src != dest {
            for a in NSRunningApplication.runningApplications(withBundleIdentifier: Bundle.main.bundleIdentifier ?? "")
            where a != NSRunningApplication.current { a.terminate() }   // 켜져 있는 예전 판은 닫음 (아니면 예전 앱이 앞으로 나옴)
            try? fm.createDirectory(atPath: apps, withIntermediateDirectories: true)
            try? fm.removeItem(atPath: dest)
            if (try? fm.copyItem(atPath: src, toPath: dest)) != nil {
                run("/usr/bin/xattr", ["-dr", "com.apple.quarantine", dest])   // 인터넷에서 받은 표시를 지움 (다음부터 묻지 않게)
                src = dest
            }
        }
        let q = { (s: String) in "'" + s.replacingOccurrences(of: "'", with: "'\\''") + "'" }
        let script = NSTemporaryDirectory() + "topg-setup.command"
        let body = "#!/bin/bash\nexport RISE_APP_SRC=\(q(src)) RISE_DIR=\(q(dir)) RISE_PORT=\(riseURL.port ?? 8765)\n"
            + "exec bash \(q(src + "/Contents/Resources/program/install/mac.command"))\n"
        guard (try? body.write(toFile: script, atomically: true, encoding: .utf8)) != nil else { return false }
        chmod(script, 0o755)
        run("/usr/bin/open", ["-a", "Terminal", script])
        handingOff = true   // 설치가 두뇌를 켜는 중이라 닫을 때 끄지 않음
        DispatchQueue.main.async { NSApp.terminate(nil) }
        return true
    }

    /// 메뉴: 시스템 설정의 화면 기록·손쉬운 사용 화면을 엶 (켜는 것은 사용자가)
    @objc func openMacPermissions() {
        for pane in ["Privacy_ScreenCapture", "Privacy_Accessibility"] {
            NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?\(pane)")!)
        }
    }

    /// 앱을 앞으로 가져오는 명령의 대상 앱 이름 (app switch --to X, app launch X, window focus/restore --app X, space move-window --app X)
    func foregroundTarget(_ args: [String]) -> String? {
        func value(_ flag: String) -> String? { args.firstIndex(of: flag).flatMap { $0 + 1 < args.count ? args[$0 + 1] : nil } }
        switch (args.first, args.dropFirst().first) {
        case ("app", "switch"): return value("--to")
        case ("app", "launch"), ("app", "relaunch"), ("app", "unhide"):
            return value("--bundle-id") ?? value("--app") ?? args.dropFirst(2).first { !$0.hasPrefix("-") }
        case ("window", "focus"), ("window", "restore"), ("space", "move-window"): return value("--app")
        default: return nil
        }
    }

    func runningApp(_ name: String) -> NSRunningApplication? {
        NSWorkspace.shared.runningApplications.first {
            $0.localizedName?.caseInsensitiveCompare(name) == .orderedSame || $0.bundleIdentifier == name }
    }

    func yieldTo(_ name: String) {  // macOS 14+: 앞에 있는 앱(RISE)이 양보해야 다른 앱이 앞으로 올 수 있음
        if #available(macOS 14.0, *), let app = runningApp(name) { NSApp.yieldActivation(to: app) }
    }

    /// RISE가 직접 그 앱을 앞으로: Dock 아이콘을 누른 것처럼 열어서, 숨겨져 있으면 보이고 창이 없으면 다시 엶
    func bringForward(_ name: String) {
        guard let app = runningApp(name) else { return }
        if app.isHidden { app.unhide() }
        guard let url = app.bundleURL else { app.activate(options: [.activateAllWindows]); return }
        let c = NSWorkspace.OpenConfiguration()
        c.activates = true
        NSWorkspace.shared.openApplication(at: url, configuration: c)
    }

    // ---------- War Room의 GPT: 사용자의 ChatGPT 구독으로 로그인된 Codex CLI를 이 Mac에서 실행 (로그인 정보는 Mac 밖으로 안 나감) ----------
    /// Codex CLI 위치와 실행 환경 (앱에서는 PATH가 짧아서 node를 못 찾음)
    func codexTool() -> (String, [String: String])? {
        let home = NSHomeDirectory()
        guard let codex = ["\(home)/.npm-global/bin/codex", "/opt/homebrew/bin/codex", "/usr/local/bin/codex"]
            .first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else { return nil }
        var env = ProcessInfo.processInfo.environment
        env["PATH"] = "\(home)/.npm-global/bin:/opt/homebrew/bin:/usr/local/bin:" + (env["PATH"] ?? "/usr/bin:/bin")
        return (codex, env)
    }

    func runCodex(id: String, args: [String: Any]) {
        let home = NSHomeDirectory()
        guard let (codex, env) = codexTool() else {
            post("api/mac-result", ["id": id, "text": "Codex CLI가 이 Mac에 없음 (npm i -g @openai/codex).", "error": true])
            return
        }
        let full = args["full"] as? Bool ?? false  // 계속 허용: 바탕화면 안에서는 파일을 바꿀 수 있음. 아니면 읽기만
        let out = NSTemporaryDirectory() + "rise-codex-\(id).txt"
        var a = ["exec", "--skip-git-repo-check", "--ephemeral", "--color", "never", "-C", home + "/Desktop",
                 "-s", full ? "workspace-write" : "read-only", "-o", out]
        if let m = args["model"] as? String, !m.isEmpty { a += ["-m", m] }
        if let e = args["effort"] as? String, !e.isEmpty { a += ["-c", "model_reasoning_effort=\"\(e)\""] }  // 생각 깊이
        a.append(args["prompt"] as? String ?? "")
        DispatchQueue.global().async {
            let (log, code) = capture(codex, a, env: env, timeout: 1800)   // 멈추면 패널이 끝없이 기다리지 않게
            let text = ((try? String(contentsOfFile: out, encoding: .utf8)) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            try? FileManager.default.removeItem(atPath: out)
            let failed = code != 0 || text.isEmpty
            post("api/mac-result", ["id": id, "text": failed ? "GPT(Codex) 실행 오류: " + String(log.suffix(1500)) : text, "error": failed])
        }
    }

    /// Codex(ChatGPT 구독) 사용량: codex app-server에 한도만 물어봄 (사용량을 쓰지 않음). 결과는 화면의 riseCodexUsage로
    func codexUsage() { codexAsk("account/rateLimits/read", "riseCodexUsage") }
    func codexModels() { codexAsk("model/list", "riseCodexModels") }  // 메인 채팅의 GPT 모델과 모델마다 고를 수 있는 생각 깊이

    /// codex app-server에 한 가지를 물어 결과를 화면의 함수(js)로 넘김 (사용량을 쓰지 않음)
    func codexAsk(_ method: String, _ js: String) {
        guard let (codex, env) = codexTool() else { return }
        DispatchQueue.global().async {
            let p = Process(), input = Pipe(), output = Pipe()
            p.executableURL = URL(fileURLWithPath: codex)
            p.arguments = ["app-server"]
            p.environment = env
            p.standardInput = input
            p.standardOutput = output
            p.standardError = FileHandle.nullDevice
            guard (try? p.run()) != nil else { return }
            DispatchQueue.global().asyncAfter(deadline: .now() + 10) { if p.isRunning { p.terminate() } }  // 답이 없으면 10초 뒤 끝냄
            let ask = [#"{"id":1,"method":"initialize","params":{"clientInfo":{"name":"topg","title":"TOP G","version":"0.1"}}}"#,
                       #"{"method":"initialized"}"#, #"{"id":2,"method":""# + method + #"","params":{}}"#].joined(separator: "\n") + "\n"
            input.fileHandleForWriting.write(Data(ask.utf8))
            var buf = Data(), found: Any?
            while found == nil {
                let chunk = output.fileHandleForReading.availableData
                if chunk.isEmpty { break }
                buf.append(chunk)
                for line in buf.split(separator: UInt8(ascii: "\n")) {
                    if let j = try? JSONSerialization.jsonObject(with: Data(line)) as? [String: Any], (j["id"] as? Int) == 2 {
                        found = j["result"]
                    }
                }
            }
            if p.isRunning { p.terminate() }
            let json = found.flatMap { try? JSONSerialization.data(withJSONObject: $0) }.map { String(decoding: $0, as: UTF8.self) } ?? "null"
            DispatchQueue.main.async { self.web.evaluateJavaScript("window.\(js) && \(js)(\(json))") }
        }
    }

    // 연락처 '내 카드'의 휴대폰 번호 → 화면 (전화 설정에 자동으로 채움). 처음 한 번 연락처 권한을 물음
    func myPhone() {
        let store = CNContactStore()
        store.requestAccess(for: .contacts) { ok, err in
            if let err { NSLog("RISE contacts: \(err)") }
            var num = ""
            if ok, let me = try? store.unifiedMeContactWithKeys(toFetch: [CNContactPhoneNumbersKey as CNKeyDescriptor]) {
                let mobile = me.phoneNumbers.first { [CNLabelPhoneNumberMobile, CNLabelPhoneNumberiPhone].contains($0.label ?? "") }
                num = (mobile ?? me.phoneNumbers.first)?.value.stringValue ?? ""
            }
            let json = String(decoding: (try? JSONSerialization.data(withJSONObject: [num])) ?? Data(), as: UTF8.self)
            DispatchQueue.main.async { self.web.evaluateJavaScript("window.riseMyPhone && riseMyPhone(\(json)[0], \(ok))") }
        }
    }

    // ---------- 음성: 단축키를 누르고 있는 동안 녹음 → Whisper 받아쓰기 → RISE에 질문 ----------
    func hotkeyScript() -> WKUserScript {  // 화면 안내 문구에 지금 단축키를 보여 줌
        WKUserScript(source: "window.riseHotkey = '\(hotkey.label)'", injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }

    func applyHotKey() {
        if let hotKey { UnregisterEventHotKey(hotKey) }
        RegisterEventHotKey(UInt32(hotkey.key), UInt32(hotkey.mods), EventHotKeyID(signature: 0x5249_5345, id: 1),
                            GetApplicationEventTarget(), 0, &hotKey)
    }

    @objc func chooseHotkey(_ item: NSMenuItem) { setHotkey(item.tag) }

    /// 음성 단축키 바꾸기 (음성 메뉴 또는 화면의 설정 → 음성)
    func setHotkey(_ i: Int) {
        guard hotkeys.indices.contains(i) else { return }
        UserDefaults.standard.set(i, forKey: "hotkey")
        applyHotKey()
        hotkeyMenu?.items.forEach { $0.state = $0.tag == i ? .on : .off }
        web.configuration.userContentController.removeAllUserScripts()
        web.configuration.userContentController.addUserScript(hotkeyScript())
        web.evaluateJavaScript("window.riseHotkeyChanged && riseHotkeyChanged('\(hotkey.label)')")
    }

    /// 테마: 시스템 / 라이트 / 다크. 앱 전체(브라우저·터미널 패널 포함)에 적용하고 기억
    func applyTheme(_ v: String) {
        NSApp.appearance = v == "dark" ? NSAppearance(named: .darkAqua) : v == "light" ? NSAppearance(named: .aqua) : nil
        UserDefaults.standard.set(v, forKey: "theme")
    }

    @objc func openVoiceSettings() { web.evaluateJavaScript("window.riseKey && riseKey('voice')") }

    /// 화면 언어가 바뀌면: 메뉴와 오른쪽 패널 글자를 다시
    func applyLang(_ v: String) {
        UserDefaults.standard.set(v, forKey: "screenLang")
        UserDefaults.standard.set(v == "ko" ? "ko" : "en", forKey: "lang")   // 앱 메뉴는 한국어·영어만: 다른 언어는 영어로
        buildMenu()
        panel.relabel()
    }

    @objc func openSettings() { web.evaluateJavaScript("window.riseKey && riseKey('settings')") }

    func registerHotKey() {
        var types = [EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed)),
                     EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyReleased))]
        InstallEventHandler(GetApplicationEventTarget(), { _, event, _ in
            var key = EventHotKeyID()
            GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil,
                              MemoryLayout<EventHotKeyID>.size, nil, &key)
            let pressed = GetEventKind(event) == UInt32(kEventHotKeyPressed)
            DispatchQueue.main.async { delegate.hotkeyEvent(id: key.id, pressed: pressed) }
            return noErr
        }, 2, &types, nil, nil)
        applyHotKey()
    }

    /// 받아쓰기 언어는 말을 듣고 스스로 앎 (auto. 한 언어로 고정하면 다른 언어로 한 말이 엉뚱한 말로 바뀜).
    /// 이 사람이 쓸 만한 언어: Mac 언어 목록(맨 앞이 먼저), 화면 언어, 한국어, 영어
    static var spoken: [String] {
        (Locale.preferredLanguages + [UserDefaults.standard.string(forKey: "screenLang") ?? "", "ko", "en"])
            .map { String($0.prefix { $0 != "-" && $0 != "_" }) }.filter { !$0.isEmpty }
    }

    /// 짧은 말은 엉뚱한 언어로 듣기도 함 ("아 네"를 일본어로). 짧은데 쓸 만한 언어가 아니면 Mac 언어로 한 번 더. 긴 말은 어느 언어든 맞게 들음
    static func again(heard: String, seconds: Double, spoken: [String]) -> String? {
        let en = Locale(identifier: "en")
        return heard.isEmpty || seconds >= 5 || spoken.contains { en.localizedString(forLanguageCode: $0)?.lowercased() == heard } ? nil : spoken.first
    }

    func startWhisper() {
        if whisper?.isRunning == true { return }
        let p = Process()
        guard !whisperBin.isEmpty, FileManager.default.fileExists(atPath: whisperModel) else { return }
        p.executableURL = URL(fileURLWithPath: whisperBin)
        p.arguments = ["-m", whisperModel, "--host", "127.0.0.1", "--port", "8178", "-l", "auto", "-sns"]
            + (FileManager.default.fileExists(atPath: vadModel) ? ["--vad", "-vm", vadModel] : [])
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        try? p.run()
        whisper = p  // 처음 말할 때 켜서 앱이 꺼질 때까지 둠 (모델 약 0.6GB)
    }

    func startTTS() {  // 목소리 서버 (app/tts_server.py, Qwen3-TTS. 처음 말할 때 켜서 앱이 꺼질 때까지 둠)
        if tts?.isRunning == true { return }
        guard let script = Bundle.main.path(forResource: "tts_server", ofType: "py") else { return }
        var arm: Int32 = 0, size = MemoryLayout<Int32>.size   // Apple 칩인지 (목소리 서버는 MLX라 Intel Mac에서는 못 돎)
        sysctlbyname("hw.optional.arm64", &arm, &size, nil, 0)
        let uv = NSHomeDirectory() + "/.local/bin/uv"
        guard arm == 1, FileManager.default.isExecutableFile(atPath: uv) else { return }   // uv가 없거나 Intel Mac(MLX 없음): Mac 기본 목소리로
        let p = Process()
        p.executableURL = URL(fileURLWithPath: uv)
        p.arguments = ["run", "-q", "--python", "3.12", "--with", "mlx-audio", "--with", "soundfile", "python", script]
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        try? p.run()
        tts = p
    }

    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo,
                 completionHandler done: @escaping ([URL]?) -> Void) {
        chooseFiles(p, w.window, done)
    }

    // 영어 수다(설정 › 음성)는 화면이 직접 마이크를 씀: 이 앱의 화면에만 허락함. macOS가 이 앱에 처음 한 번 묻는 마이크 권한은 그대로 따로 있음
    @available(macOS 12.0, *)
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo,
                 type: WKMediaCaptureType, decisionHandler d: @escaping (WKPermissionDecision) -> Void) {
        d(w === web && f.isMainFrame && type == .microphone && o.host == riseURL.host && o.port == (riseURL.port ?? 80) ? .grant : .deny)
    }

    // 답에 있는 링크는 기본 브라우저로
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction,
                 windowFeatures f: WKWindowFeatures) -> WKWebView? {
        if let url = a.request.url { NSWorkspace.shared.open(url) }
        return nil
    }

    /// 음성 단축키: 한 번 누르면 듣기 시작(떼도 계속), 다시 누르면 보냄. 길게 누르고 떼면 바로 보냄. esc는 취소
    func hotkeyEvent(id: UInt32, pressed: Bool) {
        if id == 2 {
            if pressed { stopListening(transcribe: false); hud.hide() }
            return
        }
        if id == 3 {
            if pressed { sendAfter = true; stopListening() }
            return
        }
        if pressed {
            if recorder == nil {
                ear = nil   // 단축키로 한 말은 대화로
                startListening()
                pressedAt = Date()
            } else {
                stopListening()
            }
        } else if recorder != nil && !fromApp && Date().timeIntervalSince(pressedAt) > 0.6 {
            stopListening()
        }
    }

    /// 받아쓰기 모델이 있으면 true. 없으면 받기 시작하고(처음 한 번, 약 600MB) false. 받는 동안 진행률을 보이고, 끝나면 엔진을 켜 둠
    func voiceReady() -> Bool {
        let fm = FileManager.default
        if !fm.fileExists(atPath: vadModel), !vadAsked {   // 말소리 구간 모델(0.9MB): 전에 못 받았으면 켤 때마다 한 번 다시 받음 (없어도 받아쓰기는 됨)
            vadAsked = true
            try? fm.createDirectory(atPath: riseHome + "/whisper", withIntermediateDirectories: true)
            URLSession.shared.downloadTask(with: vadModelURL) { tmp, res, _ in
                if let tmp, (res as? HTTPURLResponse)?.statusCode == 200 { try? fm.moveItem(atPath: tmp.path, toPath: vadModel) }
            }.resume()
        }
        if fm.fileExists(atPath: whisperModel) { return true }
        if modelTask != nil { return false }   // 받는 중 (진행률이 떠 있음)
        let note = tr("(처음 한 번, 약 600MB)")
        try? fm.createDirectory(atPath: riseHome + "/whisper", withIntermediateDirectories: true)
        hud.show(tr("음성 준비 중…") + " " + note)
        let task = URLSession.shared.downloadTask(with: whisperModelURL) { tmp, res, _ in
            var ok = false   // 다 받았을 때만 제자리에 (중간에 끊긴 파일이 남지 않게)
            if let tmp, let res = res as? HTTPURLResponse, res.statusCode == 200,
               let size = (try? fm.attributesOfItem(atPath: tmp.path))?[.size] as? Int64,
               size > 100_000_000, res.expectedContentLength <= 0 || size == res.expectedContentLength {
                try? fm.removeItem(atPath: whisperModel)
                ok = (try? fm.moveItem(atPath: tmp.path, toPath: whisperModel)) != nil
            }
            DispatchQueue.main.async {
                self.modelTask = nil
                self.modelWatch = nil
                if ok { self.startWhisper() }
                self.hud.show(tr(ok ? "음성 준비 완료 · 다시 눌러 말하기" : "음성 엔진 받기 실패 · 인터넷 확인"))
                self.hud.hide(after: 5)
            }
        }
        var shown = -1
        modelWatch = task.progress.observe(\.fractionCompleted) { p, _ in
            let pct = Int(p.fractionCompleted * 100)
            DispatchQueue.main.async { if self.modelTask != nil, pct != shown { shown = pct; self.hud.show(tr("음성 준비 중…") + " \(pct)% " + note) } }
        }
        modelTask = task
        task.resume()
        return false
    }

    func startListening(fromApp: Bool = false) {
        guard recorder == nil else { return }
        guard voiceReady() else { setVoiceState("idle"); return }
        if AVCaptureDevice.authorizationStatus(for: .audio) == .denied {   // 마이크가 꺼져 있음: 조용히 끝내지 않고 알림
            setVoiceState("idle"); hud.show(tr("마이크 권한 필요")); hud.hide(after: 4); return
        }
        self.fromApp = fromApp
        speech.stopSpeaking(at: .immediate)
        player?.stop()
        startWhisper()
        startTTS()
        let settings: [String: Any] = [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 16000,
                                       AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false]
        recorder = try? AVAudioRecorder(url: wavURL, settings: settings)
        recorder?.isMeteringEnabled = true
        guard recorder?.record() == true else {   // 녹음을 못 엶: "듣는 중"에 멈추지 않게
            recorder = nil; setVoiceState("idle"); hud.show(tr("마이크 열기 실패")); hud.hide(after: 4); return
        }
        recordStart = Date()
        loudest = -160
        NSSound(named: "Tink")?.play()
        if !fromApp { status("듣는 중… 다시 누르거나 Enter로 보내기 · esc 취소") }
        sendAfter = false
        if escKey == nil {  // 듣는 동안만 esc(취소)·Enter(보내기)를 잡음 (다른 앱을 보고 있어도)
            RegisterEventHotKey(UInt32(kVK_Escape), 0, EventHotKeyID(signature: 0x5249_5345, id: 2), GetApplicationEventTarget(), 0, &escKey)
            RegisterEventHotKey(UInt32(kVK_Return), 0, EventHotKeyID(signature: 0x5249_5345, id: 3), GetApplicationEventTarget(), 0, &enterKey)
        }
        setVoiceState("listening")
    }

    func stopListening(transcribe wanted: Bool = true) {
        if let k = escKey { UnregisterEventHotKey(k); escKey = nil }  // esc·Enter는 다시 평소대로
        if let k = enterKey { UnregisterEventHotKey(k); enterKey = nil }
        guard let r = recorder else { return }
        r.stop()
        recorder = nil
        if wanted { NSSound(named: "Pop")?.play() }
        let silent = loudest < -32  // 말소리 없이 주변 소리만 (평소 말소리는 -20~-5 dB)
        if wanted && silent && Date().timeIntervalSince(recordStart) > 0.4 {
            setVoiceState("idle")  // 아무 말도 없었으면 아무 일도 안 함 (보내지도, 알리지도 않음)
            hud.hide()
        } else if wanted && Date().timeIntervalSince(recordStart) > 0.4 {
            setVoiceState("transcribing")
            if !fromApp { status("받아쓰는 중…") }
            transcribe()
        } else {
            setVoiceState("idle")
            hud.hide()  // 실수로 짧게 누른 건 무시
        }
    }

    func transcribe(attempt: Int = 0, lang: String = "auto", first: String = "") {   // first: 한 번 더 들을 때, 처음에 받아쓴 글
        guard let audio = try? Data(contentsOf: wavURL) else { return }
        let boundary = UUID().uuidString
        var body = Data()
        for (k, v) in [("response_format", "verbose_json"), ("no_language_probabilities", "true"), ("temperature", "0.0"), ("language", lang)] {
            body.append("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(k)\"\r\n\r\n\(v)\r\n".data(using: .utf8)!)
        }
        body.append(("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"voice.wav\"\r\n"
            + "Content-Type: audio/wav\r\n\r\n").data(using: .utf8)!)
        body.append(audio)
        body.append("\r\n--\(boundary)--\r\n".data(using: .utf8)!)
        var req = URLRequest(url: whisperURL)
        req.httpMethod = "POST"
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        req.httpBody = body
        req.timeoutInterval = 60
        URLSession.shared.dataTask(with: req) { data, _, error in
            DispatchQueue.main.async {
                if let error {  // Whisper가 아직 켜지는 중(연결 거부)이면 0.5초 뒤 다시 (최대 45초: 모델을 읽는 데 걸림). 시간 초과는 다시 보내지 않음
                    let code = (error as NSError).code
                    if (code == NSURLErrorCannotConnectToHost || code == NSURLErrorNetworkConnectionLost), attempt < 90 {
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.transcribe(attempt: attempt + 1, lang: lang, first: first) }
                    } else {
                        self.setVoiceState("idle")
                        self.status("받아쓰기 실패", hideAfter: 2)
                    }
                    return
                }
                let j = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
                if lang == "auto", let t = j["text"] as? String, t.contains(where: \.isLetter),
                   let l = Self.again(heard: j["language"] as? String ?? "", seconds: Double(audio.count) / 32000, spoken: Self.spoken) {
                    self.transcribe(lang: l, first: t); return
                }
                // Whisper는 조각마다 줄을 바꿔 돌려줌. 조각은 단어 중간에서도 끊기므로 줄바꿈 없이 이어 붙임. 같은 말을 끝없이 되풀이해 적은 것은 한 번만
                let text = (j["text"] as? String ?? first).replacingOccurrences(of: "\n", with: "")
                    .replacingOccurrences(of: " {2,}", with: " ", options: .regularExpression)
                    .replacingOccurrences(of: "(.{4,80}?)(?:\\s*\\1){4,}", with: "$1", options: .regularExpression)
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                guard !text.hasPrefix("["), !text.hasPrefix("("), !Self.madeUp(text) else {  // [BLANK_AUDIO], "-", "…" 같은 것
                    self.setVoiceState("idle")  // 말이 없었던 것: 아무 일도 안 함
                    self.hud.hide()
                    return
                }
                self.setVoiceState("idle")
                let js = String(data: try! JSONSerialization.data(withJSONObject: text, options: .fragmentsAllowed),
                                encoding: .utf8)!
                if self.fromApp {  // 마이크 버튼: 받아쓴 글을 입력창에 넣고 사용자가 보냄
                    (self.ear ?? self.web).evaluateJavaScript("window.riseDictation && window.riseDictation(\(js), \(self.sendAfter))")  // Enter로 끝냈으면 바로 보냄
                } else {  // 단축키: 바로 묻고, 답을 소리로
                    self.status("“\(text)”", hideAfter: 4)  // 받아쓴 말을 잠깐 보여 줌 (소리로 답하기를 켜면 답할 때 다시 뜸)
                    self.web.evaluateJavaScript("window.riseVoice(\(js))")
                }
            }
        }.resume()
    }

    // Whisper가 조용한 녹음에서 자주 지어내는 말. 글자·숫자가 하나도 없으면("-", "...", "♪") 말이 없었던 것
    static func madeUp(_ text: String) -> Bool {
        if text.range(of: "[\\p{L}\\p{N}]", options: .regularExpression) == nil { return true }
        let t = text.lowercased().trimmingCharacters(in: .punctuationCharacters.union(.whitespaces))
        return ["thank you", "thanks", "thank you for watching", "thanks for watching", "you", "bye", "감사합니다",
                "시청해 주셔서 감사합니다", "시청해주셔서 감사합니다", "구독과 좋아요 부탁드립니다", "mbc 뉴스"].contains(t)
    }

    // 답을 소리로: 목소리 서버(Qwen3-TTS, 사용자가 고른 목소리)가 만든 소리를 틈
    func ringCall(_ text: String) {  // 비서의 전화 (RISE 앱으로): 세 번 울리고, Dock에서 튀고, 앞으로 나와 할 말을 소리로
        for i in 0..<3 { DispatchQueue.main.asyncAfter(deadline: .now() + Double(i) * 1.3) { NSSound(named: "Glass")?.play() } }
        NSApp.requestUserAttention(.criticalRequest)
        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) { self.speak(text) }
    }

    func speak(_ text: String, attempt: Int = 0) {
        let clean = text.replacingOccurrences(of: "https?://\\S+", with: "", options: .regularExpression)
            .replacingOccurrences(of: "[*`#>|_\\[\\]]", with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { hud.hide(); return }
        startTTS()
        if tts?.isRunning != true { fallbackSpeak(clean); return }   // 목소리 서버를 못 켬: 20초 기다리지 않고 바로 Mac 목소리
        var req = URLRequest(url: URL(string: "http://127.0.0.1:8180/speak")!)
        req.httpMethod = "POST"
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["text": clean])
        req.timeoutInterval = 60
        URLSession.shared.dataTask(with: req) { data, resp, error in
            DispatchQueue.main.async {
                if error != nil, attempt < 40, self.tts?.isRunning == true {  // 목소리 서버가 켜지는 중이면 0.5초 뒤 다시 (최대 20초)
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.speak(text, attempt: attempt + 1) }
                    return
                }
                guard let data, (resp as? HTTPURLResponse)?.statusCode == 200, let p = try? AVAudioPlayer(data: data) else {
                    self.fallbackSpeak(clean)
                    return
                }
                self.player = p
                p.delegate = self
                p.isMeteringEnabled = true
                p.play()
                self.status(String(clean.prefix(60)), hideAfter: p.duration + 1)
            }
        }.resume()
    }

    func audioPlayerDidFinishPlaying(_ p: AVAudioPlayer, successfully: Bool) { hud.hide(after: 0.4) }

    // 목소리 서버가 안 될 때: Mac 기본 목소리
    func fallbackSpeak(_ clean: String) {
        hud.hide()
        let lang = clean.range(of: "\\p{Hangul}", options: .regularExpression) != nil ? "ko-KR" : "en-US"
        let u = AVSpeechUtterance(string: clean)
        u.voice = AVSpeechSynthesisVoice.speechVoices().filter { $0.language == lang }
            .max { $0.quality.rawValue < $1.quality.rawValue } ?? AVSpeechSynthesisVoice(language: lang)
        speech.stopSpeaking(at: .immediate)
        speech.speak(u)
    }

    // 메뉴가 있어야 ⌘C·⌘V·⌘A가 입력창에서 동작함
    func buildMenu() {
        let main = NSMenu()
        func item(_ title: String, _ action: String, _ key: String, _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let m = NSMenuItem(title: tr(title), action: Selector(action), keyEquivalent: key)
            m.keyEquivalentModifierMask = mods
            return m
        }
        func arrow(_ k: Int) -> String { String(Character(UnicodeScalar(k)!)) }
        func menu(_ title: String, _ items: [NSMenuItem]) {
            let top = NSMenuItem()
            top.submenu = NSMenu(title: tr(title))
            items.forEach { top.submenu!.addItem($0) }
            main.addItem(top)
        }
        menu(APP, [item("설정…", "openSettings", ","), item("Mac 조작 권한…", "openMacPermissions", ""), .separator(), item("RISE 숨기기", "hide:", "h"), .separator(),
                      item("RISE 종료", "terminate:", "q")])
        menu("편집", [item("실행 취소", "undo:", "z"), item("다시 실행", "redo:", "Z"), .separator(),
                     item("오려두기", "cut:", "x"), item("복사하기", "copy:", "c"), item("붙여넣기", "paste:", "v"),
                     item("전체 선택", "selectAll:", "a")])
        menu("보기", [item("뒤로", "navBack", "["), item("앞으로", "navForward", "]"), .separator(), item("목록 열기·닫기", "toggleSide", "b"), item("채팅 검색", "searchChats", "k"), item("새 대화", "newChat", "O"),
                     .separator(), item("오른쪽 패널 열고 닫기", "togglePanelKey", "j"), item("브라우저", "showBrowser", ""), item("터미널", "showTerminal", ""), item("Obsidian 기억 그래프", "openObsidianMenu", "o", [.command, .option]),
                     item("새 브라우저 탭", "newBrowserTab", "t"), item("새 터미널", "newTerminalTab", ""),
                     item("이전 탭", "prevTab", "\t", [.control, .shift]), item("다음 탭", "nextTab", "\t", [.control]),
                     .separator(), item("이전 대화", "prevChat", arrow(NSUpArrowFunctionKey), [.command, .option]),
                     item("다음 대화", "nextChat", arrow(NSDownArrowFunctionKey), [.command, .option]),
                     .separator(), item("확대", "zoomIn", "="), item("축소", "zoomOut", "-"), item("실제 크기", "zoomReset", "0"),
                     .separator(), item("새로고침", "reload", "r")])
        let keys = NSMenuItem(title: tr("음성 단축키"), action: nil, keyEquivalent: "")  // 고르는 키 4개는 하위 메뉴로
        keys.submenu = NSMenu(title: tr("음성 단축키"))
        for (i, h) in hotkeys.enumerated() {
            let m = NSMenuItem(title: h.label, action: #selector(chooseHotkey(_:)), keyEquivalent: "")
            m.tag = i
            m.state = h.label == hotkey.label ? .on : .off
            keys.submenu!.addItem(m)
        }
        hotkeyMenu = keys.submenu
        menu("음성", [keys, .separator(), item("음성 설정…", "openVoiceSettings", "")])
        menu("윈도우", [item("닫기", "performClose:", "w"), item("최소화", "performMiniaturize:", "m")])
        NSApp.mainMenu = main
    }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
