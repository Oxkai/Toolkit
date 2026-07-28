/**
 * Quick Actions — system-wide file actions for PDF Toolkit.
 *
 * Generates macOS Service bundles (`.workflow`) into ~/Library/Services so these
 * operations appear in the right-click menu of any app that puts file paths on
 * the pasteboard: Finder, the Desktop, Mail attachments, Open/Save dialogs, and
 * every app's `App name → Services` menu.
 *
 * Each workflow is a single self-contained "Run Shell Script" action that does
 * the whole job with command-line tools — qpdf, Ghostscript, Poppler — and posts
 * its own notification. The app is never launched and never needs to be running.
 *
 * That independence is also why the work isn't done in the app: page rendering
 * goes through a <canvas>, and `page.render()` never resolves in a window that is
 * never shown, so a headless in-app path hangs. The CLI has no such problem.
 *
 * `NSRequiredContext` is deliberately omitted. The system's own workflows pin
 * themselves to Finder with it; we want these available everywhere a file is
 * selected.
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { app, logger } from "@glaze/core/backend";

const execFileP = promisify(execFile);

/** UTIs, verified against `UTType` on macOS 26. */
const UTI = {
  pdf: ["com.adobe.pdf"],
  /** One filter covering jpg/jpeg/png/webp/heic/tiff/gif/bmp and RAW. */
  image: ["public.image"],
} as const;

export type ActionGroup = "pdf" | "image";

/** Command-line tools an action depends on. */
export type RequiredBin = "qpdf" | "gs" | "pdftoppm" | "cwebp" | "sips";

export interface ActionDef {
  /** Stable op id. Shares the `symbol` vocabulary used by the settings sidebar. */
  op: string;
  /** Name of the installed .workflow bundle, and its identity in Settings. */
  title: string;
  /**
   * Row text inside the "PDF Toolkit" submenu.
   *
   * Exactly one slash is allowed, and `MENU_PARENT` already spends it. macOS
   * renders a second level as literal text rather than nesting — no Apple-shipped
   * service uses a slash at all — so these must stay flat.
   */
  menuTitle: string;
  group: ActionGroup;
  sendTypes: readonly string[];
  /** Installed on first run. */
  defaultOn: boolean;
  /** Tool that must be present; the action is hidden without it. */
  requiresBin: RequiredBin;
  /** The op-specific half of the generated script. Runs after the prelude. */
  body: string;
}

/**
 * Shared shell prelude: helpers, selection vetting, and one function per
 * operation.
 *
 * Paths arrive as `"$@"`, always quoted, so spaces, quotes, unicode and leading
 * dashes survive untouched — no path is ever interpolated into a command string.
 */
