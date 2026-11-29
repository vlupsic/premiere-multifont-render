# Multi-Font Render: Premiere Pro UXP Panel

A Premiere Pro panel that **batch-exports one sequence in several font variants**. You get one file per footage + text combination, without toggling tracks and exporting each version by hand.

## Why

Premiere's UXP API can't read or change the text and font of a graphic clip, so the panel doesn't try to. Instead, every font variant already lives on **its own text track** in the timeline. For each render, the panel shows one footage track and one text track, hides all the others, and exports.

```
Timeline (set up once)          Renders
  V1 V2 V3   footage      →     V1 + V4 → 01_<font A>/<prefix>_<font A>.mp4
  V4 V5 V6   text, one          V2 + V5 → 02_<font B>/...
             track per font     V3 + V6 → 03_<font C>/...
```

## Features

- **Read tracks** from the active sequence. **Pair automatically** matches the first half of the video tracks with the second half, or you can add and edit rows manually and tick only the ones you want.
- Pick an output folder and an export preset (`.epr`). Files are written to `<folder>/<project name>/<NN_variant>/<prefix>_<variant>.mp4`.
- Original track visibility (mute state) is **restored in a `finally` block**, even if an export fails.
- Progress and errors are shown in a log panel inside the plugin.

## Tech

Adobe UXP (Manifest v6) · `premierepro` API (`Sequence`, `EncoderManager.exportSequence`) · UXP `localFileSystem` · vanilla JS/HTML/CSS. Requires Premiere Pro 25.3+.

## Installing (development)

1. Install the **UXP Developer Tool** from Creative Cloud.
2. *Add Plugin* → select this folder's `manifest.json` → *Load*.
3. In Premiere Pro, open **Window → UXP Plugins → Multi-Font Render**.
