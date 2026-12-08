"""Render approved narration to a local WAV with the installed Kokoro model."""
import sys
from pathlib import Path

import soundfile
from kokoro_onnx import Kokoro

models, source, target = map(Path, sys.argv[1:4])
engine = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))
text = source.read_text(encoding="utf-8").strip()
samples, sample_rate = engine.create(text, voice="af_heart", speed=1.1, lang="en-us")
if len(samples) == 0:
    raise RuntimeError("Kokoro returned no narration")
soundfile.write(target, samples, sample_rate, subtype="PCM_16")
