"""Offline FR3 kinematics. No site rig, camera, SDK or robot connection."""
import argparse
import json
import sys
from pathlib import Path

# Two layouts, three synthetic bottle centres each. Units in mm.
SLOTS = [(340, 245), (575, 20), (430, -250), (405, 220), (590, -25), (355, -210)]
HEIGHT = 275
DATA = Path(__file__).parent / "demo" / "paths.js"


def plan(slot, root):
    """Compute a path from READY to a hover pose using an adjacent offline checkout."""
    for folder in (root, root / "vendor" / "HexaShell"):
        if str(folder) not in sys.path:
            sys.path.insert(0, str(folder))
    import numpy as np
    from hexashell.real.franka.arm import Fr3, READY_Q
    from hexashell.real.franka.planner import plan_line
    from wuji_rig import make_arm, path_table_clearance

    # Illustrative tool, not a measured Wuji profile.
    tool = Fr3(tool_length_m=0.17).t_flange_tcp
    envelope = np.array([
        [0, 0, -.15, 0, 0, -.07, .045],
        [-.05, 0, -.06, .05, 0, -.06, .035],
        [0, 0, -.04, 0, 0, .025, .05],
    ])
    arm = make_arm(0, tool, envelope)
    xyz = [*SLOTS[slot], HEIGHT]
    target = arm.tcp(READY_Q)
    target[:3, 3] = np.array(xyz) / 1000
    path = plan_line(arm, READY_Q, target, 0.12)
    clearance = path_table_clearance(arm, path.q)["clearance_m"]
    frames = []
    for t, q in zip(path.t, path.q):
        links = arm.frames(q)
        points = [links[i] for i in (0, 2, 3, 4, 6, 7)] + [arm.tcp(q)]
        frames.append(dict(ms=round(t * 1000), deg=np.degrees(q).round(2).tolist(),
                           points=[(p[:3, 3] * 1000).round(1).tolist() for p in points]))
    return dict(slot=slot, xyz=xyz, clearance=round(1000 * clearance, 1), frames=frames)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkout", type=Path, help="local wuji-bottle-agent directory")
    args = parser.parse_args()
    paths = [plan(slot, args.checkout.resolve()) for slot in range(len(SLOTS))]
    DATA.write_text("const paths = " + json.dumps(paths, separators=(",", ":")) + ";\n")
