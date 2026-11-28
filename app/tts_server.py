#!/usr/bin/env python3
"""RISE 목소리 서버. Mac 앱이 띄우고, 이 Mac 안(127.0.0.1:8180)에서만 돎.
POST /speak {"text": "..."} → WAV

목소리: Qwen3-TTS(알리바바 오픈소스, Apple Silicon용 MLX). 사용자가 고른 설계 목소리 샘플(voice-ref/qwen-N-lang.wav + 원문 .txt)을
기준 음성으로 삼아 기본형 모델이 매번 같은 목소리로 말함. 기본: 영어 1번(따뜻하고 위트 있는 신사), 한국어 2번(밝고 경쾌한 신사).
점검: uv run --python 3.12 --with mlx-audio --with soundfile python tts_server.py --sample <폴더>"""
import io, json, os, re, sys
from http.server import BaseHTTPRequestHandler, HTTPServer

import numpy as np
import soundfile as sf
from mlx_audio.tts.utils import load_model

HERE = os.path.dirname(os.path.abspath(__file__))
VOICE = {"en": os.environ.get("RISE_VOICE_EN", "1"), "ko": os.environ.get("RISE_VOICE_KO", "2")}
VOICES = next(p for p in (os.path.join(HERE, "voices"), os.path.join(HERE, "voice-ref"))  # 앱 안 / 저장소
              if os.path.exists(os.path.join(p, f"qwen-{VOICE['en']}-en.wav")))
model = load_model("mlx-community/Qwen3-TTS-12Hz-1.7B-Base-8bit")


def speak(text):
    lang = "ko" if re.search(r"[가-힣]", text) else "en"
    ref = os.path.join(VOICES, f"qwen-{VOICE[lang]}-{lang}")
    results = list(model.generate(text=text, ref_audio=ref + ".wav", ref_text=open(ref + ".txt", encoding="utf-8").read(),
                                  lang_code="korean" if lang == "ko" else "english"))
    audio = np.concatenate([np.array(r.audio).reshape(-1) for r in results])
    return audio, getattr(results[0], "sample_rate", 24000)


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            text = json.loads(self.rfile.read(int(self.headers["Content-Length"])))["text"].strip()
            wav, sr = speak(text)
            buf = io.BytesIO()
            sf.write(buf, wav, sr, format="WAV")
            body, code, kind = buf.getvalue(), 200, "audio/wav"
        except Exception as e:
            body, code, kind = str(e).encode(), 500, "text/plain"
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    if sys.argv[1:2] == ["--sample"]:
        import time
        for name, text in [("en", "All systems are online. Your briefing is ready whenever you are."),
                           ("ko", "모든 준비가 끝났어요. 브리핑은 언제든 말씀만 하세요.")]:
            t = time.time()
            wav, sr = speak(text)
            sf.write(os.path.join(sys.argv[2], f"rise-{name}.wav"), wav, sr)
            print(name, f"{len(wav) / sr:.1f}s audio in {time.time() - t:.1f}s", flush=True)
    else:
        HTTPServer(("127.0.0.1", 8180), Handler).serve_forever()
