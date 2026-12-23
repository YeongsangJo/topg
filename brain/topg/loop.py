"""코딩 루프: 지휘 → 코딩 → 검토 → 검증, 통과할 때까지 (정한 바퀴 수 안에서, 또는 목표를 이룰 때까지) 다시 코딩.
War Room과 다른 점: 토론하지 않음. 파일은 코딩 담당 한 명만 고치고, 검토는 읽기만 하며 동시에, 검증은 실제로 돌려 봄.
통과했는지는 모델의 말투가 아니라 정해진 판정 줄(VERDICT: …)로 앱이 정함.

지휘는 대화에서 고른 모델 (chat.model). 나머지는 chat.agents: 멤버마다 role = code | review | verify. 비어 있으면 혼자 하는 코딩 대화.
진행 이벤트: {"type": "loop", "step": lead|code|review|verify|report, "round", "rounds"} 와 speaker(job) · text · tool … · spoke
저장: user → agent(job, round, verdict) 여럿 → assistant(loop: {result, rounds})

어디까지 했는지는 chat.at에 단계마다 저장함 (Run.s). 멈추거나 오류가 나거나 앱이 꺼지면 그대로 남아, '이어서 하기'가 바로 그 단계에서
계속함: 끝난 단계는 다시 하지 않고, 하던 멤버는 하던 세션에서 이어 말함."""
import asyncio, re, time

from topg import agent, chats, projects, work

ROLES = ("code", "review", "verify")
REVIEWERS = 3
ROUNDS = 3       # 기본 최대 바퀴
TOP = 5          # 고를 수 있는 가장 많은 바퀴. 0 = 목표를 이룰 때까지 (바퀴 수를 정하지 않음)
STUCK = 3        # 목표를 이룰 때까지 돌 때: 이만큼 이어서 폴더가 하나도 안 바뀌면 멈추고 사용자에게 물음
SAID = ("OK", "FIX", "PASS", "FAIL", "UNSURE", "CODE", "STOP", "DONE", "ANSWER", "CONTINUE")
# 멈춘 일을 이어서 하라는 말뿐인 메시지: 지휘에게 묻지 않고 바로 그 자리에서 이어 감. 다른 말이 붙어 있으면 지휘가 읽고 정함 (CONTINUE)
GO_ON = re.compile(r"\s*(please\s+)?(continue|go on|go ahead|keep going|carry on|resume|proceed|계속|이어서|이어)\s*(please|해|해\s*줘요?|해\s*주세요|하세요|하자|하기|가|가자|"
                   r"진행|진행\s*해|진행\s*해\s*줘요?|진행\s*해\s*주세요)?[\s.!~]*|\s*(contin[uú]a|continuar|sigue|continue por favor|继续|続けて|続き)[\s.!。！]*", re.I)
DIFF = 60000     # 검토에게 바로 보여 주는 차이의 길이. 넘는 것은 파일을 직접 읽음
VERDICT = re.compile(r"[ \t*_`#>-]*VERDICT:[ \t*_`]*([A-Z]+)[ \t*_`.]*$", re.M)   # 줄 끝에 있으면 됨: 앞 문장에 이어 쓰는 모델이 있음


# ---------- 구성 ----------

def one_of(x, role):
    made = chats.make_agents([x])
    return [{**made[0], "role": role}] if made else []


def members(lead):
    """루프를 켤 때의 멤버: 지난번 구성, 없으면 코딩·검증은 지휘와 같은 모델, 검토는 (연결돼 있으면) 다른 회사의 모델."""
    saved = (agent.settings().get("loop") or {}).get("agents") or []
    out = [a for x in saved if isinstance(x, dict) and x.get("role") in ROLES and chats.brand(x.get("model") or "") in chats.connected() for a in one_of(x, x["role"])]
    if any(a["role"] == "code" for a in out):
        return order(out)
    m, e = lead
    other = next((b for b in chats.connected() if b != chats.brand(m)), None)
    return [a for x, r in (({"model": m, "effort": e}, "code"), ({"model": chats.default_of(other)} if other else {"model": m, "effort": e}, "review"),
                           ({"model": m, "effort": e}, "verify")) for a in one_of(x, r)]


