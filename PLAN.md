# Plan: Chromesthesia

Chromesthesia is an optical synth in the browser. One to sixteen scan points move along
editable formulas over an image, a video, the webcam or generated art. Each point's
pixel (brightness, hue, saturation, lightness, position) plays a Web Audio voice: its
pitch, amplitude, filter, pan and envelope. Around the scanner sit a four-voice drone
with sub-oscillators and an LFO, a four-track, sixteen-step probabilistic sequencer,
twelve effect slots, a master bus, preset banks, "I'm Feeling Lucky", the scan visuals
and a recorder. It is a static React 19 + Vite + Tailwind 4 page on Firebase Hosting,
and the page is one 6,200-line `src/App.tsx` (9,000 when this plan was written), with the
sound, the presets and the newer panels in modules beside it.

This plan was written on 2026-09-28 from a review of the code. Where a finding was
measured, it was rendered through an `OfflineAudioContext` in headless Chromium the same
day; the rest is read in the code. Line numbers are as of `4f3e03f` and will drift, so
each item also names the function.

## Roadmap to selling (2026-11-29)

The owner asked on 2026-11-29 for the plan to be put in this order: fix the bugs and
make the obvious improvements that make it sellable, then build the apps, then market
and share it. This roadmap is that order. Each line is one PR. The numbered sections
further down keep the findings, fixes and measurements; a roadmap line names the
section it comes from, and its PR marks the line shipped here and in that section.

**Lines that are still open have a file each**, `plan/<number>.md`: what it is, its state, and what its
pull requests found and measured. `node scripts/plan.mjs` lists them. The tables below hold only what had shipped
by 2026-12-25; a line that ships from now on stays in its file, marked shipped. So two pull requests never
change the same lines of this file, and nobody adds to it for a line of the roadmap: the coordinator
hands out the numbers. What is new and belongs to no line gets a file and a number too.

**What runs now.** The owner decides when each phase starts. **Phase 1 is finished (2026-12-23):**
every line has shipped, and the owner found sound and menus working on their iPhone (the exit
bar, below).
The owner started phase 2 the same day, with the native Apple app.

**Pace and order, 2026-12-22.** The owner started all of phase 1, one PR at a time at
about one a day. The order changes: after the 1A sound bugs comes 1.26 (first run), then
1.23 (the safe formula parser), then 1.33 (share links, which need 1.23), so the web
version can be shown to people sooner; then the rest of 1B and 1C in the order listed.
The numbers stay as they are.

### Phase 1: fix and polish

**1A. What a player hears first.** One PR each, in this order.

