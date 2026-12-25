# The native apps

Chromesthesia for iPhone, iPad and Mac, with no web view: a C++ engine and SwiftUI screens.
The order of work is `PLAN.md`, roadmap 2A; what is built and measured is its section 36.

| | |
|---|---|
| `core/` | The sound engine, C++20 behind the C interface `include/chroma_core.h`. No Apple code: Android will use it too. `Package.swift` for Xcode, `CMakeLists.txt` for the checks |
| `core/include/chroma_params.h` | Every number the engine plays by, once: id, name in a saved patch, range, usual value |
| `core/tools/render.cpp` | The engine from the command line, for the checks |
| `apple/ChromaKit/` | The engine in Swift's terms, patches, reading a picture, a video's frames. The AUv3 plug-in will share it, so nothing here draws or opens the speakers for the engine |
| `apple/App/` | The app. `Synth.swift` is the one place the screens change anything |
| `apple/ChromaKit/…/Recording.swift` | WAV files and films, live and exported. `FilmArt.swift` draws a film's pictures |
| `apple/ChromaKit/…/PointArt.swift` | The points, their trails and lines as plain shapes. `StageView.swift` (the screen) and `FilmArt.swift` (a film) both draw what it says |
| `apple/ChromaKit/…/Look.swift` | The palettes and the picture's filters, out of `look.json`, and how a patch keeps them. The points read the picture as it is, whatever its filter |
| `apple/App/ShowView.swift` | The picture on a projector or in a window of its own; `Show.swift` is what is chosen for it, `Projector.swift` finds the screen. `PointsView.swift` draws the points there and on the device |
| `apple/tools/` | `try-second-screen.sh` joins a pretended screen to a Mac and shows the picture on it |
| `apple/use-app.sh` | Runs the UI tests on an iPhone or iPad simulator |
| `apple/UITests/` | Opens the app in a simulator, uses it and keeps pictures |

To run it, open `apple/Chromesthesia.xcodeproj` in Xcode 26 or later. A new Swift file in
`App/` is in the app by being there; the project file needs no change.

## Checks

| | |
|---|---|
| `npm run check:native-formula` | The formula language against the web's |
| `npm run check:native-sound` | Every patch and setting against the web's own modules in Chromium. A name after `--` runs only the cases that have it |
| `npm run check:native-effects` | Every effect against the web's, at rest, moving, and four in a row. A name after `--` runs only the cases that have it |
| `npm run check:native-master` | The reverb and the master bus against the web's, every slider at rest and moving |
| `npm run check:native-rack` | The Rack's voices, cables and space against the web's, note for note, and `RackSection` for the drone and the sequencer |
| `npm run check:native-drone` | Every drone and drone setting against the web's own drone, the same way |
| `npm run check:native-patches` | Patches, ranges, names, the effects' menus and parameter ids against the web's; every control in `App/` against the engine's numbers, and which numbers have none yet |
| `npm run check:native-legend` | The web's legend: colour circles, words and where names go, that ChromaKit's test holds the app's to |
| `npm run check:native-art` | The pictures the web draws by itself, in small, that ChromaKit's test holds the app's to |
| `npm run check:native-files` | The app's copy of the patch format, and the files and links its tests open, against the web's |
| `.github/workflows/apple.yml` | ChromaKit's tests (`swift test --no-parallel`: one measures how soon a video's frame comes), the app used on an iPhone and an iPad simulator, the Mac app opened and a key pressed in it. Pictures of each are kept with the run; `node scripts/native/pictures.mjs <job id> <folder>` fetches them |

## Rules

- **The audio thread** (`chroma_render` and all it calls) takes no lock, no memory and no file.
- **A new part of the engine** is a class of its own in `core/src`, with the web module it
  follows named at the top and `render(left, right, from, n)` for its sound. `engine.cpp` only
  holds it and calls it. It has a check of its own, `scripts/native-<part>-check.mjs`, against
  that web module, with `scripts/native/engine.mjs` and `scripts/native/compare.mjs`.
- **A new number** goes at the end of `chroma_params.h` and into
  `scripts/fixtures/native-params.json`. Once the plug-in has shipped,
  an id is never moved or reused: songs hold them. Until then, a branch that finds its ids
  taken on main renumbers its own.
- **What takes time or memory** (a formula, a picture, a reverb) is made on another thread and
  handed over with `handoff.hpp`.
- **A part that starts to read more of a patch** (the sequencer) checks it as the web's
  `patchFormat.ts` does: until then `PatchFile` lets those settings through unread.
- **iCloud needs signing**, so only Release builds have its entitlement (`App/Release-*.entitlements`).
  A new entitlement goes into those two as well as `App/Chromesthesia.entitlements`, the Mac's Debug one.
- **The web's patches, drones, their format, its effects' names, palettes, background filters, demo pictures or demo videos changed?** `node scripts/native/resources.mjs` makes the
  apps' copies again.
- **A picture that moves** is a `LivePicture` (`ChromaKit/Movie.swift`, `App/Camera.swift`). It must
  hand over what the screen shows: the same frame, cut, turn and mirroring.
- Code that follows someone else's is credited in `THIRD-PARTY.md`, which the app must show.
