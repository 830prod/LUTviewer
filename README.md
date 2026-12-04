<p align="center">
  <img src="docs/hero.png" alt="LUTviewer by 830 Productions" width="100%">
</p>

<p align="center">
  <a href="https://github.com/830prod/LUTviewer/releases/latest/download/LUTviewer.dmg"><img src="https://img.shields.io/badge/Download%20for%20Mac-LUTviewer.dmg-021C30?style=for-the-badge&logo=apple&logoColor=white" alt="Download LUTviewer for Mac" height="44"></a>
</p>

<p align="center">
  <a href="https://github.com/830prod/LUTviewer/releases/latest"><img src="https://img.shields.io/github/v/release/830prod/LUTviewer?style=flat-square&color=2F5E7E&label=latest" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/macOS-11%2B-5D89A8?style=flat-square" alt="macOS 11+">
  <img src="https://img.shields.io/badge/Apple%20Silicon%20%2B%20Intel-universal-5D89A8?style=flat-square" alt="Universal">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-9ABBD4?style=flat-square" alt="MIT License"></a>
  <img src="https://img.shields.io/github/downloads/830prod/LUTviewer/total?style=flat-square&color=14374F" alt="Downloads">
</p>

---

<p align="center"><a href="https://830prod.github.io/LUTviewer/"><b>🌐 830prod.github.io/LUTviewer</b></a></p>

**LUTviewer** is a free Mac app that answers one question fast: *which LUT should I use on this footage?*

It sits as a slim panel on the side of your screen. Drag your LUT collection in once, drop in a clip, and every LUT renders live on your actual frame. Pick the one you like, then go grade.

Shooting log? Tell LUTviewer your camera and it converts the footage to Rec.709 first, so creative LUTs look the way they were designed to.

## Download