| | PR | From |
|---|---|---|
| 1.01 | Sequencer on the audio clock with a lookahead (shipped 2026-11-29, PR #29) | 7 |
| 1.02 | One `ensureAudio()` in every gesture; resume iOS's `'interrupted'` context; audio state shown (shipped 2026-11-29) | 8 |
| 1.03 | Reset no longer leaves the app silent (shipped 2026-12-22) | 1 |
| 1.04 | A bad formula can't stop the scanner: try before swapping, keep the last good one, show the error (shipped 2026-12-22) | 2 |
| 1.05 | Patches keep their effects' settings (shipped 2026-12-22) | 4 |
| 1.06 | Drone saturation as a gentle shaper with a mix, bypassed at 0; the drone's trim set again (shipped 2026-12-22) | 5, 6 |
| 1.07 | The scanner's step quantisation on the audio clock, so "sync to global" holds (shipped 2026-12-22) | 7 |
| 1.08 | Drone ADSR sliders and Drone Reverb wired; Reset clears the drone's LFO and reverb (shipped 2026-12-22) | 10 |
| 1.09 | The scanner's attack and decay shape the note (shipped 2026-12-22) | 10 |
| 1.50 | A scan point plays the colour under it on a picture of any shape, in recordings too (shipped 2026-12-22) | 24 (found) |
| 1.10 | Every video routed through the master bus; uploads as object URLs; a counter for the image cache key (shipped 2026-12-22) | 10 |
| 1.11 | Recordings named for what they are; WAV from PCM; download URLs revoked late (shipped 2026-12-22) | 9 |
| 1.12 | Background filters and `playStep`'s tempo (shipped 2026-12-22) | 10 |
| 1.44 | The scanner's unused noise source taken out: it put a constant offset in the output, different on every load (shipped 2026-12-22) | 4 (found) |
| 1.45 | Effect sliders change only their own setting while playing, and the texture filter's cutoff has no jump at 50% (shipped 2026-12-22) | 4 (found) |
| 1.49 | Doubler's Detune, Cassette's Wow, Broken's Mix and Collage's Density work; they did nothing before (shipped 2026-12-22) | 1.45 (found) |
| 1.55 | Every scanner patch at one loudness, and the drones raised to sit a little under them (shipped 2026-12-22) | 6 |
| 1.56 | Reset clears the last patch: the drone, its effects, the Rack, the steps and key, and the picture's sound (shipped 2026-12-22) | 10 (found), 31 |
| 1.57 | Recordings have sound unless "Video" is picked, which now says it has none; one cut short by a crash is saved (shipped 2026-12-22) | 9, 26 (found), 31 |
| 1.58 | An uploaded video waits for Play (shipped 2026-12-22) | 10 (found), 31 |
| 1.59 | The first note starts on its pitch (shipped 2026-12-22) | 10 (found), 31 |
| 1.60 | The background holds still behind a picture, and for anyone who asks their system for less motion (shipped 2026-12-22) | 23, 29 (found), 31 |
| 1.61 | Drive, Fuzz and Crush no longer hollow out notes with Mix under 100% (shipped 2026-12-22; called 1.54 until then) | 1.49 (found), 31 |
| 1.62 | An iPhone in silent mode plays the app, and a "No sound?" card says why it is silent (shipped 2026-12-23) | 8, 33 |
| 1.63 | A phone's own layout: menus as tabs under the thumb, one slim top bar, round points, trails that fade (shipped 2026-12-23) | 23 |
| 1.64 | A picture uploaded while playing is heard at once, and the Scanning Presets menu says when a patch has a path of its own (shipped 2026-12-23) | 24 (found), 31 |
| 1.65 | Switching Optical Synth off while something plays silences it: its held notes sounded on (shipped 2026-12-23) | 13 (found) |
| 1.66 | On a phone the app's name is clear of the Stop button and the video loop bar's words fit on one line; phase 1 tested again with the audio out of `App.tsx` (shipped 2026-12-23) | 23, 31 |
| 1.67 | The checks run in Safari's engine too: the phone's menus, and sound after one tap (shipped 2026-12-23) | 35 |
| 1.68 | The drone's LFO: no burst when its target changes, no thump when it shuts the filter (shipped 2026-12-23) | 6, 37 |
| 1.69 | No click when a drone or sequencer voice changes to, from or between the Rack's instruments (shipped 2026-12-23) | 27, 37 |
| 1.70 | Any number of points from 1 to 16, not only 4, 8 or 16 (shipped 2026-12-25) | 14m |
| 1.71 | Four Rack drones no longer get too loud after a while, on the web and in the app (shipped 2026-12-25) | 27 |

**1B. Foundations.** These make every later fix safer, and phase 2 needs them: the
native core needs one audio boundary to stand behind, and it cannot run `new Function`.
1.13 goes first of these (after 1.26, 1.23 and 1.33, see the 2026-12-22 order), because every check written above then runs on every PR.

| | PR | From |
|---|---|---|
| 1.13 | One CI job on pull requests: install, typecheck, build, and every `check:*` script; delete `npm-publish.yml` (shipped 2026-12-22) | 12 |
| 1.14 | Deploy hardened: `permissions: contents: read`, pinned `firebase-tools`, Node 22, deploy only after the CI job (shipped 2026-12-22); service-account auth if the owner sets one up | 12 |
| 1.15 | Delete `server.ts` and its packages; `dev` is plain `vite`; tidy dependencies and the React chunk; keep `console.error` in production (shipped 2026-12-22) | 11, 13 |
| 1.16 | Install the React type packages and fix what they find (shipped 2026-12-22) | 13 |
| 1.17 | Preset data out of `App.tsx` into `src/presets/`, in a chunk of its own (shipped 2026-12-22) | 13 |
| 1.18 to 1.22 | The audio graph into `src/audio/`, one module a PR: master bus (1.18, shipped 2026-12-22), effects (1.19, shipped 2026-12-22), drone (1.20, shipped 2026-12-22), sequencer (1.21, shipped 2026-12-22), scanner (1.22, shipped 2026-12-23), each with an offline check | 13 |
| 1.23 | A safe expression parser for the formulas, replacing `new Function`, with a grammar written down so the native core can implement the same one (shipped 2026-12-22: `docs/formula-grammar.md`) | 2, 14a |
| 1.24 | An error boundary and a small crash log, so a render error shows a message instead of a blank page (shipped 2026-12-22) | 26 |
| 1.25 | `strict`, for the whole app at once (shipped 2026-12-22) | 13 |

**1C. What makes it worth paying for.** In this order; S numbers are the sound research.

| | PR | From |
|---|---|---|
| 1.26 | First run: a bundled demo picture and patch, one "Tap to play" that starts the sound, and three short hints on a phone and a desktop (shipped 2026-12-22) | 24 |
| 1.27 | Settings and the last patch remembered on the device (shipped 2026-12-22) | 14a, 25 |
| 1.28 | Save, load, import and export a patch as a file (shipped 2026-12-22) | 14a, 30 |
| 1.29 | A preset browser: every scanner patch, drone, drone scene and sequencer preset, with search and favourites (shipped 2026-12-22) | 6 (found), 32 |
| 1.30 | Mapping presets with their sources named, and better defaults (S3) (shipped 2026-12-22) | 14d |
| 1.31 | A legend on the canvas and each point's note name, so the sound reads (S11) (shipped 2026-12-22) | 14n |
| 1.32 | Fewer, clearer voices: 4, 8 or 16 (S10) (shipped 2026-12-22) | 14m |
| 1.33 | Share a patch by link (shipped 2026-12-22) | 14a, 34 |
| 1.34 | Installable and offline (PWA, the build precached, the fonts shipped with it (28)); also the bundle the apps will wrap (shipped 2026-12-22) | 14h |
| 1.35 | Phone pass: zoom allowed, 44 px targets everywhere, iPad width (768 px) added to `check:ui`. *Menus part shipped 2026-12-06 (section 23): every panel at 768 px and 390 px in `check:menus`, 40 px targets under a finger. The rest shipped 2026-12-22 (section 23, "The rest of the phone pass").* | 11, 15, 23 |
| 1.36 | Accessibility pass: labels, keyboard focus, contrast (shipped 2026-12-22). *Panel text contrast and the 10 px floor shipped with section 23.* | 29, 23 |
| 1.37 | Speed: no whole-tree re-render on every sequencer step or palette frame (shipped 2026-12-22) | 13 |
| 1.38 | Page metadata: title, description (still says "AI-powered"), a share image, so links look right (shipped 2026-12-22) | 11 |
| 1.39 | Analytics only with consent; a short privacy page (the stores ask for one) (shipped 2026-12-22) | 28 |
| 1.40 | A content security policy (after 1.23 removes `new Function`) (shipped 2026-12-22) | 11 |
| 1.41 | Demo pictures and videos the app ships with, each one the owner's or with a licence noted (shipped 2026-12-22) | 24 |
| 1.42 | An offline bounce to WAV, faster than real time (14e); doubles as the way to make demo clips (shipped 2026-12-22) | 14e |
| 1.43 | Web MIDI: CCs in, notes out (14b) (shipped 2026-12-22) | 14b |
| 1.51 | The Rack: a second set of voices for the scan points, built like modular ones (wavefolder and low pass gate, ladder filter, strings, bells, tape echo, moving reverb), with eight showcase patches (shipped 2026-12-22) | 27 |
| 1.52 | The drone and the sequencer can play the Rack's voices too, each with its echo and reverb; five showcase drones and five sequences (shipped 2026-12-22) | 27 |
| 1.53 | Rack modulation: the picture, the note, a slow random or a clocked random patched to a Rack dial, like cables (shipped 2026-12-23) | 27 |

**Exit bar for phase 1:** no open item in sections 1 to 13 that touches sound, every
check in CI and green, `check:ui` clean at 390, 768 and 1440 px, and a first-time
visitor hears sound after one tap.

**Where the exit bar stands (2026-12-23): met.** On the owner's iPhone the live app first made no
sound and its menus could not be used, while every check was green. Both were fixed (1.62, and
1.63 with section 23), and that morning the owner tried it again on the phone: sound plays, and the
menus look good. The lesson stays: "phone" in the checks is headless Chromium in a 390 px window
with touch turned on, which is not Safari and not a phone. Since 1.67 two of them also run in
WebKit, Safari's engine (section 35), which is still not a phone.

| Exit bar | In emulated Chromium | On a real phone |
|---|---|---|
| No open sound item in sections 1 to 13 | met: each is shipped, or looked at and left (tape hiss, 10) | met: the owner hears it on their iPhone (silent before 1.62) |
| Every check in CI and green | met: every `check:*` line runs on each pull request and again on main, and nothing goes live unless all pass | not covered: no check runs on a device; two run in Safari's engine (35) |
| `check:ui` clean at 390, 768 and 1440 px | met | met: the owner says the menus look good on their iPhone (off the screen before 1.63) |
| Sound after one tap on a first visit | met (`check:first-run`) | met: heard on the owner's iPhone (silent before 1.62) |

*Only ever tried in Chromium,* apart from what section 35 lists, so not proven in Safari or on any phone: starting the audio and
resuming it after a call or a lock (8); layout, touch targets and pinch zoom (23); recording
formats and WAV (9); Export WAV (14e); install, updates and offline (14h); patch links and patch
files (30, 34); the camera, uploaded videos and their first frame (10, 31); MIDI (14b); the
content security policy (11); speed and frame rate (13); the crash screen (26); the preset
browser (32). No screen reader has been tried (29).

*Found while testing, since fixed (1.63, section 23), not asked about on the phone one by one:* the light trails never
faded and covered the whole picture in about 300 frames, the points were tall ovals, a phone on its
side had room for almost no menu, and a video's loop range sat across the middle of the picture.

### Phase 2: the apps

The owner chose on 2026-11-29 to sell native apps, and on 2026-12-23 started phase 2 with a
full native rebuild on Apple first: **no web view**, SwiftUI over a C++ engine (section 36).
That replaces the plan of the time, wrapped web apps first (the old 2A) and the web UI kept
inside each app. "Apple" is read as iPhone, iPad and Mac from one project, iPhone first, then
the AUv3 plug-in. Android follows on the same engine. Price, settled by the owner on 2026-12-24:
$4.99 at launch, then $7.99, paid once for iPhone, iPad and Mac. The app's code lives in this repository while it is
public (the owner's choice, 2026-12-23); the paid packs do not. The web version stays free.

**2A. The Apple app.** Its open lines are in `plan/`. Parts with nothing unshipped under "Needs" can be built side by side.

| | PR | Needs | |
|---|---|---|---|
| 2.40 | Choose the core's language. C++20: Xcode builds it with nothing added, an AUv3 and Android take it as it is | | shipped, section 36 |
| 2.41 | The native sound measured against the web's (`check:native-sound`, `check:native-patches`) | | shipped, section 36 |
| 2.42 | The formula parser in the core (`check:native-formula`) | | shipped, section 36 |
| 2.43 | The scanner's sixteen voices, the picture and its clock, the limiter | | shipped, section 36 |
| 2.49 | The app for iPhone, iPad and Mac: picture, points and notes, patches, controls, sound in the background and with the silent switch on | | shipped, section 36 |
| 2.44 | The Rack in the core: its voices, cables, bed, strum and space; its eleven patches appear in the app (`check:native-rack`) | | shipped, section 36 |
| 2.45 | The twenty-four effects in the core, and each patch's trim (`levels.ts`), which was measured through them | | shipped, section 36, with its menus and sliders on the screen |
| 2.46 | The drone in the core and its presets: shipped, section 36. Its screen, with its effects: shipped, section 36 | | shipped |
| 2.48 | The master bus in the core: filter, saturation, glue, reverb | | shipped, section 36, with its sliders on the screen |
| 2.52 | Camera and video as the picture, live: turned and mirrored as shown, a video's place, loop and sound, the three demo videos | | shipped, section 36 |
| 2.53 | The patch browser as on the web, patches saved by name, opened from and shared as files and links, iCloud | | shipped, section 38 |
| 2.58 | The app opens on the sound it was left on, as the web does (1.27) | | shipped, section 36 |
| 2.59 | On a Mac the app opened with the cursor in the path's formula and the controls scrolled down to it, where a key pressed changes the path. It opens at the top, with the keyboard on the picture | | shipped, section 36 |
| 2.63 | A privacy manifest (`PrivacyInfo.xcprivacy`) for the app: why it uses its settings, the free disk space, file dates and the system clock. Apple refuses an upload without one | | shipped, section 40 |
| 2.74 | Any number of points from 1 to 32 in the app. The web has up to 16 (1.70) and opens such a patch with 16 | | shipped, section 14m |

**2B. The packs** (the in-app purchases). Built in the native engine, sold only in the
apps; the free web version shows a short preview of each (the owner's decision, 2026-11-29).
**On hold since 2026-12-24: the owner set the paid packs aside for now, so 2.12 and the lines under
it wait, and version 1.0 ships without them.** 2.08 to 2.11 were packs too. Since 2026-12-25 they are
features of the app, included in its price, and are being built: see `plan/`.

| | PR | From |
|---|---|---|
| 2.12 onward | **Illusions pack:** S18 first, then the order in section 19, one illusion a PR, each with its paired picture as its showcase preset | 19 |
| | **Preset and scan-art packs:** patches with pictures drawn for them | new |
| | **Pro I/O:** MIDI out to a DAW (1.43), a mixer with stems (14g), tempo and MIDI clock (14f) | 14b, 14f, 14g |

**2D. Ideas for after launch.** Not scheduled; the owner asked on 2026-12-24 to keep them here.
The $4.99 app stays complete, and who buys it says which comes first. The prices are first guesses, not checked against
similar products.

- **A desktop plug-in for Mac and Windows**: no longer an idea for later. The owner asked for it on 2026-12-25, as a product of
  its own: 2.75 and 2.76.
- **A live show**: no longer an idea for later, and no paid upgrade. The owner asked for it on 2026-12-25, in
  the app's price: 2.70 to 2.72, section 45.
- **A video maker** was the third idea here, as a $4.99 upgrade. The owner wanted it now and in the app's
  own price (2026-12-25): roadmap 2.73.

### Phase 3: marketing and sharing

The marketing plan is a Claude Doc, https://claude.ai/artifact/FH8UbVAfmPRWYgAFSY8toP,
with a pointer at `marketing/marketing-plan.md` in the project files. The pieces that are
code or files in this repository are 3.01 to 3.04, in `plan/`.

### Backlog

Not scheduled. Each is still one PR when it comes up.

- Drawn scan paths and multi-touch (14c).
- Hugging Face models in the browser: depth for terrain, segmentation, mood tagging
  (20); the illusion dataset (20).
- The illusions the stores can't show well: S19 headphone ghost pitch, S23 inverted
  correspondences.
- The rest of the hue tracker (17, still to do), the auto wave shape on OKLab hue.
- `npm audit`'s remaining issues through firebase and the build tools (11).

### Needs the owner

- A Google service account for the deploy, in place of `FIREBASE_TOKEN` (12). Works without
  it until a later major version of `firebase-tools`.
- Rotate any Gemini key that was in a local `.env` used for a deployed build, and
  restrict the Firebase web key by referrer and API (11).
- Store accounts: banking, tax and agreements in App Store Connect and Play Console,
  and the 2FA prompts when the apps are first signed.

### Red team

- **Free web against paid apps.** If the web version has every pack free, the apps sell
  only convenience. *Decided by the owner on 2026-11-29:* the packs (2B) are app-only,
  and the free web version shows a short preview of each.
- **Store review.** Apple rejects a thin web wrapper (guideline 4.2). The app is native, so
  this no longer applies.
- **No income until the engine is whole.** Skipping the wrapped apps means the first sale waits
  for 2.44 to 2.48. *The owner's choice, 2026-12-23.* They can be built side by side.
- **Two engines.** A sound changed on the web has to change in `native/core` too;
  `check:native-sound` fails until it does.
- **No server, no cloud costs.** Purchases are checked on the device; share links
  carry the patch in the URL; nothing needs a database.
- **Demo media rights.** A store listing and the bundled demo need pictures the owner
  has rights to. *Done in 1.41:* all of it is drawn by our own code; `MEDIA.md` lists every file.
- **The formula parser is a boundary.** Writing its grammar down in 1.23 is what lets
  the core and the share links agree.

## Item index

The numbered sections below hold the findings. Their order now comes from the roadmap
above.

| | Item | State |
|---|---|---|
| 1 | Reset leaves the app silent | Shipped 2026-12-22 |
| 2 | One bad formula stops the scanner | Shipped 2026-12-22, the parser too (1.23) |
| 3 | The sequencer's envelopes throw, and notes never release | Shipped 2026-11-29 |
| 4 | Patches play their effects' defaults, not their settings | Shipped 2026-12-22 |
| 5 | The drone's saturation is silent at 0 and a square wave above | Shipped 2026-12-22 |
| 6 | The limiter lets the output clip | Shipped 2026-11-29 (with S4) |
| 7 | Timing on animation frames, with no lookahead | Shipped 2026-11-29 (sequencer) and 2026-12-22 (scanner) |
| 8 | Starting and resuming the audio | Shipped 2026-11-29 |
| 9 | Recordings named for a format they are not | Shipped 2026-12-22 |
| 10 | Controls that do nothing | Shipped 2026-12-22 |
| 11 | The server, the keys and the hosting | Shipped 2026-12-22, but for the keys (Needs the owner) |
| 12 | The workflows | Shipped 2026-12-22, but for the service account (Needs the owner) |
| 13 | One file, and almost no type checking | Shipped 2026-12-23: strict types, and the audio out of `App.tsx` (1.17 to 1.22, 1.25) |
| 14 | Features | 14a, b, d (S3), e, h, m and n shipped 2026-12-22; the rest proposed |
| 15 | The look: ChromaGlass's styles and an icon | Shipped 2026-11-29 |
| 16 | Pitch in equal hertz, and the scale only with the sequencer (S1) | Shipped 2026-11-29 |
| 17 | Greys get a hue, hue jumps at red, brightness is the RGB mean (S2) | Shipped 2026-11-29 |
| 18 | Sound research S3 to S11 (see 14 and 18) | S4 shipped 2026-11-29; S3, S10 and S11 2026-12-22 |
| 19 | Illusion and synaesthesia research S12 to S30 | Proposed, on hold |
| 20 | Hugging Face (on hold) | Proposed, on hold |
| 21 | Native apps (on hold) | Proposed, on hold |
| 22 | Licence: MIT to the Business Source License | Shipped 2026-11-29 |
| 23 | Menus: cut-off text and hard-to-use controls | Shipped 2026-12-06 and 2026-12-22; panels fixed for iPhones 2026-12-23, confirmed on the owner's |
| 24 | The first visit: one tap to sound | Shipped 2026-12-22; silent on a real iPhone until 1.62, heard on it since |
| 25 | The app opens as it was left | Shipped 2026-12-22 |
| 26 | A crash leaves a message, not a blank page with the sound on | Shipped 2026-12-22 |
| 27 | The Rack: voices built like modular ones | Shipped 2026-12-22 and 2026-12-23 |
| 28 | Nothing is counted without a yes, and a privacy page | Shipped 2026-12-22 |
| 29 | Labels, keyboard and contrast | Shipped 2026-12-22 |
| 30 | Your patches: saved by name, and as files | Shipped 2026-12-22 |
| 31 | Small bugs the other work came across | Shipped 2026-12-22 and 2026-12-23 |
| 32 | The preset browser | Shipped 2026-12-22 |
| 33 | Silent on an iPhone | Shipped 2026-12-23, confirmed on the owner's iPhone |
| 34 | A patch in a link | Shipped 2026-12-22 |
| 35 | The checks in Safari's engine | Shipped 2026-12-23 |
| 37 | Clicks and bursts while the drone plays | Shipped 2026-12-23 |

Items 1 to 5 are what someone playing it hears first. Item 13 makes every later fix
safer, so it can be taken in small steps alongside them rather than all at once.

## 1. Reset leaves the app silent until a reload

**Read in the code.** `stopAllAudio` (about line 3081) calls `.stop()` on every scanner
oscillator and its noise source, and on the drone's, the subs' and the sequencer's
oscillators, then suspends the context. `handleReset` calls it. On the next Play,
`initAudio` (about line 2759) sees a suspended context, resumes it and returns. The
oscillators are made only when the context is first built (about lines 2957, 3022 and
3074), and an `OscillatorNode` that has been stopped can never start again. So after
Reset nothing sounds until the page is reloaded.

*Fix:* either fade the gains and suspend without stopping, or `close()` the context and
clear every ref so that `initAudio` builds the graph again. *Measure:* a Playwright
script: Play, Reset, Play, and the output's RMS is above silence.

**Shipped 2026-12-22 (roadmap 1.03).** `stopAllAudio` now does what the Stop button does:
it sets `isPlaying` to false, and the effects that watch it fade the master, the drone and
the sequencer to 0. Nothing is stopped or suspended, so the oscillators are still there
for the next Play.

Check: `npm run check:reset` (built app). It starts the scanner, the drone and the
sequencer in turn, presses Reset, listens for silence and starts again, twice; the scanner
on a 1440 px desktop and by touch on a 390 px phone. RMS of what reaches the speakers:

| | first start | started again after Reset, main | started again after Reset, this fix |
|---|---|---|---|
| Scanner, desktop | −27 to −31 dB | −61 dB | −25 to −27 dB |
| Scanner, phone | −29 to −30 dB | −61 dB | −26 to −28 dB |
| Drone | −16 dB | −61 dB | −16 to −18 dB |
| Sequencer | −42 to −45 dB | −61 to −64 dB | −40 to −41 dB |

A second after Reset the output is digital silence in every case. The scanner's few dB
between starts are where the scan path has got to: a plain Stop and Play moves it by up to
4 dB too.

## 2. One bad formula stops the scanner

**Shipped 2026-12-22 (roadmap 1.04).** `src/lib/scanFormula.ts` tries a formula at five
scan times before it plays, and turns it down if it doesn't parse, throws, gives
something other than a number, or gives no point a finite position. The last good one
keeps playing. One that passes and fails later is dropped for the one before it. A
single point without a number holds its place. The reason shows under the box
(`src/components/FormulaField.tsx`), which hands a formula on once typing has paused for
400 ms: without that, `w` on the way to `width` is a good formula and parks the scan at
the right edge. Any other error in a scan frame is reported and the loop carries on.

*Measured* by `npm run check:formula` (scan frames in two seconds of headless
Chromium, on a desktop and a phone): with `wi`, a half-typed formula, one giving no
number, one giving a function, one failing after its try, and a frame that throws, 0
before in all eight runs, 4 to 8 after. With `wi` put right again, 0 before, 6 to 14
after. All 139 formulas that ship are taken, and none moves by a pixel. The
check itself waits up to ten seconds for three frames, since a CI runner draws about two
a second.

**The parser, shipped 2026-12-22 (roadmap 1.23).** Formulas are no longer run as code.
`src/lib/formula.ts` reads them in a small language, written down in
`docs/formula-grammar.md`: five numbers, arithmetic, comparisons, `? :`, 32 `Math`
functions and 8 constants. It has no loops, no assignments and no way to reach the page,
so a formula from a stranger can only move points, and always finishes. What it takes
means what it meant in JavaScript. Not taken, though JavaScript did: bitwise signs
(`i & 1`), arrays, strings and calls to anything but `Math`; no formula that ships uses
them. The message under the box now says what to put right in plain words.

*Measured* by `npm run check:formula-parser` (two seconds, no browser): all 153 formulas
in `src`, 577,728 positions, 0 differ from plain JavaScript in any bit, and so with
20,000 made-up formulas; 116 texts that aren't formulas, attacks among them, are refused
(run as code, as before, 94 of them compiled). A frame's 32 positions take about 0.02 ms, from 0.005.
`npm run check:formula` now serves the app with a policy that forbids turning text into
code: before, no formula worked there (the first point stayed at 1 place in 10 seconds
in all nine runs), after, all nine move.

**Read in the code.** The scan path is the text of two textareas compiled with ``new
Function(…, `return ${formulaX}`)`` (about line 4694) and called in the animation loop
(`evalX`/`evalY`, about line 4861) outside any `try`. The loop is started once on mount
and asks for its next frame only at its end. A formula that compiles but throws, such as
`wi` on the way to typing `width` (a ReferenceError), stops the loop for good.

*Fix:* try a new formula once before swapping it in (it must return finite numbers for
a few `t`), keep the last good one, catch per frame, and show the error beside the
textarea. `new Function` on the user's own text is only self-XSS today; it becomes real
once patches can be shared by link (14a), so a small expression parser should replace it
then. *Measure:* type `wi` into the X formula: the scan keeps moving on the last good
formula, and the error is shown.

## 3. The sequencer's envelopes throw, and notes never release

**Measured.** The step envelope (about line 5352, with a copy in `playStep` at about
4686) ends with:

```ts
voice.gain.gain.setValueAtTime(stepVol * adsr.sustain, audioNow + noteDuration - adsr.release);
```

- Right after the first Play, while `currentTime` is less than `release − noteDuration`,
  that time is negative. With the long-release presets (Dreamy Arp, release 1.0 and 1.2)
  it throws `RangeError: Time must be a finite non-negative number` inside `tick`,
  before `requestAnimationFrame(tick)`, so the sequencer stops until something it
  depends on changes. This is a likely cause of the "sequencer not audible" fixes in the
  history.
- When attack plus decay is longer than the note, the events sort out of order. On
  Minimal Pulse the bass note is 24 ms, but its gain is still 0.144 at 1.9 s; the lead
  holds at 0.16. Notes never release, and each retrigger (`cancelScheduledValues`, then
  `setValueAtTime(0)`) clicks. The kick is a 12 ms click.

*Fix:* `gateOff = now + max(noteDuration, attack + decay)`, the release as
`setTargetAtTime(0, gateOff, release / 4)`, every time clamped to at least `now`,
`cancelAndHoldAtTime` for a retrigger, and a `try` round each voice. *Measure:* render
Dreamy Arp and Minimal Pulse offline from `currentTime = 0`: no exception, and each note's
gain back under −60 dB within its release.

**Shipped 2026-11-29.** Both copies of the envelope (the sequencer loop and
`playStep`) now call `scheduleStepEnvelope` in `src/lib/stepEnvelope.ts`. A step is a
gate as long as its note: attack, then decay towards sustain, both cut short if the gate
closes first; at the gate the level releases from wherever it got to and is 60 dB down
after `release` (then exactly 0). Every event is at or after `now`, so nothing throws on
a fresh clock. A retrigger starts from the level the voice is at, so it doesn't click.
Attack and release are at least 5 ms. Each voice is scheduled inside a `try`, so one bad
voice can't stop the loop. Stopping the sequencer drops any envelope still scheduled
and fades out over 50 ms (the owner's earlier fix on the Air, rewritten here), where it
used to leave the scheduled notes playing under a 0.3 s `setTargetAtTime`.

Found on the way:

- Chromium's `cancelAndHoldAtTime` followed by a ramp jumps (0.73 in one sample), and
  Firefox has no `cancelAndHoldAtTime`. The hold reads `param.value` instead.
- Chromium, cancelling a *linear* ramp in progress, starts the next ramp from that
  ramp's start level, not from the level it had reached (a jump of 0.51 on Acid Rain).
  So the release is a `setTargetAtTime`, which cancels cleanly.
- `playStep` (the step-grid preview) used the scanner's `bpm`, not the sequencer's
  (fixed 2026-12-22, item 10).

*Measured* by `npm run check:seq` (headless Chromium, OfflineAudioContext, every
sequencer preset plus a retrigger stress pattern, rendered from `currentTime = 0` with
the tick played by suspending the render): before, 9 of the 14 presets (and the stress pattern)
threw on their first step and stopped, 111 of 196 notes never got back under -60 dB (worst -0.1 dB, Techno
Pulse), largest one-sample jump 0.44, and 60 ms after Stop up to 0.50 still sounding.
After: 0 exceptions, 0 of 297 notes unreleased, largest jump 0.023, 0.000 after Stop.
`npm run check:seq-app` (the built app, Dreamy Arp, Play, 5 s): before 1 note, then a
`RangeError` that stopped the sequencer; after 20 notes and no errors.

## 4. Patches play their effects' defaults, not their settings

**Read in the code; not run.** An effect at about line 2489 calls
`setter(getDefaultParams(effect))` whenever an effect slot's *type* changes. `applyPatch`
(about line 2636) sets the type and its tuned parameters in the same batch, so after the
commit this effect overwrites them. Patches tuned to `characterParams: { drive: 0.35,
tone: 0.7, mix: 0.5 }` play the defaults (`drive 0.5 … mix 1.0`), on first load and on
every patch change that changes an effect's type. Most of the March patch audit
(`bc3d6bb`, `0e34d06`) therefore never reaches the audio.

*Fix:* reset to defaults in the effect selector's `onChange`, not in an effect; or have
`applyPatch` update `prevEffectsRef` as it sets the type. *Measure:* after loading a
patch, the character slot's `drive` is the patch's 0.35.

**Shipped 2026-12-22 (roadmap 1.05).** Two causes, both fixed in `App.tsx`:

- The effect that wrote the defaults over a patch's settings is gone. The twelve effect
  selectors set the defaults themselves (`pickEffect`), and only when the effect changes.
- Settings also got lost while playing. An effect already up was updated in place, and
  that update reaches only some settings and gives every gain in the module one value. It
  ran for all twelve modules whenever any of them changed. A patch now builds the
  scanner's effects afresh, and a module whose own settings did not change is left alone.

Check: `npm run check:patch-effects` (built app, all 36 patches, about 45 s). Right /
checked, on the same script:

| | main | this fix |
|---|---|---|
| Effect panels showing the patch's settings | 94 / 137 | 137 / 137 |
| Reverb length, cascade delay and filter cutoff in the audio nodes | 42 / 48 | 48 / 48 |
| Same nodes when picked while playing as when picked stopped | 0 / 36 | 36 / 36 |
| Same nodes after a drone effect is changed | 2 / 3 | 3 / 3 |
| Selectors: new effect at its defaults, current one kept (desktop and phone) | 48 / 48 | 48 / 48 |

Neon Pulse's drive is its own 0.30 with a mix of 0.50, was 0.50 and 1.00; its delay is
0.38 s, was 0.50 s. The check picks patches with the same effects one after another, where
main kept the settings; a first load lost them all.

Loudness, each patch picked while playing over the headroom check's test card, with the
noise source below disconnected in both builds: the mean went from −31.0 to −26.3 LUFS and
the spread (standard deviation) from 12.5 to 8.7 LU. Six patches that were nearly silent
came up by 20 LU or more: Midnight Synthwave, Ancient Echoes, Ghost Machine, Binary Sunset,
Silk Threads and Midnight Lullaby. No peak passed 0.51.

*Found on the way, open:*

- **A constant offset in the output (roadmap 1.44): shipped 2026-12-22.** Every scanner
  voice had a noise source whose `playbackRate` was always 0. It never made noise; it held
  one random sample, which went through the voice's filter and gain, drove the shapers off
  centre and took the limiter's room, by a new amount on every load. The source is gone.
  *Measured* (`npm run check:patch-level`, about 40 s): four loads with their own random
  numbers play eight patches over a one-colour picture. The largest offset at the speakers
  went from 0.45 to 0.001; seven of the eight patches were over the check's 0.01 before.
  With the limiter's room back, patches are up to 13 dB louder. The loads of one patch were
  4.8 dB apart on average (6.8 at most) and are now 1.1 (2.7 at most). That spread is
  reported, not judged: it changes from run to run, and in earlier runs of the fix Ethereal
  Clouds, which evolves at random, was up to 14 dB apart.
- **Effect sliders (roadmap 1.45).** Shipped 2026-12-22, below.

**Shipped 2026-12-22 (roadmap 1.45).** Moving one slider while playing ran an update that
gave every gain in the effect one value and every filter one frequency, and skipped many
settings. It is gone. `src/audio/effectSettings.ts` lists what each node of each effect
holds for its settings, and a slider moves only what differs. The reverb's Size, Decay and
Brightness and Reverse's Time now work while playing: a new reverb takes over 0.15 s after
the last move and the old one rings out.

The texture filter's cutoff now only rises, 200 to 4500 Hz. Below 50% it is as it was. The
eleven patches at 50% or more have the number that gives their old cutoff, and a new filter
starts at 8% (520 Hz; it was 500), so all 25 patches with a filter sound the same.

Check: `npm run check:effect-sliders` (built app, about 90 s). It moves every slider while
playing and compares the nodes with the same settings built afresh:

| | main | this fix |
|---|---|---|
| Sliders that leave the right nodes | 13 / 79 | 79 / 79 |
| Wrong values in those nodes | 173 | 0 |
| Cutoff, largest fall in a 1% step | 1660 Hz | none |
| Cutoff, largest rise in a 1% step | 80 Hz | 46 Hz |
| Level when the reverb is swapped | not swapped | within 0.2 dB |

Drive at its defaults, a 220 Hz tone at 0.2 through those gains: touching Tone made it
7.3 dB louder (−9.8 to −2.5 dB). Now it changes only the tone.

*Found on the way:* four sliders reached no node at all, playing or stopped: Doubler's
Detune, Cassette's Wow, Broken's Mix and Collage's Density.

**Shipped 2026-12-22 (roadmap 1.49).** The builder read those four settings and never used
them. `src/audio/effectNodes.ts` now builds the four effects, with the values in
`effectSettings.ts`:

- *Detune:* the second take drifts in pitch, slowly, by up to 25 cents at 100%.
- *Wow:* the tape's speed wavers, 30 cents slowly and 5 quickly at 100%.
- *Mix:* clean at 0. At 100% it is the old sound; the slider starts at 80%.
- *Density:* one echo at 0, five at 50% (the old sound), ten at 100%, equally loud together.

*Measured* (`npm run check:dead-sliders`, 4 s), at 0 / the default / 100%:

| | main | this fix |
|---|---|---|
| Detune, pitch bend in cents | 0 / 0 / 0 | 0 / 7.5 / 25.2 |
| Wow, pitch bend in cents | 0 / 0 / 0 | 0 / 10.5 / 35.1 |
| Mix, distortion of a 220 Hz sine, dB | −16.3 / −16.3 / −16.3 | −64.7 / −18.2 / −16.3 |
| Density, echoes | 5 / 5 / 5 | 1 / 5 / 10 |
| Settings no node uses (`check:effect-sliders`) | 4 | 0 |

Twelve patches use one of these effects. A chord through them moved by −0.7 to +0.8 dB. The
pitch bends by 17 cents at most (Midnight Synthwave, which has both Detune and Wow); Prism
Shard is unchanged. `check:effect-sliders` now fails on a slider that does nothing.

*Found on the way (fixed with 1.61, section 31):* Drive, Fuzz and Crush mixed the clean sound with
the distorted one beside it, and an oversampled shaper is late, so the two cancelled at some
pitches. With a straight-line shaper at an even mix, a sine lost up to 11 dB at 220 Hz (2×)
and 24 dB at 880 Hz (4×).

## 5. The drone's saturation is silent at 0 and a square wave above

**Measured.** The drone's shaper is `makeDistortionCurve(droneSaturation * 100)`, that
is `tanh(k·x)` with k from 0 to 100 (about lines 2967 and 5198), placed after the
drone's level (the chain at about 2971–2981). The slider goes to 0, and presets use 0.05
to 0.3, so k is 5 to 30, which the audit commit itself calls harsh. On Deep Space Drone,
saturation 0 gives a peak of 0: silence. At 0.2, taking the drone's volume from 0.6 to
0.1 (−15.6 dB) moves the output's RMS only from −0.4 to −2.2 dBFS, at a constant peak of
1.0: a full-scale square wave. That is the likely real cause of "drone too loud at
start" (`35f07e5`).

*Fix:* k = 1 + 4 × saturation with a dry/wet mix, bypassed at 0, and the level after the
shaper. *Measure:* the same render: at 0 the drone sounds; at 0.2, −15.6 dB of volume is
about −15.6 dB of RMS.

**Shipped 2026-12-22** (roadmap 1.06). `src/audio/droneSaturation.ts` is the end of the
drone's chain: the saturation, then Drone Gain, then the bus trim.

- *Curve:* k = 1 + 4 × saturation, mixed with the dry signal by the slider, in one curve
  matched so the loudness stays put; a straight line at 0. Oversampled 2×.
- *Level:* the voices, the subs and the volume tremolo play into the drone's effects and
  the shaper at a fixed 0.5 (Drone Gain's default), and Drone Gain comes after. The subs
  used to be multiplied by Drone Gain twice, so they fell away faster than the voices.
- *Trim (item 6):* `BUS_BUDGET.drone` is 0.65, up from the 0.35 set for a full-scale
  square, which puts the drones near the louder half of the scanner patches (below).

*Measured* by `npm run check:drone` (all 13 drone presets and 14 drone patches read from
`App.tsx`, through OfflineAudioContext, without LFO or effects): at saturation 0, silence
before, −17.6 to −28.1 dB RMS after. Drone Gain from 0.6 to 0.1 (−15.6 dB) moved the RMS
by −2.5 to −7.4 dB at saturation 0.2 before, −15.6 after at any saturation. Distortion of
a sine at 5 / 20 / 100 %: 17 / 39 / 46 % before, 0.09 / 0.75 / 17 % after. Saturation 0
to 1 moves the loudness by 3 LU at most. Peaks with Drone Gain at 1 are at most 0.70. At
their own settings they average −23.7 LUFS before the master volume, so about −29.7 at
its default. The 37 scanner patches in `check:headroom-app` have a median of −29.7 to −35.0
from one run to the next (means −32.9 to −37.5; the headless browser scans at 4 frames a
second), so the drone is 0 to 5 LU over the middle one. The trim is one number if it wants
to be lower on a real screen. The drone patches that did sound were
at −7.6 to −14.7 before, so those scenes are 9 to 16 LU quieter.
`npm run check:drone-app` (the built app, its real sliders, desktop and phone): at
saturation 0, −63.1 dB before (nothing) and −24.1 after; the same gain change gave
−2.5 dB at 20 % before, −15.4 after. `check:headroom-app`, the drone and sequencer pairs at
their maxima: −10.3 LUFS before, −19.5 after, nothing over full scale in either.

*Found on the way:* Reset left the drone's LFO running at the last patch's settings (seen
when a leftover filter sweep moved the drone by 12 dB after a Reset). Fixed with roadmap
1.08, item 10.

## 6. The "safety limiter" lets the output clip

**Measured.** The limiter (about line 2800) is a compressor: threshold −6 dB, ratio 8,
knee 6, attack 10 ms, feeding the speakers and the recorder. A signal at twice full
scale peaks at 1.01, with 3,600 samples a second over; three times, 1.07 with 11,240. The
buses reach that easily: the scanner is 16 voices × 2.5/16 × `ampMod` (whose slider goes
to 5); the sequencer's `droneSeqGain` is 1.2, outside its 0–1 slider; the drone is near
1.0 after item 5's clipper. The drone LFO's depth is 0 to 1000 raw units on every
target, so on the volume target it swings `voice.gain.gain` by ±1000 (about line 5176).

*Fix:* a headroom budget per bus (the buses' maxima summing to at most 1), the LFO's
depth scaled to its target, and a real limiter (ratio 20, knee 0, attack under 1 ms,
−1 dB) with a soft clip, or an AudioWorklet lookahead limiter. *Measure:* every preset at
its sliders' maxima renders with no sample over full scale.

**Shipped 2026-11-29, with research S4** (loudness that follows pitch and voice count).
`src/audio/headroom.ts` holds it all; a **Loudness & Headroom** panel in the Mixer, under
Main Output, holds the controls.

- *Output stage:* the compressor is now a limiter (threshold 2 dB under the ceiling,
  ratio 20, knee 0, attack 1 ms) with the Web Audio compressor's automatic makeup gain
  taken back (it added 2 dB to everything), then a soft clip, straight to 80 % of the
  ceiling and tanh above, which cannot pass the ceiling. Ceiling slider −6 to −0.3 dB
  (default −1) and a live Limiting meter with a peak hold.
- *Voice count (Auto Level, on by default):* the scanner bus is 0.6 / √(voices sounding)
  instead of 2.5/16 per voice, falling in 15 ms when voices join and rising over 250 ms
  as they leave. A full picture keeps its old level; a lone voice is 12 dB louder.
- *Pitch (Loudness Contour, 0 to 100 %, default 70 %):* each voice is weighted by the
  inverse ISO 226:2003 contour at 60 phon, held to +12 dB and −6 dB, and divided by the
  power mean of all the voices' weights, so the balance tilts toward the bass without
  making a full picture louder.
- *Budgets:* fixed trims after the drone's shaper (0.35) and on the sequencer bus (0.35),
  so their sliders keep their 0–100 % meaning; the sequencer's default overall volume is
  1.0, not the 1.2 the slider could not show.
- *Drone LFO:* the depth is in its target's units (cutoff ±0–2000 Hz, pan ±0–100 %,
  volume 0–100 %, spread ±0–100 cents, resonance ±0–10 Q); Volume is now a tremolo on
  the drone's bus that swings between level × (1 − depth) and the level.
- *Showcases:* scanner patches **Deep to Bright** (sixteen fixed pitches from E1 to C7,
  contour 100 %) and **Highlights** (only the brightest spots sound, Auto Level holds a
  lone one up), and drone preset **Tremolo Choir** (4 Hz, 70 % deep). Patches may now set
  `loudnessContour`, `autoLevel` and `triggerThreshold`; drone presets `lfo` and
  `saturation`.

*Measured* by `npm run check:headroom` (the module in headless Chromium, through
OfflineAudioContext): K-weighted loudness of one voice against sixteen 12.0 LU apart
before, 0.0 after (2.4 with the default contour); a lone 110 Hz voice 23.6 phon under a
1 kHz one before, 5.4 after (55 Hz: 42.1 to 23.0); a sine at 3× full scale through the
old limiter peaked at 1.21 with 10,567 samples a second over, through the new one 0.78
with none (2×: 1.00 and 195 over, to 0.76 and none; a hard noise burst at 2×: 1.32 to
0.80); a quiet sine was lifted 2.0 dB by the old limiter, 0.0 by the new; the volume LFO
at its maximum swung a voice of 0.4 from −999.6 to 1000.4 before, 0 to 0.4 after; four
sequencer voices at full step volume peaked at 3.06 before, 0.89 after.
`npm run check:headroom-app` (the built app, a test card, every scanner patch, then every
drone preset with a sequencer preset, everything they have at its slider's maximum):
no sample over full scale before or after (the old
compressor did hold the app's real buses under 1.0; the offline test signals above are
what it let through). The balance is what changed: the 35 scanner patches at their own
settings averaged -35.1 LUFS before and -30.1 after; with Master Volume, Optical Gain and
Amp Mod at their maxima, -33.0 before (the old compressor pumping them down) and -15.9
after; the 12 drone and sequencer pairs at their maxima -2.2 LUFS (peaks 0.95, a
squashed full-scale square) before, -4.8 (peaks 0.73) after. So at the maxima the
scanner sat 30.8 LU under the drone and sequencer before, 11.0 after. The headless
browser runs the scan loop at about 4 frames a second, so single patches scatter by a few
dB; the means are steadier.

The drone's trim was set for item 5's full-scale square; it was set again, to 0.65, when
item 5 shipped (2026-12-22). Both checks are in CI since 1.13. Found on the way: the twelve `DRONE_PATCHES` (whole drone and
sequencer scenes) can only be reached through "I'm Feeling Lucky"; nothing lists them (the preset browser does since 1.29, item 32).

**The balance set again, shipped 2026-12-22 (roadmap 1.55).** Taking out the constant offset
(1.44) made scanner patches up to 13 dB louder, and the gentle saturation (1.06) and the
sustain (1.08) made the drones quieter, so the drones had fallen well under the scanner.
`src/audio/levels.ts` holds a trim in dB for each preset:

- *Scanner patches* come to -22 LUFS at the default volumes, the middle of the Rack's eight
  patches (section 27), which were within 4 LU of it already and have no trim. The trim is after the
  patch's effects, so its tone doesn't change. It is held to +18 dB. Two of the quietest,
  Stardust Memory and Prism Shard, stop there, 4 to 5 LU under the rest.
- *Drones* aim at -25 LUFS. A drone with deep notes stops short, because `check:drone`
  allows no peak over 0.75 with Drone Gain at 100 %; that check now plays them with their
  trims. The trim multiplies Drone Gain, whose slider keeps its 0 to 100 %.
- "Reset Optical Synth to Defaults" also clears the patch's name and trim. A video routed
  through the scanner's effects has the patch's trim taken back out of it.

*Measured* over three pictures with the app's own Export WAV, which runs the scan loop at 60
frames a second (the live headless browser gives it about 4):

| LUFS | Before | After |
|---|---|---|
| 45 scanner patches, middle | -22.0 | -21.9 |
| quietest to loudest | -44.8 to -14.5 (30 LU) | -26.8 to -20.0 (7 LU) |
| 27 drones, middle | -33.7 | -27.4 |
| quietest to loudest | -38.2 to -25.4 | -31.2 to -25.2 |
| Middle drone under the middle patch | 11.7 LU | 5.5 LU |

`npm run check:levels` (about a minute) renders every drone, plays the twelve patches most
likely to stand out, and fails for a preset with no trim. `node scripts/levels-check.mjs dist
--all` plays every patch and prints the trim it needs: run it after changing a patch.
The picture still matters: one patch can be up to 8 LU from its own mean on a dark or a grey picture.

## 7. Timing on animation frames, with no lookahead

**Read in the code.** The sequencer (about lines 5257–5361) adds up `performance.now()`
deltas and fires each note at `audioNow` on whichever frame it lands on, so notes jitter
by up to a frame (about 16 ms). It fires at most one step a frame, and animation frames
stop in a background tab, so on return the backlog drains at 60 steps a second against
8 at 120 bpm: a burst at about seven times the tempo. Swing reads the parity of the step
before. The scanner's step quantisation (about 4829) runs on its own `performance.now()`
clock, so "sync to global" drifts from the sequencer.

*Fix:* the standard lookahead scheduler (a 25 ms timer, or a Worker, scheduling about
100 ms ahead on `ctx.currentTime`), with the UI's step read from a queue in the animation
frame. *Measure:* an offline render of 64 steps at 120 bpm with the notes' onsets within
1 ms of the grid; a hidden tab for 10 s makes no burst.

**Shipped 2026-11-29 for the sequencer.** The drone sequencer's steps now come from
`StepScheduler` in `src/lib/stepScheduler.ts`: a 25 ms timer in a Worker (falling back to
`setInterval`) schedules every step due in the next 100 ms at its exact time on
`ctx.currentTime`, and the step grid's highlight follows from a queue read in the
animation frame. If the timer was held up by more than 50 ms (a frozen tab), the missed
steps are skipped, not played in a burst, and the sequencer carries on in phase. The
scheduler lives for the sequencer's life, so a change of tempo, swing or scale carries
on from the step already scheduled instead of restarting the grid, and a new
`AudioContext` (Reset) restarts it on the new clock.

Found on the way:

- Scheduling ahead broke the item 3 retrigger: the hold read `param.value`, the level
  *now*, for a note that starts up to 100 ms later, while the note before is still
  moving. `stepEnvelope.ts` now keeps a mirror of what it scheduled on each param and
  works out the level at the new note's start; a linear ramp running through that time
  is cut by a ramp to its own level there (the same line), anything else by a set.
- Swing was right: the step after an even step is the late one. It now reads from
  `swungStepDuration`, shared by the scheduler and the check.
- `osc.type` can't be scheduled, so a voice whose wave changes switches up to 100 ms
  early. Only "auto" and an explicit type exist per voice, so in practice it doesn't move.
- The scanner's step quantisation was left as its own PR: shipped 2026-12-22, below.

*Measured* by `npm run check:timing` (headless Chromium, OfflineAudioContext, the old
frame loop at a steady 60 fps against the scheduler on a 25 ms timer late by up to
15 ms): 64 steps at 120 bpm, worst onset off the grid 10.33 ms before, 0.00 ms after
(swing 0.3: 13.83 ms before, 0.00 after). Frames and timer stopped from 2 s to 12 s:
before, 31 steps in 0.5 s on return (tempo 4, about 7.8 times); after, 4, and still on
the grid. Every preset under the lookahead: largest one-sample jump 0.004, 0 of 224
notes unreleased. `npm run check:seq-app` (the built app, Dreamy Arp at 90 bpm, 5 s;
headless Chromium gives few animation frames, like a busy phone): notes up to 81.86 ms
off the grid before, 0.00 ms after.

**Shipped 2026-12-22 for the scanner's steps (roadmap 1.07).** With the Step Sequencer on,
`ScannerClock` (`src/audio/scannerClock.ts`) samples the picture once per 16th, up to
100 ms ahead from a Worker timer, and every voice's gate, pitch, level, filter and pan is
scheduled at the step's time. When the drone sequencer is synced to global there is one
grid, not two at the same tempo: the scanner plays on the drone sequencer's steps (its
swing too), and a drone sequencer started second starts on the scanner's next step.

Found on the way:

- It was worse than drift. The old code rounded the scan *phase* down to a 16th, so a step
  lasted a 16th divided by the scan speed: 208 ms at 120 bpm and speed 1, where a 16th is
  125. Steps are now 16ths at any scan speed; the scan covers the picture as fast as
  before, in more steps (at speed 1) or fewer (above 1.7).
- Between steps the picture isn't read, so the mouse, a video and the sliders act on the
  next step. Before, a gate could open between steps, on any frame.
- Stop can come before a step already scheduled, so `GateEnvelope` keeps the segments
  before the last one and fades from the level the voice is really at.
- The loudness weights (S4) are divided by their mean over this frame's voices, not the
  last frame's: held for a whole step, the old mean would have been a step late.
- A wave shape can't be scheduled, so it changes within about 13 ms of its step while the
  page keeps up. The scan points are drawn when their step is heard.
- The steps now go on in a background tab, as the drone sequencer's do.

*Measured* by `npm run check:scanner-steps` (OfflineAudioContext, onsets read from the
output): alone at 120 bpm, 43.67 ms off the grid before, 0.00 after. Synced, the worst
distance to the drone sequencer's step: 62.31 ms before, 0.02 after; started 1.03 s later
62.02 and 0.02; swing 0.3, 65.35 and 0.02; through a change of tempo 61.65 and 0.02.
Timers held up for 4 s: no burst, still on the grid. Stop at 40 moments across a step: no
click. `npm run check:scanner-steps-app` (the built app, 100 bpm, desktop and phone size):
alone up to 72.11 ms off before, 0.00 after; synced up to 73.65 ms before, 0.00 after.
A page held up for more than 100 ms can still play a step up to 50 ms late.

## 8. Starting and resuming the audio

**Read in the code.**

- `initAudio` is `useCallback(…, [])` and reads first-render state (`isPlaying`,
  `droneSaturation`, `droneVoices`, …); later effects mostly paper over it.
- It handles only `'suspended'`. On iOS Safari a context that is `'interrupted'` (after a
  call or a screen lock) falls through to `if (audioContextRef.current) return;` and is
  never resumed.
- Space (about line 5551) toggles `isPlaying` without calling `initAudio`, so before any
  click the UI says "playing" and nothing sounds.
- Uploads call `initAudio()` from `FileReader.onload` (about line 4022), outside the
  user's gesture.

*Fix:* one `ensureAudio()`, called synchronously in every gesture handler (keydown
included), that resumes an `'interrupted'` context too, with `ctx.onstatechange` shown
in the UI.

**Shipped 2026-11-29 (roadmap 1.02).** `src/audio/audioSession.ts` holds the rules:
`ensureAudio()` makes the context and its graph the first time and calls `resume()`
before its first await on a context that is `'suspended'` or `'interrupted'`. The graph
is built by a function remade on every render and kept in a ref, so it reads the current
settings instead of the first render's. Space, the file picker's click, the upload and
the webcam button (before the camera prompt's await) call it. Once a context exists, any
tap or key anywhere, and the page coming back into view, resume it while the player
expects sound, and a "Sound interrupted · Tap to resume" notice sits mid-screen while it
is stopped. The upload's `resume()` outside a gesture no longer throws an unhandled
rejection. The licence header at the top of `App.tsx` now says BUSL-1.1.

Check: `npm run check:audio-start` (built app; desktop and phone). Headless Chromium
ignores `--autoplay-policy`, and Playwright's `evaluate()` grants user activation, so the
check plays the browsers' rule itself (a context made or resumed more than a second after
the last trusted input stays suspended) and fakes iOS's interruption (really suspended,
reports `'interrupted'`, fires `statechange`).

| | main | this fix |
|---|---|---|
| Space before any click | context suspended, peak 0, the button says Stop | running, peak 0.64 |
| Stop then Play after an interruption | still `'interrupted'`, peak 0, 0 `resume()` calls | running, peak 0.27 |
| One tap on the picture after an interruption | still `'interrupted'`, peak 0 | running, peak 0.27 |
| Interruption shown on screen | nothing, desktop or phone | notice inside the screen, 48 px tall at 390 and 1440 px; one tap resumes and hides it |
| Page errors | 3 unhandled "no user gesture" rejections | none |

Not covered: a real iPhone. The webcam path is unchanged in Chromium, which keeps the
click's activation for five seconds; Safari's one second is why it now starts first.

*Found:* `check:ui`'s phone test, "header buttons under 44 px", fails about one run in
five on main as well (1 of 4 there, 1 of 6 on this branch): the five transport buttons
sometimes measure a fraction under 44 px (they round to 44) when it measures, 1.5 s after
load. *Fixed 2026-12-22 with 1.13:* the header drifts up and down by a pixel for ever,
and mid-drift a 44 px button measures 43.999996 px. The header's buttons are 45 px on a
touch screen now; the check is unchanged.

## 9. Recordings named for a format they are not

**Read in the code.** The recorder (about lines 4209–4221) asks for `audio/mpeg`, `wav`
or `flac`, which Chrome's and Firefox's MediaRecorder do not make, and falls back to
`audio/webm`; but the file is named from the UI's choice (`const ext = isVideo ?
videoFormat : audioFormat;`, about line 4265). The default is FLAC, so a user gets Opus in
WebM saved as `.flac`, and the same for MP4 as WebM. "Lossless" is 512 kbps Opus.
`URL.revokeObjectURL` right after `a.click()` (about lines 4268 and 4298) can cancel the
download in Safari and Firefox.

*Fix:* the extension from `recorder.mimeType`, the formats labelled for what they are,
WAV from PCM captured by an AudioWorklet, and the URL revoked on a timeout.

**Shipped 2026-12-22 (roadmap 1.11).** `src/audio/recordingFormats.ts` offers only what
the browser's `isTypeSupported()` says yes to, each named for its container and codec, and
takes a file's extension from the type the recorder reports. `src/audio/wavCapture.ts`
copies the output's samples in an AudioWorklet and writes a 24-bit WAV at the context's
rate; it is the default for Audio. MP3 and FLAC are gone: no browser's recorder makes
them. The URL lives five minutes. "Lossless" is said only of WAV, and a recording that
fails now says so in the panel instead of only in the console.

Measured in headless Chromium by `npm run check:recording-app`, every format the panel
offers, recorded through the real buttons at 1440 px and 390 px:

| | Before | After |
|---|---|---|
| Files whose extension is not their container | 4 of 12 (`.flac` and `.mp3`, both Opus in WebM) | 0 of 12 |
| Files that are not what their button said | 8 of 12 ("MP4 (H.264)" was VP9 too) | 0 of 12 |
| Download URL revoked | 0.1 to 2 ms after the click | after 5 min |
| Lossless recording | none | WAV, each sample within half a 24-bit step |
| The panel's Start Recording button, text on fill | 1.04:1 (white on white) | 5.10:1 |

`npm run check:recording` covers the WAV writer and what Chrome, Firefox and Safari are
each offered, from a table of what they support; no real Safari or Firefox was run.

*Found:* the "Video" mode records no sound, and nothing in the panel said so (fixed with 1.57,
section 31).
The content security policy (1.40, section 11) allows `blob:` for the worklet, as for the
sequencer's timer.

## 10. Controls that do nothing

**Read in the code.**

- The drone's per-voice ADSR sliders (about lines 6908–6926) are never read; the drone
  fades in 0.8 s and out in 0.3 s whatever they say. (Fixed 2026-12-22, see below.)
- `droneReverbGain` is made (about line 2963) and never connected, so Drone Reverb does
  nothing. (Fixed 2026-12-22, see below.)
- The scanner's sustain (about lines 5017–5020) calls `setTargetAtTime` the frame after
  the gate opens, over the attack and decay ramps still pending, so the attack and decay
  sliders barely shape the note. (Fixed 2026-12-22, see below.)
- `playStep` uses the scanner's `bpm` (about line 4675), not the sequencer's. (Fixed
  2026-12-22, see below.)
- `getBackgroundFilter` has no case for `'subtle'`, and its `'subtle-blur'`,
  `'high-contrast'` and `'dreamy'` cases can never match (about lines 2294–2309). (Fixed 2026-12-22, see below.)
- Only the first `<video>` gets a `MediaElementSource` (`if (!videoAudioSourceRef.current)`,
  about line 5491). The element is rendered conditionally, so a later video is never
  routed and the route toggle does nothing; the unrouted path goes straight to
  `ctx.destination`, past the limiter.
- Uploads are read with `readAsDataURL` (about line 4024), so a large video becomes a
  base64 string in React state, and the image cache key (about line 4792) builds and
  compares a string of several hundred KB every frame.

*Fix:* wire or remove each; `URL.createObjectURL` for uploads, a counter for the cache
key, and one source per element.

**Shipped 2026-12-22 for the scanner's attack and decay (roadmap 1.09).** Each scanner
voice now has two gains in a row: the first follows the picture every frame, the second
is the gate's envelope (`GateEnvelope` in `src/audio/scannerEnvelope.ts`). Sustain, which
follows the picture too, is the target of an exponential decay, so it moves without
restarting the decay. The envelope is scheduled 10 ms ahead of the clock.

Found on the way:

- It was worse than read. The pending ramps weren't dropped: every frame's
  `setTargetAtTime` made Chromium start the ramp again from there, so a note stayed near
  silent for most of its attack, then jumped to full, with a step at each frame.
- 12 patches have an attack over the sliders' end of 1 (4 a decay over it), up to an
  attack of 10 (20 s on a bright point). They play as 1, at most 2 s. Release is as it was.
- The first note after the audio graph is built is up to 3 dB loud against its sustain:
  the loudness weights (S4) are divided by the last frame's mean, which starts at 1, and
  the voice glides from its default pitch and cutoff. The level went with 1.07, the glide with
  1.59 (section 31).
- Midnight Synthwave, Ghost Machine, Stardust Memory, Ancient Echoes and Midnight Lullaby
  play the check's test card at about -50 to -60 LUFS, before and after. (Since 1.55 every patch has a
  trim, and the quietest is at -26.8 LUFS.)

*Measured* by `npm run check:scanner` (OfflineAudioContext, the scan loop emulated at 60
and 15 fps): on gates cut short in every stage, the largest step between two samples went
from 0.424 to 0.0001. Decay slider at 1: 90 % of the way down in 2.00 s before (held up,
then dropped), 1.15 s after (asked: 1.15). A patch at attack 10 reached 3 % of its level
in 4.8 s before, all of it in 2 s after. `npm run check:scanner-app` (the built app, a
flat picture, desktop and phone; headless Chromium gives few frames, which hides most of
the old steps): attack at 1 rose in 1.31 s before, 1.22 after (asked: 1.22); decay at 1
fell in 0.53 and 0.83 s before, 0.48 after (asked: 0.47). `npm run check:headroom-app`:
no sample over full scale; the 37 patches average -33.1 LUFS before, -31.9 after.

**Shipped 2026-12-22 for the drone's ADSR and reverb (roadmap 1.08).**
`src/audio/droneEnvelope.ts` holds both.

- *ADSR:* each drone voice has an envelope gain after its volume, and its sub-oscillator
  has the same one. The note starts when the drone is turned on and is held until it is
  turned off, so Attack and Decay are heard on the next start, Sustain at once, and
  Release when the drone is turned off. Stop still fades everything quickly. A voice
  starting from silence starts on its pitch and filter instead of gliding to them. The
  sliders end at 10 s, up from 5: some patches hold up to 10.
- *Reverb:* a 4 s convolver fed after Drone Gain, beside the dry drone. It is built and fed
  only once the send is over 0, so a drone without reverb costs nothing.
- *Reset* sets the drone's LFO and Reverb Send back to their defaults.

*Measured* by `npm run check:drone-env` (OfflineAudioContext): attack at 3 s reaches 90 %
in 1.80 s before, 2.71 after (asked: 2.70); sustain 0.2 held at 0.99 before, 0.20 after;
90 % of a 5 s release gone in 0.70 s before, 4.51 after (asked: 4.50). Reverb at 100 %
leaves a tail about 6 dB under the drone a quarter of a second after it ends, 22 dB under
after 2 s, and none past 4 s. `npm run check:drone-env-app` (the built app, its real sliders,
desktop and phone), before and after: 10 to 90 % of an attack at 0.01 s takes 2.0 s and
0.05 at most, at 3 s 2.0 and 2.4 (asked: 2.4); 89 to 10 % of a 3 s release takes 0.4 s and 2.4
(asked: 2.4); sustain 0.2 is -3 to -4 dB and -13.9 (asked: -14.0); with the reverb at 100 %, 0.5
to 1 s after the drone is off, -37 dB and -13.

`npm run check:headroom-app`: nothing over full scale. From the same first patch, Deep Space
and Tremolo Choir with a sequencer at their maxima read -10.2 and -6.4 LUFS before, -10.1
and -8.7 after.

Sustain takes 0.6 to 5.8 dB off the drones (2.6 on average over the 27 presets and
patches), which narrows the drone's lead over the scanner noted in item 5. If they are now
too quiet, `BUS_BUDGET.drone` is the one number to change.

*Found on the way:* Reset left the drone's voices, filter, spread, saturation, sub and gain,
and the effects, on the last patch's settings (fixed with 1.56, section 31). A patch's tape hiss
sounds at -69 dB whether or not anything plays through it (looked at and left, section 31).
`check:headroom-app` started from a random first patch, which moved its readings by up to 15 LU a
run; since 1.26 a fresh browser always opens on First Light.

**Video sound, uploads and the cache key shipped 2026-12-22 (roadmap 1.10).** Each
`<video>` element gets its own source (`src/audio/videoSound.ts`) and always plays into the
master bus, so the volume, mute, Stop, limiter and recorder apply to it. "Route Audio to
Effects" now puts the scanner's four effect slots in front of that; before, ON only
reached the master bus. Uploads are object URLs, let go when the next picture or video
replaces them (`src/lib/useObjectUrlCleanup.ts`). The image cache key counts the picture's
loads, so it also can't keep the old picture's pixels under the new one's address.

Check: `npm run check:video` (built app, 1440 px desktop and 390 px phone by touch): a
video with a near-full-scale 1 kHz tone, a picture, then a video with a 1.5 kHz tone. The
tone's level in the app's output, at the default 50% volume, desktop and phone alike:

| | main | this fix |
|---|---|---|
| First video, toggle off | −0.3 dB, peak 1.07 (past the limiter) | −6.8 dB, peak 0.53 to 0.54 |
| First video, toggle on | −6.8 dB, no scanner effects | −11.5 to −11.9 dB, through them |
| First video, muted | −0.3 dB | silent |
| Later video, toggle off | not in the output (it plays outside it) | −6.8 dB |
| Later video, toggle on | not in the output | −9.6 to −10.3 dB, through the effects |
| Later video, muted | plays on, outside the output | silent |
| Address held for a 447 KB picture | 595,000 characters | 64 |
| Address text read while scanning | 1.19 million characters a second (at headless frame rates) | 0 |

The levels with the toggle on follow the patch's effects: measured again after 1.05 gave
the patches their own settings, the later video on desktop read −5.8 dB, and −22 to −27 dB with 1.26's opening patch.

Found on the way: an uploaded video started moving at once (`autoPlay`) though the synth was
stopped, without sound until Play (fixed with 1.58, section 31). The header's mute button had no
name for a screen reader (it has since 1.36). `check:pitch-app` and `check:scanner-app` can read silent when
another check runs beside them; both pass alone.

**Shipped 2026-12-22 for the filters and the step preview (roadmap 1.12).** The six looks
are one list, `src/lib/backgroundFilters.ts`, that the menu, the visuals' evolution and
the CSS all read. The step preview and the sequencer's loop read one `effectiveBpm`: the
sequencer's own tempo, or the global one when synced.

Found on the way:

- The finding above was half right. Soft Focus, Noir and Dreamy did work from their
  buttons (an `as any` hid the type error). What was broken is Visual Evolution: it picked
  `'subtle'`, which showed Clean with no button lit, and never picked those three.
- The live camera had no filter at all, so all six buttons did nothing on it. Fixed here;
  Clean on the camera looks as it did.

*Measured* by `npm run check:filters-step` (the built app, desktop and phone). Evolution,
60 changes on each: 15 and 16 landed on no menu entry before, 0 after, and it reaches all
six looks (three before). Camera: 1 look for 6 buttons before, 6 after. Preview Step at
80 % duration, global tempo 55, sequencer at 45, 90 and 140: 218 ms every time before;
266.7, 133.3 and 85.7 ms after, as asked. Synced to a global 100: 120 ms before and after.

## 11. The server, the keys and the hosting

**The server is gone, shipped 2026-12-22 (roadmap 1.15).** `server.ts` and its packages are
deleted and `npm run dev` is plain `vite` (http://localhost:5173). `npm audit fix`, within
the version ranges already set, took the reported issues from 18 (4 critical) to 4 (none
critical), all in Firebase's database client, which the app doesn't use or ship. Clearing
those needs firebase 13, a breaking release: see *Found* in 13.

**Read in the code.**

- Hosting is static (`firebase.json`: `dist` plus the SPA rewrite), and nothing in
  `src/` calls `/api/youtube`. So `server.ts`'s YouTube proxy is dead code, and
  `express`, `cors`, `dotenv` (never imported) and `@distube/ytdl-core` ship nothing.
  Proxying YouTube's streams is also against YouTube's terms. If it were ever deployed:
  its CORS lets through any request with no Origin (so it protects nothing) and answers
  a refused origin with a 500; the rate limit keys on `req.ip` without `trust proxy`, so
  behind a proxy everyone shares one bucket of 30 a minute; a range starting past the
  end gives a negative `Content-Length` rather than a 416; `getInfo` runs twice.
  *Do:* delete it, and make `dev` plain `vite`.
- No AI key is exposed today. Until `f0f2181` (2026-03-28), `vite.config.ts`'s `define`
  inlined `process.env.GEMINI_API_KEY` and `API_KEY` into the client bundle. CI never set
  them, but a key in a local `.env` used for a deployed build should be rotated.
- `src/lib/firebase.ts` holds the Firebase web config. That is public by design; restrict
  the key by HTTP referrer and API in Google Cloud.
- GA4 started with no consent prompt until 1.39 (28); there was no CSP until 1.40,
  below; `index.html` stopped zoom until
  1.35 (section 23). The page's description said "AI-powered" until
  1.38, below.
- `npm audit` reports 14 issues (2 critical, 6 high), mostly through firebase and the
  build tools; the direct one is vite 6.4.1's dev-server file read, and the dev server
  listens only on localhost.

**The content security policy (1.40) shipped 2026-12-22.** `firebase.json` sends it with every
page. The browser now refuses any script or style written into the page, text run as code
(`eval`, `new Function`), and anything to or from a host that is not listed.

- Allowed from outside: only, for people who said yes to counting, the hosts Google lists
  for Analytics without ads. `blob:` is allowed for scripts, because the WAV
  recorder's worklet and the sequencer's timer are made that way; making one takes a script
  already running, so it opens nothing to an injected tag.
- `public/privacy.html` had its styles in the page; they are now `public/privacy.css`.
- **Adding something from a new host, an inline script or a `<style>`?** It will work in
  `npm run dev` and be refused live. Change the policy in `firebase.json`, or ship the file with
  the app.
- `npm run check` now gives every check that loads `dist/` the live headers, read from
  `firebase.json` by `scripts/live-headers.mjs`, so each feature's own check runs under the
  policy. The reader was compared once with superstatic, the matcher Firebase's own tools use:
  105 headers on 15 paths, no difference. The deploy also confirms the live site sends the policy.

*Measured* by `npm run check:csp` (built app, the outside hosts answered by stand-ins, about
20 s; phone and desktop):

| | Before | After |
|---|---|---|
| Things an injected script or tag would try, refused | 0 of 10 | 10 of 10 |
| Uses that work: fonts, first tap, counting after a yes, Rack, picture, video, sequencer timer, WAV and video recording, camera | 10 of 10 | 10 of 10 |
| Refusals the browser reports during them | none possible | 0 |

*Not tried:* a real Safari or Firefox, and Google's real Analytics script (the check never
counts a visit). The app has no way to open a picture by its web address; one would need its
hosts added to `img-src`.

**The page's words and share picture (1.38) shipped 2026-12-22.** A link to the app showed
only its name and a line about AI, which the app has none of. `index.html` now has a title
that says what it does, a true description, the canonical address, and the Open Graph and
Twitter tags chat apps read. The picture, `public/share-1.jpg`, is the first visit's demo
picture (24, 1.26) with sixteen scan points crossing it over the name, so the link shows what opens;
`scripts/share-image.mjs` draws it. The name stays inside the middle square, which is all
some apps keep. The Home Screen name stays "Chromesthesia".

*Measured* by `npm run check:share` (the built page read without running it, as a crawler
does): problems 15 to 0; share tags 0 to 11; title 13 to 40 characters; description 110 to
152, no "AI"; picture none to 1200 x 630, 84 KB (some apps drop one over 300 KB).

*For later:* crawlers keep a picture by its address, so a redrawn one needs a new name
(`share-2.jpg`). Patch links (1.33) carry the patch after a `#`: `og:url` is the bare
address, so a patch in a `?query` could be dropped when the link is shared. All links show
the same picture, as hosting is static.

## 12. The workflows

**Checks on every pull request, shipped 2026-12-22 (roadmap 1.13).** `checks.yml` runs
one job: install, `npm run lint`, build, then `npm run check` (`scripts/check-all.mjs`),
which reads the `check:*` lines from `package.json` and runs each in turn. **To add a
check, add its `check:*` line; nothing else.** A `scripts/*-check.mjs` that no line runs
fails the job. One failure doesn't stop the rest, the job's summary has a table, and a
check that hangs is stopped after 15 minutes. They run one at a time because the timing
checks drift when another runs beside them. Playwright is pinned in the workflow to the
cloud sessions' version (1.63.0), and Google Analytics is blocked there so the checks
don't count as visitors. `check:seq-app` failed whenever the random first patch had
swing (5 of 10 runs), because it measures a straight grid; it now sets swing to 0 first,
still allows 1 ms, and passes 8 of 8. `npm-publish.yml` is deleted. Left for the owner: delete the
unused `npm_token` secret, if it exists.

**Split over several machines, 2026-12-22.** With 50 checks one job took 37 minutes. Now
`build` typechecks and builds once, `share 1` to `share N` each run some of the checks on a
machine of their own, still one at a time so the timing checks are undisturbed, and
`checks` is green only if every `check:*` line passed exactly once. A new check still needs
only its line: `scripts/check-shards.mjs` deals them out by the times in
`scripts/check-times.json` (a check it doesn't know counts as 60 s, and the `checks` job's
summary prints fresh times to paste there), adding a machine for every 4.5 minutes of work,
up to 10. `check:headroom-app`, over 6 minutes, is three checks now (`headroom-app`, `-max`,
`-drone`) that do what it did. The browser no longer brings apt's fonts, which took 2 of the
37 minutes. *Measured:* the same checks took 37 min 19 s before (PR 74) and 6 min
42 s on 8 machines (PR 82), every one passing. `check:shards` and `check:deploy` hold these rules.

*When the repo is private:* these are GitHub's free machines, unlimited only while the repo
is public. After that GitHub Free includes $12 of machine time a month, about 2,000 minutes
at $0.006 (docs read 2026-12-22), and a run uses about 40 over all its machines: some 50
runs a month, pull requests and deploys together, and a private repo's machines are slower.
Before that day, run fewer checks on each push, or everything only before a merge. GitHub
also runs at most 20 jobs at once for the account (Free), so a burst of pull requests queues.

**The deploy waits for the checks, shipped 2026-12-22 (roadmap 1.14).** A merge to main now
runs the whole `checks.yml` job on main itself, then deploys the very build it checked, then
`scripts/confirm-live.mjs` asks chromesthesia.web.app for every file until the bytes match,
so a green deploy means people get that build. If a check fails, the live site stays as it
was. A merge is live about 16 minutes later, where it was about 2.

*Quick successive merges:* deploys run one at a time. Before, each ran on its own, so an
older merge could finish last and put its build over a newer one. While one runs only the
newest merge waits, and it holds everything before it, so **a deploy shown as cancelled was
replaced, not lost**: its work is live when a later deploy goes green. Don't re-run an old
deploy unless you mean to go back to it. If main's newest deploy failed on a check that
passes alone, re-run that one.

Also: both workflows' GitHub token only reads code, `firebase-tools` is 15.40.0 exactly
(16.0.1 also takes the token; a later major drops it), Node is 22, the job holding the
Firebase secret installs none of the app's packages, and a new push stops the preview it
replaces. *Measured* by `npm run check:deploy` (reads the workflows, and runs confirm-live
against a local server): 14 problems to 0. *Left for the owner:* a service account in place
of `FIREBASE_TOKEN`, before moving to the `firebase-tools` that drops it.

*Preview channels, fixed 2026-12-22:* each PR made its own channel, kept 7 days, and Hosting
allows 50 (counted: PRs 35 to 84 made 50, PR 85 got "channel quota reached"). PRs now take
turns with 40 names that exist, pr-45 to pr-84, by number: PR 85 uses pr-50, PR 125 uses it
next. Deploying to a channel that exists doesn't create one. The job's log has the address.
In `check:deploy`, 200 PRs need 40 channels, 200 before.

*First run on main:* 27 of 28 checks passed and nothing went live. `check:patch-level` gave
the first note a fixed 1.9 s to start, and on a busy runner it starts later (-76.7 dB in one
of four loads). It now waits for the sound itself, and 45 s of silence still fails. Held to
one CPU, that patch read -119 dB in two of four loads before, and -22 to -23 dB in all four
after.

**Read in the code.**

- *(Deleted 2026-12-22.)* `npm-publish.yml` runs `npm test`, which does not exist, and then `npm publish` on a
  package marked `"private": true`, which npm refuses. It can never succeed, and an app
  is not an npm package. *Do:* delete it and the `npm_token` secret.
- *(Fixed 2026-12-22, except the service account.)* `firebase-hosting-merge.yml` has no `permissions:` block, uses a `FIREBASE_TOKEN` from
  the deprecated `login:ci`, runs an unpinned `npx firebase-tools` on Node 20 (end of
  life since April 2026), and deploys without `npm run lint` or any test. The preview
  workflow asks for `checks` and `pull-requests: write`, which the CLI does not need,
  never posts the preview's URL, and cancels nothing it supersedes.
- *Do:* one CI job on pull requests (install, `tsc`, build, the tests of item 13); deploy
  through a service account or Workload Identity Federation (`google-github-actions/auth`,
  or `FirebaseExtended/action-hosting-deploy` pinned to a commit); `firebase-tools`
  pinned; `permissions: contents: read`.

## 13. One file, and almost no type checking

**Packages, the React chunk and production errors, shipped 2026-12-22 (roadmap 1.15).**
Measured by `npm run check:build`, on a build of main and on this one:

| | Before | After |
|---|---|---|
| Direct packages nothing uses | 8 | 0 |
| Packages installed (platform extras aside) | 276 | 170 |
| Main chunk | 545.8 kB | 367.9 kB |
| `vendor-react` | 3.6 kB, no react-dom | 182.6 kB, with react-dom |
| All JavaScript, gzipped | 184.7 kB | 185.3 kB |
| Console errors when the camera is refused, desktop / phone | 0 / 0 | 1 / 1 |
| `npm run dev` ready | 1.2 s | 0.4 s |

The first download is the same size; what changes is that a returning visitor keeps React
from the last visit when only the app changed. The raised chunk warning limit is gone, and
the check fails over 500 kB. `console.log`, `info`, `debug` and `warn` are still stripped.
A voice that fails would now log on every frame, so that one goes through
`src/lib/errorOnce.ts`: each fault once (a fault forced for 4 s: 384 lines without it, 1 with it). Use it for any `console.error` that runs per frame.
The build tools moved to devDependencies, `esbuild` is listed because the checks load it, and
the template's leftovers (`experimentalDecorators`, `useDefineForClassFields`, `allowJs`,
the `@` alias, `metadata.json`) are deleted.

*Found:* firebase 13 is out and clears the last 4 audit reports; it needs its own look at
analytics before moving (no roadmap line yet).

**Strict type checking, shipped 2026-12-22 (roadmap 1.25).** `strict` is on in
`tsconfig.json` for every file, so `npm run lint` and the CI job stop a part used before it
exists, a value that may be missing, and a parameter with no type.

- By the day it was turned on, 11 errors were left, all in `src/audio/effectSettings.ts`:
  the table of what each effect slider sets was typed as "any name, any value". Each setting
  now has its own name and kind. None was a fault in the app, and the built files are the
  same byte for byte.
- `check:types` plants five more mistakes, 14 in all: 9 of 14 caught before, 14 of 14 now.
  It fails if `strict` is ever taken out.
- *Left:* `any` written by hand still hides mistakes, mostly the effects' node lists in
  `App.tsx` and `effectSettings.ts`; 1.18 to 1.22 can type those as they move.
  `noUncheckedIndexedAccess`, which is not part of `strict`, gives 491 errors.

**The master bus in a module of its own, shipped 2026-12-22 (roadmap 1.18).** The volume,
filter, saturation, glue compressor, reverb, analyser and limiter that everything goes through
are built by `buildMasterBus` in `src/audio/masterBus.ts`, for the live app and for Export WAV.
`App.tsx` holds one ref to it instead of eleven to its nodes, and calls `setLevel`, `setEffects`
and `setCeiling`. The sound is the same:

- `check:master-bus` (8 s) plays one buffer through the bus and through a copy of the one that
  was in `App.tsx`, at 17 settings, some moved while it sounds: the largest difference between
  any two samples is 0. A volume 0.1 dB out differs by 0.005, so the comparison would see it. It
  also measures what each setting does, so two silent buses can't pass.
- Ten-second exports from the whole app before and after: Ladder Steps is the same to the last
  bit; Midnight Synthwave with the master reverb, saturation and filter at 60 % differs by at
  most -87 dB, where two exports from the same build differ by -89 dB.
- `check:bounce` now knows it read the whole builder by the first and last ref in it, not by
  finding more than 30: each module that leaves takes refs along.
- *Pattern for 1.19 to 1.22:* one `build…(ctx, start)` that takes any `BaseAudioContext` and
  returns an object of verbs, one ref to that in `App.tsx` and in `useBounce`'s `graphRefs`,
  a `disconnect()` for a cancelled export, and a check that nulls it against the old code.

**The effects in a module of their own, shipped 2026-12-22 (roadmap 1.19).** `buildEffects` in
`src/audio/effectChain.ts` builds the scanner's, the drone's and the sequencer's chains of four
effects, for the live app and for Export WAV. `App.tsx` holds one ref to them instead of
thirteen (twelve slots and the noise), calls `set`, `renew` and `setTrim`, and is 620 lines
shorter. All 24 effects are in `effectNodes.ts`, with their values only in `effectSettings.ts`:
17 of them had every formula twice. The node lists have types instead of `any`. The sound is
the same:

- `check:effects` (10 s) plays one buffer through each effect and through the code as it was
  (`scripts/fixtures/effects-before.mjs`), with the sliders moved while it sounds, the effect
  taken off and put back, a Stop, and four effects at once on each chain: 55 cases, all the same
  to a float's last bits (at most 1.2e-7). A trim 0.1 dB out differs by 0.008.
- Chromium adds up what meets at a node in no fixed order, which rounds differently. For two
  waves on one delay's time (Reels, Cassette) that is up to 0.005 between two renders of the
  *same* code, so the check renders such a case again until a pair agrees.
- Ten-second exports of six patches from the whole app, before and after: no further apart than
  two exports from the build before (-92 dB for Midnight Synthwave, under -110 dB for four
  others, Ladder Steps identical).
- An effect gets its values before the sound goes through it, as before; Doubler, Collage,
  Cassette, Broken, Drive, Fuzz and Crush, which got them just after, now do too.
- To change how an effect sounds on purpose, change it in that check's fixture as well.

**The scanner in a module of its own, shipped 2026-12-23 (roadmap 1.22).** `buildScanner` in
`src/audio/scanner.ts` builds the sixteen voices, their level, the Rack and the volume, for the
live app and for Export WAV. `App.tsx` still moves the scan points and reads the colour under
each; it hands those to `scan`, which works out pitch, gate, level, filter and pan and schedules
them. One ref replaces fourteen: the nodes, and what each voice remembers from one scan to the
next, which a new graph now starts afresh by itself. When scans fall is still
`scannerClock.ts`'s, which didn't change. The sound and the timing are the same:

- `check:scanner-voices` (26 s) plays a drawn picture through it and through the code as it was
  (`scripts/fixtures/scanner-before.mjs`, cut out of `App.tsx` by script): all 50 patches, the
  Rack's included, then 4 and 8 voices, Play on change, light mode, steps, pitch modes,
  waves, Mute, a new patch, Stop and Play. In 75 cases no sample differs by more than 2e-7, a
  float's last bits, and the notes for MIDI and the picture are the same to the last digit. A
  level 0.1 dB out differs by 0.0017 and scans one sample late by 0.0005.
- Ten-second exports of six patches from the whole app, before and after: Ladder Steps is
  identical, and the others are as far apart (-91 to -120 dB) as two exports from the build
  before are (-93 to -120 dB).
- A cancelled export now takes the voices and the Rack apart too; they used to be left running.
- *Found on the way (1.65):* with Optical Synth switched off while playing, the scan loop stops
  and nobody closes its gates, so the held notes sound on: Deep Sea Echo alone plays at -26 dB,
  and at -30 dB ten seconds after the switch. It was so before the move.

**Optical Synth's switch silences it, shipped 2026-12-23 (roadmap 1.65).** Switched off while the
player runs, the scanner now lets its notes go the way Stop does. Only the Rack's used to be let
go. `check:synth-switch` (65 s) measures the built app seven seconds after the switch, when the
echoes have rung out, on a desktop and at phone size:

| | On | Off, before | Off, after | Back on, after |
|---|---|---|---|---|
| Deep Sea Echo | -27 / -30 dB | -28 / -32 dB | -88 / -72 dB | -28 / -27 dB |
| Solar Flare (steps) | -24 / -26 dB | -26 / -25 dB | -74 / -74 dB | -24 / -25 dB |
| Glass Strings (the Rack) | -29 / -28 dB | -92 / -92 dB | -92 / -92 dB | -27 / -26 dB |

*Seen on the way, and left:* with nothing playing, Solar Flare's Drive into Squash puts out a
constant 0.002 (-54 dB). It doesn't move, so no speaker turns it into sound.

**The drone in a module of its own, shipped 2026-12-22 (roadmap 1.20).** `buildDrone` in
`src/audio/drone.ts` builds the four voices with their subs, the LFO, the Rack's voices, the
saturation and the reverb send, for the live app and for Export WAV. `App.tsx` holds one ref to
it instead of seven, gives it every setting at once with `set`, and is 148 lines shorter. The
sound is the same:

- `check:drone-module` (5 s) renders it beside a copy of the drone that was in `App.tsx`: each
  voice alone with its sub, every setting, all five LFO targets, settings moved while it sounds,
  on and off, Stop, and a Rack voice as an export plays it. In all 24 of those cases the largest
  difference between any two samples is 0. With four voices at once it is at most 7.5e-7
  (-122 dB), because Chromium adds up more than two sounds in no fixed order. A level 0.1 dB
  out differs by 0.0013. It also measures what each setting does.
- Ten-second exports of four drones from the whole app (Deep Space, Angelic Choir, Solar Wind
  with its sliders moved, and Warm Voltage on the Rack) differ by at most -124 dB before and after.
- A cancelled export now takes the drone apart too, the Rack's voices with it
  (`RackSection.disconnect`).

**The sequencer in a module of its own, shipped 2026-12-22 (roadmap 1.21).** `buildSequencer`
in `src/audio/sequencer.ts` builds the Poly Sequencer's four voices, level, budget and Rack
section, for the live app and for Export WAV. `App.tsx` holds one ref to it instead of three
to its nodes, and calls `setLevel`, `setRack`, `playStep`, `playVoice` (the step preview) and
`stop`. A step's note was worked out twice, in the loop and in the preview, and now once.
Generative mode's changes are `mutateStep` there. When steps fall is still
`src/lib/stepScheduler.ts`'s, which didn't change. The sound and the timing are the same:

- `check:sequencer` (6 s) steps it next to the code as it was
  (`scripts/fixtures/sequencer-before.mjs`, cut out of `App.tsx` by script): all 20 presets, the
  Rack's six included, then swing, scale link, level, mixer, tempo, probability, Generative mode,
  waves changed while playing, Stop and Play, and previewed steps. In 35 cases no sample differs
  by more than 3e-8, a float's last bits. A level 0.1 dB out differs by 0.0015 and steps one
  sample late by 0.006, so the comparison would see either.
- Ten-second exports of four sequences from the whole app, before and after: at most -124.5 dB
  apart, as two exports from the build before are.
- A cancelled export now takes the sequencer's voices and Rack section apart too
  (`RackSection.disconnect()`); they used to be left connected.

**The presets in files of their own, shipped 2026-12-22 (roadmap 1.17).** The scan patterns,
scanner patches, drone scenes, drone presets and sequencer presets are in `src/presets/`, one
file a list, with their types; `App.tsx` and the checks import them from its `index.ts`. They
build into a `presets` chunk that `index.html` asks for along with the app's.

| | Before | After |
|---|---|---|
| Main chunk (`check:build` fails over 500 kB) | 492.1 kB | 379.4 kB |
| `presets` chunk | none | 113.1 kB, 19.4 kB gzipped |
| `App.tsx` | 545 kB | 400 kB |
| Cold load to the tap-to-play button, slow phone (1.6 Mbit/s, 150 ms, processor slowed 4 times), middle of 5 | 5.32 s | 5.34 s |
| That tap to the first oscillator | 0.24 s | 0.26 s |

No preset changed: every list was compared value by value and in order with the one cut from
the old `App.tsx`, 136 presets in the menus' and Lucky's lists. The runs behind the two times
spread over 0.4 s and 0.1 s, so those are the same. `check:build` fails if the presets go back into
the app's chunk or the page stops asking for theirs. The checks that cut the lists out of
`App.tsx` as text now load the modules the app loads, so they also see the Rack's patches and
First Light: `check:formula` tries 153 shipped formulas, not 139.

**React types, shipped 2026-12-22 (roadmap 1.16).** `@types/react` and `@types/react-dom`
are installed, so hooks, setters and JSX props are checked by `npm run lint`.

- They found 7 errors. Four: the drone and sequencer preset lists held their waves as plain
  text, so a misspelt wave would have reached the player. The lists now have types
  (`DronePatch`, `DronePreset`, `SequencerPreset`; in `src/presets/types.ts` since 1.17). Every
  wave and LFO target in them was already right. Three: `ScanningVisuals` had branches for
  a "manual" colour mode that nothing can choose; removed, with the props they used.
- Seven `as any` casts that hid the same setters from the check are gone (the colour mode,
  the recording choices, the drone's LFO target).
- `check:types` plants nine mistakes, five of them in `App.tsx` itself: 0 of 9 caught
  before, 9 of 9 now. It fails if the type packages are ever dropped.
- *Found for 1.25:* `--strict` now gives 4 errors, not 2,113, all in `applyPatch` (each
  patch's effect settings are inferred with optional keys; a type on `PATCHES` like the
  ones above clears them).

**Only what moves redraws, shipped 2026-12-22 (roadmap 1.37).** Four things that change by
themselves while the app plays were App state, so each change ran the whole app again: the
sequencer's lit step, the sampled palette, the video's playhead (about 4 times a second)
and the recording clock (once a second). They are now `liveValue`s (`src/live/`): a value
outside React's tree that only the small part showing it follows (`LiveParts.tsx`), and
that the visuals' canvas reads as it draws. Use one for anything new that moves by itself.
Measured by `npm run check:speed`, 4 s a scene, the phone's processor slowed 4 times:

| | Whole app, renders/s | Components rendered/s | Script, style and layout, ms/s |
|---|---|---|---|
| Sequencer, desktop | 6.0 → 0 | 629 → 48 | 83 → 57 |
| Sequencer, phone | 6.1 → 0 | 643 → 49 | 278 → 232 |
| Auto palette and sequencer, desktop | 8.2 → 0 | 626 → 3 | 71 → 40 |
| Auto palette and sequencer, phone | 9.6 → 0 | 732 → 4 | 254 → 193 |
| The same with a Rack patch, desktop | 8.0 → 0 | 607 → 3 | 57 → 39 |
| The same with a Rack patch, phone | 8.5 → 0 | 645 → 3 | 228 → 170 |
| Video with auto palette, desktop | 6.5 → 0 | 357 → 4 | 53 → 39 |
| Video with auto palette, phone | 6.2 → 0 | 340 → 3 | 242 → 218 |
| Recording that video, desktop | 6.9 → 0 | 377 → 4 | 343 → 318 |

With nothing but the scanner playing, the page does about 40 ms/s on the desktop and 180 on
the phone, so the sequencer and palette now add little to that. The time between frames did
not change measurably (33 to 83 ms before and after): without a GPU, painting decides
it here, and it was not measured on a real phone.

*Left as it is:* Evolve and the sequencer's Generative mode change real settings, so the
app still redraws when they do (every 2 to 3 s, and on the steps that mutate).

**Read in the code; the type check was run.**

- `App.tsx` is one component: 134 `useState`, 82 `useRef`, 24 `useEffect`. About 2,060
  lines are preset data (lines 67–2125), about 3,300 audio, about 3,600 JSX, and the
  effect chain's wiring is written out three times (about 2780–2995). Every sequencer
  step (`setCurrentDroneStep`) and every sixth frame in auto-palette mode re-rendered the
  whole tree (until 1.37).
- `tsconfig.json` has no `strict`, and `@types/react` and `@types/react-dom` were not
  installed (they are since 1.16), so React and JSX are untyped: a file with `useState<number>(0); setN('x');`
  and `<div bogusProp/>` passes `tsc`. `--strict` gives 2,113 errors, 1,857 of them
  "JSX element implicitly has type any" (TS7026), which the two type packages remove.
  (`strict` is on since 1.25, with 0 errors.)
- Leftovers from the template: `experimentalDecorators`, `useDefineForClassFields:
  false`, `allowJs`, an unused `@` alias to the root, `metadata.json`.
- No tests and no ESLint (though the code has `eslint-disable` comments); `lint` is
  `tsc`.
- `vite` is in both dependencies and devDependencies, the build plugins are in
  dependencies, and `autoprefixer` is unused with Tailwind 4.
- The `vendor-react` chunk is 3.6 kB because `react-dom/client` is not matched, so
  react-dom lands in the 508 kB main chunk, and the chunk warning's limit was raised to
  hide it. `drop_console` strips `console.error` too, so production has no diagnostics.

*Do, in this order:* install the two type packages and fix what they find; move the
preset data into `src/presets/`; move the audio graph into `src/audio/` (the scanner, the
drone, the sequencer, the effects and the master bus, each building its own nodes and
exposing a small API); `strict` (done, 1.25); a first test per audio module
through `OfflineAudioContext`, beginning with items 1, 3 and 5.

## 14. Features

*Proposed 2026-09-28.* Each fits what the app already is.

- **14a. Save and share a patch.** JSON import and export, `localStorage`, and a link
  that carries the patch, with the formulas run through a safe expression parser rather
  than `new Function` (item 2). `localStorage` shipped as 1.27 (item 25) and files as 1.28
  (item 30), and links as 1.33 (item 34).
- **14b. Web MIDI.** CCs to the scan's speed, centre and scale and to the effects; a
  keyboard that sets the root and the scale; and the sixteen scan voices sent out as MIDI
  notes to a DAW, which makes the image a MIDI sequencer.

  *Shipped 2026-12-22 (roadmap 1.43).* `src/midi/`, with its card in the Mixer
  (`src/components/MidiPanel.tsx`). The browser is asked only when Connect MIDI is
  pressed; after that the next visit connects by itself, to the same output. Its settings
  are in `localStorage` under `chromesthesia.midi`, apart from the patch, because they
  belong to the device.
  - **Notes out** (`noteOut.ts`). A voice's gate is its note, the picture's level its
    velocity, and a pitch that moves a semitone while the gate is open is a new note. All
    on one channel, or a channel per point with pitch bend for what lies between the
    notes. Each is dated for when the app's own sound is heard. Mute silences the app
    and leaves the notes going, so a DAW can play alone.
  - **With the Rack** (section 27) the notes are its strikes: the same moments, strum
    included, and the same pitches, because it holds a pitch until it strikes again.
  - **Behind a DAW** (`whileHidden.ts`). A covered page gets no animation frames, so the
    scan froze as soon as the DAW was in front of it. While notes are being sent, a Worker
    timer drives the scan instead. Without MIDI the scan still freezes in the background.
  - **Knobs in** (`targets.ts`, `controlIn.ts`). 22 controls: the scan's speed, centre and
    scale, tempo, threshold, the volumes, the master effects, and the first two settings
    of each scanner effect. MIDI's own meanings are the defaults (1 scale, 7 volume, 16 to
    18 speed and centre, 74 filter, 91 reverb); the rest are learned by moving a knob. A
    knob waits until it reaches the control's value, so nothing jumps.
  - **Keyboard in** (`keys.ts`). One key sets the root and the base frequency, and locks the
    scale. Three or more held set the scale too: the smallest that has all their notes.
  - **Not on an iPhone or iPad.** Safari has no Web MIDI (checked 2026-12-22, up to 27.4),
    and the card says so. The iOS app (2.02) would need a native bridge. Not tried with a
    real device or DAW yet: the checks use a made-up interface.

  *Found:* a Rack note strummed later than its gate closes never ends. The close is played
  first, then the late strike opens the voice again, and nothing closes it (`Striker.read`
  in `src/rack/striker.ts`). With Slow Voltage's ladder held at 0.85 and sixteen gates open
  for 0.3 s, 9 voices still sound 7.7 s later. MIDI ends them properly. PR 64 fixed it (27).

  Checks: `npm run check:midi` (the logic, 1 s) and `npm run check:midi-app` (built app,
  about 50 s). Main had no MIDI, so there is no "before":

  | | desktop | phone |
  |---|---|---|
  | Notes against the voices' pitch, a channel per point | 0.0 cents | 0.0 cents |
  | Notes held after Stop | 0 | 0 |
  | Messages in 2 s with the page hidden | 86 | 111 |
  | A strummed Rack patch: notes for strikes, on the right point, dated within | 12 for 12, 0.0 ms | 12 for 12, 0.0 ms |
  | 600 knob messages in 0.6 s from 127 to 27: volume ends at (want 0.21) | 0.21 | 0.21 |
  | Sixteen wandering voices for 60 s: hanging or doubled notes; bytes/s (a cable carries 3125) | 0; 114 on one channel, 724 on sixteen | same code |

- **14c. Drawn scan paths.** Draw the path with a pointer or a finger (a spline made into
  a formula), several scan heads, and multi-touch on a phone.
- **14d. Colour to pitch.** Hue mapped to a pitch class on a chosen colour wheel
  (Scriabin's, for one), and palette regions found by k-means, each given a voice and a
  timbre.
- **14e. An offline bounce.** An image or a loop rendered through `OfflineAudioContext`
  to WAV faster than real time and the same every time, beside honest WebM and MP4
  capture (item 9).
  *Shipped 2026-12-22 (roadmap 1.42)*: Export WAV in Recording Settings, 10 seconds to 5
  minutes, 24-bit 48 kHz. `src/bounce/` plays the app's own engine, not a copy: it puts the
  live nodes aside, runs the same graph builder on an `OfflineAudioContext`, presses Play,
  and gives the scan loop, the sequencers and the evolutions their frames on the render's
  clock with seeded dice. Then it puts the nodes and settings back and playing goes on. So
  a sound change needs nothing here, with two rules: a timer that changes the sound uses
  `every()`, not `setInterval`, and a ref the graph's builder fills goes in `useBounce`'s
  list (the check compares them). *Measured* by `npm run check:bounce` in headless Chromium
  on four shared cores: before, 10 s of sound took 10 s to record; now it takes 1.6 to
  5.4 s (1.8 to 6 times real time). The export is within 0.8 dB of a live recording of the
  same patch and within 1.6 dB in every octave from 125 Hz to 4 kHz. Two exports with the
  drone, the sequencer, the step scanner and an evolving patch all on differ by -88 dB at most
  (Chromium adds voices up in no fixed order, so the last bits vary); with the settings not
  put back in between they differ by -22 dB, which the check fails. *Found and fixed:* the
  master bus effects set before the first Play reached no node until moved again.
  The Rack (item 27) plays in it too: its engine runs between the render's frames, because an
  offline render doesn't wait for a worklet's messages; its Ladder Steps is within 0.1 dB of
  live in every octave. An export sends no MIDI (14b): without the guard in
  `src/midi/engine.ts` a DAW got 491 messages and 8 stuck notes while it rendered, now none
  (`check:midi-app`).
  *Left:* videos and the camera (each frame would have to be sought), an export that loops
  without a seam, the video of a bounce, and Firefox, which can't pause an offline render
  (Mozilla bug 1265406; the panel says so).
- **14f. Tempo.** Tap tempo, MIDI clock in and out, and the scan's loop locked to N
  bars, on item 7's scheduler.
- **14g. A mixer per module.** Meters, solo and mute for the scanner, the drone and the
  sequencer, and stems recorded apart.
- **14h. Installable and offline (shipped 2026-12-22, roadmap 1.34).** It needs no server,
  so a PWA with its build precached plays anywhere.
  *Shipped:* `src/pwa/`. A service worker keeps the whole build (`sw.js`, written after each
  build by `precache.ts` with every file's hash), `public/manifest.webmanifest` and an icon
  Android can crop make it installable, and Geist ships with the app. The guide says how to
  install: a button where the browser offers it, the steps on an iPhone, iPad or Mac Safari.
  *Updates:* online, the page always comes from the network, so opening the app gives the
  newest build the first time; the kept copy answers only when the network fails or takes
  over 4 s. A tab or app left open looks again when it comes back into view, once an hour at
  most, and offers the new version while nothing plays. A deploy that arrives in part is
  refused whole, and the build before is kept for tabs still running it.
  *Measured* by `npm run check:offline` (about 40 s), desktop and phone:

  | | main | this |
  |---|---:|---:|
  | Opens with no network | no | yes, 0.2 s |
  | A tap gives sound with no network (peak) | - | 0.36 |
  | Files that answer with their own bytes offline | 0 of 22 | 22 of 22 |
  | Opens when the server never answers | no | after 4.2 s |
  | Visits until a new deploy shows | 1 | 1 |
  | Other sites asked on a first visit | 2 | 0 |

  Pictures: https://claude.ai/artifact/VC2ahsdm4dqcHBYwkzM15f

  Videos and sound files are kept once picked, never up front (`ON_DEMAND` in
  `precache.ts`). *For 2.01:* the bundle to wrap is `dist/`; a web view without service
  workers skips this one. *Not covered:* a real iPhone or Android device, and a picture or
  video of your own is not kept between visits.

*Added 2026-11-29 from the sound research* (`research/image-to-sound-ideas.html` in the
project files; suggestions S1 to S11). The owner asked for all of them, each with its
controls and a preset that shows it off, one PR each, in the order of item 18.

- **14d, extended (S3 and S7).** Mapping presets with their sources named: Score
  (ANS / The vOICe: y is pitch, the sweep is time), Colour wheel (hue to pitch class on
  Newton's, Scriabin's or Harbisson's wheel), Classic (today's mapping); the default made
  height or lightness to pitch, saturation to loudness, local contrast to filter, hue to
  timbre, x to pan. Then colour as instrument (EyeMusic): k-means colour clusters, each
  with its own timbre and register, and wavetables cut from rows of the image.
  **S7** is in the Apple app only: `plan/2.11.md`.
  *Check of S3:* a vertical gradient rises in pitch under Score and Default; a two-colour card
  gives two spectral centroids at least an octave apart.
  **S3 shipped 2026-12-22 (roadmap 1.30); colour as instrument (S7) is 2.11.** "Picture to
  Sound" in the Optical panel has six one-tap presets (`src/mapping/`), each with a line on
  what it does and a link to its source, and Undo. The legend and the note names follow.

  | Preset | What it plays | Source |
  |---|---|---|
  | Natural (Reset's) | height is pitch over the whole register, brighter is louder, x is pan, snapped to the scale | Spence 2011 |
  | Score | the same over four octaves, a column of points sweeping left to right in about 4 s | The vOICe, Meijer 1992 |
  | Newton | red D, orange E, yellow F, green G, blue A, indigo B, violet C | Opticks 1704, I.II prop. VI |
  | Scriabin | the keys of Prometheus in fifths, C red to F deep red | Prometheus 1910; Gawboy and Townsend, MTO 18.2 |
  | Harbisson | 360 degrees to the octave from red on F, microtones left in | Sonochromatic scale |
  | Classic | hue as an even octave from the root: what a patch plays unless it says otherwise | |

  New underneath: a `height` trait (up is more; `y` still grows downwards), a `picture` voice
  spacing (every voice covers the whole register, a few cents apart so level points add up
  instead of cancelling), and `hueWheel`. The wheels are written on the red, yellow, green,
  blue circle and OKLab's hue is looked up on it (`namedHue`). Every shipped patch keeps its
  mapping. Not as planned: saturation to loudness would leave black and white pictures
  silent, so brightness is loudness; local contrast to filter waits for 14l's edge trait;
  Scriabin's E flat and B flat were the colour of steel, no hue, so no colour plays them.
  *Check:* `npm run check:mapping`. A light-to-dark picture, bottom to top, rendered and read
  back by FFT: 0 semitones under the old default, 36 under Natural, 46 under Score, no step
  down. Sixteen level points, loudness over 40 sets of starting phases: 39 dB apart without
  the cents, 3.7 dB with. 42 named paints play their author's note. All 45 patches send the
  oscillators the same notes on a flat picture as before.
  *Found:* after Reset the scanner is about 15 LU quieter than a patch on the same picture
  (-34 against -19 LUFS, before and after this): its bare settings have no trim (fixed with
  1.56, section 31).
- **14i. Terrain mode (S5). Built in the Apple app as landscape mode, `plan/2.08.md`.** Wave-terrain synthesis in an AudioWorklet: the image's
  luminance is the terrain, each scan formula is run at audio rate as an orbit, and the
  pixels it crosses are its waveform. Needs item 2's safe expression parser (14a).
  *Check:* a circle orbit at 220 Hz over N radial stripes: fundamental 220 Hz ±1 cent,
  strongest partial at N × 220 Hz.
- **14j. Score mode (S6). Built in the Apple app, `plan/2.09.md`.** An ANS-style sweep: 64 to 256 rows, each a sine at a
  log-spaced pitch (optionally on the scale), loud where the row is bright.
  *Check:* one white horizontal line renders one sine at its row's pitch ±1 cent; a black
  image renders under −90 dBFS.
- **14k. Motion plays notes (S8).** Frame differencing and coarse optical flow at 64×48
  for video and the webcam: motion under a point triggers its note, flow bends pitch or
  pan, motion energy sets density. *Check:* one square crossing a synthetic video gives
  onsets only as it passes each point, within a frame; a still frame gives none.
  **Built for the Apple app 2026-12-25: `plan/2.10.md`.**
- **14l. Texture and edges (S9).** Three new traits: local contrast (Sobel), texture
  (patch variance), region size. *Check:* checkerboard vs flat grey at equal mean: edge
  trait 0 vs about 1, and the filter follows. **Built for the Apple app 2026-12-25: `plan/2.10.md`.**
- **14m. Fewer, clearer voices (S10).** 4, 8 or 16 voices, a register band and a timbre
  offset each, and "play on change". *Check:* distinct spectral peaks on a busy photo,
  before and after.
  **Shipped 2026-12-22 (roadmap 1.32).** Optical panel, Voices: 4, 8 or 16. With 4 or 8,
  each voice has a register of its own (at least 12 and 7 semitones from the next, round the
  middle of the patch's own range), a wave of its own while its wave is Auto, and its own
  offset on the filter. They follow every fourth or second place of the scan path, which
  keeps its sixteen: many formulas set their points a fixed step apart, and the first four
  alone would sit together. 16 is unchanged, and so is every shipped patch. 4 and 8 have
  switches of their own, so 16 comes back as the patch had it. Under Picture spacing
  (Natural, Score) the picture alone sets the register, so there they differ only in tone.
  Play on change sounds a voice when the colour under it has moved by a set amount since its
  last note. The count is saved with the patch and followed by the legend, MIDI out and
  Export WAV; on the Rack, the lowest of a few voices plays the patch's bass. Showcases:
  Quartet, Skipping Stones. `npm run check:voices`: voices with a spectral peak to themselves
  (nothing within 3 semitones), 11 % of 16, 65 % of 8, 96 % of 4; loudness with 8 and 4
  within 2 LU of 16 on six patches. Code: `src/voices/`.
  **Any number from 1 to 16 (roadmap 1.70, shipped 2026-12-25).** The owner asked why 16 was
  fixed. A slider, with buttons for one more and one fewer, replaces the three choices. 4, 8 and 16 play as
  they did (a fixture holds what 4 and 8 played), so old patches, files and links sound the
  same. The others follow the same rules: up to 4 voices at least an octave apart, 8 a fifth,
  9 to 15 in the room 8 have. Each takes the middle of its share of the path, because the
  path's first place is held at the picture's edge on ten of the forty shipped paths. On the
  Rack one voice plays the instrument, 2 to 13 have one bass, and 14, 15 and 16 have 2, 3 and
  4. All counts under 16 share one list of switches: 8 of them in older patches, up to 15 now.
  Voices with a spectral peak to themselves: all of 1, 2 and 3, 96 % of 4, 85 % of 5, 77 % of
  6, 70 % of 7, 65 % of 8, 49 % of 10, 36 % of 12, 28 % of 15, 11 % of 16. Loudness on six
  patches stays within 4 LU of 16; one lone plucked string is 5 LU under.
  *Why the web stops at 16:* sixteen, 24 and 32 sines with the patches' own law leave 1.9, 1.7
  and 1.8 notes that stand out, though 9.2, 11.2 and 12.1 different ones sound (12, 16 and 19
  off a scale): a fuller wash, not a clearer one, at twice the work (2 % of a core against
  4 %, the oscillators alone). The owner decided the same day that more than 16 is for the
  Apple app only (2.74). A patch from there with more opens on the web with 16.
  **1 to 32 in the Apple app (roadmap 2.74).** Up to 16 the engine plays what the web plays
  (`npm run check:native-sound` compares eleven more cases of them, all under
  -45 dB apart). Past 16 they share the patch's register closer together, and their places go
  between the path's sixteen (with 32, every other one is halfway), so no path runs off the
  picture. They take the settings and switches of the patch's sixteen in order, so a patch holds
  no more than it did but the number, and a web from any time opens it with 16. On the Rack a
  quarter play the bass. Measured on nine patches: 17, 24 and 32 points within 2.2 dB of 16's
  loudness, no memory taken while playing, nothing left sounding when the number falls, and
  with 32 the engine takes 14 to 33 % of one core of a cloud machine, against 10 to 20 % with
  16. Not tried yet: a real iPhone. `voiceCount` (id 19) is now the number itself, 1 to 32, and
  no longer a place in a list of three; `fewVoicesOn` (id 37) has 15 switches.
  Over MIDI all of them play on one channel; with one channel per point the first 16 do, since
  there are no more channels and two points on one would bend each other (`check:native-midi`).
  Landscape, Color, edges and texture and Play on motion take any number too, all within 1 dB of
  16's loudness with 17, 24 and 32 (Landscape and Color); Score has no points. In Landscape a
  point between two of the sixteen has a loop of its own (`check:native-landscape`: 72 dB from the
  sums with 32), and for 17 to 31 the nearest of 32 loops, up to a quarter of a place beside it.
  *Fixed on the way:* switching to Perf mode left every other voice sounding for good if it
  was on; picking Auto and then the same wave table again kept the Auto wave.
- **14n. Show what the sound means (S11).** A legend on the canvas (up is higher, the
  active colour wheel) and each point's note name live. *Check:* Playwright on a 390 px
  phone and desktop: legend visible, no overlap.
  **Shipped 2026-12-22 (roadmap 1.31).** While the scanner sounds, a card at the top left
  of the picture says what sets pitch and loudness for the mapping in use: a wheel with
  the scale's notes on the colours that play them, or a low-to-high ramp. Each sounding
  point has its note beside it (`src/legend/`). Silent points have none; a name with no
  free side is left out. Close the card and it is a button; a switch turns the names off;
  both are remembered. On screens under 750 px tall it waits for the first-visit hints to
  close; under 560 px it starts as the button. The recorder's video leaves both out.
  "Up is higher" is not what the app does: `y` grows downwards, so with height mapped to
  pitch the legend says "Lower down is higher" (1.30 added a `height` trait that goes up). *Check:* `npm run check:legend`: 60,480 hues
  over every scale and root, 0 shown with a note they don't play; at 1440x900, 390x844,
  390x664 and 844x390 the names drawn are all notes an oscillator was sent to, none
  overlap, none sit on silent points. *Found:* the scan reads the whole picture but the
  screen crops it, so on a picture not shaped like the screen a point's name can disagree
  with the colour under it (fixed as 1.50, see 24).

## 15. The look: ChromaGlass's styles and an icon

**Shipped 2026-11-29.** The app takes ChromaGlass's look from its `src/index.css`
`@theme`: ground `#0A0A0B`, surfaces `#111113` / `#18181B`, hairline borders at 8 %
white, Geist and Geist Mono, a violet accent (`#7C4DEB` filled, `#C4B5FD` as text), no
weight above 600, corners of 6 to 12 px, ChromaGlass's slider (dim track, white handle)
and no glows. App.tsx is written in Tailwind's palette, so `src/index.css` remaps it:
`emerald-*` is the violet ramp, the literal slate `#0f172a` panels take the surfaces.
The only App.tsx change is the header logo. The new icon (`public/icon.svg`, PNGs at
512, 192 and 180, source `scripts/icon-gen.py`) follows the OmniBrains icon style: the
split liquid blob with a sound wave meandering off it. **Redrawn the same day** at the
owner's word (no trail, the colours over the brain): now a disc in the OmniBrains
colours, rose to pink on the left and violet to cyan on the right, split by one soft S,
with no ring windows. **Then redrawn again** to say what the app does, scanning a
picture to make sound. After three options, the owner chose to combine two: a colour disc
with sixteen scan points on a formula path and a scan line across it, the point being
read ringed.

Found and fixed on the way, for the phone: the header's tab bar was 631 px wide on a
390 px screen and, centred, lost both ends, so Optical and Mixer could not be reached;
the footer's credits ran off the right edge; the header buttons were 28 to 32 px. The
bars now scroll, the header's volume slider gives way to the Mixer's on a phone, the
credits hide, and the header buttons are 44 px under a finger.

*Measured* by `npm run check:ui` (Playwright, 1440 px desktop and 390 px phone): green
elements across the five panels 256 to 0 (desktop) and 284 to 0 (phone); phone header
and footer controls off screen 5 to 0; phone header buttons under 44 px 15 to 0; icon
none to 200.

The check is in CI since 1.13. The
omnibrains.org page should show the new icon and look; that site's repository is not
reachable from this project.

## 16. Pitch in equal hertz, and the scale only with the sequencer (S1)

**Shipped 2026-11-29.** The voices were spaced in equal hertz
(`baseFreq + (16 − i)·freqRange/16`), so with the defaults the gaps ran from 498 cents
between the two lowest voices to 99 between the two highest, and a trait bent pitch in
hertz too. The scale snapped the scanner only while the step sequencer ran.

Now `src/lib/perceptual.ts` spaces the voices in equal semitones between the same top
and bottom pitches (so every patch keeps its register), traits bend pitch in semitones
(Pitch Mod, 0 to 36), and a new **Pitch & Colour** panel on the Optical tab holds Voice
Spacing (Semitones / Hertz), Snap to Scale (works without the sequencer), Root, Scale,
Snap Strength and Glide (5 to 600 ms, was a fixed 50). Two new patches show it off:
**Color Wheel** (hue picks the note, C pentatonic, slow glide) and **Even Steps**
(a vertical line of voices; lighter is higher, D Dorian).

Found and fixed on the way:

- The **Plasma Storm** patch asks for a `Diminished` scale that did not exist, so
  choosing it (or landing on it from "I'm Feeling Lucky") threw in render and blanked
  the whole page (0 buttons left). The scale is added.
- The evolution timer clamped `freqRange` to 0.1–4 Hz and `baseFreq` to at most 440 Hz,
  so every patch with evolution on lost its spread on the first tick (880 Hz became 4)
  and the high patches fell to 440. Both now drift by a few per cent within their
  sliders' ranges.

*Measured* by `npm run check:pitch` (headless Chromium, OfflineAudioContext + FFT, the
module the scan loop runs): voice gaps 99–498 cents before, 206.6–206.9 after against a
set spacing of 206.8. `npm run check:pitch-app` (the built app, a test card, Play):
Color Wheel's scan pitches 100 % in key; Moonlit Garden without snap 17 %.

## 17. Greys get a hue, hue jumps at red, brightness is the RGB mean (S2)

**Shipped 2026-11-29.** Colour is now read in OKLab: brightness is Rec. 709 luma (pure
green 0.715, pure blue 0.072, both 0.333 before), lightness is OKLab L, saturation is
OKLab chroma. Each voice's hue moves toward its pixel's hue only as far as the pixel's
chroma allows, so a grey keeps the hue it had. In Semitones mode hue is a pitch class
(red is the root), and of the octaves with that pitch class the voice takes the one
nearest where it was, so a hue crossing red glides. Colour Reading (Perceptual /
Classic) keeps the old reading one tap away.

*Measured* by `npm run check:pitch`: pitch jitter on a noisy grey frame (128 ± 2) 162
cents before, 0 after; the largest step on a saturated hue sweep through red 5.36
semitones before, 0.07 after.

*Still to do:* the hue tracker resets when a patch loads but not when the media
changes; the auto wave shape still reads HSL hue. Both checks are in CI since 1.13.

## 18. Order for the sound research

After this PR, in the order the research gives: S4 with item 6 (one headroom PR,
shipped 2026-11-29, see 6); S3
and S11 (defaults, mapping presets, legend: 14d, 14n); item 2 and 14a's safe
expression parser, then S5 (14i); S6 (14j); S8 and S9 (14k, 14l); S7 with 14d; S10
(14m). One PR each, each with its controls and a showcase preset.

*Superseded 2026-11-29 by the roadmap:* S3, S11 and S10 are 1.30 to 1.32; S5 to S9
are packs in 2B.

## 19. Illusions and synaesthesia (S12 to S30)

Proposed 2026-11-29 from a second research pass, and agreed by the owner to build in
full, after the order in 18. The owner also put new work on hold on the same day, so
nothing here starts until that changes. In the roadmap the illusions are the Illusions
pack (2B), built in the web code and unlocked in the apps. Specs, with what the player notices, how to build
it and a check for each: https://claude.ai/artifact/EXqP6Tis1jM8HcqYR1pXEW. The queue,
with the red-team notes, is in the project files at `research/illusion-build-order.md`.

- **Synaesthesia.** S12 a consistency game that builds each player's own colour-to-pitch
  map, S13 bouba/kiki vowels from contour curvature (after 14l), S14 typed text in
  grapheme-colour associations as a source.
- **Auditory illusions.** S15 Shepard voices with hue as pitch class (endless rise), S16
  tritone paradox from complementary colours, S17 continuity illusion (dark regions become
  band noise and the tone seems to carry on), S18 missing fundamental (phantom bass, which
  also helps phone speakers), S19 headphone ghost pitch (Huggins, binaural beats, octave
  illusion), S24 a marker where one melody splits into two.
- **Visual illusions made audible.** S20 waterfall motion aftereffect, S21 lightness
  against its surround (checker shadow), S22 clicks at scan-point crossings
  (stream-bounce, double flash), S23 inverted correspondences and an AV lag slider.
- **Pairs, each shipped as its parent's showcase preset.** S25 barber pole (S15), S26
  drift pattern with a Risset rhythm (S20), S27 Kanizsa triangle (S18), S28 spinning
  silhouette (S16), S29 Necker cube (S24), S30 apparent motion, eye against ear (S22).

**Order:** S18; S15 and S16; S17; S22; S21; S24; S20; S28; S13; S12 and S14; S19; S23.

**Before any of it:** items 3, 6, 7 and 8, plus a voice module beside `App.tsx` (part of
13). The illusions depend on clean releases, headroom and audio-clock timing.

**Found by the red team:**
- Shepard mode needs a scale that contains the tritone, so not pentatonic.
- S22 and S30 need `AudioContext.outputLatency` compensation, because Bluetooth adds 150
  to 250 ms.
- S19 needs wired headphones or earbuds with spatial audio off.
- Headless checks must time S22, S23 and S30 in `OfflineAudioContext`, not on rAF, which
  runs at about 4 fps headless.
- A signal check proves the stimulus, not the perception, so each PR also ships a phone
  page with rendered audio clips for the owner to judge.
- Group the illusions under one menu of presets rather than nineteen panels.
- ChromaGlass is BSL 1.1 since 1.3.0. The owner decided on 2026-11-29 to rewrite, not
  copy, while this repo was MIT: ChromaGlass modules (`flashGuard.ts`, `pitchFine.ts`,
  `chroma.ts`, `picturePalette.ts` and the rest) may be read for ideas, but no ChromaGlass
  code is pasted here. This repo is now under the same BSL terms (item 22), so that
  rule can be revisited; it stands until the owner says otherwise.

## 20. Hugging Face (on hold)

Proposed by the owner on 2026-11-29 and on hold: write nothing for it until the owner
says so. Everything here keeps the app static and free.

- **Models in the browser, opt-in.** Transformers.js runs Hugging Face models on the
  device (WebGPU, else WASM), with no server and no cost. Three uses:
  - *Depth estimation* as the height map for terrain mode (S5), so a photo's near and
    far parts play as hills and valleys.
  - *Segmentation*, so each object in the picture gets its own voice.
  - *CLIP-style tagging* of the picture's mood, to suggest a preset.

  The models are 20 to 100 MB each. They must be off by default and download only when
  asked, with the size shown first, so a phone on mobile data never pulls one unasked.
  Cache them once downloaded, and keep the app working without them.
- **A Hugging Face Space.** Publish the same static build as a free static Space
  beside the Firebase site, as a second place to find it.
- **A dataset, later.** Once the illusion pairs (S25 to S30) ship, publish their clips
  and presets as a small Hugging Face dataset.

## 21. Native apps (started 2026-12-23)

Proposed by the owner on 2026-11-29, to be sold as paid apps, and started on 2026-12-23 as a
full native rebuild on Apple. The order is the roadmap's 2A; what is built is in section 36.

- **One native audio core** in C++, shared by the iPhone, iPad and Mac apps, the AUv3 plug-in
  and later Android, with the same behaviour the Web Audio checks measure today.
- **AUv3 on Mac and iPad**, so it plays inside a DAW or GarageBand as an instrument.
- **Native screens**, SwiftUI on Apple. The web UI is no longer kept inside the apps; the
  browser version goes on as it is, on Web Audio.
- **Size:** roughly 15 to 25 PRs.
- **Licence:** decided 2026-11-29: the whole repository is BSL 1.1 (item 22), which
  reserves selling it as a product to the owner. Code up to `412902d` stays MIT for
  anyone who already has it.

## 22. Licence: MIT to the Business Source License (shipped 2026-11-29)

The owner, the sole author, moved the whole repository from MIT to the Business Source
License 1.1 on 2026-11-29, with ChromaGlass's parameters: licensor `jstevoh
(Chromesthesia)`, an Additional Use Grant that allows any use, performing and charging
for shows included, except offering the work or a derivative to others as a product
(software, hosted service or hardware), Change Date 2030-09-19, Change License Apache
2.0. `LICENSE`, `package.json` (`"license": "BUSL-1.1"`), `README.md` and a new
`LICENSE-HISTORY.md` say so; code up to `412902d` stays MIT for anyone who has it.

- **Private later.** The owner intends to make the repository private after they get
  a new Mac. The visibility is unchanged for now: do not change it without the owner.
- **ChromaGlass code.** Both repos are now under the same terms, so the "rewrite, don't
  copy" rule (items 19 and Beside ChromaGlass) can be revisited. It stands until the
  owner decides.
- **Found:** `src/App.tsx` still opens with an AI Studio template header,
  `SPDX-License-Identifier: Apache-2.0`. It is left alone here because two audio
  threads are editing that file; change it to `BUSL-1.1` in the next PR that touches
  the top of `App.tsx`.

## 23. Menus: cut-off text and hard-to-use controls (shipped 2026-12-06)

The owner asked on 2026-12-06 for the menus to be audited and fixed: "the text gets cut
off and the controls aren't very usable".

**Measured.** `npm run check:menus` (`scripts/menu-check.mjs`, after `npm run build`)
opens Optical, Drone, Seq, Visuals, Mixer, Recording and Perf on a 1440x900 desktop, a
768x1024 iPad and a 390x844 phone, waits for the panels to stop sliding, and counts in
every panel: text cut off by its box, the panel or a line clamp, or a `<select>` whose
choice is wider than it; text under 10 px; text under 45 % white; buttons, selects and
fields under 24 px (mouse) or 40 px (finger; a range counts its height); sliders under
96 px; controls past the panel's edge; and header buttons hidden under an open panel.

| | Before | After |
|---|---:|---:|
| Text cut off or clamped | 73 | 0 |
| Labels under 10 px | 1,329 | 0 |
| Faint labels | 1,352 | 0 |
| Controls too small to hit | 546 | 0 |
| Sliders under 96 px | 81 | 0 |
| Controls past the panel's edge | 2 | 0 |
| Header buttons under a panel | 98 | 0 |

`check:ui` still passes. Before/after pictures: https://claude.ai/artifact/R9J6fVV3uebYwjrDLfKazT

**What was wrong, and the fix.**
- Panels are 480-500 px (260 px in Perf, full width on a phone) whatever the window, but
  their insides used window breakpoints (`sm:`, `md:`, `lg:`), so a desktop squeezed the
  mixer's faders to 43 px and the envelope's sliders to 58 px. Panels are now CSS
  containers (`src/menus.css`) and their insides use Tailwind's `@sm:` (24 rem of
  panel); `lg:grid-cols-4`, `md:grid-cols-2` and `lg:grid-cols-3` inside panels are gone.
- Panels opened over the header from 640 px up, hiding Mixer, Perf and module buttons.
  They now open below it: `src/lib/headerHeight.ts` keeps `--header-h` equal to the
  header's height, which wraps to two or three rows on narrower screens; Perf's fixed
  `top: 72px` uses it too, and so does the Recording popover.
- 130 labels at 5-9 px in `App.tsx` (and 10 in the panel components) are now 10 px.
  Panel text at 20-40 % white is lifted to 50-62 % (about 4.5:1), hovered controls keep
  their hover colour.
- Targets: every button, select and field in a panel is at least 24 px, 40 px under a
  finger; switches are 44x24 and 40 px tall to touch (a transparent border). Active
  voices are a 4x4 grid of 44 px buttons on a phone; sequencer track names sit above
  their steps on a phone (40 px steps instead of 27 px); swing and BPM are wider.
- Text: the patch menu shows the name and puts the description under it; drone preset
  descriptions are no longer clamped to one line; the drone oscillators' ADSR is two to a
  row with full names; panel headers wrap their title and keep their buttons inside.

*Found:* the footer's "I'm Feeling Lucky" wraps to three lines at 768 px (fixed below).
The check runs on every pull request since 1.13.

**The rest of the phone pass (roadmap 1.35, shipped 2026-12-22).** `check:ui` now also
measures a 768x1024 iPad, a real two-finger pinch, every control outside the panels on
both touch screens, the footer's lines and overlaps (also at 1024 and 1280 px), and
whether the header and footer keep moving. `check:menus` asks for 44 px instead of 40 on
touch, sliders included (they were let off at 32), and for fields of 16 px.

| | main | this |
|---|---:|---:|
| A pinch that spreads the fingers three times as wide | page stays at 1x | zooms (to the browser's 5x limit) |
| Panel controls under 44 px, iPad and phone | 686 | 0 |
| Fields an iPhone would zoom in on (under 16 px) | 54 | 0 |
| Controls outside the panels under 44 px, iPad / phone | 2 / 1 | 0 / 0 |
| Lines in the longest footer label at 768 px | 3 | 1 |
| Header and footer style writes in 2 s, nobody touching (desktop / iPad / phone) | 18 / 32 / 74 | 0 / 0 / 0 |

- Zoom: `index.html` no longer forbids it. Two quick taps on a button stay two taps
  (`touch-action: manipulation`). Fields are 16 px on touch, because an iPhone zooms in on
  a smaller one and stays there.
- Sequencer steps are drawn 40 px on a phone, eight to a row as before, and each also takes
  the taps in the gap around it, so a finger has 44 px and no dead space. The check
  measures that by asking the page what is under each point. On a tablet the track's name
  sits above its steps, as on a phone.
- The header and footer drifted by a pixel or two for ever, which redrew their blur on
  every frame. They stay still now.
- The footer's credits give way under 1280 px, so its two buttons fit on one row.

Pictures: https://claude.ai/artifact/6gLJrF6kWh6uS1SF59T1j3

Not covered: a real iPhone or iPad. *Found:* `<main>` breathed by half a
percent and three blurred background layers turned behind the picture, for ever, even when a
picture hides them (fixed with 1.60, section 31). In a video's loop range the
end slider lay over the start one, so the start couldn't be dragged (fixed in section 29). Optical's Voice Activity
bars can be tapped but are 12 px tall; Voice Selection below them does the same at 44 px.
**Every panel was off an iPhone's screen (fixed 2026-12-23).** The owner's first look on a real
iPhone: the Optical panel cut off at the left, no menu usable. One flag, `isPerformanceMode`, meant
both "scan less, this is a weak device" (on by itself for every phone and any computer with two
cores or fewer) and "Perf", the desktop layout of five 260 px panels in slots 270 px apart. So a
phone opened each panel in its desktop slot, and nothing ever switched it off again. Now
`isLightMode` is the lighter scan and `isPerformanceMode` only the layout: chosen with Perf, only
where its five slots fit (1366 px), and ended by Close All. The Perf button hides on anything narrower.

The checks missed it because their phone was a small Chromium window that did not say it was an
iPhone. `check:menus`' iPad and iPhone now do, and it counts panels off the screen (`outside`):

| iPad and iPhone, all panels | before | after |
|---|---:|---:|
| Panels partly or wholly off the screen, or squeezed | 8 | 0 |
| Text cut off | 29 | 0 |
| Controls too small to hit | 128 | 0 |

**A phone's own layout (2026-12-23, roadmap 1.63).** `src/phone.css`, for a screen under 640 px and for
a phone on its side (under 1024 by 500 px). One slim top bar with the transport; the six menus as
tabs along the bottom (on its side, in the top bar); the footer's buttons float on the picture. A menu
opens between the bars, so Stop and the tabs stay in reach, and under 1024 px opening one closes the
others, which used to pile up in the same place. A tab shows a dot while its part is on; the switch
is in its menu. Dynamic screen height and the notch's safe areas are respected.

The scan's canvas takes the shape it is shown at (it was 640x360 stretched over the screen, so
every point on a phone was an oval), and its trails are replaced by a fainter copy of
themselves, by the clock (they were drawn over themselves, which only ever added up). The video loop
bar sits at the foot of the picture, with the cards above it.

`npm run check:phone` (about 45 s) works the built app as an iPhone, with real taps and drags, at
393x660, 320x568 and 844x390: every menu opened by its tab, alone and whole, one control
tapped, scrolled, closed. Before is the app of 2026-12-22:

| | before | after |
|---|---:|---:|
| Menus that pass, of 21 | 0 | 21 |
| Screen under the bars, upright / small / sideways | 39 / 46 / 67 % | 18 / 21 / 15 % |
| A point's height over its width, upright / small | 2.99 / 3.16 | 1 / 1 |
| Picture under the trails after 6 s | 18 % | 5 to 7 % |
| Loop bar above the footer, upright | 174 px | 12 px |

Pictures: https://claude.ai/artifact/MTGbe5gAy7PGhVTJQHYceU

*Not covered:* a real iPhone. The check runs in Chromium that says it is Safari, and since 1.67
in Safari's engine as well (`check:safari-phone`, section 35).

*Fixed 2026-12-23:* `check:phone` failed twice on main. It tapped 500 ms after its own swipe, and on
a slow machine the menu was still gliding, so the tap only stopped it. It now waits until menus stand
still, by watching them. Four copies at once, each slowed 3 times: 3 of 8 runs passed before, 7 of 8 after.

*Fixed 2026-12-26:* `check:phone` failed once on main with "Recording: a control in it does not answer". The page
was right. The check took a button as tappable when the panel around it was what lay at the button's centre, so a
button scrolled just under Recording's 1 px top edge was tapped, and only the edge got the tap. That was so at 6 to 8
exact scroll positions (the first at 148 px), and the check's own swipe ends at 143 to 152 px on a busy machine. Now
the control itself must be there: 0 such positions, on all three screens. Known and left: on its side, Recording has
no switch in view past 687 px; the swipe ended at 337 at the most.

*Fixed 2026-12-23:* `check:filters-step` could take a panel for open while it was sliding away, since on
a phone opening one panel now closes the last. It and `check:scan-under-points` now read the panel button's
`aria-expanded`; new checks should too. Four copies at once: 3 of 4 passed before, 7 of 7 after.

*Fixed 2026-12-23:* `check:legend` stopped a deploy. It listened only for the pitches a voice glides to,
but since 1.59 a voice's first note is set at once, so on a slow machine, where the first frames count,
it called real notes wrong. It now hears both. Four copies at once: 0 of 4 passed before, 8 of 8 after;
with the names drawn a semitone off, all of them are still reported.

## 24. The first visit: one tap to sound (shipped 2026-12-22)

A newcomer used to land on random art with a random patch, silent, and the only way to
hear it was a dim 32 px Play icon in the header. Now a first visit (roadmap 1.26) opens on
a picture that is always the same, under one "Tap to play"; a tap anywhere on the picture
starts it. Three hints follow: tap the picture to scan there, play your own photo or video
(opens the file picker, and the new picture plays straight away), get a new picture and
sound. Once something has been played on the device, later visits open as before.

- `src/firstRun/demoPicture.ts` draws the picture, dusk over a lake, on a canvas: ours, so
  no rights to clear, and nothing to download. It is drawn in the screen's own shape.
- `src/firstRun/firstLight.ts` is its patch, "First Light", also last in the patch list:
  the points stand in a row and rise and fall as a wave, hue picks a note in C pentatonic,
  and the dark is silent. The drone and sequencer are off but loaded with sounds in the
  same key (Warm Embrace, Gentle Cascade), so their buttons have something to play.
- `useFirstRun.ts` and `FirstRun.tsx` hold the steps and the screens. A `first_run`
  analytics event says whether the demo was played and how the hints were left.

**Fixed on the way: tapping the picture did nothing.** The app has always had code to move
the scan to where the picture is clicked, and to pull the points towards the mouse, but
`<main>` lay over the picture and took every click. It now lets them through. The pull is
for a mouse only: a phone reports its last tap as a mouse that never leaves.

Check: `npm run check:first-run` (built app, fresh browser, about 40 s; run it alone, as it
times the first sound). Desktop 1440 px and phone 390 px:

| | main | this |
|---|---|---|
| "Tap to play" on the picture | none | 64 px tall, on screen at both widths |
| One tap in the middle of the picture | no audio context, silent | running, peak 0.37 desktop, 0.37 phone |
| Tap to first sound (headless) | never | 1149 ms desktop, 259 ms phone |
| Scanned picture cropped off the screen | 38% desktop, 54% phone | 0% |
| Tap a quarter of the way across: points' centre | not moved there (0.52 desktop, 0.95 phone) | 0.27 at both widths |
| Hints | none | 3, uncut, between header and footer, 48 px targets on the phone |
| Own file from the hint | n/a | plays without another tap |
| Next visit | n/a | no first-run screen |

*Found:* the app scans the whole picture but crops it to fill the screen, so on any picture
of another shape the points are drawn away from the colours they play, worst on a phone
(54% of a square picture is off the screen). The demo avoids it by its shape. Fixed below.
Uploading from the Optical panel stopped the player, so the new picture was silent until
Play (fixed with 1.64, section 31).

**Demo pictures and videos, shipped 2026-12-22 (roadmap 1.41).** The app's own art was already
drawn by its code (the first visit's lake, the art behind I'm Feeling Lucky), so there was
nothing to replace, but a visitor with no picture to hand could hear only those. The Optical
panel now has eight demos under its inputs, each opening with the patch it was made for and
playing at once:

| Demo | Kind | Patch | Why the two fit |
|---|---|---|---|
| Lake at Dusk | picture | First Light | the first visit's |
| Rose Window | picture | Temple Metal | dark lead between the panes, so each pane is struck |
| Night City | picture | Ladder Steps | lit windows are the notes of a sixteenth line, walls its rests |
| Meadow | picture | Glass Strings | a flower under a point is a pluck |
| Aurora | picture | Bowed Horizon | wide soft colour for held notes that slide |
| Lanterns | video, 12 s loop | Music Box Weather | small lights far apart, a bell for each |
| Koi Pond | video, 12 s loop | Low Gate Garden | a fish passing under a point is a soft knock |
| Lava Lamp | video, 12 s loop | Slow Voltage | blobs meet and part, chords open and close |

- `src/demos/pictures.ts` and `films.ts` draw them, so they are ours. A picture is drawn on
  the device in its screen's shape and downloads nothing. A video is H.264 with no sound track,
  filmed from `films.ts` by `scripts/demo-films.mjs`, upright and wide; one file is fetched, when
  it is picked, and kept whole in memory so it loops without the network.
- On a phone the panel steps aside for the picture. A video that can't be fetched says so and
  leaves what was playing.
- `MEDIA.md` lists every picture, video and sound file in the repo with where it came from.

Check: `npm run check:demos` (about a minute): the media list, the video files, a minute of
each demo scanned by its patch with the app's own colour, pitch and formula code, and every
demo picked in the built app at 1440 px and on a 390 px phone.

| | main | this |
|---|---|---|
| Pictures and videos to pick in the app | 0 | 8 |
| Media files without a noted source | 9 of 9 | 0 of 15 |
| Added to the first load, gzipped | | 7 KB of code in its own chunk, no media |
| A video, when picked | | 424 to 629 KB |
| Different notes in a minute, each demo | | 9 to 22 |
| Longest silence | | 2.8 s (Koi Pond, wide) |
| Loudness of each, 30 s through Export WAV, upright and wide (presets aim at -22 LUFS) | | -26.0 to -19.2 LUFS, peak 0.48 |

*Found:* on a phone the points' light trails cover much of a bright picture within a few
seconds. Seen on a real iPhone since; they never faded (fixed with 1.63, section 23).

**The colour under each point, shipped 2026-12-22 (roadmap 1.50).** The scan reads only the
part of the picture that `object-cover` leaves on the screen (`src/lib/shownPart.ts`), for
pictures, video and camera, and reads a still picture again when the screen turns or
resizes. Recordings crop the picture to their own shape and used to stretch the points over
it. While the visuals are recorded the live picture now takes the recording's shape, as
large as fits the screen, with plain dark around it: every point is in the file, over its
colour, and the screen shows what is recorded. Loading a picture while recording no longer
changes the recording's size.

*Check:* `npm run check:scan-under-points` (built app, about 1 min): pictures whose colours
say where in the picture they are, so the pixels scanned and a screenshot can be compared.
Distance on screen from a point to the colour it plays, mean / worst:

| | main, desktop | this, desktop | main, phone | this, phone |
|---|---|---|---|---|
| Square picture | 133 / 243 px | 4 / 8 | 113 / 205 px | 2 / 5 |
| Wide picture | 153 / 274 | 4 / 9 | 384 / 688 | 3 / 3 |
| Tall picture | 591 / 1071 | 5 / 14 | 11 / 21 | 3 / 4 |
| Tall picture, screen turned | 151 / 274 | 6 / 9 | 382 / 688 | 1 / 8 |
| Landscape video | 39 / 100 | 5 / 19 | 275 / 518 | 5 / 9 |
| Portrait video | 412 / 754 | 6 / 21 | 21 / 43 | 3 / 10 |
| 4:3 camera | 42 / 81 | 6 / 10 | 182 / 331 | 3 / 6 |
| Portrait camera | 252 / 459 | 5 / 9 | 59 / 109 | 3 / 4 |
| Recorded, landscape (px of the video) | 137 / 251 | 4 / 7 | 137 / 251 | 4 / 8 |
| Recorded, portrait (px of the video) | 209 / 376 | 4 / 8 | 209 / 376 | 4 / 8 |

The points' area and the recording's frame are the same in all four recordings (100 % each way).

What is left is the 8-bit colour steps and the scan's 320 x 180 pixels.

## 25. The app opens as it was left (shipped 2026-12-22)

Every visit after the first opened on a random patch, drone and sequencer, and the volume
and every other slider went back to its default. Now (roadmap 1.27) it opens on the patch,
panels' settings, look, volume and recording choices the last visit left, stopped, with a
new generated picture. First Light opens on the demo picture it was made for.

- `src/patch/patchFormat.ts` is the saved format: `{ app, version, data }`, with a reader
  for each field. A field that is missing or makes no sense is left out and the rest loads;
  numbers are brought into range; presets are kept by name. A `Patch` is the sound and the
  look; `Settings` (volume, limiter ceiling, scan overlay, recording) stay on the device.
- `src/patch/deviceStore.ts` writes it, once a second if something changed and when the page
  is hidden or left. A first visit saves nothing until it has played, so it stays a first visit.
- `loadPatch` in `App.tsx` hands a patch to the app. The effect lists and wave shapes moved
  to `src/lib/choices.ts`, so the format checks against what the menus show.
- Not remembered: the picture (1.28 can carry one), playing, mute, and "Perf", which can only
  be switched off by a reload.

**For 1.28 and 1.33.** Formulas are saved as text and parsed, never run as code (1.23), so a
patch may come from anyone. A partial patch leaves the other fields as they are, so load one
over the defaults (`openPatch`, item 30). Loading while the sound runs must also rebuild the effects, as
`applyPatch` does.

Check: `npm run check:remember` (built app, about 30 s), desktop 1440 px and phone 390 px,
every slider and menu moved and then an immediate reload:

| | main | this |
|---|---|---|
| Controls that read as they were left | 44 of 384 desktop, 45 of 384 phone (before the Rack) | 389 of 389 desktop, 386 of 386 phone on a Rack patch |
| Shipped patches and presets unchanged by the format | n/a | 86 of 86 |
| Damaged, other-version or refused storage | n/a | opens and plays, no page errors, good fields kept |

## 30. Your patches: saved by name, and as files (shipped 2026-12-22)

Roadmap 1.28. A sound could be left and found again (1.27), but not kept beside another or
sent to anyone. "Your patches", under the shipped patches in the Optical panel, saves the
whole sound and look by name on the device, opens and deletes them (with Undo), and writes
and opens a file, with the picture in it if the player ticks the box.

- `src/patch/patchFile.ts` is the file: the format of item 25 with a `name` and an optional
  `picture`, called `Name.chromesthesia.json`. Opening one is reading a stranger's file:
  4 MB at most, every field through its reader, the formulas parsed (1.23) and tried the way
  the scanner tries a typed one, the picture only as JPEG data, never an address. What makes
  no sense is left out, and the panel says how many settings that was.
- `src/patch/library.ts` keeps the list (`chromesthesia.patches`, about 9 KB a patch, 200 at
  most). The crash screen's Start fresh leaves it alone. The list holds no pictures: a
  browser gives a site about 5 MB.
- `openPatch` in `App.tsx` loads over the defaults, so a patch that leaves settings out does
  not keep the last one's, and builds every effect afresh, so it can be opened while playing.
- The volume, limiter ceiling and recording choices belong to the device, not the patch.

Check: `npm run check:patch-file` (built app, about 40 s), playing, every slider and menu
moved, saved, moved again, then opened. Main could do none of this, so there is no "before":

| | desktop 1440 px | phone 390 px, a Rack patch |
|---|---|---|
| Controls that moved away in between | 338 of 386 | 348 of 384 |
| Opened from the list: read as they were saved | 386 of 386 | 384 of 384 |
| The file opened in a browser that never saw the app | 386 of 386 | 384 of 384 |
| Its picture, at the size the scanner reads, off by at most | 2.8 of 255 | 3.3 of 255 |
| File size with the picture | 126 KB | 93 KB |

All 154 shipped formulas open. Nine damaged, oversized, other-version or hostile files are
refused or lose only the bad parts, and call nothing outside. Not tried on a real phone.

## 34. A patch in a link (shipped 2026-12-22)

Roadmap 1.33. "Share a link" in Your patches opens a phone's share sheet, or copies the link;
where the browser allows neither it shows the link to copy. Whoever opens it gets the sound
and the look on the demo picture, behind one "Tap to play".

- `src/patch/patchLink.ts`: `#patch=1.<letters>z`, the values of item 25's format in a fixed
  order without their names, deflated. It is all after the `#`, which a browser does not send
  to the server. **Links live for years: `ORDER` and `NESTED` only grow at their ends.** A
  setting added to `PATCH` and not to `ORDER` fails the typecheck, and
  `scripts/fixtures/patch-link-1.json` is a link from the first day that must open the same.
- A link may come from anyone, so it goes through item 30's readers, with 16,000 letters in
  and 64 KB out at most. The final `z` shows that it arrived whole.
- `src/patch/useLinkedPatch.ts`: the address keeps the patch until the sound is being
  remembered, then turns plain, so a reload opens what the player left. The sound a returning
  player had goes to Your patches as "Before ..." first.
- The picture doesn't travel; a file (item 30) can carry one.
- Safari before 16.4 can neither make nor open a link, and says so.

Check: `npm run check:patch-link` (built app, about 45 s). Main has no links, so there is no
"before", but for the letters, which a link of the plain format would need:

| | desktop 1440 px | phone 390 px, a Rack patch |
|---|---|---|
| Letters in the link, every slider moved (plain format, deflated: about 2,200; a chat message holds 2,000) | 1,276 | 1,108 |
| Controls that read as they were sent, in a browser that never saw the app | 413 of 413 | 411 of 411 |
| Taps to sound | 1 | 1 |
| Requests that carried any of the patch | 0 | 0 |

Nine cut, damaged, oversized or other-version links are refused with a reason, one of them
unfolding into 50 MB; a hostile one keeps only the values that make sense. Not tried on a real
phone or through a real chat app.

## 26. A crash leaves a message, not a blank page with the sound on (shipped 2026-12-22)

Roadmap 1.24. *Measured on main:* an error in a render removed the whole page, and with it
the Stop button, but the oscillators held their last chord at full level and the camera
stayed on until the tab was closed.

- `src/crash/CrashBoundary.tsx` goes round the app and shows `CrashScreen.tsx`: what
  happened, Reload, and Copy details (a text box to copy from if the browser refuses).
- `src/crash/useReleaseOnUnmount.ts` closes the audio context and stops the camera when the
  app goes. Closed, not suspended: the next tap would resume a suspended one (item 8).
- `src/crash/crashLog.ts` keeps the last five crashes in this browser (localStorage
  `chromesthesia.crashLog`), with errors outside a render too: the scan loop, a timer, a
  promise. The same error again only adds to its count, up to 50, so a broken loop can't
  push the others out. Analytics gets an `app_crash` event with the kind and the error's
  type, never its message, which may quote a formula.
- Once the app keeps its sound between visits (1.27), a saved sound could crash it on every
  load. When there is one, the message also has Start fresh, which forgets it and the settings.

Check: `npm run check:crash` (built app, about 15 s). It plays, turns a fake camera on, makes
the Mixer's render throw and opens it, at 1440 px and by touch at 390 px:

| | main | this |
|---|---|---|
| On screen | blank page | "Chromesthesia stopped", two 48 px buttons |
| Sound, before and after the crash | −14.0 to −14.7 dB, −11.6 to −10.8 dB on the phone | −16.0 and −19.2 dB to digital silence, a tap later too |
| Camera | still on | off |
| Reload from the message | n/a | the app is back, the log still there |
| Errors outside a render logged | 0 of 3 | 3 of 3, the app stays up |
| Storage refused | blank page | the message |
| With a saved sound | n/a | Start fresh forgets it, and the app is back |

*Found:* a recording in progress was lost in a crash. It is saved now (1.57, section 31).

## 27. The Rack: voices built like modular ones (shipped 2026-12-22)

The owner asked for sounds that can rival a Eurorack. Every scan point was one oscillator
through one filter, whose tone never moved during a note, so the character had to come from
the effects. The Rack (roadmap 1.51) is a second set of voices for the same sixteen points.
A patch chooses it; every older patch plays its oscillators as before.

- `src/rack/voices.ts`: four instruments. **Fold**, a sine with FM folded over on itself,
  closed by a low pass gate whose level and tone fall together. **Ladder**, two saws and a
  sub through a four-pole filter that saturates inside. **String**, plucked, or bowed with
  Hold. **Bell**, twelve modes from harmonic bars to plate metal. Each voice drifts slowly.
- `space.ts`: a tape-like echo and an eight-line reverb that moves, with an octave shimmer.
- `striker.ts` decides when a point plays a note: when its gate opens or its note changes.
  Notes that land together can roll (Strum).
- A second instrument can hold a **bed** under the others, played by the four lowest points.
- It is plain TypeScript in one audio worklet (`rack.worklet.ts`), loaded when a patch first
  asks for it. Where it can't load, the oscillators play.
- `patches.ts`: eight showcase patches, first in the patch menu. The panel is Optical
  Settings, Rack.

Checks: `npm run check:rack` (Node, about 20 s) and `npm run check:rack-app` (built app,
about 65 s).

| | measured | limit |
|---|---|---|
| Tuning, 55 to 880 Hz, every instrument | 5 cents off at most | 6 |
| Start of a note against when it was asked for | 0 samples | 1 |
| Loudness of the eight patches | 4.4 LU apart | 7 |
| Six seconds after every gate closes, some before their rolled strike | silent (-20 to -27 dB before the fix below) | -80 dB |
| Sixteen held voices with all effects | 7 to 12% of a core | 50% |
| Crackle over 12 kHz in the held patches, against the sound | -62 dB or lower | -60 dB |
| In the app, against First Light | from level to 8 dB quieter | 9 dB |

**Fixed after shipping: notes that stuck.** Strum delays a strike by up to 0.7 s, and a gate
that closed in that time was heard before its own strike, which then held the note for ever
on patches with Hold (found by the MIDI work, 14b). A point's events now never overtake its
waiting strike.

**The drone and the sequencer (roadmap 1.52).** Each of their voices can take a Rack
instrument as its wave. `bank.ts` has four Rack voices with an output each, and `section.ts`
puts each in its oscillator's place, so the volume, ADSR, filter, pan, LFO and effects that
shaped the oscillator shape it too. The section's echo and reverb come after its effects. They
are the section's own, not the scanner's: a Classic patch has none to share. In the drone a
note is held (strings bowed, bells rubbed) and follows a moving pitch; in the sequencer each
step strikes, and a louder step also opens the voice. A Rack drone turns off the sub and the
reverb send left on from before, and an LFO that came with one drone preset now goes with it
(a deep one left the next preset silent for seconds at a time). `sections.ts` has the presets: Slow Tide, Bowed Cathedral,
Warm Voltage, Singing Bowls, Whole System; West Coast, Night Drive, Harp and Tide, Kalimba
Rain, Temple Clock. One touch in either panel gives all four voices an instrument. A silent
space now costs nothing. Check: `npm run check:rack-sections-app` (about 100 s), and the
last part of `check:rack`.

| | measured | limit |
|---|---|---|
| Rack drones against the mean of four plain ones | from 0.7 dB louder to 1.0 quieter | 4 dB |
| Peak of a Rack drone on its bus, Drone Gain at 100% | 0.74 at the loudest moment in 8 hours of each (1.74) | 0.75 |
| Rack sequences against the mean of five plain ones | within 0.7 dB | 4 dB |
| The section with the Rack unplugged (are its oscillators silent?) | silent | -60 LUFS |
| Held notes bent by the LFO or moved to another pitch | 3 cents off at most | 6 |
| A Rack drone and a Rack sequence exported, against the same recorded live | 0.0 dB, no octave over 0.1 dB off | 3 and 6 dB |
| Four held voices | 1.5 to 2.1% of a core | 25% |

**Too loud after a while (roadmap 1.71, shipped 2026-12-25).** The Rack drones change by themselves,
and the check heard 3 s of each, so it failed by chance and mostly missed the peaks.
`npm run check:rack-drones-peak` (a minute) plays each for 5 minutes through the app's own modules,
faster than they sound; `node scripts/rack-drones-peak-check.mjs 30` was used to choose the trims.
`check:rack-sections-app` now hears 16 s of each, live.

| Drone | Peak in 30 min, before | After | Trim, dB | LUFS |
|---|---|---|---|---|
| Bowed Cathedral | 1.06 | 0.71 | 7 → 3.5 | -25.5 → -29.0 |
| Wandering Voltage | 0.94 | 0.71 | 7 → 4.5 | -25.2 → -27.7 |
| Whole System | 0.87 | 0.73 | 7 → 5.5 | -26.1 → -27.6 |
| Singing Bowls | 0.81 | 0.72 | 7 → 6 | -25.6 → -26.6 |
| Slow Tide | 0.74 | 0.74 | 7 | -25.9 |
| Warm Voltage | 0.72 | 0.72 | 7 | -26.9 |

The middle one of the plain drones is at -27.4 LUFS, so the four are still among them.

*These levels were still too loud, since 30 minutes from one start are one throw of the dice: [1.74](plan/1.74.md) has today's levels
and how the check now finds the loudest moment every time.*

In an export (1.42) the bank runs between the render's frames, and the echo and reverb is the
same worklet with its settings given up front. A saved patch (1.27) keeps the two
panels' dials and the new waves. The Rack's drones have their level in 1.55's list.

**Cables (roadmap 1.53).** Up to four moving voltages patched to a dial, in all three Rack
panels: the light under a point (in the sequencer, the step's level), how high its note is, a
random voltage that glides, or one that jumps on a clock. They reach Timbre, Tone, Decay, Body,
Hold, Space, Shimmer and Echo, either way up. `cables.ts` gives each voice its own voltages, so no
two move together; with none plugged in the settings pass through untouched. The drone's and the
sequencer's echo and reverb hear no single note, so only the random voltages reach them. A dial
moved by hand or by a cable used to jump once a block and clicked: a voice's timbre and body
and the space's three sends now glide. A saved patch keeps its cables; older ones have none.
Three scanner patches (Krell Garden, Weather Machine, Wind Harp), a drone (Wandering Voltage) and
a sequence (Random Walk) are built on them. Checks: the last part of `check:rack`, and the
panels in `check:rack-app` and `check:rack-sections-app`.

| | before the glide | now | limit |
|---|---|---|---|
| Loudest click over 12 kHz, a stepped voltage on Fold's Timbre (-99 dB with the dial still) | -53 dB | -108 dB | 3 dB over the dial held still |
| The same on Space (-83 dB still) | -40 dB | -85 dB | the same |
| Sixteen voices with four cables | | 12.0% of a core, 11.5 without | 50% |
| Two voices' random voltages, how alike | | 0.11 of 1 at most | 0.6 |

*Overlaps:* 1.29 (the preset browser) should group patches by Rack instrument; the menu has
the two groups Rack and Classic until then. 1.32 (fewer, clearer voices): the Rack patches
already use 2 to 7 of the 16 points, so that line is mostly about the Classic patches; the
control works on both. 2.44 has the Rack's DSP free of Web Audio to start from.

## 28. Nothing is counted without a yes, and a privacy page (shipped 2026-12-22)

Roadmap 1.39. Google Analytics used to load, set its cookie and send events as the page
opened, asking nobody. It is kept, with consent, to answer whether anyone uses the app.

- `src/consent/` holds the answer (localStorage `chromesthesia.analytics`, `yes` or `no`) and
  the question, a small card along the bottom of the picture with No and Yes alike. It comes
  once the first visit's hints are closed, never over "Tap to play", and holds nothing up. A
  browser that sends Global Privacy Control, or refuses storage, is not asked or counted.
- `src/lib/firebase.ts` is loaded only after a yes, so Firebase (63 KB) no longer loads for
  everyone. Ad storage, ad signals and Google signals are refused, and the page's address is
  sent without its query or hash, where a shared patch (1.33) will be.
- `public/privacy.html`, linked from the footer and the card, says what stays on the device,
  what is sent and what any website sees. Its button stops or allows counting, in an open app
  too; stopping deletes the cookie. A change to what is sent goes on that page as well.
- *Fixed on the way:* `session_config` was lost when the audio started before Analytics had
  loaded; it now waits.

Check: `npm run check:consent` (built app, Google's hosts answered by stand-ins, about 30 s),
at 1440, 768, 390 and 360 px:

| | main | this |
|---|---|---|
| Requests to Google Analytics before any answer | 3 | 0 |
| After a No and a reload | 5 | 0 |
| With Global Privacy Control on | 3 | 0 |
| Ad use refused, address without query and hash | no | yes |
| After "Stop counting": more events, cookies left | no such button | 0, 0 |
| Privacy page | none | 308 words |

Visitor numbers from this date count only people who said yes, so they are lower than before
and not comparable.

*Found, since fixed (1.34):* the fonts came from Google Fonts, which saw every visitor's
internet address. They ship with the app now.

*Contact, 2026-12-23:* the owner chose ChromaGlass's details, so the page names Plum Tree Art
LLC and support@chromaglass.art, and `check:consent` fails without them or with any other
address (main: none on the page).

## 29. Labels, keyboard and contrast (shipped 2026-12-22)

Roadmap 1.36. `npm run check:a11y` (`scripts/a11y-check.mjs`, after a build, about 40 s)
opens the first visit, a video of one's own, the guide, every panel, the Mixer with MIDI
connected, and Perf, on a 1440 px desktop and a 390 px phone, each by keyboard. Names come
from the browser's own accessibility tree; see-through grounds are judged against the worst
picture that could be behind them.

| Summed over 21 screens | main | this |
|---|---:|---:|
| Controls a screen reader announces with no words | 644 | 0 |
| Controls with the same name as another in their group | 129 | 0 |
| Lit buttons and switches that don't say they are on | 176 | 0 |
| Things only a mouse can work | 246 | 0 |
| Focus that shows nothing, or a cut-off ring | 464 | 0 |
| Tab stops hidden behind a full-screen panel | 108 | 0 |
| Text under 4.5:1, icons under 3:1 | 85 | 0 |
| Panels that don't take the focus, close on Escape or give it back | 31 | 0 |

- **Names.** Every button, slider, menu and field in `App.tsx` has an `aria-label` that
  contains the words on it, and says whether it is on (`aria-pressed`, `role="switch"`,
  `aria-expanded`). Effects and voices are in named groups. A new control needs the same,
  or the check fails.
- **Panels** (`src/a11y/PanelKeys.tsx`, the first child of each): focus moves in on
  opening, Escape closes, focus goes back to the button. On a phone, where a panel covers
  the page, Tab stays inside it.
- **Keys** (`src/a11y/keys.ts`): Space played or stopped the app whatever was in focus, so
  no button outside a panel could be pressed with it. A button reached by Tab keeps its own
  Space; after a mouse click Space is still play and stop. Sequencer steps take Enter and
  Space, and so do Upload and Live Camera, which were plain boxes.
- **Focus ring** (`src/a11y/a11y.css`): white with a dark line inside it, drawn within the
  control, because bars and panels cut off what sticks out.
- **Contrast:** the header's and footer's greys, the Stop icon, the guide's small type and
  the video's loop bar.
- **Loop range:** each end is caught by its own handle. Dragging the start to 30% used to
  move the end to 29%.

Pictures: https://claude.ai/artifact/6AEgcA3cbYiFQapw1SBSjX

Not covered: a real screen reader (VoiceOver, NVDA) on a real device. Sliders that run from
0 to 1 are read as "0.35", not "35%". *Found:* nothing answered to the
system's "reduce motion" setting, and the background kept turning (fixed with 1.60, section 31).

## 31. Small bugs the other work came across (shipped 2026-12-22)

Each was noted by another piece of work and left. All were still there on main:

- **Reset (1.56).** It set back a handful of values. The drone kept the last patch's voices,
  filter and effects, the scanner its Rack voices, effects, formula and envelope, and the Step
  Sequencer went on. It now does all that the panel's "Reset Optical Synth to Defaults" does,
  which also puts back the steps, tempo and key a patch sets, and the same for the drone
  and its Rack voices' dials (`src/audio/droneDefaults.ts`). The drone sequencer's pattern stays: it may be the player's own.
  *Found here:* with the picture gone, the scanner went on playing its last pixels under
  whatever was started next. And Reset put back the
  Horizontal Scan, whose points never change height: with height as the note (Natural, 1.30)
  that held sixteen notes for good. It is Sine Wave Cascade now, which moves up and down.
  The bare settings Reset leaves have a trim of their own now, as the patches do (1.55): they
  played 13 LU under them.
- **Recordings (1.57).** The record button's own setting was "Video", which has no sound. It is
  "Both" now, and Video says that it records the picture only. When the app crashes, the
  recording is stopped and saved before the sound is let go, and the crash message offers the
  file again (`src/crash/rescuedTake.ts`), in case a browser won't download it untapped.
- **Uploaded videos (1.58)** show their first frame and wait for Play.
- **The first note (1.59).** Its level was put right by 1.07, but each voice still slid in from
  the browser's default pitch, filter and pan. A new voice now starts where the picture says.
- **The background (1.60).** Its three layers turned under a picture, where only a tint of them
  shows. They hold still there, move when the page is empty, and never move when the system asks
  for less motion. They are CSS now (`src/components/Backdrop.tsx`), not script on every frame.
  The page's middle no longer breathes by half a percent.
- **Drive, Fuzz and Crush (1.61).** Their clean sound now goes through shapers of the same kind
  that only draw a straight line, so it is as late as the distorted one and the two add up. (The
  mix can't go inside the curve, as in Broken: Tone filters only the distorted half.) They are
  built in `src/audio/effectNodes.ts`. The seven patches with Drive at half mix get back 2.6 to
  2.9 dB that was being cancelled, on a chord through Drive alone; six of their trims (1.55) are
  measured again, Volcanic Ash's from 9.5 to 6 dB.

Check: `npm run check:small-bugs` (built app, 1440 px and by touch at 390 px, about 1 min):

| | main | this |
|---|---|---|
| Drone after Reset: sound beside its four plain sines | 6.5 to 7.8 dB over them | 62 dB under |
| Those four sines, loudest to quietest | 22 to 25 dB apart | 0.1 dB |
| Scanner after Reset, over three pictures (patches: -22) | -35.3 LUFS | -22.0 LUFS |
| Scanner sliders Reset leaves (or that vanish with the effects) | 13 or more | 0 |
| Record button's file | no sound | -17.6 and -20.4 dB |
| 4 s recording when the app crashes | lost | 4.0 s saved |
| Uploaded video before Play | 2.3 s in | 0 s, first frame showing |
| First note's pitch, 40 to 100 ms in | 190 to 201 cents flat | 0 |
| Layers moving behind a picture; with less motion asked for | 4 of 4; 4 of 4 | 0; 0 |

`npm run check:dead-sliders`, with the clean and the distorted sound equally loud, 110 to
3520 Hz, the most of a sine that the two cancel: Drive 19.3 dB before, 0.2 after; Fuzz 18.3 and
0.4; Crush 25.3 and 0.0. At 100 % Mix all three are the old sound (within -112 dB).

Pictures: https://claude.ai/artifact/SR28jjt83nPuTq7rPomRgw

**From testing phase 1 as a whole, shipped 2026-12-23 (roadmap 1.64).**

- *A picture uploaded while playing* from the Optical panel stopped the player. It is played at
  once now, as a demo is. Uploaded while stopped it waits, and a video still waits for Play (1.58).
- *Scanning Presets* said "Horizontal Scan" for all 50 patches, and none of them uses it: each has a
  path of its own. The menu now says "Custom path" unless the formulas are really a preset's.
- The drone's "Drone Saturation" label ran into its number on a phone; its letters sit closer now.
  The Seq panel's Shift+Click hint is hidden on a touch screen, which has no Shift.

*Measured* by two new parts of `npm run check:small-bugs`, `picture` and `path`:

| Desktop / phone size | before | after |
|---|---|---|
| Level 2 s after uploading a picture while playing (-18 dB before it) | silent / silent | -17.9 / -19.5 dB |
| Path shown for the opening patch | Horizontal Scan | Custom path |

**The second pass, once 1.18 to 1.22 were in, shipped 2026-12-23 (roadmap 1.66).** The first visit,
the menus, a video, recording and Perf were gone through again at 320, 360, 390, 768, 1024 and
1440 px and on a phone's side. Two leftovers, both on a phone:

- The app's name ran under the Stop button while recording, by 33 px at 390 px. It gives way to the
  recording clock now, and shows from 393 px up when not recording.
- The video loop bar's "Video Loop Range" and "Route Audio to Effects: OFF" each took two lines.
  They read "Loop" and "Effects: OFF" there; a screen reader still hears the whole label.

*Measured* by a new part of `npm run check:small-bugs`, `bars`, at seven widths from 320 to 430 px:
the name's smallest gap to Stop was -33.2 px and is 5.8; the loop bar's words took 2, 2 and 1
lines and take 1, 1 and 1.

*Looked at and left:* tape hiss with nothing playing (it is what the Cassette effect is, and Stop
silences it); the Voice Activity bars (12 px to tap, but Voice Selection under them does the
same). *Not tried on a real iPhone:* the waiting video's first frame, which Safari draws only
when the address names a time, so it does.

## 32. The preset browser (shipped 2026-12-22)

Roadmap 1.29. The presets were in three places (a menu in the Optical panel, two lists far
down the Drone and Seq panels), and the 14 drone scenes in none: only a random start or the
first visit's Drone button ever played one. "Presets", first in the top bar, opens them all in one panel, on
the left so that a sound's own panel can be open beside it, and over the whole of a phone.

- One tap plays a preset, also from a stopped app. A patch starts alone, as before; a drone,
  a scene or a sequence joins it, and a second tap switches it off. The last line says what is on.
- The kinds are All, Patches, Drones, Scenes, Sequences and Yours (1.28's saved patches).
  Patches stand under their Rack instrument, or as Classic in steps or free-flowing. Search
  looks in names, descriptions, headings and instruments. "Browse all" in the Optical, Drone
  and Seq panels opens it on that kind.
- A star keeps a favourite on the device (`chromesthesia.favourites`, a list of ids such as
  `drone:Slow Tide`; renaming a preset loses its star). They stay out of patches and links.
- `src/browser/catalogue.ts` reads the lists in `src/presets/`, so a new preset is listed
  with nothing more to do. A new kind of preset needs a line there.

*Found and fixed:* a drone picked after a scene kept the scene's volume, bass, room, LFO and
saturation. The first visit's waiting drone is a scene, so this was every newcomer's first pick.
A preset's saturation also stayed for the next one, and a scene's swing for the next sequence.

Check: `npm run check:browser` (built app, about 50 s). `check:a11y`, `check:menus` and
`check:ui` open the panel too, with 0 findings.

| | before | after |
|---|---|---|
| Shipped presets a player can pick by name | 82 of 96 | 96 of 96 |
| Deep Space picked on a first visit: volume, bass, room, LFO, saturation (its own: 0.5, 0, 0, 0, 0) | 0.4, 0.2, 0.7, 200, 0.1 | 0.5, 0, 0, 0, 0 |
| Every preset tapped is the one shown on | no browser | 96 of 96 |

Not tried on a real phone.

## 33. Silent on an iPhone (shipped 2026-12-23)

The first report from a real iPhone (2026-12-22): the app played, unmuted, with its points
moving and no "Sound paused" notice, and nothing was heard. The likeliest cause, not yet
confirmed on that phone, is silent mode: iOS mutes Web Audio in it unless the page sets
`navigator.audioSession.type` to `'playback'` (Safari 16.4 and later), and nothing here did.

**Shipped (roadmap 1.62).**

- `createAudioContext()` in `src/audio/audioSession.ts` sets it before it makes the context.
  The cost: music from another app stops when this one starts.
- Such a session is for output only, and Safari may refuse a capture under it. `openCamera()`
  then lets go of it, asks again and takes it back. Use it for any new camera or microphone.
- "No sound?", in the first hints and the footer, opens a card (`src/components/SoundCheck.tsx`)
  that names the first cause it finds: stopped, muted, paused by the browser, its clock stuck,
  a broken signal, a silent picture, or else the device. Its figures and build name fit in one
  screenshot, and a test tone goes straight to the speakers, past the app's own audio.
- On a phone the footer's guide button now reads "Guide", to make room.

Check: `npm run check:silent-mode` (built app, phone and desktop, about 25 s). Chromium has no
silent mode, so the check plays WebKit's rule: sound is heard only in a `'playback'` session.

| Silent mode on, one tap on "Tap to play" | main | this fix |
|---|---|---|
| Peak made / heard, phone | 0.23 / 0 | 0.25 / 0.25 |
| Peak made / heard, desktop | 0.25 / 0 | 0.23 / 0.23 |
| Causes the card names, of the 5 staged (phone and desktop) | no card | 5 and 5 |
| Camera refused under `'playback'` | not applicable | opens on the second ask, session back to `'playback'` |

*Confirmed 2026-12-23:* the owner hears it on the iPhone that was silent. Whether that phone was in
silent mode was not asked, so the cause stays the likeliest one. Not covered: Safari before 16.4,
which silent mode still mutes.

## 35. The checks in Safari's engine (shipped 2026-12-23)

Every check ran in Chromium, and the first real iPhone had no sound and unusable menus while all
were green. Two now also run in WebKit, the engine under Safari, in Playwright's build of it for
Linux (roadmap 1.67). **It is not an iPhone:** it has no silent mode, no iOS audio session, no
Safari toolbars or notch, no finger drags, and no graphics card.

- `check:safari-phone` is `check:phone --webkit`: the seven menus at three iPhone sizes, by real taps.
  Playwright can't drag a finger in WebKit, so there it scrolls the menus from inside the page.
- `check:safari-first-run` is `check:first-run --webkit`: one tap, then sound. WebKit holds the audio
  until a real tap, as Safari does and headless Chromium doesn't.
- Both start their machine from Playwright's container, which has the browser and its libraries.
  Installing those with apt hung for over 5 minutes in one of about 20 tries, and a hung check holds up
  a deploy. A `check:safari-*` line in `package.json` gets such a machine by its name; the container's
  version and the Playwright version in `checks.yml` move together (`check:shards` compares them).
- WebKit draws the app at 1 to 13 frames a second there, so the first sound gets 20 s, not 1.5 s, and
  the phone sizes run one after another. Don't measure speed or the timing of notes in it.
- *Measured:* on six machines at once the phone check passed 6 of 6 times (about 80 s) and the first
  visit 11 of 11 (about 60 s).

| In WebKit | the build of 2026-12-22, 11 PM PT | now |
|---|---:|---:|
| Menus that pass, of 21 | 0 | 21 |
| Screen under the bars, upright / small / sideways | 39 / 46 / 67 % | 18 / 21 / 15 % |
| Sound after one tap, phone and desktop | yes | yes |

So this would have caught the menus, and not the silence: silent mode (33) doesn't exist there.

*Looked at and not a bug:* the sequencer played 2 notes in 5 s in WebKit. Its Worker timer runs (235
ticks in 6 s); the page was too busy drawing to place the notes. *Also run once in WebKit, by hand:*
`check:video` passed, and `check:patch-link` passed one of two times. The others can't run there as they
are (they use Chromium's own tools or permissions) or failed at least partly on the slow drawing, so
they say nothing yet about recording, offline use, the camera or the preset browser in Safari.

## 36. The Apple app: a native engine and native screens (started 2026-12-23)

Roadmap 2.40 to 2.44, 2.49. Nothing of the web app runs in it: `native/README.md` has the map.

- **`native/core`, C++20 behind a C interface** (`chroma_core.h`). C++ and not Rust: Xcode,
  the AUv3 and Android's tools all build it with nothing to install. It scans on the audio
  thread by counting samples, so the timing is exact whatever the screen does, and the same
  settings always make the same samples. The audio thread takes no lock and no memory.
- **`native/apple`**: ChromaKit (the engine in Swift, patches, reading a picture; the plug-in
  will share it) and the app (SwiftUI). A patch is the web's saved format, field for field, so
  a patch file made on the web will open in the app.
- **`chroma_params.h` lists every number once**, with an id that never changes, because a host
  saves the ids with a song. `check:native-patches` holds the ids, ranges and names.
- **It sounds the same.** `check:native-sound` plays all fifty patches and twenty settings
  through the web's own modules in Chromium and through the core, and compares their spectra
  every 21 ms: all are 38 dB or more under the sound, most 50 to 60. A level 0.5 dB out shows
  as -25 dB, 2 cents as -8 dB. The formula check compares 141 shipped
  formulas at 38,916 places (0 differ) and 151 refusals, word for word.
- **It takes about 9 %** of one core of the check's machine at sixteen voices: 5 for the voices
  and the limiter, 4 for the master bus, half of that its reverb.
- **The master bus** (2.48, `core/src/master.*`) is `masterBus.ts` stage for stage, and
  `check:native-master` measures it: every slider at rest and moved, volume, stop and ceiling are
  44 to 58 dB under the web's sound, within 0.005 dB of its level. The four sliders are parameters 72 to 75.
- **The reverb** (`core/src/convolver.*`) adds no delay and is shared with the drone and the
  effects. Given the same impulse as the web's it is 103 dB under it, sample by sample. The web's
  room is random noise at each start; the engine's is seeded, so it is always the same room.
- **The effects** (2.45, `core/src/effects.*`) are `effectChain.ts` slot for slot: 24 effects,
  four in a row, and the patch's trim after them. `check:native-effects` runs each at rest,
  moved while it sounds, and taken off and put back, over the same sound and noise in both:
  76 of 77 cases are 40 dB or more under the web's sound, most 50 to 150, and Reels moved is 36.5.
  One thing to know about feedback: Chromium adds one block (128 samples) to every loop, on
  top of the delay in it, and the patches were tuned with that. They take 7 % at most, and
  the whole engine, Rack and all, up to 23 % of a core of the check's machine (its limit is
  25). A chain is a class of its own, so the drone and the sequencer can each have one.
  `check:native-sound` now plays all fifty patches with their effects and trims, the Rack's
  too: 37 to 63 dB under the web, and its level within 0.05 dB.
  The kit always builds the engine optimised: with the effects a debug build played First
  Light on 99 % of the check machine's core (55 before them, 33 optimised), and two UI tests on
  GitHub's Mac ran out of time.
- **A new reverb takes milliseconds to make**, so never on the audio thread: a patch and Play
  make theirs before they are heard, and a slider's comes from a thread of its own, 150 ms
  after the last move, while the old one rings out.

What the web does and the core doesn't, on purpose: a browser rounds a gliding pitch to a
float, so its waves drift from the true ones by a hundredth of a turn in 3 s; and it can swap a
voice's wave only between blocks, up to 2.7 ms late on a step. At Stop the web takes the effects
out and the last sound fades without them; the core lets them fade with it. When a reverb's
slider moves twice, the web never fades the reverb it was built with; the core does.

Found with the effects: Chromium glides the time of a stereo DelayNode twice as fast as it is told
to (100 ms becomes 50), because it moves the time on once for each side. It is only heard as a
quicker bend while a delay's slider moves. The core takes the 100 ms, and the check plays the web
a side at a time where a delay moves.

Found on the way: a float is not enough for the engine's settings. With `scanScale` 0.8 as a
float, points that fall on a pixel's very edge read its neighbour, and six patches played other
notes (Neon Pulse was -6 dB from the web). The interface takes doubles.

Found with the master bus: the web's saturation curve (`makeDistortionCurve`) has its middle half
a step off zero, so the web adds a constant -78 dB to all that plays. Nobody hears it, and the
core leaves it out, so that its reverb can rest in silence. The checks take the constant away from both
sounds before comparing (`withoutOffset`): it is over the -40 dB limit under the quietest patches.

**The drone (2.46)** is `core/src/drone.*`: four voices with their subs, the LFO on its five
targets, the ADSR, the saturation (`oversampler.hpp`, which matches Chromium's shapers to
1.3e-6), the reverb, and the Rack's instruments in a voice's place, with their echo and room.
Its effects are a chain of its own, before the saturation as on the web, and share the reverb
thread and the noise with the scanner's. They go on after the drone is off, and Swell rises with
the scanner's voices.
`check:native-drone` plays all 33 drones and 52 settings and moves through the web's modules
and through the core: the difference is at least 41 dB under the sound. All 24 effects play, four at a time.
2 cents on one voice show as -14 dB. The presets and scenes are in ChromaKit as `drones.json`,
each with its trim, for the screen.
A saved patch keeps its drone, and finds the trim by its `dronePreset` or `dronePatch`. A
shipped patch switches the drone off and leaves its settings, as the web's `applyPatch` does.
Its screen is a third page, Drone, in the sound controls (`App/DroneControls.swift`): the switch,
the 19 presets and 14 scenes in one menu, tone, LFO, the Rack's instruments, each of the four voices, and the four
effects with the menus of the scanner's. `ChromaKit/Drone.swift` chooses a drone as the web does: what a scene or the
last preset brought goes, and what was set by hand stays. A drone that nobody chose starts on the
web's four harmonics (55 to 220 Hz); the app had all four voices on 55 Hz. Cutoff and
Frequency go by octaves, because on the web's even scale 150 to 1200 Hz, where most drones are,
is a tenth of the slider.
`DroneTests.swift` plays all 33 and switches them off, and hears every control. Not on the page:
the Rack's cables, which come with the Rack's own page, a voice's pan (nor on the web's), and the
drone's evolution, which the engine doesn't have. A scene's sequence plays with it.
It follows the web's LFO as 1.68 left it: a depth for each target, and a floor of 60 Hz under a
cutoff that is swept. The filter is worked out every sample while it moves: every eighth, a fast
sweep was 23 dB under the sound apart.
A setting that stands still is now copied, not worked out for each sample, in the whole core: the
engine with nothing on took 7.7 % of a core here and takes 3.0, a drone 12.5 and 7.6, and every
sample is the same.

**The drone sequencer (2.47)** is `core/src/sequencer.*`: sixteen steps in four voices, counted in
samples, with swing, chance, the scale link, Generative mode, its effects and the Rack's
instruments. `check:native-sequencer` plays the 20 sequences, the 14 scenes' and 31 settings and
moves through the web's modules and through the core: the difference is at least 42 dB under the
sound, and a 2 % change of swing shows as -27 dB. The four voices in full use take under 13 % of a
core of the check's machine, with four effects.

- Synced, there is one grid, as on the web: the scanner plays on the sequencer's steps, swing
  included, and a sequencer that starts second starts on the scanner's next step. Both are held
  to `scannerClock.ts` within a buffer of 64 samples.
- Generative mode changes the engine's own settings (`chroma_get` has them), so the grid on the
  screen and a saved patch show what plays. A step moved by hand meanwhile stays as it was put.
- `chroma_step` tells the step played last, for the grid; `chroma_play_step` plays a tapped one.
- A step takes the settings of its own moment; the web schedules it 100 ms ahead. After Stop the
  core goes on from the step last heard, the web from the last one scheduled.
- The sequences are in ChromaKit as `sequences.json`. Techno Pulse, whose bass line the web draws
  at random on each visit, has one fixed line there.
- Its settings are saved, sent and opened with a patch (38), a voice's steps as true and false and
  each voice with a name, without which the web refuses them. `check:native-files` has 13 files
  more: sequences whole, out of range and damaged.
- Its screen is a page of the sound controls, Steps (`App/SequencerControls.swift`): the switch, the
  20 sequences, the grid of 4 × 16 with the step that plays, the chosen step's note, volume, chance
  and length, tempo, swing, the scale link, Generative mode, the web's Rand button, the Rack's
  instruments, each voice, and four effects. A tap does what it does on the web: a step that is off
  comes on, is chosen and is heard; one that is on is chosen; the chosen one goes off.
  `ChromaKit/StepSequence.swift` chooses a sequence as the web does: a scene's swing goes, one set by
  hand after a sequence stays. A shipped patch switches the sequencer off and leaves its settings,
  its effects and the Rack's dials with them. `SequencerTests.swift` plays all 20 and hears every control. Not
  on the page: the Rack's cables, as with the drone.
- The sequencer nobody has touched has the web's names (Lead, Bass, Pad, Perc) and its noise in
  the fourth voice. The app had a sine there, and called them Voice 1 to 4.
- Found while comparing: the constant that the web's saturation curves add (above) also keeps the
  room of its Rack awake, so that under an effect that bends the sound the room sways from
  another moment than the core's. It can't be heard as such; the check has no such case.

Swift is compiled and tried only on GitHub's Macs (`.github/workflows/apple.yml`): the kit's
tests, the Mac app opened, and the app used on an iPhone and an iPad simulator, with pictures.
Macs are few: on 2026-12-23 four of six arm64 jobs waited 20 to 38 minutes and never got
one, so one job does it all. That Mac is an Intel one: slower, but it comes at once, where Apple
silicon often never came.
Since 2026-12-27 the iPhone and iPad tests run on Apple silicon, changed after red runs: on Intel the iPad's video stood
still for 2 s in 3 of 5 full runs, cause unknown. On an M4, an M1 and an M1's simulator it never did (plan/2.85.md).
Two UI tests failed now and then
on both kinds and were made to act as a person does. Choosing a patch swiped while the list still
opened (never missed in 16 tries on a MacBook Air); it now waits for the list, and asks that the
row is marked as chosen. Moving the volume used XCUITest's own drag, over in 0.14 s, of which a
busy simulator can miss most (asked for 80 %, it reached 51 and 55; the app took all 147 drags
tried there); it now takes over a second. PR 100 merged on the Air's results
(6 of 6) by the owner's choice, once: GitHub had no free Mac in two tries of about 40 minutes.
`scripts/native/pictures.mjs` fetches the pictures.

Found by the crash reports a failed run now prints: about one launch in 50 on Intel left the phone
on its home screen, and that was a crash of the app. It made its `AVAudioEngine` while it opened, on
the main thread; the system's audio service did not answer for about 20 s, and Apple's own code then
aborts the app (`_ReportRPCTimeout`). The app now touches the
system's audio only from the first Play on, on a queue of its own, so the screen never waits for
it (`testAnswersWhileTheSpeakersAreSlow` makes the speakers 90 s late and uses the app meanwhile).
What no app can prevent: if that service still says nothing for so long after Play, Apple's code
aborts then too. Opening is when a phone or a Mac is busiest, so that should be much rarer.

iOS can restart its audio service, seldom, and every audio object and video player made before it is dead then. The app kept
them, so no Play was heard until the app was closed. Now it stops, says "The system restarted its sound. Press Play to go on.",
and makes them again: the audio engine on the next Play, a video's player at once, at the same place. It doesn't play
by itself, as Apple asks. The camera already started again. `testPlaysAfterTheSoundServiceRestarts` (an audio engine from before the
restart refuses to start, 4 s after Play) and `goesOnWithANewPlayer` (a video) hold it. Neither restarts the real service: on an
iPhone in developer mode, Settings, Developer, Reset Media Services does.

The test runner itself sometimes does not start on a busy Mac; `use-app.sh` opens
the app once first, waits until the Mac has half its time to spare, and runs again only when no
test ran. Xcode also filmed every UI test, on a Mac without a graphics chip; the scheme now asks for
screenshots only. Before both changes 3 of 11 runs failed, each in another place (a list or an alert
that never finished opening, a look at the screen of over 30 s); after them 6 of 6 passed, 36 tests, and
the patch test took 65 to 122 s where it had taken 95 to 142. A job takes about 55 minutes. Since 2026-12-25 the
simulator's media analysis and push services are stopped first: they had taken over half of the Mac, which now has
61 to 82 % to spare where it had 0 %, and the ten tests of an iPhone took 7 min 54 s instead of 16 min 28 s.

Seen in the first pictures, and fixed: SwiftUI's inspector lay over 31 to 41 % of the iPad's
picture and hid points that were playing, so the controls now stand beside the picture, and
the UI test measures that they do. Small words on glass had a contrast of 1.7 to 3.3; the
panels are now solid (5.8). On an iPhone the sound sheet hid Stop, so it has its own.

The app read all ten demo pictures before it opened; now each is read when shown. That is worth
about 0.1 s on a Mac (fastest of 8 launches 0.67 to 0.57 s) and no memory worth naming.

**Their controls** (2.45, 2.48) are a second page, Effects, beside Sound in the sound controls:
a menu for each of the four slots with the sliders of the effect that is in it, then Output with
the reverb, glue, saturation and filter. Names and sliders are the web's, out of a file that
`resources.mjs` makes; a new effect starts at the web's settings. Before, none of the twelve
parameters behind them (72 to 75, 77 to 84) could be reached in the app.
`check:native-patches` holds every control on the app's screen to the engine's numbers and lists
those that have none: 34 of 130 had one with this page, 72 of 130 with the drone's. Still without: the loudness contour, Auto Level and
the limiter's ceiling, the Rack, evolution, and what each trait of the picture plays.

**Camera and video (2.52).** `Movie.swift` in ChromaKit and `Camera.swift` in the app are both a
`LivePicture`: it hands the engine each new frame as the screen shows it, cut, turned and
mirrored the same way. The processor makes the 320 × 180
reading, off the main thread: the graphics chip, kept busy by the screen, took up to 1.1 s for
one, and the points played a frame 1.8 s old. From the main thread it was 0.27 s on a busy iPad
simulator. A UI test allows 0.25 s of sound on an old frame, and holds the engine's clock to the video's. A video follows Play and
Stop, and its loop ends are set at the place it is at; the web's two handles on one line are
hard to hit on a phone. The camera asks for leave only when it is chosen, uses no microphone
and changes between the device's cameras.

- Found with it, on every picture: the points could stop on the screen while the sound went on.
  Eight of GitHub's fourteen pictures of a playing app had them where they are half a second after
  Play or sooner (First Light's places tell the time). Their drawing took no notice of the time it was
  given, so SwiftUI could take each for the one before. The UI test now counts the drawings.
- A video that goes round late goes on where it would have been. It went back to its very start, however long
  the screen had hung at its end, and fell behind the sound: by 0.55 s on a busy Mac at GitHub (2026-12-25).
  The kit's tests hang the screen there for 0.3 and 0.5 s: it lost 0.22 and 0.39 s, and loses 0.03 and 0.04 s
  now (0.1 s allowed).
  It lost 0.12 s once more on a GitHub Mac later that day: the jump back takes time itself, which was not allowed
  for. It now goes that much further, learns how long jumps take, and makes up once for one that took over 0.06 s longer.
  On a GitHub Mac a jump took 0.03 s, and at most 0.004 s was lost where it was 0.02 to 0.05 s before.
- Not as on the web, on purpose: the camera that faces the person is mirrored, as in every
  other app on the device, and an app in the background keeps the last frame, because an iPhone
  lets nothing be drawn there. The sound goes on.
- A video's own sound (2.62) goes through the engine: the master bus and the limiter, and the scanner's effects
  first when the switch in the video's bar is on, with the patch's trim undone as on the web. The system's player
  hands it over a little ahead of time and stays silent itself, as Safari does it (`VideoSound.swift`). The
  engine (`input.hpp`) keeps it at its place by the video's clock, changes its rate when it isn't 48 kHz, and starts,
  stops and jumps without a click. `check:native-video`: 41 to 49 dB under the web's own routing, 0.00 ms off
  its place, also after the speakers started 0.7 s late, after 0.5 s without a piece and as the video goes
  round; 44.1 and 96 kHz within -97 dB of 48. A full-scale video over a loud patch peaks at -2.6 dB with
  the ceiling at -1. On a GitHub Mac
  the player hands it over 0.40 to 0.42 s ahead, and it was heard 0 and 5 ms behind the picture in two rounds. The two switches for it are not shown for a video without sound, such as our three.
- Not tried yet: a real camera. Simulators and GitHub's Macs have none.

**On a Mac the picture has the keyboard as the app opens** (2.59). Nothing in the app asked for it, so
the system gave it to the first text field, the path's formula, and scrolled the controls down to it.
Clicking the picture now also leaves a formula. The Apple workflow opens the app, presses a key in it and reads
where the keyboard is: on nothing before (the window itself), on the picture now, with the path as it was and the controls at
the top. On an Apple silicon Mac, three openings each: before, the key replaced the path across with "9", with the controls
scrolled down 655 points; now the path stays and they are at 0. The Intel Macs that run the tests never
showed the fault itself, only that nothing had the keyboard, so the check asks that the picture has it.

**It opens as it was left** (2.58), stopped: the patch with every control as it was, the drone,
the paths, the volume and the limiter's ceiling. Before, each opening was First Light with the volume at its
usual place. `ChromaKit/LastSound.swift` keeps the patch as it was loaded beside the sound as it was left, so the
list still says "Changed since", and a patch opened from a link still saves the changed sound first.
`Synth.keep` writes it once a second if something changed, and when the app is left. A first visit
writes nothing until something is changed. It is read with a patch file's care. Not remembered, as on
the web: the picture, and that it was playing.
Checks: `opensOnTheSoundItWasLeftOn` (all fifty patches, each with a drone, every number to
a part in a million million, which is how exactly Apple's JSON reads back what it wrote) and `testOpensAsItWasLeft` (the app is ended without a word and opened again).

**The Rack (2.44)** is `native/core/src/rack*`: the web's four instruments, their bed, strum,
cables, echo and reverb, number for number. The scanner plays it when a patch has one, and the
app shows its eleven patches. `RackSection` is the same voices for the drone and the sequencer.

- `check:native-rack` sets both side by side with no browser. A bank of four voices is the
  web's to the last digit (-200 dB); one voice in the full Rack is 60 dB or more under the
  sound; six voices striking over each other are 44 to 61 dB under. A dial 2 % out shows as -36 dB.
- `check:native-sound` now plays the eleven patches on the Rack: 41 to 96 dB under the web.
  Before, their oscillators stood in for it.
- Sixteen held voices take about 7 % of a core of the check's machine.
- Where they part on purpose: the engine shares the room among its voices from what they were
  a block (2.7 ms) before, so that it holds no sound back. Stop, wait and Play brings no old
  echo back.
- A drone or sequencer voice that changes instrument as it sounds fades out over 20 ms, and the
  new one's notes wait for it, as section 37 has the web do: the same but for rounding
  (-184 dB, four voices changed five times). Before, it was cut: a bend in the wave 15 times the
  held sound's sharpest, 0.7 times now.

Not there yet: Evolution moves the points but doesn't yet
drift the base pitch and range.

## 37. Clicks and bursts while the drone plays (shipped 2026-12-23)

Found while the native app was built, then measured on the web. `npm run check:sound-switches`
(13 s) renders the drone and the sequencer with the Rack's real worklet, changes them while they
sound, and fails on the build before in 37 places.

- **A new LFO target.** One gain held the LFO's depth, in the units of whatever it moved, so 300 Hz
  of cutoff glided down as 300 times the volume. Each target now has a gain of its own
  (`drone.ts`): the old one glides to nothing, where it used to be pulled out with a click, and the
  new one starts from nothing. A drone that starts from silence starts on its depth.
- **The filter shut.** At 0 Hz Chromium's filter thumps as it opens again. The LFO now takes it no
  lower than 60 Hz, or than the cutoff if that is lower. 20 Hz still left 12 dB at resonance 10
  and 60 leaves what a sweep that stops 100 Hz short has; 120 did no better.
- **A Rack voice changed.** The bank cut the voice off; it now fades it over 20 ms, and a new
  instrument's note waits for that. A plain wave going over to the Rack keeps its shape as it fades,
  where it jumped to a triangle or a saw first.

| Loudest over the drone, or sharpest bend in the wave over the sharpest there may be | before | now | limit |
|---|---:|---:|---:|
| LFO from Cutoff 300 to Volume 50 % | 26.8 dB | -1.4 dB | 1 dB |
| LFO from Volume to Pan | 236 × | 0.96 × | 1.5 × |
| LFO on Volume from the start, with a depth of 300 left by another target | 25.3 dB | -0.6 dB | 1.5 dB |
| LFO on Cutoff, 2000 ± 2000 Hz, 5 a second | 25.2 dB | 0.8 dB | 2 dB |
| the same at resonance 10 (5.5 dB at ± 1900) | 25.3 dB | 6.1 dB | 7 dB |
| Drone, Fold to a sine | 247 × | 1.04 × | 1.5 × |
| Drone, a sine to Ladder | 47 × | 0.74 × | 1.5 × |
| Sequencer, Fold to Bell | 712 × | 0.87 × | 1.5 × |
| Sequencer, String to a wave | 32 × | 0.94 × | 1.5 × |

The native bank fades in the same way (36). Not touched: one plain wave changed
for another is still swapped at once.

The check itself once failed with a silent sequencer (2026-12-24, on a busy GitHub machine): it sent
the note to the worklet and rendered at once. It now gives the note the same time to arrive as every
other message.

## 38. Patches in the Apple app: a browser, saving, files, links and iCloud (2026-12-23)

Roadmap 2.53. The app could play the shipped patches and forgot every change to them.

- **The browser** (`App/PatchList.swift`) has the web's headings and search (names,
  descriptions, headings, instruments), stars, and All, Favourites and Yours. Drones, scenes
  and sequences join it with their screens (2.46, 2.47).
- **Save** keeps every control by name. Saving over a patch and deleting one can be undone.
- **Files and links are the web's own** (`ChromaKit/PatchFile.swift`). The app has no list of
  its own to fall behind: `scripts/native/resources.mjs` makes `patch-format.json` from
  `patchFormat.ts` and `patchLink.ts`. What the engine can't play yet stays in the patch. A file
  from a stranger is refused or cut down as on the web, and before it replaces a sound that
  was changed and not saved, that sound is saved as "Before ...".
- **The effects (2.45) are saved too**, an effect's sliders by their names, and a saved patch keeps
  its level: the app's patches now say which one they are (`patchName`), as the web's do. Without
  it a copy of Deep Sea Echo came back 9 dB quieter than the patch it was made from.
- **iCloud** (`ChromaKit/Library.swift`): each patch is a file on the device, with a copy in
  iCloud's key-value store, which needs no server and costs nothing. The newest change of
  each patch wins, a deletion is a change too, and two patches made apart with one name both stay.
  **iCloud itself has never been tried:** only Release builds have its entitlement, because it
  needs the owner's signing (2.07); a Debug build keeps patches on the device alone. The
  rules for agreeing are tested with a stand-in.
- A link opens in the app by pasting it (Share, Open a Link). A tapped one opens the web app until 2.57.

Found on the way: a patch without a path kept the path of the patch before it; it now
takes the web's. And the web counted settings that a link leaves empty as mistakes: a link from
the app would have said "56 of its settings made no sense here". It says nothing now.

Check: `check:native-files` holds a fixture to what the web makes of 50 links and 27 good, damaged
and hostile files and links; ChromaKit's tests hold the app to the same fixture.

| Tried on GitHub's Mac, on an iPhone and an iPad simulator, before the effects joined | before | after |
|---|---|---|
| The engine's numbers that come back when every one is moved, saved and opened, by file and by link | none could be saved | 285 of 285 on First Light, 315 of 315 on Wind Harp |
| Shipped patches the same after a link, each way between the app and the web | no links | 50 of 50 |
| The longest link of a shipped patch (a chat message holds 2,000) | | about 600 letters |
| 200 patches in iCloud, which holds 1,048,576 bytes for an app | | about 184,000 bytes |
| ChromaKit's tests, and the UI tests on each device | 6 and 3 | 22 and 5 |

Seen in the first pictures, and fixed: the search field floated see-through over the list on an
iPhone, and the share menu ran backwards. Not tried on a real iPhone, nor between two devices.

## 39. Recording and export in the Apple app (2026-12-24)

Roadmap 2.54. The record button in the bar opens one screen: record what is played, or export the
sound from its start without waiting. Either makes a WAV (24 bits, 48 kHz, as on
the web) or an MP4 (H.264 and AAC) of the picture with its points and note names. The files are in the app's
Documents, which the iPhone's Files app shows; a tap plays one, and it can be sent or deleted.

`Recording.swift` and `FilmArt.swift` in ChromaKit do it, without the app. An export plays an engine of
its own, set as the live one is, so playing goes on. Recording takes the sound on its way to the
speakers and draws 30 pictures a second on a queue of its own. When the speakers pause (other
headphones), silence is written, so the pictures keep with the sound. A full disk ends a recording at once
and keeps what was written; so does leaving the app during a video.

*Trap, for a file that gets both sides from one writer:* the film's encoder weaves sound and pictures together and refuses one until it has more of the
other, or is told that no more comes. With all the sound in but not declared finished, it took 109 of 120
pictures and then none, for ever. So each side is ended as soon as its last piece is in.

*Trap:* the system puts off an ordinary `DispatchSource` timer by up to 0.1 s. Six films then had 19.9 to 22.1
pictures a second instead of 30, though the encoder refused none. A timer that keeps a beat needs `.strict`.

*Trap:* a film shows nothing before its first picture, nor after its last one's own 1/30 s, and such a moment can't
be opened at all ("Cannot Open", -12431), not even for a thumbnail. The first picture is drawn with the first sound
(2.56); if the encoder refuses it, the first it takes is shown from 0, and the last it took stays until the sound ends.

**A video or the camera as the picture** (2.52) is recorded while it plays: the recording takes the whole
frames that the engine reads the points' colours from, turned and mirrored the same way. Export is
not offered then, and the screen says so.

**The video maker** (2.73, 2026-12-25). An export is made for a place, which sets its shape, its lengths
and whether 4K is offered. What they take, looked up on 2026-12-25:

| | Shape | Longest here | Why |
|---|---|---|---|
| TikTok | 1080 × 1920 | 10 min | Takes 60 min from a phone ([its help](https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools)), but its iPhone app is said to refuse more than 287 MB. That is not in TikTok's own words ([a list of sizes](https://postfa.st/sizes/tiktok/video)). So a file stays under 270 MB: from 3 minutes on with fewer bits, 3.3 Mbit/s at 10 |
| Instagram Reels | 1080 × 1920 | 20 min | Its longest. Over 3 minutes it isn't suggested to new people, and the app says so ([Instagram's page](https://help.instagram.com/2720958398006062), read through [this summary](https://captain-hook.ai/video-specs/instagram-reels)) |
| YouTube Shorts | upright, up to 4K | 3 min | [Three minutes, square or upright](https://support.google.com/youtube/answer/15424877) |
| YouTube | wide, up to 4K | 60 min | Takes 12 hours, but over 15 minutes only from a confirmed account, and the app says so ([length](https://support.google.com/youtube/answer/71673), [rates](https://support.google.com/youtube/answer/1722171)) |
| Square, As on screen | up to 4K | 60 min | |

`FilmPlan.swift` has these numbers and the room a film needs, and is tested without a Mac. `FilmExport.swift`
makes the film in parts of ten seconds, each a file of its own, and joins them without encoding again.

Measured on GitHub's Intel Mac, which has no graphics chip to encode with (an iPhone should be faster; not measured):

| 20 seconds of | Takes | Size | Of what the app says it can be |
|---|---|---|---|
| 1080 × 1920 | 18 to 41 s | 14 to 16 MB | 46 to 52 % |
| 3840 × 2160 | 57 to 123 s | 30 to 35 MB | 30 to 34 % |

A film of 23 s left for half a second in the middle has all its 690 pictures in their time, the same ones as
a film that was not left, and its sound is 0 samples off its place.

*Trap:* AVFoundation can join the parts by itself (a composition, exported as it is), but the film is then a list of cuts, one for each
part. YouTube asks for a file without one. So the packets are written into one new track, which takes pictures encoded in their own order.


- **Leaving the app.** The system takes the video encoder from an iPhone app that is out of sight, and a file it was
  writing is lost for good ([Apple's answer](https://developer.apple.com/forums/thread/672056)). So only the part being made is drawn
  again when the app is back. Its sound and the points' places are kept, because the engine can't go back. An app that the
  system ends in the meantime loses the film; what it left behind is cleared at the next start.
- **A full disk.** Before each part the room is checked for it, for the joining and for 200 MB more. A film that won't fit ends
  in time, with a fade, and is kept; the screen says how long it is. Before it starts, it says how much would fit.
- **What a film shows** comes from a `FilmScene`, asked picture by picture: a video's frames will be another one.

*Not known:* whether iOS 26's `BGContinuedProcessingTask` lets an iPhone go on encoding out of sight. Apple gives the
graphics chip to no iPhone there, and says nothing of the video encoder. It takes a real iPhone to find out.

*Left here:* our own demo pictures are 1600 on their long side, so in 4K they are soft. A person's photo is kept at 3840 now (2560 before).

A video's own sound is in a recording since it goes through the engine (2.62): both are taken from what goes to the
speakers.

**A video without playing it** (2.54). `MovieScene.swift` reads the file itself, as fast as the device can: the
frame of each picture, and the sound in pieces that go to the engine a quarter of a second before they are due. It
goes round in the loop that was set, and each round's sound begins and ends within 3 ms of silence, so the seam
doesn't click. The master bus holds every sound back 16 ms at 48 kHz; in a film the video's own sound goes in that
much sooner, so it comes with its picture. What the system breaks off while the app is out of sight is read again from the same place. The sound
alone can be exported in the same way, and then waits too while the app is out of sight. Only the camera must still be recorded while it plays.

*Left:* turning the phone during a video recording: the film keeps its shape while the points follow the screen's.

## 40. The way to TestFlight (2026-12-24)

`.github/workflows/testflight.yml`, started by hand, builds the app for iPhone and iPad and for the Mac on GitHub's
Mac, signs both and sends them to TestFlight. Their build number is the run's own, so none comes twice.
The iPhone's goes first; the Mac's is tried even when that fails, so that one run tells what is wrong with either.

**The key.** The repository is public and Apple gives cloud signing only to a key with the Admin
role, which can do anything in the account. So: the key is in a GitHub environment that only
`main` may use, which shuts out pull requests, forks and every other branch, whatever their
workflows say; the job reads that rule first and stops when it is missing or wider; it starts
only by hand; only `scripts/native/app-store.mjs` (and `store-media.mjs`, section 41) ever holds the key, and the build itself runs
without it. The log is public as well, so names, addresses and the team id are taken out of what
Apple's tools say, and neither the build nor its log is kept as a download.
`check:testflight` tries each rule on a workflow with that mistake planted in it, and runs the
script against stand-ins for Apple, GitHub and Xcode.

**The release build** (`native/apple/archive.sh`) needs no key, so the Apple workflow makes one on
every pull request, and one for the Mac, and reads back what is in it: id, build number, iCloud, background sound, icon.

**What the job does at Apple:** registers the app's id with iCloud if it is not there, checks that
the app has its page in App Store Connect (Apple lets only a person make one), uploads, waits
until the build is processed, and makes a group of our own testers that gets every build.

**The privacy manifest** (2.63), `native/apple/App/PrivacyInfo.xcprivacy`: no tracking, nothing collected, and a
reason for each of the four kinds of system call that Apple wants one for. `check:testflight` holds it
against the code both ways, so a new kind of call without a reason fails, and so does a reason no code needs;
`archive.sh` checks that the file is in the build. Using a new kind means adding its reason there.

**Xcode 27** (2.79). Apple's page on submitting apps names April 2027, without a day, and Xcode 27; until then
Xcode 26 is taken, so the first builds go from today's job. The plan, after the first TestFlight build:
1. The release build and the upload move to GitHub's `xcode-27` Mac: they need no simulator and take minutes.
2. The iPhone, iPad and Mac tests follow when that Mac has shown it comes promptly; GitHub's Apple silicon Macs
   often never came on 2026-12-23. Both by the end of February 2027.
An app built with the iOS 27 SDK is said to get no scene for a second screen unless it registers one: try it
with the projector (2.70 to 2.72).

**The Mac app** is part of the same purchase, so it is a second build of the same app at Apple. `archive.sh … macOS`
makes it and reads back what the Mac App Store asks for: sandbox, category, both kinds of Mac, macOS 15.
*Not proven until the first upload:* that Apple's cloud also signs the installer the Mac app travels in, with a key and no
certificate on the machine. If it doesn't, the iPhone app is in TestFlight all the same, and the log says so.

**Not done:** the store page (2.06, section 41). If the repository goes private,
GitHub's free plan ignores environments and their secrets: move the key first.

## 41. The App Store page (drafted 2026-12-25)

Roadmap 2.06. The draft, with every field, is a Claude Doc: https://claude.ai/artifact/8BKu8pnsrLioCFE9sjaP8Q.
Change the words there, not here. Nothing has gone to Apple.

- **The name** is "Chromesthesia: Image Synth" (26 of 30 characters): "Chromesthesia" alone belongs to an app
  of 2016 for Philips Hue lights.
- **The words** say only what the app on `main` does. MIDI,
  iCloud, sound in the background and one purchase for all three devices each have a line in the draft, to go in
  when that part is in and has been tried on a real device. Paid packs are not mentioned.
- **The privacy label** is "Data Not Collected", read from the code on `main` at `ad5c6c8`: no network request anywhere in
  `native/`, no microphone, patches in the person's own iCloud. **A pull request that adds a network request,
  analytics or crash reports to the app changes this answer.**
- **The age rating** is 4+: every answer is no or none, also to the two questions Apple added in November 2026,
  which every app must have answered by 12 January 2027.
- **Decided by the owner, 2026-12-25:** the copyright line is Plum Tree Art LLC's, and the app is sold in the
  European Union too. The contact details Apple shows there are typed in at Apple, never kept here.
- **Pictures:** eight a device, at 1320 × 2868 and 1206 × 2622 (iPhone), 2752 × 2064 (iPad) and 2880 × 1800 (Mac). From April 2027 an app
  built with the iOS 27.1 SDK or later needs iPhone Duo's too. The video is 25 seconds of the app's own screen, because Apple allows
  no hands in it. The camera's scene needs a real iPhone.
- **How they are made:** the label `store pictures` on a pull request starts `.github/workflows/store-pictures.yml`. A debug
  build sets up each scene itself (`App/StoreScene.swift`, `-storeScene 1` to 8; 9, the plug-in in a window of its own, is on the Mac only), `native/apple/store-pictures.sh` takes the
  screens of an iPhone 17 Pro Max, an iPhone 17 Pro, an iPad Pro 13-inch and the Mac, and
  `scripts/native/store-pictures.mjs` puts each under its caption at Apple's size, and fails if one doesn't fit. GitHub's Mac has no Retina
  screen, so the final Mac pictures come from running the script on one that has.
  Each device is a job of its own, about half an hour of a Mac, and `store iPhone-large`, `store iPhone-medium`, `store iPad` or `store Mac` takes one alone. The label `store captions` makes the captions again on the
  screens taken last, in two minutes and without a Mac: for a changed word or size. Take the label off before setting it again.
- **How they get onto the page:** `.github/workflows/store-media.yml`, started by hand from `main`: `look` says what the draft
  page holds, `put` adds what is missing. `scripts/native/store-media.json` lists each file with its size and place, in the page's order.
  The files come from a commit it names that never was on `main` (so that `main` stays small), each held by its hash, or from an artifact of
  `store-pictures.yml`, held by the artifact's. It uses the key of section 40 under the same
  rules. It never submits, removes or replaces: when a place holds something it did not put there, it stops and says what.
  Apple's older calls for this are marked deprecated, so it uses the App Asset Library (their API 4.6.1, read 2026-12-27).
  In it: the iPhone's preview video, 27 seconds, and seven pictures a device, 1 and 3 to 8, all approved by the owner on 2026-12-27. The video has been on the draft
  page since that day: the first run at Apple took it.

Found while checking the app against Apple's rules: no privacy manifest (2.63) and no privacy link in the app (2.56), both since done, no
support page, and a privacy page that spoke only of the website (2.64). The two pages are done:
`public/privacy.html` has a part of its own for the app, and `public/support.html` has the same contact address and
answers for no sound, the camera, recordings and links. `check:consent` holds both to it, on a phone and a desktop.
A change to what the app keeps or sends goes on the privacy page too.

## Beside ChromaGlass

ChromaGlass (`jstevoh/chromaglass`) is this app's successor for the picture: its drone,
`src/lib/plateDrone.ts`, says it was "lifted in spirit from Chromesthesia". No code is
shared. Three of its modules show how to fix items here (rewritten, not copied; see 19): `plateDrone.ts`
(typed parameters, glides, no clipper) for items 5 and 6, `midi.ts` (bindings and soft
takeover) for 14b, and its WebM and MP4 muxers for item 9. In the other direction,
this app's sixteen-point scanner becomes a ChromaGlass sound source that plays the
plate (`plan/2.77.md`, `plan/2.78.md`). A fuller module map, both ways, is in the project files at
`handoff/chromaglass-crossover-2026-11-29.md`. ChromaGlass is under the BSL 1.1 since
1.3.0, so the owner decided on 2026-11-29 to rewrite, not copy: read its modules for
ideas, write new code here. Since the same day this repo is under the same licence
(item 22), so sharing ChromaGlass code here could now be allowed; that is the owner's
call, and until they make it the rewrite rule stands.

## 42. The look of the Apple app (2026-12-25)

Roadmap 2.56, its first half. The app drew every point white, showed a picture one way only and
had nothing but our eight demos and the person's own. In the picture's menu now:

- **Colors and Filters** opens beside the picture, or over the lower half of a phone's screen. The web's six
  palettes, each demo's own colours, or for each point the opposite of the colour under it; the
  web's six filters, shown on the picture in small; the points' size, the lines between them and the
  note names; and a slow drift. A patch keeps all of it but which parts are drawn, in the web's own
  settings, so it travels in files and links both ways. The shipped patches say nothing of a look, so
  choosing one leaves it alone.
- **Make a New Picture** draws one as the web's "I'm Feeling Lucky" does, **New Picture and Sound** picks a patch with it.

`PointArt.swift` says what is drawn as plain shapes, and the screen and a film both draw those: each had
code of its own. Trails are kept for 0.42 s and so can't add up, as the web's once did. With Reduce Motion
on there are no trails, and nothing beats or turns.

*Not as on the web, on purpose:* Clean shows a picture at its full light, where the web dims it to 0.7,
because the owner liked the app as it was; the other filters are counted from there. The colours lie over the picture, where the web's
are added to it: on a bright one they show better.

Checks: `check:native-art` holds twelve pictures, two of each figure, to what the web draws, and ChromaKit's
tests hold the app to the same twelve, the filters to Chromium's CSS (2 of 255), and a film's to the screen's. `check:native-patches` holds
the palettes and filters to today's web, `check:native-files` a look in files and links, good and damaged.

*Trap:* the web's pictures ask for a chance in a loop's condition, so it is asked again each time round.
The app has to do the same or every picture after it is another.

*Seen on the way:* `App.tsx` is 260 lines shorter: the pictures are in `src/art/generated.ts`, the palettes in `src/lib/palettes.ts`.

## 43. First visit, legend and About in the Apple app (2026-12-25)

The second half of roadmap 2.56, and the app's half of 2.64.

- **First visit:** the picture under one "Tap to play", then three things to try. Over once something has played on the device (`hasPlayed`) and the hints are closed.
- **Legend**, on the picture while it plays: which note each colour is, or what is higher, and what is louder. It closes to a
  button. Its words, scales and wheels come out of the web's code (`legend.json`), and the wheel is painted as Chromium paints the web's.
- **Note names** go where the web's do: a side that is free, kept while it fits, never on the legend, the bars or another name.
  Before, they stood above their points and over each other. A film has them the same way.
- **About**, in the picture's menu above the lists of videos and pictures, where an iPhone shows it without a scroll, and in the Mac's own menu: the version, `/privacy.html`, `/support.html`, and `native/THIRD-PARTY.md` in full.

Checks: `check:native-legend` holds 112 colour circles, 60 mappings and 310 placed names to today's web, and ChromaKit's
`LegendTests.swift` holds the app to the same, on Linux too. `check:native-patches` fails when the notices in the app are not the repository's.
In the UI tests a first visit is `-hasPlayed NO`; every other test starts with `YES`.

**All filters answer.** On an iPad three of the six stopped answering to the accessibility system, which VoiceOver uses, once a palette was chosen: SwiftUI had made
their samples, marked as decoration, elements of their own. A finger still worked. The samples are hidden from it now, and all six answer; not tried with VoiceOver itself. Check: `testChangesTheLook`.

**A film begins with a picture.** On a busy device a recorded film showed nothing at first: its first picture waited for the
clock, 0.63 s after the first sound on GitHub's Mac. It is now drawn with the first sound, at 0 s. This was
the failure of `recordsTheFramesOfAVideo` ("Cannot Open", -12431) in PR 121; PR 126 saw the same error without the readings. Check: `aFilmBeginsWithAPicture`.

## 45. The picture on a projector (2026-12-25)

Roadmap 2.70. The app showed its picture only on the device, under its controls; joined to a projector it
was mirrored there, bars and all. Now, only in the Apple app:

- **iPhone and iPad:** a screen joined by cable or AirPlay is filled with the picture and its points, and the controls stay on the
  device. *Fill it with the picture* off mirrors the app as before.
- **Mac:** Show, Fill a Screen, or the same in Projector or TV in the picture's menu. Never by itself: a second screen on a
  desk is no projector. The choice holds while the cable is out, and the keyboard stays with the controls.
- **A window of its own**, on a Mac and on an iPad, for any other place and for software that films a window.
- **For the stage:** a bar above Play says where the picture is and turns it black at one touch (Command-B), while the sound
  goes on. The points can be left out there, and note names are, until asked for. The device doesn't fall asleep.

**One picture, one shape.** A point plays the colour under it, and a wall is wide where a phone is tall. So while
a screen shows the picture, the device shows the same part of it, in the wall's shape, and the engine reads that part
(`ShowPlace`, `Show.shape` in `Synth.showing`). What is heard is what the audience sees under the points. Everything is drawn
larger by the wall's shorter side over 402, as in a film.

**A video or the camera there** is not a second layer of the player's or the camera's own, because Apple promises a picture in one only.
The frames that the engine reads are given to an `AVSampleBufferDisplayLayer`, off the main thread, turned upright.
A new filter makes a new view of it. On 2026-12-26 the old view once left after the new one had come and, under the same number, took the new
one's frames away: the wall was black under its points, in 1 run of 4. Each view has its own number now, and the Mac's check changes the filter 11 times.

**Two ways to be given the screen.** An app built with Xcode 26 is offered a scene for it (`ProjectorFinder`). One built with
Xcode 27 is not, on iOS 27: it registers a scene accessory (`OffersProjector`), or the app is silently mirrored. Both are written; the
second is compiled only by Xcode 27, so by no job until 2.79. Once, on 2026-12-25, Xcode 27.1 compiled it without a warning.

Checks: `ShowTests` (places and sizes, also on Linux; every turn of a frame against EXIF's table), `ProjectorTests` on both simulators with
the wall rehearsed inside the app, and `tools/try-second-screen.sh`, which joins a pretended 1920 by 1080 screen to GitHub's Mac, has
the app fill it with a picture, a video, a filter and black, and measures the wall each time.
First seen there on 2026-12-25: the window is 1920 by 1080 of 1920 by 1080, the points read a shape of 1.78 (before, the app's own 1.13) and stand
on the same colours on both screens, black is 0 0 0, and the keyboard stays with the app.

**By MIDI (2.71).** A pad, a key or a pedal can turn the screen black, leave out the points, or bring the next picture or sound: `StagePads`,
learned on the MIDI page like a knob, none at first. It acts once for each press, also for a pedal that slides from 0 to 127, and the press that
taught it does nothing yet. What a pad has, a knob or the key's keyboard doesn't. The next video opens before the picture changes, so the wall never
goes empty; a second press meanwhile goes one further. Checks: `StagePadsTests` (also on Linux), and `ProjectorTests` with another app that presses the pad.

*Not tried:* a real projector or television, AirPlay, an iPad with windows on its second screen, a cable pulled out at a show, how late a real wall is.

**VJ software (2.72).** Nothing was added.
- **Syphon** (Mac): a BSD-type licence of three clauses, free to use with its notice. But an app from the Mac App Store runs in Apple's sandbox, which
  drops Syphon's announcements, so no program on sale would list it. A fork has found a way (an app group, and announcements
  without a dictionary); it helps only once the receiving programs are built with it, and Syphon's own main branch doesn't have it (looked at 2026-12-25).
- **NDI** (over the network, iPhone too): free to use, not open source. It wants a link to ndi.video beside every use, in the documents and on
  the site, its trademark line in About, terms of ours that cover its own, and to be told of the app. Accepting that is the owner's choice.
- Meanwhile OBS can film the window on the same Mac, and any mixer takes the picture from the cable.
