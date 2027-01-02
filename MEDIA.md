# Pictures, video and sound in this repository

Every media file here, where it came from and who holds the rights. All of it is the
owner's own work, made by the scripts named below: there is no stock, no library music and
nothing taken from another site, so nothing needs a license or a credit. It is under the
same terms as the code ([LICENSE](LICENSE)).

`npm run check:demos` fails if a media file is missing from this table. Add the line when
you add the file, and for anything not made here, name its author, source and license.

| File | What it is | Made by |
|---|---|---|
| `public/icon.svg` | The app's icon | `scripts/icon-gen.py` |
| `public/icon-512.png` | The icon | `scripts/icon-gen.py` |
| `public/icon-maskable-512.png` | The icon, for Android to crop | `scripts/icon-gen.py` |
| `public/icon-192.png` | The icon | `scripts/icon-gen.py` |
| `public/apple-touch-icon.png` | The icon for a Home Screen | `scripts/icon-gen.py` |
| `public/share-1.jpg` | The picture a shared link shows | `scripts/share-image.mjs` |
| `public/android-in-the-background.mp4` | The Android app playing on with the screen elsewhere, without sound, for Google's review. Android's home screen and Google's app icons show in it, and are Google's | recorded in the emulator by `native/android/emulator.sh` |
| `src/demos/clips/lanterns-wide.mp4` | Demo video, Lanterns | `scripts/demo-films.mjs` |
| `src/demos/clips/lanterns-tall.mp4` | Demo video, Lanterns, upright | `scripts/demo-films.mjs` |
| `src/demos/clips/koi-wide.mp4` | Demo video, Koi Pond | `scripts/demo-films.mjs` |
| `src/demos/clips/koi-tall.mp4` | Demo video, Koi Pond, upright | `scripts/demo-films.mjs` |
| `src/demos/clips/lava-wide.mp4` | Demo video, Lava Lamp | `scripts/demo-films.mjs` |
| `src/demos/clips/lava-tall.mp4` | Demo video, Lava Lamp, upright | `scripts/demo-films.mjs` |
| `native/apple/App/Pictures/aurora-tall.jpg` | Demo picture in the native apps | `scripts/native/resources.mjs` |
| `native/apple/App/Pictures/aurora-wide.jpg` | Demo picture in the native apps | `scripts/native/resources.mjs` |
| `native/apple/App/Pictures/lake-tall.jpg` | Demo picture in the native apps | `scripts/native/resources.mjs` |
| `native/apple/App/Pictures/lake-wide.jpg` | Demo picture in the native apps | `scripts/native/resources.mjs` |
| `native/apple/App/Pictures/meadow-tall.jpg` | Demo picture in the native apps | `scripts/native/resources.mjs` |
| `native/apple/App/Pictures/meadow-wide.jpg` | Demo picture in the native apps | `scripts/native/resources.mjs` |
| `native/apple/App/Pictures/night-city-tall.jpg` | Demo picture in the native apps | `scripts/native/resources.mjs` |
| `native/apple/App/Pictures/night-city-wide.jpg` | Demo picture in the native apps | `scripts/native/resources.mjs` |
| `native/apple/App/Pictures/rose-window-tall.jpg` | Demo picture in the native apps | `scripts/native/resources.mjs` |
| `native/apple/App/Pictures/rose-window-wide.jpg` | Demo picture in the native apps | `scripts/native/resources.mjs` |
| `native/apple/App/Videos/koi-tall.mp4` | Demo video in the native apps, the web's file | `scripts/native/resources.mjs` |
| `native/apple/App/Videos/koi-wide.mp4` | Demo video in the native apps, the web's file | `scripts/native/resources.mjs` |
| `native/apple/App/Videos/lanterns-tall.mp4` | Demo video in the native apps, the web's file | `scripts/native/resources.mjs` |
| `native/apple/App/Videos/lanterns-wide.mp4` | Demo video in the native apps, the web's file | `scripts/native/resources.mjs` |
| `native/apple/App/Videos/lava-tall.mp4` | Demo video in the native apps, the web's file | `scripts/native/resources.mjs` |
| `native/apple/App/Videos/lava-wide.mp4` | Demo video in the native apps, the web's file | `scripts/native/resources.mjs` |
| `native/apple/App/Assets.xcassets/AppIcon.appiconset/icon-1024.png` | The native apps' icon, on its ground | `scripts/native/resources.mjs` |
| `native/apple/App/Assets.xcassets/AppIcon.appiconset/mac-1024.png` | The same, in the Mac's shape | `scripts/native/resources.mjs` |
| `native/apple/App/Assets.xcassets/AppIcon.appiconset/mac-128.png` | The same, in the Mac's shape | `scripts/native/resources.mjs` |
| `native/apple/App/Assets.xcassets/AppIcon.appiconset/mac-16.png` | The same, in the Mac's shape | `scripts/native/resources.mjs` |
| `native/apple/App/Assets.xcassets/AppIcon.appiconset/mac-256.png` | The same, in the Mac's shape | `scripts/native/resources.mjs` |
| `native/apple/App/Assets.xcassets/AppIcon.appiconset/mac-32.png` | The same, in the Mac's shape | `scripts/native/resources.mjs` |
| `native/apple/App/Assets.xcassets/AppIcon.appiconset/mac-512.png` | The same, in the Mac's shape | `scripts/native/resources.mjs` |
| `native/apple/App/Assets.xcassets/AppIcon.appiconset/mac-64.png` | The same, in the Mac's shape | `scripts/native/resources.mjs` |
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
license.
