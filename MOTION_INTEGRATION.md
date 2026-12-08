# Local motion rendering

## Shot and narration update

New videos default to Mac Samantha narration at 175 words per minute. Create
also offers Daniel and Karen, with Kokoro available as an explicit alternative.
The preference migration switches older implicit Kokoro defaults to Mac once;
later explicit choices are retained. Each timeline records the actual voice.

Models choose bounded text, composition, effect, camera and transition presets
from lib/motion-catalog.mjs. Full-bleed, hold and cut remain quiet defaults.
Still-photo camera moves ease to a stop. Photo cards animate above blurred source
backgrounds while retaining the original photo's aspect ratio. These are layered
compositions, not AI-generated depth maps or fabricated scenery. Existing footage
retains its own recorded camera motion.

Transitions composite a short outgoing tail over the incoming opening without
shortening or crossfading narration. Sound accents follow the transition and
headline cues. Classic mode keeps hard cuts. Editable exports preserve shot
choices and allow overrides in plan.json.

Create uses Enhanced motion graphics by default. It can be disabled in Create's
options. Existing completed videos are unchanged; create a new batch to use the
new renderer. Claude and the local writer receive the same bounded style guide.

The model returns scene data: narration, headline, media ID, crop, motion style,
labels and a spoken cue word. Studio never executes model-written JavaScript.
Huashu's pinned MIT timing and typography modules draw fixed scene templates.
Three.js renders the optional structural illustration. Chrome runs headless in a
temporary profile; page network requests and service workers are blocked. This
is separate from the user's browser and the web research permission.

The current vocabulary is editorial media, evidence frame, kinetic typography,
three-node diagram and illustrated 3D layers. These are reusable primitives, not
arbitrary photorealistic video generation. Models should select real media for
real-world subjects. The 3D illustration is labelled and does not simulate physics.

Frames are sampled at 30 fps and encoded in the existing 60 fps output pipeline.
Narration, captions and sound accents use the same local timeline. Earshot's
procedural swish, pop and knock are bundled as WAVs. Users need no new audio model
or paid service. Regeneration is optional via scripts/build-motion-sounds.py with
numpy and scipy installed in a build environment and EARSHOT_SOURCE pointing to
the pinned upstream checkout (see THIRD_PARTY_NOTICES.txt). No Earshot cloud or LLM service
is called. Full semantic audio critique is not enabled.

Missing Chrome or a graphics error falls back to the classic FFmpeg renderer and
is recorded in the render report. Cancellation closes the temporary browser and
stops frame production. Temporary overlay movies are removed after each scene.

Each completed video has quality.json plus qa/contact-sheet.jpg. Checks cover
video dimensions, audio presence, duration, repeated/missing assets, long titles,
low frame activity and sample peak level. The preview exposes warnings. These
checks are review aids, not an aesthetic, factual, or virality certification.

The researcher collects multiple visual-beat queries, up to twelve assigned
assets. NASA's official catalogue supplements space-related queries; Commons
stops on HTTP 429. Download hashes and source URLs prevent exact duplicates.
The model gets public titles/descriptions for downloaded assets without uploading
source media. When a plan underuses a sufficient collection, one bounded visual
revision preserves narration and asks for more distinct relevant assignments.

Editable exports include the fixed renderer, fonts, licensed runtime modules,
sound effects, plan, timeline, voice WAVs and the selected source media. Run npm
install once in an exported project, then node render.mjs. Enhanced rendering
requires installed Chrome; classic rendering requires FFmpeg with libass.

For a local reference study:

    node scripts/analyze-motion-reference.mjs reference.mp4 output-directory [generated.mp4]

This creates a contact sheet, candidate cut times and pixel-activity curves,
following the reference-comparison approach reviewed in Reanimate. It does not
reproduce arbitrary animations or upload a reference. Garden's selected style
references are retained in vendor/references; compact guidance is in
lib/edit-planning.mjs. Reanimate's browser capture toolkit and LTS are not bundled.
LTS had no distribution license at review time.

Source revisions and full license texts are kept under vendor and listed in
THIRD_PARTY_NOTICES.txt. Generated demos are excluded from this repository and the packaging script.
