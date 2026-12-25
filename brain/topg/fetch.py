"""큰 파일 받기: 끊기면 받은 데까지 이어서 받고, 정해 둔 확인값(sha256)과 다르면 버림. NOCA(noca/)와 영어 수다(talk/)가 씀.
어디까지 받았는지는 on(받은 바이트)로 알리고, stop()이 참이 되면 멈춤 (받은 데까지는 남아 다음에 이어 받음)."""
import hashlib, http.client, os, time, urllib.request
from pathlib import Path

from topg.clis import UA, _ctx


class Stopped(Exception):
    """사용자가 취소함."""


def digest(path, stop=lambda: False):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(4 << 20):
            if stop():
                raise Stopped
            h.update(chunk)
    return h.hexdigest()


def fetch(url, out, sha256, size, on=lambda n: None, stop=lambda: False, tries=6):
    """url을 out에. 이미 맞는 파일이 있으면 그대로 씀."""
    out = Path(out)
    if out.is_file() and out.stat().st_size == size and digest(out, stop) == sha256:
        on(size)
        return out
    part = out.with_name(out.name + ".part")
    out.parent.mkdir(parents=True, exist_ok=True)
    left = tries
    while True:
        have = part.stat().st_size if part.exists() else 0
        if have > size:
            part.unlink()
            have = 0
        if have == size:
            break
        try:
            req = urllib.request.Request(url, headers={**UA, **({"Range": f"bytes={have}-"} if have else {})})
            with urllib.request.urlopen(req, timeout=60, context=_ctx()) as r:
                if have and r.status != 206:   # 이어 받기를 안 해 주는 서버: 처음부터
                    have = 0
                with open(part, "ab" if have else "wb") as f:
                    while chunk := r.read(1 << 20):
                        if stop():
                            raise Stopped
                        if have + len(chunk) > size:   # 정한 것보다 더 보내는 서버: 디스크를 채우기 전에 그만둠
                            part.unlink()
                            raise RuntimeError("download failed: the server sent more than expected")
                        f.write(chunk)
                        have += len(chunk)
                        left = tries   # 받아지고 있으면 다시 세기 시작
                        on(have)
            if have < size:
                raise OSError("the connection closed early")
        except (OSError, http.client.HTTPException) as e:   # HTTPException: 도중에 끊기거나 엉뚱한 답. OSError가 아님
            left -= 1
            if left <= 0:
                raise RuntimeError(f"download failed: {e}") from None
            for _ in range(20):
                if stop():
                    raise Stopped
                time.sleep(0.1 * (tries - left))
    if digest(part, stop) != sha256:
        part.unlink(missing_ok=True)
        raise RuntimeError("the downloaded file did not match its checksum and was deleted")
    os.replace(part, out)
    return out