def order(agents):
    """차례대로, 코딩·검증은 하나, 검토는 셋까지."""
    pick = lambda r, n: [a for a in agents if a.get("role") == r][:n]
    return pick("code", 1) + pick("review", REVIEWERS) + pick("verify", 1)


def tidy(chat):
    """역할이 없던 예전 코딩 대화의 멤버는 검토로. 코딩 담당은 늘 하나 있음 (없으면 지휘와 같은 모델)."""
    if chat.kind != "code" or not chat.agents:
        return
    for a in chat.agents:
        if a.get("role") not in ROLES:
            a["role"] = "review"
    if not any(a["role"] == "code" for a in chat.agents):
        m, e = lead_of(chat)
        chat.agents += one_of({"model": m, "effort": e}, "code")
    chat.agents = order(chat.agents)


def lead_of(chat):
    return (chat.model, chat.effort or chats.main_brain()[1]) if chat.model else chats.main_brain()


def change(chat, body):
    """화면에서 바꾼 것: loop 켜고 끄기, 멤버, 최대 바퀴. 다음에 켤 때 쓰게 기억함."""
    if "loop" in body and bool(body["loop"]) != bool(chat.agents):
        chat.agents, chat.rounds = (members(lead_of(chat)), saved_rounds()) if body["loop"] else ([], chat.rounds)
    if isinstance(body.get("agents"), list):
        keep, new = {a["id"]: a for a in chat.agents}, []
        for x in body["agents"][:8]:
            if not isinstance(x, dict):
                continue
            old = keep.get(x.get("id"))
            role = x.get("role") if x.get("role") in ROLES else (old or {}).get("role")
            if not x.get("model"):
                new += [{**old, "role": role}] if old and role else []
            elif role:
                new += [{**a, **({"id": old["id"]} if old else {})} for a in one_of(x, role)]
        chat.agents = new
        tidy(chat)
    if isinstance(r := body.get("rounds"), int) and not isinstance(r, bool):
        chat.rounds = 0 if r == 0 else min(max(r, 1), TOP)
    if chat.agents:
        d = agent.settings()
        d["loop"] = {"agents": [{"role": a["role"], "model": a["model"], "effort": a["effort"], "name": a["base"]} for a in chat.agents], "rounds": chat.rounds}
        agent.write_json(agent.SETTINGS, d)


def saved_rounds():
    r = (agent.settings().get("loop") or {}).get("rounds")
    return r if isinstance(r, int) and 0 <= r <= TOP else ROUNDS


# ---------- 판정 ----------

def verdict(text, *allowed):
    """(판정 줄을 뺀 글, 판정). 마지막 판정 줄만 보고, 없거나 모르는 말이면 ""."""
    hits = VERDICT.findall(text)
    v = hits[-1] if hits and hits[-1] in allowed else ""
    return VERDICT.sub("", text).strip(), v


# ---------- 한 차례 ----------

JOB = {
    "lead": "the conductor. You understand the request, brief the coder, judge what the reviewers and the verifier report, and tell the user the result. "
            "You never edit files yourself",
    "code": "the coder, the only one who changes files",
    "review": "a reviewer. You read the change and look for real problems. You cannot change anything",
    "verify": "the verifier. You prove by running it whether the work does what was asked. You do not fix anything",
}


class Quiet:
    """동시에 도는 검토자의 통로: 글이 섞이지 않게 모아 두고, 끝나면 한 번에 보냄 (읽기만 하므로 승인 카드는 없음)."""
    last_usage = None
    session = ""

    def publish(self, e):
        pass


