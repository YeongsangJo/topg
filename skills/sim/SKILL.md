---
name: sim
label: 물리 실험
description: Run a MuJoCo physics experiment and show it as a 3D replay in the Files panel. Use for 시뮬레이션, 물리 실험, 떨어지면, 무너질까, 충돌, 진자, 로봇, pendulum, collision, robot.
---

# 물리 실험

1. Turn the question into a small MuJoCo model: `model.xml` (MJCF). Keep it self-contained: inline meshes only, no `file=` or `<include>`, so the Files panel can run it live.
2. Write `run.py` with the recorder: `import mujoco; from topg import topg_sim`; `model = mujoco.MjModel.from_xml_path(...)`; `data = mujoco.MjData(model)`; `rec = topg_sim.Recorder(model, fps=30)`. Loop: optional `rec.series("height", data.qpos[2])`, then `mujoco.mj_step(model, data)`, then `rec.add(data)`. Write `result.csv` (time + the numbers that answer the question) and `rec.save("scene.sim.json")`.
3. For a plain passive run with no controller, skip `run.py` and use `rise-sim model.xml --seconds 5 --fps 30 --out <dir> --video`. It writes `scene.sim.json`, `result.csv` and `video.mp4`.
4. Save everything in `<Desktop>/RISE-sim/<date>-<short-name>/`: `model.xml`, `run.py`, `result.csv`, `scene.sim.json`, and `video.mp4` when it helps.
5. Answer first in plain words with the key numbers from `result.csv`, then name the files. State the assumptions (masses, friction, time step) in one line, and say what this simple model cannot show.
6. Tell the user: open the Files panel and click `scene.sim.json` for the 3D replay (play, scrub, speed, plot of the named series). Click `model.xml` to run it live.
