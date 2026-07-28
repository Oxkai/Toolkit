import AppKit

let outDir = CommandLine.arguments[1]
// filename : SF Symbol name
// Prefer the `.fill` variant of each symbol so glyphs read as solid tiles,
// like real System Settings — falling back to the plain glyph for symbols that
// have no fill variant (scissors, crop, merge arrows, signature, translate).
let map: [(String, String)] = [
  ("general", "gearshape.fill"),
  ("accessibility", "accessibility"),
  ("appearance", "paintpalette.fill"),
  ("siri", "apple.intelligence"),
  ("wallpaper", "photo.fill"),
  ("merge", "arrow.triangle.merge"),
  ("split", "scissors"),
  ("organize", "square.grid.2x2.fill"),
  ("scan", "doc.viewfinder.fill"),
  ("compress", "rectangle.compress.vertical"),
  ("repair", "wrench.and.screwdriver.fill"),
  ("ocr", "doc.text.fill"),
  ("pdf-to-word", "doc.richtext.fill"),
  ("pdf-to-ppt", "rectangle.on.rectangle.angled.fill"),
  ("pdf-to-excel", "tablecells.fill"),
  ("word-to-pdf", "doc.richtext.fill"),
  ("ppt-to-pdf", "rectangle.on.rectangle.angled.fill"),
  ("excel-to-pdf", "tablecells.fill"),
  ("pdf-to-jpg", "photo.fill"),
  ("convert-image", "photo.on.rectangle.angled"),
  ("jpg-to-pdf", "photo.stack.fill"),
  ("html-to-pdf", "chevron.left.forwardslash.chevron.right"),
  ("pdf-to-pdfa", "archivebox.fill"),
  ("edit", "square.and.pencil"),
  ("watermark", "drop.fill"),
  ("rotate", "rotate.right.fill"),
  ("page-numbers", "textformat.123"),
  ("crop", "crop"),
  ("forms", "character.textbox"),
  ("sign", "signature"),
  ("unlock", "lock.open.fill"),
  ("protect", "lock.fill"),
  ("compare", "rectangle.split.2x1.fill"),
  ("redact", "eye.slash.fill"),
  ("summarize", "wand.and.sparkles"),
  ("translate", "translate"),
  ("markdown", "doc.plaintext.fill"),
  ("trim-video", "scissors"),
  ("crop-video", "crop"),
  ("compress-video", "rectangle.compress.vertical"),
  ("convert-video", "arrow.2.squarepath"),
  ("extract-audio", "music.note"),
  ("video-gif", "photo.stack.fill"),
  // ── UI glyphs (replacing lucide-react icons) ──
  ("ui-alert", "exclamationmark.circle.fill"),
  ("ui-check", "checkmark"),
  ("ui-chevron-right", "chevron.right"),
  ("ui-chevron-updown", "chevron.up.chevron.down"),
  ("ui-copy", "doc.on.doc.fill"),
  ("ui-download", "square.and.arrow.down.fill"),
  ("ui-upload", "icloud.and.arrow.up"),
  ("ui-eye", "eye.fill"),
  ("ui-filewarning", "exclamationmark.triangle.fill"),
  ("ui-folder", "folder.fill"),
  ("ui-grip", "line.3.horizontal"),
  ("ui-spinner", "arrow.triangle.2.circlepath"),
  ("ui-lock", "lock.fill"),
  ("ui-mic", "mic.fill"),
  ("ui-music", "music.note"),
  ("ui-pause", "pause.fill"),
  ("ui-pencil", "pencil"),
  ("ui-play", "play.fill"),
  ("ui-plus", "plus"),
  ("ui-rotate-left", "rotate.left.fill"),
  ("ui-rotate-right", "rotate.right.fill"),
  ("ui-x", "xmark"),
]

func render(_ symbolName: String, weight: NSFont.Weight, to path: String) -> Bool {
    let config = NSImage.SymbolConfiguration(pointSize: 64, weight: weight)
    guard let base = NSImage(systemSymbolName: symbolName, accessibilityDescription: nil),
          let sym = base.withSymbolConfiguration(config) else { return false }
    let s = sym.size
    let w = Int(ceil(s.width)), h = Int(ceil(s.height))
    guard w > 0, h > 0,
          let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h,
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { return false }
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    NSColor.black.set()
    sym.draw(in: NSRect(x: 0, y: 0, width: s.width, height: s.height))
    NSGraphicsContext.restoreGraphicsState()
    guard let png = rep.representation(using: .png, properties: [:]) else { return false }
    do { try png.write(to: URL(fileURLWithPath: path)); return true } catch { return false }
}

var missing: [String] = []
for (file, sym) in map {
    // Small UI glyphs read better lighter; the coloured tool tiles stay semibold.
    let weight: NSFont.Weight = file.hasPrefix("ui-") ? .regular : .semibold
    if !render(sym, weight: weight, to: "\(outDir)/\(file).png") { missing.append("\(file) (\(sym))") }
}
print("Generated \(map.count - missing.count)/\(map.count)")
if !missing.isEmpty { print("MISSING:", missing.joined(separator: ", ")) }
