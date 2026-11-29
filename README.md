# Chromesthesia

An optical scanning synthesizer that runs in the browser. Load an image or turn on your webcam, and a scanning beam crosses the picture, turning colour, brightness and texture into sound as it goes.

**Open it:** [chromesthesia.web.app](https://chromesthesia.web.app). Nothing to install.
More about it: [omnibrains.org/tools/chromesthesia](https://omnibrains.org/tools/chromesthesia/)

![Chromesthesia in a desktop browser](https://omnibrains.org/img/chromesthesia/app.webp)

## What's in it

- 16 voices across the scanned line
- Spatial smoothing across the scan
- A modular effects chain
- Drones
- Sequencing generated from the image
- Live input from a webcam

## Run it yourself

```
npm install
npm run dev        # local server with the app
npm run build      # static build in dist/, for any static host
```

Built with the Web Audio API, computer vision in the browser, React and TypeScript.

Bugs and ideas: [issues](https://github.com/jstevoh/Chromesthesia/issues).

MIT. Part of [OmniBrains](https://omnibrains.org), with [ChromaGlass](https://chromaglass.art), reelreader and sendreel.
