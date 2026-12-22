"""rise-stocks <종목…>: 시세·이동평균·기본 지표를 JSON으로 (자료만. 분석 글은 RISE가 씀).
daily_stock_analysis(MIT, /opt/dsa)의 자료 모으는 부분을 그대로 씀: 출처가 막히면 다음 출처로 넘어감. 예: rise-stocks AAPL 005930"""
import json, logging, os, sys, warnings
from concurrent.futures import ThreadPoolExecutor, TimeoutError as Slow
os.environ.setdefault("TQDM_DISABLE", "1")   # 진행 막대·경고가 결과에 섞이지 않게
warnings.simplefilter("ignore")
logging.disable(logging.CRITICAL)
sys.path.insert(0, os.environ.get("RISE_DSA") or "/opt/dsa")
from data_provider.base import DataFetcherManager

POOL = ThreadPoolExecutor(8)
OUT = os.dup(1)   # 진짜 출력은 맨 끝의 JSON 하나만: 자료 출처 라이브러리들이 찍는 진행 글은 오류 출력으로 돌림
os.dup2(2, 1)


def plain(x):
    if hasattr(x, "to_dict"):
        x = x.to_dict()
    elif hasattr(x, "__dict__") and not isinstance(x, dict):
        x = vars(x)
    return json.loads(json.dumps(x, default=str, ensure_ascii=False))


def one(m, code):
    out = {"code": code}
    try:
        df, src = m.get_daily_data(code, days=60)
        out |= {"source": src, "daily": plain(df.tail(30).to_dict("records"))}
    except Exception as e:
        out["daily_error"] = str(e)[:200]
    jobs = {"quote": POOL.submit(m.get_realtime_quote, code, log_final_failure=False),
            "fundamentals": POOL.submit(m.get_fundamental_context, code, budget_seconds=20)}
    for key, job in jobs.items():   # 한 가지가 느려도(일부 시장은 수십 쪽을 훑음) 30초까지만 기다림
        try:
            out[key] = plain(job.result(timeout=30))
        except Slow:
            out[key + "_error"] = "too slow, skipped"
        except Exception as e:
            out[key + "_error"] = str(e)[:200]
    return out


if __name__ == "__main__":
    codes = [c for a in sys.argv[1:] for c in a.split(",") if c]
    if not codes:
        sys.exit("usage: rise-stocks AAPL 005930")
    m = DataFetcherManager()
    os.write(OUT, (json.dumps([one(m, c) for c in codes], ensure_ascii=False) + "\n").encode())
    os._exit(0)   # 느려서 건너뛴 일이 뒤에서 계속 돌아도 기다리지 않고 끝냄