const PRELUDE = `
# ── helpers ───────────────────────────────────────────────────────────
# Notification text goes through argv, not interpolated into AppleScript, so
# quotes in filenames can't break (or inject into) the script.
notify() {
  /usr/bin/osascript -e 'on run argv
    display notification (item 1 of argv) with title "PDF Toolkit"
  end run' "$1" >/dev/null 2>&1
}

find_bin() {
  for p in "/opt/homebrew/bin/$1" "/usr/local/bin/$1" "/usr/bin/$1"; do
    if [ -x "$p" ]; then printf '%s' "$p"; return 0; fi
  done
  return 1
}

human() {
  /usr/bin/awk -v b="$1" 'BEGIN{
    if (b < 1024) { printf "%d B", b }
    else if (b < 1048576) { printf "%.0f KB", b/1024 }
    else if (b < 1073741824) { printf "%.1f MB", b/1048576 }
    else { printf "%.1f GB", b/1073741824 }
  }'
}

size_of() { /usr/bin/stat -f%z "$1" 2>/dev/null || printf '0'; }

# Write next to the original, unless that folder is read-only (a mounted DMG, a
# locked folder) — then fall back to Downloads rather than failing outright.
out_dir_for() {
  d=$(/usr/bin/dirname "$1")
  if [ -w "$d" ]; then printf '%s' "$d"; else printf '%s' "$HOME/Downloads"; fi
}

# Never overwrite: append -2, -3, … until the name is free.
unique_out() {
  _dir="$1"; _base="$2"; _ext="$3"
  _candidate="$_dir/$_base.$_ext"
  _i=2
  while [ -e "$_candidate" ]; do
    _candidate="$_dir/$_base-$_i.$_ext"
    _i=$((_i + 1))
  done
  printf '%s' "$_candidate"
}

unique_dir() {
  _candidate="$1/$2"
  _i=2
  while [ -e "$_candidate" ]; do
    _candidate="$1/$2-$_i"
    _i=$((_i + 1))
  done
  printf '%s' "$_candidate"
}

base_of() {
  _n=$(/usr/bin/basename "$1")
  printf '%s' "\${_n%.*}"
}

# An iCloud file that hasn't downloaded has no bytes at its visible path — the
# data sits in a sibling ".name.icloud" placeholder. Ask the daemon for it and
# wait briefly rather than reporting the file as unreadable.
materialize() {
  _d=$(/usr/bin/dirname "$1")
  _b=$(/usr/bin/basename "$1")
  [ -e "$_d/.$_b.icloud" ] || return 1
  /usr/bin/brctl download "$1" >/dev/null 2>&1 || return 1
  _n=0
  while [ "$_n" -lt 20 ]; do
    [ -s "$1" ] && return 0
    /bin/sleep 0.5
    _n=$((_n + 1))
  done
  return 1
}

# ── selection vetting ─────────────────────────────────────────────────
# Everything downstream works from FILES, which holds only PDFs that are
# genuinely usable. Each rejection reason is counted separately so the
# notification can say what was wrong instead of just "it didn't work".
MAXFILES=200
FILES=()
SEEN=()
SKIP_TYPE=0
SKIP_UNREADABLE=0
SKIP_EMPTY=0
SKIP_LOCKED=0
SKIP_BROKEN=0
SKIP_CAP=0

QPDF_BIN=$(find_bin qpdf || printf '')

for f in "$@"; do
  if [ \${#FILES[@]} -ge "$MAXFILES" ]; then SKIP_CAP=$((SKIP_CAP + 1)); continue; fi

  _ok=0
  for _e in \${=ALLOWED_EXT}; do
    case "$f:l" in *.$_e) _ok=1; break ;; esac
  done
  if [ "$_ok" -eq 0 ]; then SKIP_TYPE=$((SKIP_TYPE + 1)); continue; fi

  # Resolve aliases and symlinks so the same file selected twice, or via an
  # alias, is only processed once.
  rp=$(/bin/realpath "$f" 2>/dev/null || printf '%s' "$f")

  dup=0
  for s in "\${SEEN[@]}"; do
    if [ "$s" = "$rp" ]; then dup=1; break; fi
  done
  [ "$dup" -eq 1 ] && continue
  SEEN+=("$rp")

  if [ ! -r "$rp" ] || [ ! -s "$rp" ]; then
    if ! materialize "$rp"; then
      if [ -e "$rp" ]; then SKIP_EMPTY=$((SKIP_EMPTY + 1)); else SKIP_UNREADABLE=$((SKIP_UNREADABLE + 1)); fi
      continue
    fi
  fi

  if [ "$VET_PDF" = "1" ] && [ -n "$QPDF_BIN" ]; then
    # exit 0 means encrypted. Nothing here can read one without the password.
    if "$QPDF_BIN" --is-encrypted "$rp" 2>/dev/null; then
      SKIP_LOCKED=$((SKIP_LOCKED + 1))
      continue
    fi
    if ! "$QPDF_BIN" --check "$rp" >/dev/null 2>&1; then
      SKIP_BROKEN=$((SKIP_BROKEN + 1))
      continue
    fi
  fi

  FILES+=("$rp")
done

# Stable, predictable order. Finder's pasteboard order isn't guaranteed, and
# merge output depends on it, so sort naturally (page2 before page10).
if [ \${#FILES[@]} -gt 1 ]; then
  FILES=("\${(@f)$(printf '%s\\n' "\${FILES[@]}" | /usr/bin/sort -V)}")
fi

# Explain the specific reason when nothing survived vetting.
if [ \${#FILES[@]} -eq 0 ]; then
  if [ "$SKIP_LOCKED" -gt 0 ]; then
    notify "That PDF is password-protected. Unlock it first, then try again."
  elif [ "$SKIP_BROKEN" -gt 0 ]; then
    notify "That PDF looks damaged, so it can't be read."
  elif [ "$SKIP_EMPTY" -gt 0 ]; then
    notify "That file is empty."
  elif [ "$SKIP_UNREADABLE" -gt 0 ]; then
    notify "That file couldn't be read. If it's in iCloud, download it first."
  else
    notify "No $KIND_PLURAL in that selection."
  fi
  exit 0
fi

# Partial problems ride along on the success notification.
SKIPNOTE=""
[ "$SKIP_TYPE" -gt 0 ] && SKIPNOTE="$SKIPNOTE · $SKIP_TYPE of the wrong type skipped"
[ "$SKIP_LOCKED" -gt 0 ] && SKIPNOTE="$SKIPNOTE · $SKIP_LOCKED password-protected skipped"
[ "$SKIP_BROKEN" -gt 0 ] && SKIPNOTE="$SKIPNOTE · $SKIP_BROKEN damaged skipped"
[ "$SKIP_EMPTY" -gt 0 ] && SKIPNOTE="$SKIPNOTE · $SKIP_EMPTY empty skipped"
[ "$SKIP_UNREADABLE" -gt 0 ] && SKIPNOTE="$SKIPNOTE · $SKIP_UNREADABLE unreadable skipped"
[ "$SKIP_CAP" -gt 0 ] && SKIPNOTE="$SKIPNOTE · over $MAXFILES files, rest ignored"

# A long job with no feedback looks broken, so say we started.
TOTALBYTES=0
for f in "\${FILES[@]}"; do TOTALBYTES=$((TOTALBYTES + $(size_of "$f"))); done
# Select the finished work in Finder — the calm equivalent of a Reveal button,
# which display notification cannot offer.
reveal() { [ -e "$1" ] && /usr/bin/open -R "$1" >/dev/null 2>&1; }

announce() {
  if [ "$TOTALBYTES" -gt 26214400 ] || [ \${#FILES[@]} -gt 5 ]; then
    notify "$1 \${#FILES[@]} file(s), $(human $TOTALBYTES)…"
  fi
}

# ── operations ────────────────────────────────────────────────────────
do_merge() {
  QPDF=$(find_bin qpdf) || { notify "Merging needs qpdf: brew install qpdf"; return 0; }
  if [ \${#FILES[@]} -lt 2 ]; then
    notify "Merging needs 2 or more PDFs — only one was usable."
    return 0
  fi
  announce "Merging"

  first="\${FILES[1]}"
  dir=$(out_dir_for "$first")
  base=$(base_of "$first")
  out=$(unique_out "$dir" "\${base}_merged" pdf)

  if "$QPDF" --empty --pages "\${FILES[@]}" -- "$out" 2>/dev/null; then
    pages=$("$QPDF" --show-npages "$out" 2>/dev/null || printf '?')
    notify "\${#FILES[@]} PDFs merged → $pages pages · $(human $(size_of "$out"))$SKIPNOTE"
    reveal "$out"
  else
    notify "Couldn't merge those.$SKIPNOTE"
  fi
}

do_compress() {
  GS=$(find_bin gs) || { notify "Compressing needs Ghostscript: brew install ghostscript"; return 0; }
  announce "Compressing"

  _before=0; _after=0; _count=0; _last=""; _nogain=0
  for f in "\${FILES[@]}"; do
    dir=$(out_dir_for "$f")
    base=$(base_of "$f")
    out=$(unique_out "$dir" "\${base}_compressed" pdf)
    b=$(size_of "$f")

    # /ebook keeps text sharp at ~150dpi images — a sane "make this smaller".
    if "$GS" -sDEVICE=pdfwrite -dCompatibilityLevel=1.4 -dPDFSETTINGS=/ebook \\
         -dNOPAUSE -dQUIET -dBATCH -sOutputFile="$out" "$f" >/dev/null 2>&1; then
      a=$(size_of "$out")
      # Handing back a "compressed" file that grew is worse than doing nothing.
      if [ "$a" -ge "$b" ]; then
        /bin/rm -f "$out"
        _nogain=$((_nogain + 1))
        continue
      fi
      _before=$((_before + b)); _after=$((_after + a))
      _count=$((_count + 1)); _last="$out"
    fi
  done

  if [ "$_count" -eq 0 ]; then
    if [ "$_nogain" -gt 0 ]; then
      notify "Already as small as it gets — nothing changed.$SKIPNOTE"
    else
      notify "Couldn't compress those.$SKIPNOTE"
    fi
    return 0
  fi

  pct=$(/usr/bin/awk -v b=$_before -v a=$_after 'BEGIN{printf "%d", (b-a)*100/b}')
  if [ "$_count" -eq 1 ]; then
    notify "$(/usr/bin/basename "$_last") · $(human $_before) → $(human $_after) ($pct% smaller)$SKIPNOTE"
  else
    notify "$_count PDFs · $(human $_before) → $(human $_after) ($pct% smaller)$SKIPNOTE"
  fi
  reveal "$_last"
}

do_split() {
  QPDF=$(find_bin qpdf) || { notify "Splitting needs qpdf: brew install qpdf"; return 0; }
  announce "Splitting"

  _total=0; _single=0; _lastdir=""
  for f in "\${FILES[@]}"; do
    pages=$("$QPDF" --show-npages "$f" 2>/dev/null || printf '0')
    if [ "$pages" -lt 2 ]; then _single=$((_single + 1)); continue; fi

    dir=$(out_dir_for "$f")
    base=$(base_of "$f")
    target=$(unique_dir "$dir" "\${base}_pages")
    /bin/mkdir -p "$target" || continue

    if "$QPDF" --split-pages "$f" "$target/\${base}_page-%d.pdf" 2>/dev/null; then
      n=$(/usr/bin/find "$target" -name '*.pdf' -type f | /usr/bin/wc -l | /usr/bin/tr -d ' ')
      _total=$((_total + n)); _lastdir="$target"
    else
      /bin/rmdir "$target" 2>/dev/null
    fi
  done

  if [ "$_total" -eq 0 ]; then
    if [ "$_single" -gt 0 ]; then
      notify "Nothing to split — single-page PDF.$SKIPNOTE"
    else
      notify "Couldn't split those.$SKIPNOTE"
    fi
    return 0
  fi

  NOTE="$SKIPNOTE"
  [ "$_single" -gt 0 ] && NOTE="$NOTE · $_single single-page skipped"
  notify "$_total pages extracted into $(/usr/bin/basename "$_lastdir")$NOTE"
  reveal "$_lastdir"
}

# $1 is the pdftoppm format flag, $2 the label used for the folder and message.
do_images() {
  PDFTOPPM=$(find_bin pdftoppm) || { notify "This needs Poppler: brew install poppler"; return 0; }
  _flag="$1"; _label="$2"
  announce "Converting"

  _total=0; _lastdir=""
  for f in "\${FILES[@]}"; do
    dir=$(out_dir_for "$f")
    base=$(base_of "$f")
    # One folder per source, so a 40-page document doesn't litter the desktop.
    target=$(unique_dir "$dir" "\${base}_\${_label:l}")
    /bin/mkdir -p "$target" || continue

    if "$PDFTOPPM" "$_flag" -r 150 "$f" "$target/page" >/dev/null 2>&1; then
      n=$(/usr/bin/find "$target" -type f -name 'page*' | /usr/bin/wc -l | /usr/bin/tr -d ' ')
      if [ "$n" -eq 0 ]; then /bin/rmdir "$target" 2>/dev/null; continue; fi
      _total=$((_total + n)); _lastdir="$target"
    else
      /bin/rmdir "$target" 2>/dev/null
    fi
  done

  if [ "$_total" -eq 0 ]; then
    notify "Couldn't convert those.$SKIPNOTE"
    return 0
  fi
  notify "$_total page(s) saved as $_label in $(/usr/bin/basename "$_lastdir")$SKIPNOTE"
  reveal "$_lastdir"
}
# ── image operations ──────────────────────────────────────────────────
# sips ships with macOS and reads/writes everything except WebP, which needs
# cwebp; that one format is therefore the only branch that can be unavailable.
do_img_convert() {
  _ext="$1"
  SIPS=/usr/bin/sips
  CWEBP=""
  if [ "$_ext" = "webp" ]; then
    CWEBP=$(find_bin cwebp) || { notify "WebP needs cwebp: brew install webp"; return 0; }
  fi
  announce "Converting"

  _count=0; _last=""; _same=0
  for f in "\${FILES[@]}"; do
    # Converting to the format it already is would just make a duplicate.
    _cur="\${f:e:l}"
    [ "$_cur" = "$_ext" ] && { _same=$((_same + 1)); continue; }
    [ "$_cur" = "jpeg" ] && [ "$_ext" = "jpg" ] && { _same=$((_same + 1)); continue; }

    dir=$(out_dir_for "$f")
    base=$(base_of "$f")
    out=$(unique_out "$dir" "$base" "$_ext")

    if [ "$_ext" = "webp" ]; then
      # sips cannot write WebP, so decode to a temporary PNG and encode that.
      tmp="\${TMPDIR:-/tmp}/pdftk_$$_$(/usr/bin/basename "$base").png"
      if "$SIPS" -s format png --out "$tmp" "$f" >/dev/null 2>&1 \
         && "$CWEBP" -quiet -q 90 "$tmp" -o "$out" >/dev/null 2>&1; then
        _count=$((_count + 1)); _last="$out"
      fi
      /bin/rm -f "$tmp"
    else
      case "$_ext" in
        jpg) _fmt=jpeg ;;
        tif) _fmt=tiff ;;
        *)   _fmt="$_ext" ;;
      esac
      if "$SIPS" -s format "$_fmt" --out "$out" "$f" >/dev/null 2>&1; then
        _count=$((_count + 1)); _last="$out"
      fi
    fi
  done

  if [ "$_count" -eq 0 ]; then
    if [ "$_same" -gt 0 ]; then
      notify "Already \${_ext:u} — nothing to convert.$SKIPNOTE"
    else
      notify "Couldn't convert those.$SKIPNOTE"
    fi
    return 0
  fi

  NOTE="$SKIPNOTE"
  [ "$_same" -gt 0 ] && NOTE="$NOTE · $_same already \${_ext:u}"
  if [ "$_count" -eq 1 ]; then
    notify "$(/usr/bin/basename "$_last") · $(human $(size_of "$_last"))$NOTE"
  else
    notify "$_count images → \${_ext:u}$NOTE"
  fi
  reveal "$_last"
}

do_img_compress() {
  SIPS=/usr/bin/sips
  CWEBP=$(find_bin cwebp || printf '')
  announce "Compressing"

  _before=0; _after=0; _count=0; _last=""; _nogain=0; _noalpha=0
  for f in "\${FILES[@]}"; do
    dir=$(out_dir_for "$f")
    base=$(base_of "$f")
    b=$(size_of "$f")

    # Always emitting JPEG compresses best but silently flattens transparency,
    # which ruins logos and screenshots — so alpha images go to lossy WebP, and
    # are left alone when cwebp isn't available.
    _alpha=0
    if "$SIPS" -g hasAlpha "$f" 2>/dev/null | /usr/bin/grep -qi "hasAlpha: yes"; then _alpha=1; fi
    if [ "$_alpha" -eq 1 ] && [ -z "$CWEBP" ]; then _noalpha=$((_noalpha + 1)); continue; fi

    if [ "$_alpha" -eq 1 ]; then
      out=$(unique_out "$dir" "\${base}_compressed" webp)
      tmp="\${TMPDIR:-/tmp}/pdftk_$$_c.png"
      "$SIPS" -s format png --out "$tmp" "$f" >/dev/null 2>&1 \
        && "$CWEBP" -quiet -q 65 "$tmp" -o "$out" >/dev/null 2>&1
      /bin/rm -f "$tmp"
    else
      out=$(unique_out "$dir" "\${base}_compressed" jpg)
      "$SIPS" -s format jpeg -s formatOptions 65 --out "$out" "$f" >/dev/null 2>&1
    fi

    [ -f "$out" ] || continue
    a=$(size_of "$out")
    # A "compressed" file that grew is worse than doing nothing.
    if [ "$a" -ge "$b" ]; then /bin/rm -f "$out"; _nogain=$((_nogain + 1)); continue; fi
    _before=$((_before + b)); _after=$((_after + a))
    _count=$((_count + 1)); _last="$out"
  done

  if [ "$_count" -eq 0 ]; then
    if [ "$_noalpha" -gt 0 ]; then
      notify "These have transparency — compressing them needs cwebp: brew install webp"
    elif [ "$_nogain" -gt 0 ]; then
      notify "Already as small as it gets — nothing changed.$SKIPNOTE"
    else
      notify "Couldn't compress those.$SKIPNOTE"
    fi
    return 0
  fi

  pct=$(/usr/bin/awk -v b=$_before -v a=$_after 'BEGIN{printf "%d", (b-a)*100/b}')
  NOTE="$SKIPNOTE"
  [ "$_noalpha" -gt 0 ] && NOTE="$NOTE · $_noalpha with transparency skipped"
  if [ "$_count" -eq 1 ]; then
    notify "$(/usr/bin/basename "$_last") · $(human $_before) → $(human $_after) ($pct% smaller)$NOTE"
  else
    notify "$_count images · $(human $_before) → $(human $_after) ($pct% smaller)$NOTE"
  fi
  reveal "$_last"
}

`;

