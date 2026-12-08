"""Build Studio's local Earshot effects. Build-only dependencies: numpy, scipy.
Run with Python 3.10+; end users play the bundled WAVs and need no new models.
"""
import sys, pathlib, json, wave, os
import numpy as np
root = pathlib.Path(__file__).resolve().parent.parent
source = os.environ.get('EARSHOT_SOURCE')
if not source or not (pathlib.Path(source) / 'earshot/forge/bank.py').is_file():
    raise SystemExit('Set EARSHOT_SOURCE to an Earshot checkout at revision ' +
                     '4ac3d2ac2b151e1c23376f9ce7f3047a17050013. See THIRD_PARTY_NOTICES.txt.')
sys.path.insert(0, source)
from earshot.forge import bank
out = root / 'vendor/sounds'
out.mkdir(exist_ok=True)
manifest = {}
for name, sound in [('reveal', 'swish/soft'), ('focus', 'ui_pop/soft'), ('land', 'knock/wood')]:
    audio, meta = bank.render(sound, peak_db=-18, checks=True)
    if audio.ndim == 2:
        audio = audio.mean(axis=1)
    if not np.isfinite(audio).all() or not len(audio) or np.max(np.abs(audio)) >= 1:
        raise RuntimeError('Invalid sound from ' + sound)
    with wave.open(str(out / (name + '.wav')), 'wb') as f:
        f.setnchannels(1); f.setsampwidth(2); f.setframerate(48000)
        f.writeframes((audio * 32767).astype('<i2').tobytes())
    manifest[name] = {'soundId':sound, 'duration':len(audio)/48000,
                      'peakSeconds':meta.get('peak_s', 0), 'checks':meta['checks'], 'license':'MIT',
                      'source':'https://github.com/Leonxlnx/earshot',
                      'commit':'4ac3d2ac2b151e1c23376f9ce7f3047a17050013'}
(out / 'manifest.json').write_text(json.dumps(manifest, indent=2))
print('Built three local Earshot effects.')