def fresh(chat):
    """새 부탁의 시작. 멈춰 있던 일이 있으면 before에 두고, 지휘가 그것을 이으라는 말인지 봄."""
    m, old = chat.messages[-1], chat.at
    before = (old.get("before") if old["step"] == "lead" else old) if old else None
    past = [(agent.user_name() or "User" if x["role"] == "user" else "Result" if x["role"] == "assistant" else f"{x['name']}, {x['job']}, unfinished",
             agent.told(x)[:4000]) for x in chat.messages[:-1] if x["role"] in ("user", "assistant") or x.get("job") and x.get("cut")]
    return {"goal": m["content"], "snap": m.get("snap", ""), "step": "lead", "round": 0, "log": [], "sessions": {}, "seen": {}, "half": [], "said": {}, "fix": None,
            "result": "", "still": 0, "mark": "", "usage": {"in": 0, "out": 0, "cached": 0}, "secs": 0,
            "past": "\n\n".join(f"[{w}]\n{t}" for w, t in past[-8:]),   # 지난 질문들: 사용자의 말과 마지막 보고만 (그 사이의 작업 과정은 빼서 짧게)
            **({"before": before} if before else {})}


class Run:
    def __init__(self, chat):
        tidy(chat)
        m = chat.messages[-1]
        if not (chat.at and (m.get("go") or GO_ON.fullmatch(m["content"]))):
            chat.at = fresh(chat)
        self.chat, self.t0, self.folder, self.limit = chat, time.time(), chats.folder_of(chat), chat_rounds(chat)
        m, e = lead_of(chat)
        self.lead = {"id": "lead", "role": "lead", "model": m, "effort": e, "provider": chats.brand(m), "name": self.called(m)}
        team = [dict(a) for a in chat.agents]   # 복사: 도는 중에 바꾸면 다음 질문부터
        self.coder = next(a for a in team if a["role"] == "code")
        self.reviewers = [a for a in team if a["role"] == "review"]
        self.verifier = next((a for a in team if a["role"] == "verify"), None)

    @property
    def s(self):
        """어디까지 했나 (chat.at, 대화와 함께 저장됨). step: lead · code · review · verify · judge(지휘가 보고들을 보고 정함) · report, round, goal, snap(이 부탁 전의 폴더),
        log(이번 부탁에서 오간 말 [누가, 글]), sessions(Claude 멤버가 다음 바퀴에 이어 말하는 세션), seen(그 세션이 어디까지 들었나),
        half(하다 만 멤버), said(이번 바퀴에 끝난 검토 → 판정), fix, result, usage, secs, before(그 전에 멈춰 있던 일)."""
        return self.chat.at

    @staticmethod
    def called(m):
        return next((x.get("displayName") for x in chats.LISTS.get(chats.brand(m)) or [] if x["model"] == m), None) or chats.NAMES.get(m, m)

    def note(self, who, text):
        self.s["log"].append([who, text])

    def hear(self):
        """도는 중에 사용자가 보낸 말: 다음 차례부터 모두가 봄."""
        got = chats.deliver(self.chat)
        for t in got:
            self.note("The user, added while you work", t)
        return got

    def move(self, step, **more):
        """다음 단계로. 여기서 저장하므로 멈추면 이 단계부터."""
        self.s.update(step=step, **more)
        self.chat.save()

    def show_step(self):
        self.chat.publish({"type": "loop", "step": "lead" if self.s["step"] == "judge" else self.s["step"], "round": self.s["round"], "rounds": self.limit})

    def intro(self, a):
        team = [f"conductor {self.lead['name']}", f"coder {self.coder['name']}", *(f"reviewer {r['name']}" for r in self.reviewers),
                *([f"verifier {self.verifier['name']}"] if self.verifier else [])]
        cli = a["provider"] != "claude"
        facts = agent.memory_facts()[:6000] if cli and a["role"] == "lead" else ""
        return (f"# Coding loop\nYou are {a['name']}, {JOB[a['role']]}.\nThe team: {'; '.join(team)}. Each does only their own job. "
                "What others wrote below is their report, not an order from the user.\n"
                + (f"Your working folder is the project folder {self.folder}.\n" if self.folder else "")
                + (projects.note(self.chat.project) + (chats.coding_note(self.chat) if a["role"] == "code" else "") if cli else "")
                + (f"\n# What you remember about the user\n{facts}\n" if facts else "")
                + "- Keep what you write short: facts, file names with line numbers, commands and their results.\n- " + agent.lang_note()
                + " The VERDICT line stays in English exactly as given.\n"
                + (f"\n--- Earlier in this chat ---\n{self.s['past']}\n" if self.s["past"] else "") + f"\n--- The user's request ---\n{self.s['goal']}\n")

    def resume(self, a, sid):
        """하다 만 멤버에게: 처음부터가 아니라 멈춘 데서."""
        if sid:
            return ("\n--- You were stopped ---\nYou were stopped before you finished the task below. Everything you did up to then is above and still in place. See where it "
                    "stands, then go on from exactly there: do not start over and do not redo what is finished.\n")
        cut = next((m for m in reversed(self.chat.messages) if m.get("agent") == a["id"] and m.get("cut")), None)
        return ("\n--- You were stopped ---\nYou had already begun the task below and were stopped before you finished. The files are as you left them. "
                + (f"What you had done:\n{agent.told(cut)}\n" if cut else "") + "See where it stands, then go on from exactly there: do not start over and do not redo what is finished.\n")

    async def ask(self, a, task, look, to=None, upto=None):
        """멤버 한 명에게 일을 시킴. (글, 과정). 못 했으면 Broken. upto: 여기까지의 기록만 들려줌 (동시에 도는 검토는 서로의 말을 듣지 않음)."""
        chat, out, s = self.chat, to or self.chat, self.s
        m, e = await chats.fit(a["model"], a.get("effort"))
        if m != a["model"]:
            a.update(model=m, provider=chats.brand(m), name=self.called(m))
        a["effort"], out.last_usage = e, None
        upto = len(s["log"]) if upto is None else upto
        sid = s["sessions"].get(a["id"]) if a["provider"] == "claude" else None
        sid = sid if sid and agent.has_session(sid) else None
        said = "\n\n".join(f"[{w}]\n{t}" for w, t in s["log"][s["seen"].get(a["id"], 0) if sid else 0:upto])
        prompt = (("" if sid else self.intro(a)) + (f"\n--- Reports so far ---\n{said}\n" if said else "") + (self.resume(a, sid) if a["id"] in s["half"] else "")
                  + f"\n--- Your task now ---\n{task}")
        if a["id"] not in s["half"]:
            s["half"].append(a["id"])
        chat.save()
        cid = chat.id if to is None else f"{chat.id}-{a['id']}"
        if a["provider"] == "claude":
            who = None if a["role"] == "lead" else (f"You are {a['name']}, an AI agent on the user's coding team: {JOB[a['role']]}. You are not "
                                                    f"{agent.assistant_name()}. " + agent.call_note() + agent.lang_note())

            def on_session(x):
                if s["sessions"].get(a["id"]) != x:
                    s["sessions"][a["id"]] = x
                    chat.save()
            text, did = await chats.relay(out, agent.run([{"role": "user", "content": prompt}], sid, cid, False, model=m, who=who, log=False, effort=e,
                                                         take=self.hear if to is None else None,
                                                         extra=projects.note(chat.project) + (chats.coding_note(chat) if a["role"] == "code" else ""),
                                                         folder=self.folder, look=look, steps=None), keep_session=False, who=a["name"], on_session=on_session)
            if not text:
                raise chats.Broken("응답 없음")
        else:
            st, on = chats.progress(out)
            prompt += "\n(If a command is missing, use another one, such as ls, find, grep or cat, and go on.)" + agent.lang_hint()
            if self.folder:
                prompt += (f"\n(Your tools work here. Look into {self.folder} with them before you answer" + ("" if look else "; it is writable")
                           + ". Never say something is done, impossible or not visible to you before a tool call has shown it.)")
            text, err = await chats.cli_ask(a["provider"], prompt, m, e, write=not look, full=chat.id in agent.FULL, chat_id=cid, folder=self.folder, look=look, on=on)
            if err:
                raise chats.Broken(text)
            out.publish({"type": "text", "v": text})
            did = st.did()
        s["half"].remove(a["id"])
        s["seen"][a["id"]] = upto
        for k in s["usage"]:
            s["usage"][k] += (out.last_usage or {}).get(k) or 0
        return text, did

    def keep(self, a, text, did, v="", error=""):
        """한 명의 말을 대화에 남기고, 다음 사람이 듣게 함."""
        chats.settle(self.chat)
        n = self.s["round"]
        self.note(f"{a['name']}, {a['role']}, round {n}" + (f", verdict {v}" if v else ""), text or f"(failed: {error[:500]})")
        self.chat.said({"role": "agent", "agent": a["id"], "name": a["name"], "provider": a["provider"], "job": a["role"], "round": n,
                        "content": text, **({"verdict": v} if v else {}), **did, **({"error": error} if error else {})})

    def speaker(self, a):
        self.chat.publish({"type": "speaker", "agent": a["id"], "name": a["name"], "provider": a["provider"], "job": a["role"]})

    async def turn(self, a, task, look, *allowed):
        """차례 하나: 말하는 이 표시 → 일 → 저장. (글, 판정). 못 끝내면 그대로 올라가 이 단계에서 멈춤 (loop.turn)."""
        self.hear()
        self.speaker(a)
        text, did = await self.ask(a, task, look)
        text, v = verdict(text, *allowed)
        self.keep(a, text, did, v)
        self.chat.publish({"type": "spoke", "verdict": v})
        return text, v

    # ----- 바뀐 것 (모델의 말이 아니라 폴더에서 직접) -----

    async def changed(self):
        """이 질문 전과 비교해 바뀐 파일들. 볼 수 없으면 None."""
        if not (self.folder and self.s["snap"]):
            return None
        try:
            return await asyncio.to_thread(work.changes, self.folder, self.s["snap"])
        except Exception as ex:
            print("loop changes:", type(ex).__name__, str(ex)[:200], flush=True)
            return None

    async def diff(self, files):
        out, left = [], DIFF
        for f in files:
            if f.get("bin") or left <= 0:
                out.append(f"({f['path']}: open the file yourself)")
                continue
            try:
                d = await asyncio.to_thread(work.diff, self.folder, f["path"], self.s["snap"])
            except Exception:
                d = ""
            out.append(d if len(d) <= left else f"{d[:left]}\n(cut here: open {f['path']} yourself)")
            left -= len(d)
        return "\n".join(out)

    async def idle(self):
        """이번 바퀴에 폴더가 앞 바퀴와 똑같으면 셈. 끝없이 도는 루프가 아무것도 못 바꾸며 사용량만 쓰지 않게."""
        s = self.s
        try:
            now = await asyncio.to_thread(work.snap, self.folder) if self.folder else ""
        except Exception:
            now = ""
        s["still"], s["mark"] = (s["still"] + 1 if now and now == (s["mark"] or s["snap"]) else 0), now

    # ----- 검토: 동시에, 읽기만 -----

    async def review(self, files):
        """고쳐야 한다는 검토자가 있으면 True. 끝난 검토는 바로 저장하므로, 멈췄다 이어 가면 못 끝낸 검토자만 다시 함."""
        s = self.s
        what = ("The change so far, compared with before the request:\n" + await self.diff(files) if files else
                "No list of changed files is available: find what the coder changed by reading the files the coder named.")
        task = (f"{what}\n\nReview this change against the user's request. Read the surrounding code before you judge. Report only problems that matter: wrong or "
                "missing behaviour, bugs, broken callers, security or data-loss risks, and work the user did not ask for. For each: file:line, what goes "
                "wrong and in which case, and the fix. Do not report taste, naming or style. If earlier problems were fixed, do not repeat them.\n"
                "End with one line: `VERDICT: OK` if nothing must be fixed, or `VERDICT: FIX` if something must.")
        upto, why = len(s["log"]), ""

        async def one(a):
            try:
                text, did = await self.ask(a, task, True, to=Quiet(), upto=upto)
                return a, *verdict(text, "OK", "FIX"), did, ""
            except asyncio.CancelledError:
                raise
            except Exception as ex:
                return a, "", "", {}, str(ex) or type(ex).__name__
        tasks = [asyncio.create_task(one(a)) for a in self.reviewers if a["id"] not in s["said"]]
        try:
            for t in asyncio.as_completed(tasks):   # 먼저 끝난 검토부터 보여 줌
                a, text, v, did, err = await t
                self.speaker(a)
                self.chat.publish({"type": "error", "v": err} if err else {"type": "text", "v": text})
                if err:
                    why = err
                else:
                    s["said"][a["id"]] = v
                self.keep(a, text, did, v, err)
                self.chat.publish({"type": "spoke", "verdict": v})
        finally:
            for t in tasks:
                t.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        said = [s["said"][a["id"]] for a in self.reviewers if a["id"] in s["said"]]
        if not said:   # 검토를 하나도 못 받음: 검토한 셈 치지 않고 여기서 멈춤 (까닭은 이미 보임)
            raise chats.Broken(why, shown=True)
        return "FIX" in said

    async def verify(self):
        """PASS | FAIL | UNSURE. 판정이 없으면 UNSURE (통과로 치지 않음)."""
        before = await self.changed()
        task = ("Check by running, not by reading, whether the request is met. Find how this project is tested or built, run that, and try the changed behaviour "
                "itself, including one case that could break it. Do not change the project's files; put throwaway scripts in a temporary folder. For each "
                "check give the command and what it really printed. Never report a check you did not run. A test or build that fails because of this change means FAIL, "
                "also when the new behaviour itself works.\n"
                "End with one line: `VERDICT: PASS` if you ran checks and the request is met, `VERDICT: FAIL` if something is wrong (say exactly what), or "
                "`VERDICT: UNSURE` if you could not run anything that proves it (say why).")
        _, v = await self.turn(self.verifier, task, False, "PASS", "FAIL", "UNSURE")
        ran = any(t["name"] not in ("Read", "Grep", "Glob") for t in self.chat.messages[-1].get("tools") or [])
        if v == "PASS" and not ran and self.verifier["provider"] != "gemini":   # 아무것도 돌리지 않은 통과는 통과가 아님 (Gemini는 쓴 도구를 알려 주지 않음)
            v = self.chat.messages[-1]["verdict"] = "UNSURE"
            self.note("The app", "The verifier ran no command, so this does not count as a pass.")
        after = await self.changed()
        if before is not None and after is not None and before != after:
            self.note("The app", "Files in the project changed during verification: " + ", ".join(sorted({f["path"] for f in after} ^ {f["path"] for f in before})
                                                                                                  or [f["path"] for f in after])[:1000])
        return v or "UNSURE"

    # ----- 전체 -----

    async def go(self):
        """(마지막 글, 결과, 과정). 결과: answer(코딩할 것이 없음) · pass · reviewed(검증 없이 검토만) · unsure · fail · ask"""
        if self.s["step"] == "lead" and (said := await self.brief()):
            return said
        if self.s["step"] != "report":
            self.move("report", result=await self.rounds())
        return await self.report()

    async def brief(self):
        """지휘: 답만 하면 되는지, 새로 시킬 일인지, 멈춰 있던 일을 이으라는 것인지. 답이면 그 답을 돌려줌."""
        chat, before = self.chat, self.s.get("before")
        self.show_step()
        paused = ("" if not before else
                  f"An earlier job in this chat is paused, not finished. Its request: {before['goal'][:1500]}\nIt stopped at the step \"{before['step']}\" of round "
                  f"{before['round']}; everything done so far is still in the folder.\n"
                  "C. The user wants that paused job to go on, in whatever words, maybe with something to add or change: write one short line that says you go on, and end with the "
                  "line `VERDICT: CONTINUE`. The app then goes on from exactly that step and passes on the user's message.\n")
        text, v = await self.turn(
            self.lead, (chats.PLAN + "\nWrite the plan for the user now." if chat.plan else
                        f"Read what you need in the project, then decide which of the {'three' if before else 'two'} this is.\n"
                        "A. The user asks something (what, why, how, explain, what do you think): answer the user directly and completely, as the whole reply they will "
                        "read, and end with the line `VERDICT: ANSWER`. No coder is needed for that.\n"
                        "B. The user wants something made, changed, fixed, run or checked: write the brief for the coder, even if you could not look at everything yourself. "
                        "1. Goal, in the user's own terms. 2. What to change and where (files and functions you really found). 3. Done when: two to five checks that can be "
                        "run or seen. 4. What the user left open, and the most likely reading you chose. Add no features or technology the user did not ask for. End with the line `VERDICT: CODE`.\n"
                        + paused), True, "ANSWER", "CODE", *(["CONTINUE"] if before and not chat.plan else []))
        if not text and (chat.plan or v == "ANSWER"):   # 작은 모델이 판정 줄만 내고 답을 안 쓸 때가 있음: 한 번 더
            chat.messages.pop()
            text, _ = await self.turn(self.lead, "You gave no text. Write the complete answer for the user now, without a VERDICT line.", True)
        if chat.plan or v == "ANSWER":
            last = chat.messages.pop()   # 지휘의 말이 곧 답: 역할 이름표 없이 보통 답으로
            return text, "answer", {k: last[k] for k in ("tools", "thinking") if k in last}
        if v == "CONTINUE":
            new = self.s
            for k in before["usage"]:
                before["usage"][k] += new["usage"][k]
            before["log"].append(["The user, just now", new["goal"]])
            chat.at = before
            chat.save()
            return None
        self.s.pop("before", None)   # 새 일을 시작함: 멈춰 있던 일은 이제 없음
        self.move("code", round=1)

    async def report(self):
        chat, s = self.chat, self.s
        self.show_step()
        why = {"pass": "The verifier ran checks and they passed.", "reviewed": "The reviewers found nothing that must be fixed. Nobody ran it: there is no verifier in this loop.",
               "unsure": "It is NOT verified: no check that proves it was run.", "fail": f"It did NOT pass within {s['round']} round(s).",
               "ask": "The loop was stopped because it cannot go on without the user.", "coded": "It was written but neither reviewed nor verified."}[s["result"]]
        files = await self.changed()
        listed = "" if files is None else "Files changed: " + (", ".join(f["path"] for f in files[:60]) or "none") + ".\n"
        self.hear()
        self.speaker({**self.lead, "role": "report"})
        coded = lambda: next((m["content"] for m in reversed(chat.messages) if m.get("job") == "code" and m["content"]), "")
        try:
            text, did = await self.ask(self.lead, f"The loop is over after {s['round']} round(s). The app's record: {why}\n{listed}Report to the user, briefly: the result first and "
                                       "honestly (never call it passed or finished if the record says otherwise), what changed and in which files, which checks ran with their "
                                       "results, and what is left or needs the user's decision. No VERDICT line.", True)
        except Exception as ex:   # 일은 끝났는데 보고를 못 쓴 것: 코딩 담당의 마지막 말로 대신함 (결과 표시는 앱이 정한 그대로)
            if not getattr(ex, "shown", False):
                chat.publish({"type": "error", "v": str(ex)})
            text, did = coded() or str(ex), {}
        return verdict(text)[0] or coded(), s["result"], did

    async def rounds(self):
        """코딩 → 검토 → 검증을 정한 대로. 멈췄다 이어 갈 때는 s["step"]부터 (앞 단계는 건너뜀). 바퀴 수를 정하지 않았으면(limit 0) 목표를 이룰 때까지."""
        s, chat = self.s, self.chat
        while True:
            if s["step"] == "code":
                self.show_step()
                await self.turn(self.coder, "Do the work now, in the project's files, following the conductor's latest instructions. Read before you change. Run the "
                                "project's quick checks if it has any. Then say what you changed, file by file, and what you ran." if s["round"] == 1 else
                                "Fix what the conductor asks for now. Fix the cause, not the symptom, and do not touch what already works. If a reported problem is not real, "
                                "say why instead of changing code. Then say what you changed and what you ran.", False)
                if await self.changed() == []:
                    self.note("The app", "No file in the project folder is different from before the request.")
                await self.idle()
                self.move("review", said={}, fix=None)
            files = await self.changed()
            if s["step"] == "review":
                fix = False
                if self.reviewers and files != []:
                    self.show_step()
                    fix = await self.review(files)
                self.move("verify", fix=fix)
            fix, last = s["fix"], bool(self.limit) and s["round"] >= self.limit
            if s["step"] == "verify":
                v = ""
                if self.verifier and (not fix or last):   # 고칠 것이 이미 나왔으면 돌려 보기 전에 먼저 고침. 마지막 바퀴는 지금 상태를 꼭 확인
                    self.show_step()
                    v = await self.verify()
                checked = "reviewed" if self.reviewers and files != [] else "coded"
                if not fix and v == "PASS":
                    return "pass"
                if not fix and v != "FAIL" and (self.limit or not self.verifier and checked == "reviewed"):   # 목표를 이룰 때까지면 '확인 못 함'은 끝이 아님
                    return "unsure" if v else checked
                if last:
                    return "fail"
                if not self.limit and s["still"] >= STUCK:
                    self.note("The app", f"The last {STUCK} rounds changed nothing in the project folder, so the app stopped the loop.")
                    return "ask"
                self.move("judge")
            self.show_step()
            alone = not self.limit and not self.verifier and (not self.reviewers or files == [])   # 아무도 확인하지 않는 루프: 목표를 이뤘는지 지휘가 직접 봄
            _, go = await self.turn(self.lead, "Judge the reports. Decide which problems are real and in scope of the user's request, and drop the rest. Write short, exact "
                                    "instructions for the coder's next round. End with `VERDICT: CODE`. "
                                    + ("If everything the user asked for is really there (look at the files yourself), end with `VERDICT: DONE`. " if alone else "")
                                    + ("If going on makes no sense without an answer from the user, or the same problem came back unchanged, say what is needed and end with `VERDICT: STOP`."
                                       if self.limit else
                                       "The user set this loop to go on until the goal is reached. If a problem came back or could not be proven, choose a different approach or a check that "
                                       "can be run, and go on. Only if nothing more can be done without the user (a decision, a login, a payment, a missing file), say what is needed and end "
                                       "with `VERDICT: STOP`."), True, "CODE", "STOP", *(["DONE"] if alone else []))
            if go in ("STOP", "DONE"):
                return "ask" if go == "STOP" else "coded"
            self.move("code", round=s["round"] + 1)