/**
 * The catalogue.
 *
 * `pdf-toolkit` is the default because it is the only way to get what a Finder
 * context menu cannot do on its own: hide an operation that doesn't apply. A
 * Service is chosen by *file type* — there is no selection-count predicate
 * anywhere in NSServices, and no system workflow uses one — so a "Merge PDFs"
 * row is either always present or never present. Offering the operations inside
 * a chooser moves that decision to a point where the count is known, so Merge
 * simply isn't listed for a single PDF.
 *
 * The individual actions below remain available for anyone who prefers one click
 * over two; they're off by default.
 */
export const ACTIONS: readonly ActionDef[] = [
  {
    op: "compress",
    title: "Compress PDF",
    menuTitle: "Compress",
    group: "pdf",
    sendTypes: UTI.pdf,
    defaultOn: true,
    requiresBin: "gs",
    body: `
do_compress
`,
  },
  {
    op: "merge",
    title: "Merge PDFs",
    menuTitle: "Merge",
    group: "pdf",
    sendTypes: UTI.pdf,
    defaultOn: true,
    requiresBin: "qpdf",
    body: `
do_merge
`,
  },
  {
    op: "pdf-to-jpg",
    title: "PDF to JPG",
    menuTitle: "Convert to JPG",
    group: "pdf",
    sendTypes: UTI.pdf,
    defaultOn: true,
    requiresBin: "pdftoppm",
    body: `
do_images -jpeg JPG
`,
  },
  {
    op: "pdf-to-png",
    title: "PDF to PNG",
    menuTitle: "Convert to PNG",
    group: "pdf",
    sendTypes: UTI.pdf,
    defaultOn: true,
    requiresBin: "pdftoppm",
    body: `
do_images -png PNG
`,
  },
  {
    op: "split-pages",
    title: "Split Every Page",
    menuTitle: "Split",
    group: "pdf",
    sendTypes: UTI.pdf,
    defaultOn: true,
    requiresBin: "qpdf",
    body: `
do_split
`,
  },
  {
    op: "image-to-jpg",
    title: "Convert Image to JPG",
    menuTitle: "Convert to JPG",
    group: "image",
    sendTypes: UTI.image,
    defaultOn: true,
    requiresBin: "sips",
    body: `
do_img_convert jpg
`,
  },
  {
    op: "image-to-png",
    title: "Convert Image to PNG",
    menuTitle: "Convert to PNG",
    group: "image",
    sendTypes: UTI.image,
    defaultOn: true,
    requiresBin: "sips",
    body: `
do_img_convert png
`,
  },
  {
    op: "image-to-webp",
    title: "Convert Image to WebP",
    menuTitle: "Convert to WebP",
    group: "image",
    sendTypes: UTI.image,
    defaultOn: true,
    requiresBin: "cwebp",
    body: `
do_img_convert webp
`,
  },
  {
    op: "image-to-heic",
    title: "Convert Image to HEIC",
    menuTitle: "Convert to HEIC",
    group: "image",
    sendTypes: UTI.image,
    defaultOn: true,
    requiresBin: "sips",
    body: `
do_img_convert heic
`,
  },
  {
    op: "image-to-tiff",
    title: "Convert Image to TIFF",
    menuTitle: "Convert to TIFF",
    group: "image",
    sendTypes: UTI.image,
    defaultOn: true,
    requiresBin: "sips",
    body: `
do_img_convert tiff
`,
  },
  {
    op: "compress-image",
    title: "Compress Image",
    menuTitle: "Compress",
    group: "image",
    sendTypes: UTI.image,
    defaultOn: true,
    requiresBin: "sips",
    body: `
do_img_compress
`,
  },
];

