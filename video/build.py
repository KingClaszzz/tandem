"""Builds the Tandem demo video.

  python video/build.py durations   # voice/<n>.mp3|wav -> scenes.json (each scene lasts as long as its narration)
  python video/build.py mux         # out/screen.webm + timeline.json + voice -> Tandem-demo.mp4

Between the two steps: cd web && node scripts/record-demo.mjs ../video/scenes.json ../video/out
"""
import json
import os
import re
import subprocess
import sys

import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
HERE = os.path.dirname(os.path.abspath(__file__))
IDS = re.findall(r"^## \d+ · (\w+)", open(os.path.join(HERE, "script.md"), encoding="utf-8").read(), re.M)
LEAD = 0.35
GAP = 0.5  # same as record-demo.mjs
FF_LEN = 3.0  # seconds between a scene starting on screen and its narration starting


def duration(path):
    err = subprocess.run([FF, "-i", path], capture_output=True, text=True).stderr
    h, m, s = re.search(r"Duration: (\d+):(\d+):([\d.]+)", err).groups()
    return int(h) * 3600 + int(m) * 60 + float(s)


def voice(n):
    for ext in ("wav", "m4a", "mp3"):
        p = os.path.join(HERE, "voice", f"{n}.{ext}")
        if os.path.exists(p):
            return p
    sys.exit(f"missing voice/{n}.wav")


def durations():
    scenes = [{"id": i, "duration": round(duration(voice(n + 1)) + LEAD, 2)} for n, i in enumerate(IDS)]
    json.dump(scenes, open(os.path.join(HERE, "scenes.json"), "w"), indent=1)
    print(scenes, "total", round(sum(s["duration"] for s in scenes), 1), "s of narration")


def mux():
    t = json.load(open(os.path.join(HERE, "out", "timeline.json")))
    want = {s["id"]: s["duration"] for s in json.load(open(os.path.join(HERE, "scenes.json")))}
    sc = t["scenes"]
    # Waiting on a chain that outlasts the narration is played fast-forward, squeezed into FF_LEN seconds.
    segs, starts, out_t = [], {}, 0.0
    for k, s in enumerate(sc):
        a, end = s["start"], sc[k + 1]["start"] if k + 1 < len(sc) else t["total"]
        starts[s["id"]] = out_t
        normal = want[s["id"]] + GAP
        if end - a - normal > FF_LEN + 1:
            segs += [(a, a + normal, 1.0), (a + normal, end, (end - a - normal) / FF_LEN)]
            out_t += normal + FF_LEN
        else:
            segs.append((a, end, 1.0))
            out_t += end - a
    vf = ";".join(f"[0:v]trim=start={a:.3f}:end={b:.3f},setpts=(PTS-STARTPTS)/{f:.4f}[v{i}]" for i, (a, b, f) in enumerate(segs))
    vf += ";" + "".join(f"[v{i}]" for i in range(len(segs))) + f"concat=n={len(segs)}:v=1:a=0,scale=1920:1080:flags=lanczos,fps=30,format=yuv420p[vout]"
    inputs, chains = ["-i", os.path.join(HERE, "out", "screen.webm")], []
    for n, i in enumerate(IDS):
        inputs += ["-i", voice(n + 1)]
        ms = int((starts[i] + LEAD) * 1000)
        chains.append(f"[{n + 1}:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay={ms}|{ms}[a{n}]")
    mix = "".join(f"[a{n}]" for n in range(len(IDS)))
    flt = vf + ";" + ";".join(chains) + f";{mix}amix=inputs={len(IDS)}:normalize=0,highpass=f=70,loudnorm=I=-16:TP=-1.5[aout]"
    out = os.path.join(HERE, "Tandem-demo.mp4")
    subprocess.run([FF, "-y", "-loglevel", "error", *inputs, "-filter_complex", flt, "-map", "[vout]", "-map", "[aout]",
                    "-t", f"{out_t:.2f}", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-c:a", "aac", "-b:a", "160k",
                    "-movflags", "+faststart", out], check=True)
    print("wrote", out, f"{duration(out):.1f}s", {k: round(v, 1) for k, v in starts.items()})


if __name__ == "__main__":
    {"durations": durations, "mux": mux}[sys.argv[1]]()
