"""MuJoCo run recorder for RISE.

Records a simulation into a compact `*.sim.json` file that the Files panel
replays in 3D. Stdlib + numpy + mujoco only.

    import mujoco, rise_sim
    model = mujoco.MjModel.from_xml_string(xml)
    data = mujoco.MjData(model)
    rec = rise_sim.Recorder(model, fps=30)
    while data.time < 5:
        rec.series("height", data.qpos[2])   # optional, sampled with the next kept frame
        mujoco.mj_step(model, data)
        rec.add(data)                        # keeps a frame each 1/fps of sim time
    rec.save("/Users/.../RISE-sim/.../scene.sim.json")

CLI (passive run, no controller):
    python3 rise_sim.py model.xml [--seconds 5] [--fps 30] [--out DIR] [--video]
    python3 rise_sim.py --selftest
"""
import argparse
import json
import math
import os
import sys
import tempfile

import mujoco
import numpy as np

FORMAT = "rise-sim"
VERSION = 1
MAX_FRAMES = 6000          # 200 s at 30 fps
MAX_MESH_FACES = 200_000   # total faces over all meshes
MAX_BYTES = 25 * 1024 * 1024

TYPE_NAMES = {
    int(mujoco.mjtGeom.mjGEOM_PLANE): "plane",
    int(mujoco.mjtGeom.mjGEOM_SPHERE): "sphere",
    int(mujoco.mjtGeom.mjGEOM_CAPSULE): "capsule",
    int(mujoco.mjtGeom.mjGEOM_ELLIPSOID): "ellipsoid",
    int(mujoco.mjtGeom.mjGEOM_CYLINDER): "cylinder",
    int(mujoco.mjtGeom.mjGEOM_BOX): "box",
    int(mujoco.mjtGeom.mjGEOM_MESH): "mesh",
}
VISIBLE_GROUPS = (0, 1, 2)  # MuJoCo's default visualisation groups


def _name(model, objtype, idx):
    if idx < 0:
        return ""
    return mujoco.mj_id2name(model, objtype, idx) or ""