export function findAction(op: string): ActionDef | undefined {
  return ACTIONS.find((a) => a.op === op);
}

const BUNDLE_PREFIX = "app.pdftoolkit.quickaction";
const SERVICES_DIR = join(homedir(), "Library", "Services");

function findBin(name: string): string | null {
  for (const p of [`/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`, `/usr/bin/${name}`]) {
    if (existsSync(p)) {
      return p;
    }
  }
  return null;
}

/** An action whose tool is missing would only ever fail, so it isn't offered. */
export function isAvailable(action: ActionDef): boolean {
  return findBin(action.requiresBin) !== null;
}

/** Which tools are present, for the Settings UI to explain what's missing. */
export function toolStatus(): Record<RequiredBin, boolean> {
  return {
    qpdf: findBin("qpdf") !== null,
    gs: findBin("gs") !== null,
    pdftoppm: findBin("pdftoppm") !== null,
    cwebp: findBin("cwebp") !== null,
    sips: findBin("sips") !== null,
  };
}

/** Write a plist by handing JSON to plutil — avoids hand-rolling XML escaping. */
async function writePlist(value: unknown, outPath: string): Promise<void> {
  const tmp = join(tmpdir(), `qa_plist_${Date.now()}_${Math.random().toString(36).slice(2)}.json`);
  await writeFile(tmp, JSON.stringify(value), "utf-8");
  try {
    await execFileP("/usr/bin/plutil", ["-convert", "xml1", "-o", outPath, tmp]);
  } finally {
    await rm(tmp, { force: true });
  }
}