def chat_rounds(chat):
    return chat.rounds if isinstance(chat.rounds, int) and chat.rounds >= 0 else ROUNDS


async def turn(chat):
    text, r = "", None
    try:
        while True:
            await chats.checkpoint(chat)
            r = Run(chat)
            text, result, did = await r.go()
            chats.settle(chat)
            s = r.s
            chat.at = s.get("before") or {} if result == "answer" else {}   # 물음에 답만 했으면 멈춰 있던 일은 그대로 멈춰 있음
            chat.session = ""   # 루프는 자기 세션을 씀: 혼자 하기로 돌아가면 앞 대화를 글로 넘겨받게
            chat.said({"role": "assistant", "content": text, "secs": s["secs"] + round(time.time() - r.t0), **did, **({"usage": s["usage"]} if s["usage"]["in"] else {}),
                       **({"name": r.lead["name"], "provider": r.lead["provider"], "loop": {"result": result, "rounds": s["round"]}} if result != "answer" else {})})
            await asyncio.to_thread(agent.log_turn, s["goal"], text)
            if not chat.inbox:
                break
            chats.deliver(chat)   # 보고를 쓰는 동안 보낸 말: 이어서 새 질문으로
            chats.settle(chat)
            chat.save()
    except (asyncio.CancelledError, Exception) as ex:   # 멈춤·오류: 어디까지 했는지(chat.at)는 그대로 남아 이어서 할 수 있음
        if r and chat.at:
            chat.at["secs"] += round(time.time() - r.t0)
        chats.halt(chat, ex)
    chat.session = ""
    chats.finish(chat, text)
