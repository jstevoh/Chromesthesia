# Pictures, video and sound in this repository

Every media file here, where it came from and who holds the rights. All of it is the
owner's own work, made by the scripts named below: there is no stock, no library music and
nothing taken from another site, so nothing needs a licence or a credit. It is under the
same terms as the code ([LICENSE](LICENSE)).

`npm run check:demos` fails if a media file is missing from this table. Add the line when
you add the file, and for anything not made here, name its author, source and licence.

| File | What it is | Made by |
|---|---|---|
| `public/icon.svg` | The app's icon | `scripts/icon-gen.py` |
| `public/icon-512.png` | The icon | `scripts/icon-gen.py` |
| `public/icon-maskable-512.png` | The icon, for Android to crop | `scripts/icon-gen.py` |
| `public/icon-192.png` | The icon | `scripts/icon-gen.py` |
| `public/apple-touch-icon.png` | The icon for a Home Screen | `scripts/icon-gen.py` |
| `public/share-1.jpg` | The picture a shared link shows | `scripts/share-image.mjs` |
| `src/demos/clips/lanterns-wide.mp4` | Demo video, Lanterns | `scripts/demo-films.mjs` |
| `src/demos/clips/lanterns-tall.mp4` | Demo video, Lanterns, upright | `scripts/demo-films.mjs` |
| `src/demos/clips/koi-wide.mp4` | Demo video, Koi Pond | `scripts/demo-films.mjs` |
| `src/demos/clips/koi-tall.mp4` | Demo video, Koi Pond, upright | `scripts/demo-films.mjs` |
| `src/demos/clips/lava-wide.mp4` | Demo video, Lava Lamp | `scripts/demo-films.mjs` |
| `src/demos/clips/lava-tall.mp4` | Demo video, Lava Lamp, upright | `scripts/demo-films.mjs` |
| `scripts/fixtures/colour-map-640x360.webm` | Test clip, not shipped | made for `scripts/scan-under-points-check.mjs` |
| `scripts/fixtures/colour-map-360x640.webm` | Test clip, not shipped | made for `scripts/scan-under-points-check.mjs` |
| `scripts/fixtures/tone-1000.webm` | Test clip, a 1 kHz tone, not shipped | made for `scripts/video-check.mjs` |
| `scripts/fixtures/tone-1500.webm` | Test clip, a 1.5 kHz tone, not shipped | made for `scripts/video-check.mjs` |

Drawn by the app while it runs, with no file: the demo pictures Lake at Dusk
(`src/firstRun/demoPicture.ts`), Rose Window, Night City, Meadow and Aurora
(`src/demos/pictures.ts`), and the art behind "I'm Feeling Lucky" (`generateProceduralArt`
in `src/App.tsx`).

The typefaces, Geist and Geist Mono, ship with the app, from the `@fontsource-variable`
packages, under the SIL Open Font License 1.1, which allows use in an app that is sold. The button icons are Lucide's, under the ISC
licence.