/** What each file type's selection vetting should accept and check. */
const SELECTION_CONFIG: Record<ActionGroup, { exts: string; vetPdf: boolean; plural: string }> = {
  pdf: { exts: "pdf", vetPdf: true, plural: "PDFs" },
  image: {
    exts: "jpg jpeg png webp heic heif tiff tif gif bmp",
    // Encryption and structure checks are qpdf-specific; meaningless here.
    vetPdf: false,
    plural: "images",
  },
};

function buildScript(action: ActionDef): string {
  const config = SELECTION_CONFIG[action.group];
  // zsh, because the prelude uses arrays. Note zsh arrays are 1-indexed.
  return `#!/bin/zsh
# PDF Toolkit — "${action.title}" Quick Action. Generated; edits are overwritten.
set -u

ALLOWED_EXT="${config.exts}"
VET_PDF=${config.vetPdf ? "1" : "0"}
KIND_PLURAL="${config.plural}"
${PRELUDE}
${action.body}
`;
}

/** Where the standalone dispatching copy of the operations lives. */
export function opsScriptPath(): string {
  return join(app.getPath("userData"), "pdf-ops.sh");
}

/**
 * Write the operations out as one script that takes the op name as its first
 * argument, so callers outside the Services menu — the menu-bar tray — run
 * exactly the same code the Quick Actions do.
 */