class Recorder:
    def __init__(self, model, fps=30):
        self.model = model
        self.fps = float(fps)
        self.dt = 1.0 / self.fps
        self._next = 0.0
        self._pending = {}
        self._series = {}
        self._t, self._pos, self._quat = [], [], []
        self._geoms = self._collect_geoms()
        self._ids = np.array([g["id"] for g in self._geoms], dtype=int)

    # ----- recording -------------------------------------------------------
    def series(self, name, value):
        """Set a named number for the next kept frame (last value before it wins)."""
        self._pending[str(name)] = float(value)

    def add(self, data):
        """Call after every mj_step. Returns True when a frame was kept."""
        t = float(data.time)
        if t + 1e-9 < self._next:
            return False
        while self._next <= t + 1e-9:
            self._next += self.dt
        if len(self._t) >= MAX_FRAMES:
            raise RuntimeError(f"rise_sim: more than {MAX_FRAMES} frames; use a lower --fps or fewer seconds")
        ids = self._ids
        self._t.append(t)
        self._pos.append(np.asarray(data.geom_xpos)[ids].reshape(-1).copy())
        mats = np.asarray(data.geom_xmat)[ids].reshape(-1, 9)
        quats = np.zeros((len(ids), 4))
        for k, m in enumerate(mats):
            mujoco.mju_mat2Quat(quats[k], m)
        self._quat.append(quats.reshape(-1))
        for name, value in self._pending.items():
            self._series.setdefault(name, []).append(value)
        for name in self._series:          # series not updated this frame repeat the last value
            if name not in self._pending:
                col = self._series[name]
                col.append(col[-1] if col else None)
        self._pending = {}
        return True

    # ----- output ----------------------------------------------------------
    def _collect_geoms(self):
        m = self.model
        out = []
        skipped = 0
        for i in range(m.ngeom):
            gtype = int(m.geom_type[i])
            if int(m.geom_group[i]) not in VISIBLE_GROUPS or float(m.geom_rgba[i][3]) <= 0:
                continue
            kind = TYPE_NAMES.get(gtype)
            if kind is None:
                skipped += 1
                continue
            matid = int(m.geom_matid[i])
            rgba = m.mat_rgba[matid] if matid >= 0 else m.geom_rgba[i]
            g = {
                "id": i,
                "name": _name(m, mujoco.mjtObj.mjOBJ_GEOM, i),
                "body": _name(m, mujoco.mjtObj.mjOBJ_BODY, int(m.geom_bodyid[i])),
                "type": kind,
                "size": [round(float(x), 6) for x in m.geom_size[i]],
                "rgba": [round(float(x), 4) for x in rgba],
                "group": int(m.geom_group[i]),
            }
            if kind == "mesh":
                mid = int(m.geom_dataid[i])
                v0, nv = int(m.mesh_vertadr[mid]), int(m.mesh_vertnum[mid])
                f0, nf = int(m.mesh_faceadr[mid]), int(m.mesh_facenum[mid])
                g["vertices"] = [round(float(x), 5) for x in m.mesh_vert[v0:v0 + nv].reshape(-1)]
                g["faces"] = [int(x) for x in m.mesh_face[f0:f0 + nf].reshape(-1)]
            out.append(g)
        self.skipped = skipped
        if sum(len(g.get("faces", [])) // 3 for g in out) > MAX_MESH_FACES:
            raise RuntimeError(f"rise_sim: meshes have more than {MAX_MESH_FACES} faces in total; simplify the meshes")
        return out

    def to_dict(self):
        m = self.model
        frames = len(self._t)
        series = {k: [None if v is None else round(v, 6) for v in col] for k, col in self._series.items()}
        return {
            "format": FORMAT,
            "version": VERSION,
            "up": "z",
            "fps": self.fps,
            "frames": frames,
            "duration": round(self._t[-1], 5) if frames else 0.0,
            "timestep": float(m.opt.timestep),
            "extent": round(float(m.stat.extent), 5),
            "center": [round(float(x), 5) for x in m.stat.center],
            "skipped_geoms": getattr(self, "skipped", 0),
            "geoms": self._geoms,
            "t": [round(t, 5) for t in self._t],
            "pos": [round(float(x), 5) for f in self._pos for x in f],
            "quat": [round(float(x), 5) for f in self._quat for x in f],
            "series": series,
        }

    def save(self, path):
        """Write the JSON file (path must end in .sim.json). Returns the path."""
        if not str(path).endswith(".sim.json"):
            raise ValueError("rise_sim: file name must end in .sim.json")
        if not self._t:
            raise RuntimeError("rise_sim: nothing recorded (call add() after mj_step)")
        text = json.dumps(self.to_dict(), separators=(",", ":"), allow_nan=False)
        if len(text) > MAX_BYTES:
            raise RuntimeError(
                f"rise_sim: file would be {len(text) / 1e6:.0f} MB (limit {MAX_BYTES // 1048576} MB); "
                "use a lower fps or fewer seconds")
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
        return path


def _mat_check():
    """Used by selftest: mju_mat2Quat must give a unit quaternion."""
    q = np.zeros(4)
    mujoco.mju_mat2Quat(q, np.eye(3).reshape(-1))
    assert np.allclose(q, [1, 0, 0, 0]), q


SELFTEST_XML = """
<mujoco model="selftest">
  <option timestep="0.002" gravity="0 0 -9.81"/>
  <asset>
    <mesh name="tet" vertex="0 0 0  0.1 0 0  0 0.1 0  0 0 0.1"/>
  </asset>
  <worldbody>
    <geom name="floor" type="plane" size="2 2 0.1" rgba="0.5 0.5 0.5 1"/>
    <body name="box" pos="0 0 0.5">
      <freejoint/>
      <geom name="box_g" type="box" size="0.05 0.05 0.05" rgba="1 0 0 1"/>
    </body>
    <body name="ball" pos="0.3 0 0.8">
      <freejoint/>
      <geom name="ball_g" type="sphere" size="0.04" rgba="0 1 0 1"/>
    </body>
    <body name="cap" pos="-0.3 0 0.8">
      <freejoint/>
      <geom name="cap_g" type="capsule" size="0.03 0.04" rgba="0 0 1 1"/>
    </body>
    <body name="tetb" pos="0 0.3 0.8">
      <freejoint/>
      <geom name="tet_g" type="mesh" mesh="tet" rgba="1 1 0 1"/>
    </body>
  </worldbody>
</mujoco>
"""


def selftest():
    _mat_check()
    model = mujoco.MjModel.from_xml_string(SELFTEST_XML)
    data = mujoco.MjData(model)
    rec = Recorder(model, fps=30)
    kept = 0
    for _ in range(int(1.0 / model.opt.timestep)):
        rec.series("height", data.qpos[2])
        mujoco.mj_step(model, data)
        kept += rec.add(data)
    assert 29 <= kept <= 31, kept
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "selftest.sim.json")
        rec.save(path)
        with open(path, encoding="utf-8") as fh:
            d = json.load(fh)
    assert d["format"] == FORMAT and d["version"] == VERSION
    assert d["frames"] == kept and len(d["t"]) == kept
    assert len(d["pos"]) == kept * len(d["geoms"]) * 3
    assert len(d["quat"]) == kept * len(d["geoms"]) * 4
    types = [g["type"] for g in d["geoms"]]
    assert types == ["plane", "box", "sphere", "capsule", "mesh"], types
    assert d["geoms"][-1]["faces"] and d["geoms"][-1]["vertices"]
    assert len(d["series"]["height"]) == kept
    assert d["series"]["height"][-1] < d["series"]["height"][0]  # the box fell
    print("rise_sim selftest ok:", kept, "frames,", len(d["geoms"]), "geoms")