1. **[Download LUTviewer.dmg](https://github.com/830prod/LUTviewer/releases/latest/download/LUTviewer.dmg)** (works on Apple Silicon and Intel Macs)
2. Open the DMG and drag **LUTviewer** into **Applications**.
3. **First launch only:** right-click LUTviewer in Applications → **Open** → **Open**.

> **Why the extra step?** LUTviewer is free and isn't notarized by Apple (that costs a yearly developer fee), so macOS asks you to confirm the first time.
>
> If macOS says the app **"is damaged and can't be opened"**, paste this into Terminal once, then open it normally:
> ```bash
> xattr -cr /Applications/LUTviewer.app
> ```

## Features

<img src="docs/screenshot-panel.png" alt="LUTviewer panel" width="300" align="right">

- 🎞 **Every LUT at once.** A live thumbnail grid shows each LUT in your library on the current frame, and it updates as you scrub.
- 📷 **Log → Rec.709 built in.** Pick your camera and LUTviewer handles the conversion. No conversion LUTs to hunt down.
- 🌗 **Light & dark mode.** Match macOS, or pick Light or Dark. The whole app and its Dock icon switch together (sun / moon button in the title bar, or *View → Appearance*).
- 📌 **Preview stays put.** The video is pinned at the top while you scroll through hundreds of LUTs, with a sticky search bar, an active-LUT badge, and a drag handle to resize the preview.
- 🧭 **Side panel.** Docks to the edge of your screen and can float above Premiere, Resolve or Final Cut.
- 📂 **Drag & drop everything.** Drop in `.cube` / `.3dl` files or whole LUT-pack folders once and they're saved in your library. Drop footage on the window, the Dock icon, or use **Open With**.
- ↔️ **Before / after split.** Drag the wipe across the frame, or hold <kbd>\\</kbd> to see the image without the LUT.
- ⭐ **Favorites, search, mix.** Star your go-tos, filter by name or pack, and blend a LUT with the mix slider.
- 🎬 **ProRes friendly.** ProRes clips get a quick preview copy made automatically with macOS's built-in tools.
- 🎚 **Basic adjustments.** Exposure, contrast, highlights, shadows, saturation, temperature and tint, applied before the LUT so every thumbnail shows your corrections.
- 🗂 **Tidy panel.** Camera, Adjust, LUT and Library are collapsible sections that show a summary when closed and remember how you left them.
- 🎬 **Guided tour with Reel.** The 830 Productions film-reel character shows new users around on first launch. Skip it any time, or replay it from *Help → Take the Tour*.
- 🎞 **Export to Premiere Pro or Final Cut Pro.** Bake your camera conversion, adjustments and LUT into one `.cube` that shows up straight in Premiere's *Input LUT* menu or Final Cut's *Custom LUT* effect.
- 🎬 **Before / after export.** Turn any clip or still into a shareable MP4 or a PNG / JPEG image: animated wipe, split, side by side or after only, with your choice of LUTviewer watermark.
- 🔄 **Automatic updates.** LUTviewer checks GitHub for new versions and updates itself in one click (LUTviewer menu → *Check for Updates…*).
- 🔒 **Private.** Your footage and LUTs never leave your Mac. The only things ever sent are a star rating and your email for update news, and only if you choose to give them.

<br clear="right">

## Supported cameras

| Brand | Log profiles |
| --- | --- |
| **Sony** | S-Log3 / S-Gamut3.Cine · S-Log3 / S-Gamut3 · S-Log2 · HLG |
| **Canon** | Canon Log 3 · Canon Log 2 · Canon Log |
| **Panasonic / Lumix** | V-Log / V-Gamut |
| **Fujifilm** | F-Log2 · F-Log |
| **Nikon** | N-Log |
| **Blackmagic** | Film Gen 5 / Wide Gamut Gen 5 |
| **ARRI** | LogC3 / AWG3 · LogC4 / AWG4 |
| **RED** | Log3G10 / REDWideGamutRGB |
| **DJI** | D-Log / D-Gamut |
| **Apple** | Apple Log (iPhone 15 Pro and later) |
| **GoPro** | Protune Flat |
| **DaVinci** | DaVinci Intermediate / Wide Gamut |
| **Already graded** | Rec.709, no conversion |

Missing your camera? [Open an issue](https://github.com/830prod/LUTviewer/issues/new) and let us know.

## How to use it

1. **Add your LUTs.** Drag `.cube` / `.3dl` files or folders onto the window. You only do this once.
2. **Pick your camera** from the *Camera / log profile* menu.
3. **Drop in a clip** (or a still frame).
4. **Browse.** Click thumbnails or use the arrow keys, and compare with the split view.

### Looks vs. camera LUTs

There are two kinds of LUTs, and LUTviewer handles both:

| Type | What it expects | What LUTviewer does |
| --- | --- | --- |
| **Look** (creative LUTs, film emulations) | Rec.709 footage | Converts your log footage to Rec.709 first, then applies the look |
| **Log in** (e.g. `SLog3_to_Rec709.cube`) | Raw camera log | Applies the LUT straight to your log footage |

LUTviewer guesses the type from the file name (anything mentioning S-Log, C-Log, V-Log and so on is treated as *Log in*). Switch it any time with the **Look / Log in** toggle.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| <kbd>←</kbd> <kbd>→</kbd> | Previous / next LUT along the row |
| <kbd>↑</kbd> <kbd>↓</kbd> | LUT above / below in the grid (also works while typing in Search) |
| <kbd>⇧</kbd> + arrows | Step through LUTs one by one, in list order |
| <kbd>Space</kbd> | Play / pause |
| <kbd>S</kbd> | Toggle before / after split |
| hold <kbd>\\</kbd> | Show without LUT |
| <kbd>F</kbd> | Favorite current LUT |
| <kbd>0</kbd> | No LUT |
| <kbd>⌘</kbd> <kbd>O</kbd> | Open footage |
| <kbd>⌘</kbd> <kbd>E</kbd> | Export before / after video or image |
| <kbd>⇧</kbd> <kbd>⌘</kbd> <kbd>E</kbd> | Export LUT for Premiere / Final Cut |
| <kbd>⇧</kbd> <kbd>⌘</kbd> <kbd>L</kbd> | Add LUTs |
| <kbd>⇧</kbd> <kbd>⌘</kbd> <kbd>D</kbd> | Dock window to the right edge |
| <kbd>⇧</kbd> <kbd>⌘</kbd> <kbd>A</kbd> | Toggle light / dark appearance |

## Export a LUT for Premiere Pro or Final Cut Pro

Found your look? Click **Export LUT for Premiere / Final Cut** in the LUT section (or press <kbd>⇧</kbd> <kbd>⌘</kbd> <kbd>E</kbd>). LUTviewer bakes **everything you see** into one `.cube` LUT:

- the camera log → Rec.709 conversion (and Filmic / Clip roll-off)
- your Adjust sliders (exposure, contrast, temperature…)
- the LUT, at your Mix amount

Choose where it goes:

| Send to | Where it's saved | How to use it |
| --- | --- | --- |
| **Premiere Pro** | `~/Library/Application Support/Adobe/Common/LUTs/Input` | Restart Premiere, then **Lumetri Color → Basic Correction → Input LUT** and pick it. |
| **Final Cut Pro** | `~/Library/Application Support/ProApps/Custom LUTs` | Restart Final Cut, drag **Effects → Color → Custom LUT** onto your clips, then pick it from the effect's **LUT** pop-up in the Video inspector. |
| **Save as file** | Anywhere you choose | Load it in any editor that reads `.cube` files, including DaVinci Resolve. |

> Apply it to your **original log clips**, with the editor's own automatic log conversion turned off for those clips (in Final Cut: Info inspector → **Camera LUT: None**), or the image gets converted twice. **High (65³)** quality matches LUTviewer's preview most closely.

## Before / after export

<p align="center"><img src="docs/export-example.jpg" alt="Example before / after export with the Kodachrome LUT" width="80%"></p>

Click the **export** button under the preview (or press <kbd>⌘</kbd> <kbd>E</kbd>) and choose **Video** (MP4) or **Image** (PNG or JPEG):

| Layout | Video | Image |
| --- | --- | --- |
| **Wipe**: a divider sweeps back and forth | ✓ | |
| **Split**: before left, after right | ✓ | ✓ |
| **Side by side**: the full frame twice | ✓ | ✓ |
| **After only**: just the graded frame | ✓ | ✓ |

Wipe videos have a **speed** (slow, medium, fast) and a **motion**: a smooth sweep, a pause on each side, or one that lingers on *After* (a quick peek at the original, then mostly your look) or on *Before*.

Pick a **watermark** for the bottom corner: **Icon + name**, the **.lut icon** on its own, or just the **LUTviewer** name. You can also toggle the *Before / After* labels, and for log footage choose whether "before" shows the original log image or the Rec.709 conversion. Videos are H.264 MP4s encoded on your Mac's hardware (choose a length from the playhead, or the whole clip). Images are saved at full resolution.

## Supported files

| | Formats |
| --- | --- |
| **LUTs** | `.cube` (3D and 1D), `.3dl` |
| **Video** | H.264, HEVC / H.265 (8- and 10-bit), ProRes (via automatic preview copy of the first 30 s) |
| **Stills** | JPG, PNG, TIFF, HEIC, WebP |

**BRAW, R3D and ARRIRAW** can't be opened directly. Export a short ProRes clip or a still from your editor first.

## FAQ

<details>
<summary><b>Is it really free?</b></summary>

Yes. LUTviewer is free and open source under the MIT license. No accounts, no subscriptions, no tracking.
</details>

<details>
<summary><b>Where are my LUTs stored?</b></summary>

LUTs you add are copied to `~/Library/Application Support/LUTviewer/LUTs`, so your library keeps working even if you move or delete the originals. Open it from **File → Show LUT Library in Finder**. Removing a LUT in the app moves its copy to the Trash. To start over, use **File → Remove All LUTs…** (or the trash button next to Search). You'll be asked to confirm, and LUTviewer's copies go to the Trash in one folder, so it can be undone.
</details>

<details>
<summary><b>How accurate is the log → Rec.709 conversion?</b></summary>

The conversion uses each manufacturer's published log curve and color gamut math, computed on the GPU in real time. **Filmic** adds a gentle highlight roll-off similar to the official camera LUTs; **Clip** is a straight technical conversion. It's built for choosing a look, not for final delivery. Do your final grade in your editor.
</details>

<details>
<summary><b>My footage looks washed out or too contrasty.</b></summary>

Check that the camera / log profile matches what you shot. If blacks still look lifted, open **Advanced** and toggle **Full data levels**. Some cameras and recorders write full-range files.
</details>

<details>
<summary><b>How do updates work?</b></summary>

LUTviewer checks for a new release when it opens (and every few hours while it runs). When one is out, a banner appears at the top of the window: click **Update** and it downloads, installs and restarts itself. You can turn automatic checks off in the **LUTviewer** menu. Only version 1.0.0 needs a one-time manual download, since updates were added in 1.1.0.
</details>

<details>
<summary><b>Does LUTviewer collect any data?</b></summary>

No usage tracking, and your footage and LUTs never leave your Mac. After you've used the app for a couple of minutes it asks once whether you'd like to rate it. If you tap a star, only that star count (and the app version) is sent, anonymously. LUTviewer may also offer update emails once. Your email (and first name, if you add it) goes to the 830 Productions mailing list only if you subscribe. Updates are checked against GitHub's public release list.
</details>

<details>
<summary><b>Does it work on Intel Macs?</b></summary>

Yes. The download is a universal app that runs natively on both Apple Silicon and Intel.
</details>

## Build from source

Requires [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/830prod/LUTviewer.git
cd LUTviewer
npm install
npm start        # run the app
npm test         # check the color math
npm run dist     # build dist/LUTviewer.dmg
```

<details>
<summary>Project layout</summary>

```
src/main.js                   App windows, LUT library, footage loading
src/preload.js                Bridge between the interface and the app
src/renderer/colorscience.js  Camera log curves, gamut math, GPU shader
src/renderer/gl.js            WebGL2 renderer for the preview and thumbnails
src/renderer/lut.js           .cube / .3dl reader
src/renderer/app.js           Interface
src/renderer/splash.html      Splash screen
assets/                       830 Productions branding
build/                        App icon and DMG artwork
```
</details>

## Stay in the loop

Want to know when new features land? **[Get update emails](https://830prod.github.io/LUTviewer/#newsletter)**, or choose *Help → Get Update Emails…* inside the app.

## Support LUTviewer

LUTviewer is free and always will be. If it saves you time on a project, you can **[leave a tip ☕](https://buy.stripe.com/cNi8wJ3y55Hw6uh1lSeUU0a)** (pay what you like, securely through Stripe). It keeps the updates coming.

## Contributing

Bug reports, camera requests and pull requests are welcome. [Open an issue](https://github.com/830prod/LUTviewer/issues) to get started.

## Credits

MP4 writing uses [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) by Vanilagy (MIT).

## License

[MIT](LICENSE) © 830 Productions

<p align="center"><sub>Made by <b>830 Productions</b></sub></p>
