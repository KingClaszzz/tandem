"""Narration with a stock neural voice: script.md -> voice/1.mp3 .. 8.mp3.

  python video/tts.py [voice] [rate]      # defaults: en-US-AndrewNeural, -4%
"""
import asyncio
import os
import re
import sys

import edge_tts

HERE = os.path.dirname(os.path.abspath(__file__))
VOICE = sys.argv[1] if len(sys.argv) > 1 else "en-US-AndrewNeural"
RATE = sys.argv[2] if len(sys.argv) > 2 else "-4%"


async def main():
    text = open(os.path.join(HERE, "script.md"), encoding="utf-8").read()
    os.makedirs(os.path.join(HERE, "voice"), exist_ok=True)
    for n, body in re.findall(r"^## (\d+) · \w+\n(.+?)(?=\n## |\Z)", text, re.S | re.M):
        out = os.path.join(HERE, "voice", f"{n}.mp3")
        await edge_tts.Communicate(" ".join(body.split()), VOICE, rate=RATE).save(out)
        print("wrote", out)


asyncio.run(main())