export async function writeOpsScript(): Promise<string> {
  const path = opsScriptPath();

  const script = `#!/bin/zsh
# PDF Toolkit — shared operations. Generated; edits are overwritten.
#
# Usage: pdf-ops.sh <op> <file>...
#   ops: merge | split | compress | tojpg | topng
#        img-jpg | img-png | img-webp | img-heic | img-tiff | img-compress
set -u

OP="\${1:-}"
shift 2>/dev/null || true

# Images and PDFs need different vetting, so pick it from the op.
case "$OP" in
  img-*)
    ALLOWED_EXT="${SELECTION_CONFIG.image.exts}"
    VET_PDF=0
    KIND_PLURAL="${SELECTION_CONFIG.image.plural}"
    ;;
  *)
    ALLOWED_EXT="${SELECTION_CONFIG.pdf.exts}"
    VET_PDF=1
    KIND_PLURAL="${SELECTION_CONFIG.pdf.plural}"
    ;;
esac
${PRELUDE}

case "$OP" in
  merge)        do_merge ;;
  split)        do_split ;;
  compress)     do_compress ;;
  tojpg)        do_images -jpeg JPG ;;
  topng)        do_images -png PNG ;;
  img-jpg)      do_img_convert jpg ;;
  img-png)      do_img_convert png ;;
  img-webp)     do_img_convert webp ;;
  img-heic)     do_img_convert heic ;;
  img-tiff)     do_img_convert tiff ;;
  img-compress) do_img_compress ;;
  *)            notify "Unknown operation: $OP" ;;
esac
`;

  await writeFile(path, script, { mode: 0o755 });
  return path;
}

