<p align="center">
  <img src="public/logo.png" alt="PDF Toolkit" width="128">
</p>

<h1 align="center">PDF Toolkit</h1>

<p align="center"><b>Drop. Edit. Download. Done.</b></p>

A native macOS PDF utility — everything iLovePDF does, running entirely on your Mac.
No uploads, no accounts, no network. Files never leave the machine.

![PDF Toolkit](public/app.png)

Built as a [Glaze](https://glaze.dev) app: Electron main process + React 19 renderer,
styled to look and feel like a first-party Apple utility (it borrows the macOS
System Settings window shell — vibrancy sidebar, SF Symbols, continuous-corner
squircles, back/forward history).

---

## Features

### PDF — organize
| Tool | What it does |
| --- | --- |
| **Create PDF** | Turn JPG/PNG/HEIC/WebP images into a PDF, with orientation and margin control |
| **Merge PDF** | Combine any number of PDFs, drag to reorder before merging |
| **Split PDF** | Extract a page range, or burst every page into its own file |
| **Organize PDF** | Reorder, rotate, and delete individual pages on a thumbnail grid |

### PDF — optimize
| Tool | What it does |
| --- | --- |
| **Compress PDF** | Quality slider with a live estimated-output-size readout |
| **Repair PDF** | Recover structure and content from a damaged or truncated PDF |

### PDF — convert
| Tool | What it does |
| --- | --- |
| **PDF to Images** | Every page to JPG or PNG at a chosen DPI |
| **PDF to PowerPoint** | Pages rendered into an editable `.pptx` deck |
| **Word to PDF** | `.doc` / `.docx` → PDF |
| **Excel to PDF** | `.xls` / `.xlsx` → PDF |
| **HTML to PDF** | Paste a URL, get a paginated PDF |
| **Convert Image** | JPG ⇄ PNG ⇄ WebP ⇄ HEIC ⇄ TIFF |

### PDF — edit & secure
| Tool | What it does |
| --- | --- |
| **Rotate PDF** | Rotate any subset of pages |
| **Crop PDF** | Trim margins or crop to a selected region |
| **Watermark** | Text or image stamp, with position / opacity / typography control |
| **Page numbers** | Insert pagination, choose position and format |
| **PDF Forms** | Detect existing form fields, fill them, or flatten the result |
| **Protect PDF** | Encrypt with a password |
| **Unlock PDF** | Strip password protection from a PDF you can open |

### Video (bonus — needs FFmpeg)
**Compress**, **Convert**, **Trim**, **Crop**, **Extract Audio**, and **Video to GIF**.

---

## Two faster paths than opening the app

**Menu bar icon** — Compress PDF, Merge PDFs, Split PDF, PDF to JPG, and Compress
Image run straight from the tray with a native notification (and a Reveal button)
when they finish. The main window never has to open.

**Finder right-click** — the app installs macOS Services into `~/Library/Services`,
so these appear in the right-click menu of any app that hands over file paths
(Finder, the Desktop, Mail attachments, Open/Save dialogs):

- Compress PDF · Merge PDFs · Split Every Page · PDF to JPG · PDF to PNG
- Convert Image to JPG / PNG / WebP / HEIC / TIFF · Compress Image

Each Service is a self-contained shell workflow that shells out to the CLI tools
directly — PDF Toolkit doesn't need to be running for them to work. Install and
remove them from the app's Settings window.

---

## UX principles it's built around

- **Zero-friction entry** — every pane is its own drop zone; clicking opens a
  native file picker as a fallback.
- **Immediate visual feedback** — page thumbnails animate into a grid on drop;
  no spinner-before-anything.
- **Progressive disclosure** — options are inline controls next to the preview
  (sliders, segmented buttons), never a modal that interrupts the flow.
- **Before → after** — completed actions report the real delta (12 MB → 3 MB,
  8 pages → 3 pages) with an animated counter, not static text.
- **Save flow that respects focus** — defaults to the source folder with a smart
  name (`report_merged.pdf`), then offers Reveal in Finder and Copy.
- **Real empty, error, and progress states** — plain-language errors with a retry
  action, and percentage progress on long jobs rather than an indefinite spinner.
- **Keyboard and accessibility** — full tab navigation, VoiceOver labels, and it
  honours the system Reduce Motion setting.

---

## Requirements

- macOS (Apple Silicon or Intel)
- Node.js ≥ 24
- The [Glaze](https://glaze.dev) SDK — this app is built and run by the Glaze
  CLI, which supplies `@glaze/core` (window chrome, IPC, native bridge). The
  `glaze.ts` wrapper resolves it from the SDK install; it is not an npm
  dependency, so `npm install` alone will not make the project buildable.

### Optional CLI tools

Several operations shell out to standard command-line tools. Missing ones only
disable the tools that need them — the app detects availability at runtime and
greys those out.

```sh
brew install qpdf ghostscript poppler ffmpeg
```

| Tool | Used for |
| --- | --- |
| `qpdf` | Split, merge, protect, unlock, repair |
| `ghostscript` (`gs`) | PDF compression |
| `poppler` (`pdftoppm`) | PDF → image rasterization |
| `ffmpeg` / `ffprobe` | All video tools |
| `sips` | Image conversion and compression (ships with macOS) |

---

## Development

```sh
npm install         # JS dependencies
npm run dev         # run the app in development
npm run build       # production build
npm run type-check  # TypeScript, no emit
npm run lint        # ESLint
npm run format      # oxfmt
```

## Project layout

```
main/                        Electron main process (Node)
  handlers/                  IPC handlers — pdf, image, video, app
  services/
    pdf-service.ts           PDF operations
    quick-actions.ts         macOS Services (.workflow) generation
  windows/                   Window creation and path resolution
  tray.ts                    Menu bar icon and its quick actions

renderer/                    React 19 UI
  main/
    settings-clone-view.tsx  System Settings-style shell + tool routing
    router.tsx               TanStack Router setup
  components/settings-clone/ One pane per tool, plus shared tool chrome
    tool-common.tsx          Drop zone, progress, result, save flow
    symbols/                 SF Symbol assets
  lib/
    bridge.ts                Typed IPC surface to the main process
    pdf-ops.ts               pdf-lib / pdfjs operations in the renderer
    pdf-forms.ts             Form field detection and filling
  preload.ts                 Context-bridge API
  settings/                  Settings window (Quick Actions install/remove)
```

## Tech

React 19 · TypeScript · Electron · TanStack Router & Query · Tailwind CSS v4 ·
Framer Motion · pdf-lib · pdf.js · xlsx · mammoth · pptxgenjs

## License

Private project — not licensed for redistribution.
