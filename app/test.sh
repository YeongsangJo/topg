#!/bin/bash
# Mac 앱의 시험 (화면에 아무것도 띄우지 않음): ./app/test.sh
# 진짜 화면에서 진짜 마우스로 (켜져 있는 TOP G를 씀, 20초쯤 손을 떼야 함): ./app/test.sh screen
set -e
cd "$(dirname "$0")"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
if [ "${1:-}" = screen ]; then
  swiftc -swift-version 5 -suppress-warnings -o "$out/screen" tests/screen.swift
  "$out/screen"
  exit
fi
src="${TOPG_SWIFT:-TOPG.swift}"
grep -q '^let app = NSApplication.shared$' "$src" || { echo "앱을 켜는 줄이 바뀌었음: app/test.sh 도 고쳐야 함"; exit 1; }
sed '/^let app = NSApplication.shared$/,$d' "$src" > "$out/TOPG.swift"   # 앱을 켜는 마지막 몇 줄은 빼고: Swift는 시험과 함께 컴파일할 때 그 줄을 받지 않음
swiftc -swift-version 5 -suppress-warnings -target "$(uname -m)-apple-macos14.0" -o "$out/tests" "$out/TOPG.swift" tests/main.swift
"$out/tests"
