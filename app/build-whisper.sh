#!/bin/bash
# 받아쓰기 엔진(whisper.cpp 의 whisper-server)을 Mac 용으로 만듦: ./app/build-whisper.sh  →  app/bin/whisper-server
# 지인 Mac 에는 Homebrew 가 없어서 앱에 넣어 줌. Apple 칩 + Intel, macOS 14 부터, 다른 파일 없이 혼자 도는 하나의 파일.
# 필요한 것: Xcode 명령줄 도구, uv (cmake 를 uv 로 빌려 씀). 판을 바꾸려면 TAG 만 바꿈 (지금 판은 이 Mac 의 원본 RISE 가 쓰는 것과 같음)
set -euo pipefail
cd "$(dirname "$0")"
TAG="${1:-v1.8.4}"; W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
UV="$HOME/.local/bin/uv"; cm() { "$UV" tool run --from cmake cmake "$@"; }
git clone -q --depth 1 --branch "$TAG" https://github.com/ggml-org/whisper.cpp "$W/src"
common=(-DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON -DWHISPER_BUILD_SERVER=ON
        -DWHISPER_SDL2=OFF -DWHISPER_CURL=OFF -DGGML_NATIVE=OFF -DGGML_OPENMP=OFF -DCMAKE_OSX_DEPLOYMENT_TARGET=14.0)
map="-ffile-prefix-map=$W/src=."   # 이 Mac의 폴더 경로(사용자 이름)가 파일 안에 남지 않게
common+=("-DCMAKE_C_FLAGS=$map" "-DCMAKE_CXX_FLAGS=$map" "-DCMAKE_OBJC_FLAGS=$map" "-DCMAKE_OBJCXX_FLAGS=$map")
cm -S "$W/src" -B "$W/arm64" "${common[@]}" -DCMAKE_OSX_ARCHITECTURES=arm64 -DGGML_METAL=ON -DGGML_METAL_EMBED_LIBRARY=ON >/dev/null
cm --build "$W/arm64" --target whisper-server -j 8 >/dev/null
cm -S "$W/src" -B "$W/x86_64" "${common[@]}" -DCMAKE_OSX_ARCHITECTURES=x86_64 -DCMAKE_SYSTEM_PROCESSOR=x86_64 -DGGML_METAL=OFF \
   -DGGML_AVX=ON -DGGML_AVX2=ON -DGGML_FMA=ON -DGGML_F16C=ON >/dev/null
cm --build "$W/x86_64" --target whisper-server -j 8 >/dev/null
mkdir -p bin
lipo -create "$W/arm64/bin/whisper-server" "$W/x86_64/bin/whisper-server" -output bin/whisper-server
codesign --force --sign - bin/whisper-server
cp "$W/src/LICENSE" bin/LICENSE-whisper.cpp.txt
if strings -a bin/whisper-server | grep -q -E "$HOME|$W|/Users/"; then echo "❌ 이 Mac의 경로가 파일 안에 남았어요"; exit 1; fi
echo "✅ app/bin/whisper-server ($TAG)"