def run_cli(argv=None):
    ap = argparse.ArgumentParser(description="Passive MuJoCo run -> scene.sim.json, result.csv, optional video.mp4")
    ap.add_argument("model", nargs="?", help="MJCF xml file")
    ap.add_argument("--seconds", type=float, default=5.0)
    ap.add_argument("--fps", type=float, default=30.0)
    ap.add_argument("--out", default=None, help="output directory (default: ./rise-sim-out)")
    ap.add_argument("--video", action="store_true", help="also render video.mp4")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args(argv)
    if a.selftest:
        return selftest()
    if not a.model:
        ap.error("model.xml is required")
    model = mujoco.MjModel.from_xml_path(a.model)
    data = mujoco.MjData(model)
    out = a.out or os.path.join(os.getcwd(), "rise-sim-out")
    os.makedirs(out, exist_ok=True)
    rec = Recorder(model, fps=a.fps)
    renderer = cam = None
    frames = []
    if a.video:
        renderer = mujoco.Renderer(model, 480, 640)
        cam = mujoco.MjvCamera()
        cam.lookat[:] = model.stat.center
        cam.distance = max(model.stat.extent * 3.0, 0.5)
        cam.azimuth, cam.elevation = 135, -20
    csv_path = os.path.join(out, "result.csv")
    steps = int(round(a.seconds / model.opt.timestep))
    with open(csv_path, "w", encoding="utf-8") as csv:
        csv.write("time," + ",".join(f"qpos{i}" for i in range(model.nq)) + "\n")
        for _ in range(steps):
            mujoco.mj_step(model, data)
            if rec.add(data):
                csv.write(f"{data.time:.5f}," + ",".join(f"{x:.6f}" for x in data.qpos) + "\n")
                if renderer is not None:
                    renderer.update_scene(data, camera=cam)
                    frames.append(renderer.render().copy())
    json_path = rec.save(os.path.join(out, "scene.sim.json"))
    print("wrote", json_path, f"({os.path.getsize(json_path) / 1024:.0f} KB, {len(rec._t)} frames)")
    print("wrote", csv_path)
    if renderer is not None:
        import imageio
        vpath = os.path.join(out, "video.mp4")
        imageio.mimwrite(vpath, frames, fps=a.fps, codec="libx264", macro_block_size=1)
        renderer.close()
        print("wrote", vpath)
    return 0


if __name__ == "__main__":
    sys.exit(run_cli())
