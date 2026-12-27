# The native apps

Chromesthesia for iPhone, iPad and Mac, with no web view: a C++ engine and SwiftUI screens.
The order of work is `PLAN.md`, roadmap 2A, and `plan/`; what is built and measured is its section 36.

| | |
|---|---|
| `core/` | The sound engine, C++20 behind the C interface `include/chroma_core.h`. No Apple code: Android will use it too. `Package.swift` for Xcode, `CMakeLists.txt` for the checks |
| `core/include/chroma_params.h` | Every number the engine plays by, once: id, name in a saved patch, range, usual value |
| `core/tools/render.cpp` | The engine from the command line, for the checks |
| `android/kit/`, `android/jni/` | What ChromaKit is, for Android, in Kotlin that runs without a phone or Android's tools: `plan/2.51.md`, `check:android-kit` |
| `apple/ChromaKit/` | The engine in Swift's terms, patches, reading a picture, a video's frames. The plug-in shares it, so nothing here draws or opens the speakers for the engine |
| `apple/ChromaKit/…/ChromaUnit/` | The plug-in (AUv3) without its window: what a host plays, moves and saves |
| `apple/ChromaKit/…/ChromaKit/Controls.swift` | Every control a host sees: the plug-in's and ChromaGlass's |
| `apple/ChromaKit/…/ChromaInside/` | Chromesthesia inside another program, first ChromaGlass: `Chromesthesia` plays, `PlateDoor` takes live frames, `Panel` is its controls in JSON, `Speakers` opens a device. It draws nothing |
| `apple/ChromaKit/…/plate-player/` | That, tried on a Mac from a film: `swift run -c release plate-player film.mp4`. Its options are at the top of the file |
| `apple/PlugIn/` | The plug-in's window. It shows the app's own screens: the project file names each file of `App/` that it takes, so a new one that they need is added there |
| `apple/App/` | The app. `Synth.swift` is the one place the screens change anything |
| `apple/ChromaKit/…/Recording.swift` | WAV files and films, live and exported. `FilmArt.swift` draws a film's pictures |
| `apple/ChromaKit/…/PointArt.swift` | The points, their trails and lines as plain shapes. `StageView.swift` (the screen) and `FilmArt.swift` (a film) both draw what it says |
| `apple/ChromaKit/…/Look.swift` | The palettes and the picture's filters, out of `look.json`, and how a patch keeps them. The points read the picture as it is, whatever its filter |
| `apple/ChromaKit/…/FilmExport.swift` | Long and 4K films, made in parts and joined. `FilmPlan.swift` has what TikTok, Reels and YouTube take, and the room a film needs |
| `apple/App/ShowView.swift` | The picture on a projector or in a window of its own; `Show.swift` is what is chosen for it, `Projector.swift` finds the screen. `PointsView.swift` draws the points there and on the device |
| `apple/tools/` | `try-second-screen.sh` joins a pretended screen to a Mac and shows the picture on it |
| `apple/use-app.sh` | Runs the UI tests on an iPhone or iPad simulator |
| `apple/plug-in.sh` | Puts the plug-in in this Mac's list, runs Apple's test of it and opens its window |
| `desktop/` | The desktop plug-in: VST3, Audio Unit and CLAP, in C++ on `core/`, with a window of its own. `src/controls.cpp` has the same list as `Controls.swift`: change both. `mac-trial.sh` tries it on a Mac |
| `apple/UITests/` | Opens the app in a simulator, uses it and keeps pictures |

To run it, open `apple/Chromesthesia.xcodeproj` in Xcode 26 or later. A new Swift file in
`App/` is in the app by being there; the project file needs no change.

## Checks

`npm run check:native-<part>` compares a part with the web's. The top of each `scripts/native-<part>-check.mjs`
says what it measures, and that is where to write it: a list here clashed in every pull request.
Those that compare sounds take a name after `--` and run only the cases that have it.

`.github/workflows/apple.yml` runs ChromaKit's tests (`swift test --no-parallel`: one measures how soon a
video's frame comes), plays a film as a plate with `plate-player`, opens the Mac app and presses a key in it, and, with the label `full`, uses the app on an
iPhone and an iPad simulator. Each job keeps its pictures;
`node scripts/native/pictures.mjs <job id> <folder>` fetches them. `node scripts/ready.mjs <pull request>` says
whether all of it passed, and merges. The desktop plug-in has `desktop.yml`, on Linux and a Mac.

## Rules

What matters to one part only stands at the top of that part's file, not here.

- **The audio thread** (`chroma_render` and all it calls) takes no lock, no memory and no file.
- **A new part of the engine** is a class of its own in `core/src`, with the web module it
  follows named at the top and `render(left, right, from, n)` for its sound. `engine.cpp` only
  holds it and calls it. It has a check of its own, `scripts/native-<part>-check.mjs`, against
  that web module, with `scripts/native/engine.mjs` and `scripts/native/compare.mjs`.
- **A new number** goes at the end of `chroma_params.h` and into
  `scripts/fixtures/native-params.json`. Once the plug-in has shipped,
  an id is never moved or reused: songs hold them. Until then, a branch that finds its ids
  taken on main renumbers its own.
- **A new control on a page of the app** goes into `Controls.swift` too, for the plug-in's host and ChromaGlass. What a host sees is for good
  once the plug-in has shipped: its address (the id, and which one), its range and the order of its choices.
- **A new sound mode** is one more name in `SOUND_MODES` (`params.cpp`), never a parameter of its
  own; its sliders come at the end of `chroma_params.h`. In the app: a line in `ModeControls.swift`
  and a section in a file of its own. The web's format doesn't know it, so `Engine.ownKeys` keeps
  its settings in patches, files and links. Its presets go in `ChromaKit/…/app-patches.json`.
- **A patch to be heard first** is marked `"showpiece": true` there and has to pass `check:native-showpieces`.
- **What takes time or memory** (a formula, a picture, a reverb) is made on another thread and
  handed over with `handoff.hpp`.
- **A part that starts to read more of a patch** checks it as the web's `patchFormat.ts` does
  (`Engine.canRead`): until then `PatchFile` lets those settings through unread.
- **What a MIDI knob can move** is the web's list (`src/midi/targets.ts`), made into `midi.json` by `resources.mjs`. A control of which the engine has no number is left out.
- **iCloud needs signing**, so only Release builds have its entitlement (`App/Release-*.entitlements`).
  A new entitlement goes into those two as well as `App/Chromesthesia.entitlements`, the Mac's Debug one.
- **Something of the web changed that the app has a copy of** (`scripts/native/resources.mjs` says what)? Running it
  makes the apps' copies again, and `check:native-patches` fails until then.
- **A picture that moves** is a `LivePicture` (`ChromaKit/Movie.swift`, `App/Camera.swift`). It must
  hand over what the screen shows: the same frame, cut, turn and mirroring.
- **A sound from outside the engine** goes in by `chroma_input_write` (`core/src/input.hpp`), with the time it is
  due, never beside the engine to the speakers: it would miss the limiter and every recording. A video's is
  taken from the player in `ChromaKit/VideoSound.swift`.
- Code that follows someone else's is credited in `THIRD-PARTY.md`, which the app must show.