function workflowPath(action: ActionDef): string {
  return join(SERVICES_DIR, `${action.title}.workflow`);
}

/**
 * Parent row that all operations nest under. A slash in an `NSMenuItem` name is
 * how the Services menu builds a submenu, so every action declaring the same
 * prefix collects into one row instead of scattering across the context menu.
 */
const MENU_PARENT = "PDF Toolkit";

function infoPlist(action: ActionDef): Record<string, unknown> {
  return {
    CFBundleDevelopmentRegion: "en_US",
    CFBundleIdentifier: `${BUNDLE_PREFIX}.${action.op}`,
    CFBundleName: action.title,
    CFBundleShortVersionString: "1.0",
    NSServices: [
      {
        NSMenuItem: { default: `${MENU_PARENT}/${action.menuTitle}` },
        NSMessage: "runWorkflowAsService",
        NSSendFileTypes: [...action.sendTypes],
        // No NSRequiredContext: we want this in every app, not just Finder.
      },
    ],
  };
}

const RUN_SHELL_ACTION = "/System/Library/Automator/Run Shell Script.action";

function documentWflow(script: string): Record<string, unknown> {
  const uuid = () =>
    "XXXXXXXX-XXXX-4XXX-8XXX-XXXXXXXXXXXX".replace(/X/g, () =>
      Math.floor(Math.random() * 16)
        .toString(16)
        .toUpperCase(),
    );

  return {
    AMApplicationBuild: "528",
    AMApplicationVersion: "2.10",
    AMDocumentVersion: "2",
    actions: [
      {
        action: {
          AMAccepts: {
            Container: "List",
            Optional: true,
            Types: ["com.apple.cocoa.string"],
          },
          AMActionVersion: "2.0.3",
          AMApplication: ["Automator"],
          AMParameterProperties: {
            COMMAND_STRING: {},
            CheckedForUserDefaultShell: {},
            inputMethod: {},
            shell: {},
            source: {},
          },
          AMProvides: {
            Container: "List",
            Types: ["com.apple.cocoa.string"],
          },
          ActionBundlePath: RUN_SHELL_ACTION,
          ActionName: "Run Shell Script",
          ActionParameters: {
            COMMAND_STRING: script,
            CheckedForUserDefaultShell: true,
            // 1 = pass the selection as arguments ("$@"), not on stdin.
            inputMethod: 1,
            shell: "/bin/zsh",
            source: "",
          },
          BundleIdentifier: "com.apple.RunShellScript",
          CFBundleVersion: "2.0.3",
          CanShowSelectedItemsWhenRun: false,
          CanShowWhenRun: true,
          Category: ["AMCategoryUtilities"],
          "Class Name": "RunShellScriptAction",
          InputUUID: uuid(),
          Keywords: ["Shell", "Script", "Command", "Run", "Unix"],
          OutputUUID: uuid(),
          UUID: uuid(),
          UnlocalizedApplications: ["Automator"],
          arguments: {},
          isViewVisible: 1,
          location: "309.000000:253.000000",
          nibPath: `${RUN_SHELL_ACTION}/Contents/Resources/Base.lproj/main.nib`,
        },
        isViewVisible: 1,
      },
    ],
    connectors: {},
    workflowMetaData: {
      presentationMode: 0,
      processesInput: 0,
      serviceInputTypeIdentifier: "com.apple.Automator.fileSystemObject",
      serviceOutputTypeIdentifier: "com.apple.Automator.nothing",
      serviceProcessesInput: 0,
      workflowTypeIdentifier: "com.apple.Automator.servicesMenu",
    },
  };
}

/** Write one `.workflow` bundle into ~/Library/Services. */
export async function installAction(action: ActionDef): Promise<void> {
  if (!isAvailable(action)) {
    throw new Error(`${action.title} needs ${action.requiresBin}, which isn't installed.`);
  }

  const root = workflowPath(action);
  const contents = join(root, "Contents");
  await mkdir(contents, { recursive: true });

  await writePlist(infoPlist(action), join(contents, "Info.plist"));
  await writePlist(documentWflow(buildScript(action)), join(contents, "document.wflow"));

  logger.info("quick-actions", "Installed Quick Action", { op: action.op, path: root });
}

export async function removeAction(action: ActionDef): Promise<void> {
  await rm(workflowPath(action), { recursive: true, force: true });
  logger.info("quick-actions", "Removed Quick Action", { op: action.op });
}

/** Ops currently present in ~/Library/Services, identified by bundle id. */
export async function installedOps(): Promise<string[]> {
  if (!existsSync(SERVICES_DIR)) {
    return [];
  }

  const ops: string[] = [];
  let entries: string[];
  try {
    entries = await readdir(SERVICES_DIR);
  } catch {
    return [];
  }

  for (const entry of entries) {
    if (!entry.endsWith(".workflow")) {
      continue;
    }
    try {
      const raw = await readFile(join(SERVICES_DIR, entry, "Contents", "Info.plist"), "utf-8");
      const match = raw.match(new RegExp(`<string>${BUNDLE_PREFIX}\\.([a-z0-9-]+)</string>`, "i"));
      if (match?.[1]) {
        ops.push(match[1]);
      }
    } catch {
      // Not one of ours, or unreadable.
    }
  }
  return ops;
}

/** Nudge the Services menu to pick up changes without a logout. */
export async function refreshServicesMenu(): Promise<void> {
  const pbs = "/System/Library/CoreServices/pbs";
  try {
    if (existsSync(pbs)) {
      await execFileP(pbs, ["-flush"]);
    }
  } catch (error) {
    logger.warn?.("quick-actions", "Services menu refresh failed (harmless)", error);
  }
}

/**
 * First-run install of the default set. Stamped so removing an action doesn't
 * see it silently reappear on the next launch.
 */
export async function installDefaultsOnce(): Promise<void> {
  const stamp = join(app.getPath("userData"), ".quick-actions-installed");
  if (existsSync(stamp)) {
    return;
  }

  const defaults = ACTIONS.filter((a) => a.defaultOn && isAvailable(a));
  const installed: string[] = [];
  for (const action of defaults) {
    try {
      await installAction(action);
      installed.push(action.op);
    } catch (error) {
      logger.error("quick-actions", "Default install failed", { op: action.op, error });
    }
  }

  // Only stamp when something landed, so a failed first run is retried next
  // launch rather than silently written off.
  if (installed.length === 0) {
    logger.error("quick-actions", "No default Quick Actions could be installed");
    return;
  }

  await refreshServicesMenu();
  await writeFile(stamp, new Date().toISOString(), "utf-8");
  logger.info("quick-actions", "Installed default Quick Actions", {
    count: installed.length,
    ops: installed,
  });
}

/**
 * Rewrite every installed workflow, picking up script changes and dropping any
 * whose tool has since disappeared.
 */
export async function reinstallExisting(): Promise<void> {
  const ops = await installedOps();
  let changed = false;

  for (const op of ops) {
    const action = findAction(op);
    if (!action) {
      continue;
    }
    if (!isAvailable(action)) {
      await removeAction(action).catch(() => {});
      changed = true;
      continue;
    }
    await installAction(action)
      .then(() => {
        changed = true;
      })
      .catch((error) => logger.error("quick-actions", "Reinstall failed", { op, error }));
  }

  if (changed) {
    await refreshServicesMenu();
  }
}
