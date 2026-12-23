// The one call of 07 §6.4: renderChipImage(spec) draws a chip or a numbered circle in the system font with the
// colours the app passes in, writes a PNG into the cache directory off the UI thread and answers its file URL and
// size in points. It logs nothing and reads nothing but what it is handed.
import CryptoKit
import ExpoModulesCore
import UIKit

struct RunRecord: Record {
  @Field var text: String = ""
  @Field var bold: Bool = false
}

struct ColoursRecord: Record {
  @Field var ink: String = ""
  @Field var fill: String = ""
  @Field var ring: String = ""
  @Field var shadow: String = ""
}

struct CircleRecord: Record {
  @Field var diameter: Double = 0
  @Field var ringWidth: Double = 0
}

struct ChipSpecRecord: Record {
  @Field var kind: String = ""
  @Field var runs: [RunRecord] = []
  @Field var colours: ColoursRecord = ColoursRecord()
  @Field var circle: CircleRecord? = nil
  @Field var fontScale: Double = 1
  @Field var pixelRatio: Double = 1
  @Field var boldText: Bool = false
  @Field var styleVersion: Int = 0
}

internal final class ChipNotDrawnException: Exception {
  override var reason: String { "chip not drawn" }
}

private let pillHeight: CGFloat = 24
private let pillPadding: CGFloat = 9
private let margin: CGFloat = 6

/** `#RRGGBB` only: the colours are the app's tokens. */
private func colour(_ hex: String) throws -> UIColor {
  guard hex.count == 7, hex.hasPrefix("#"), let value = UInt32(hex.dropFirst(), radix: 16) else {
    throw ChipNotDrawnException()
  }
  return UIColor(
    red: CGFloat((value >> 16) & 0xff) / 255,
    green: CGFloat((value >> 8) & 0xff) / 255,
    blue: CGFloat(value & 0xff) / 255,
    alpha: 1
  )
}

public class ChipImageModule: Module {
  private func directory() throws -> URL {
    let caches = try FileManager.default.url(
      for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    let chips = caches.appendingPathComponent("chips", isDirectory: true)
    try FileManager.default.createDirectory(at: chips, withIntermediateDirectories: true)
    return chips
  }

  public func definition() -> ModuleDefinition {
    Name("ChipImage")

    AsyncFunction("renderChipImage") { (spec: ChipSpecRecord) -> [String: Any] in
      // The cluster teardrop belongs to Home's clustering and is not drawn yet.
      if spec.kind == "clusterCount" { throw ChipNotDrawnException() }
      let ink = try colour(spec.colours.ink)
      let fill = try colour(spec.colours.fill)
      let ring = try colour(spec.colours.ring)
      let shadow = try colour(spec.colours.shadow)
      let circle = spec.circle

      // Bold Text draws each run one weight step heavier.
      let parts = spec.runs.map { run -> NSAttributedString in
        let weight: UIFont.Weight =
          run.bold ? (spec.boldText ? .heavy : .bold) : (spec.boldText ? .bold : .semibold)
        let size: CGFloat = run.bold && circle == nil ? 13 : 12
        return NSAttributedString(
          string: run.text,
          attributes: [
            .font: UIFont.monospacedDigitSystemFont(ofSize: size, weight: weight),
            .foregroundColor: ink,
          ])
      }
      let advance = parts.reduce(CGFloat(0)) { $0 + $1.size().width }
      let inner = circle.map { CGFloat($0.diameter) } ?? ceil(advance + 2 * pillPadding)
      let innerHeight = circle.map { CGFloat($0.diameter) } ?? pillHeight
      let factor = CGFloat(spec.fontScale)
      let size = CGSize(width: (inner + 2 * margin) * factor, height: (innerHeight + 2 * margin) * factor)

      let format = UIGraphicsImageRendererFormat()
      format.scale = CGFloat(spec.pixelRatio)
      format.opaque = false
      let data = UIGraphicsImageRenderer(size: size, format: format).pngData { context in
        let cg = context.cgContext
        cg.scaleBy(x: factor, y: factor)
        let shape = CGRect(x: margin, y: margin, width: inner, height: innerHeight)
        let pill = UIBezierPath(roundedRect: shape, cornerRadius: innerHeight / 2)
        // A shadow's offset and blur are not scaled by the context's transform, so they are scaled here.
        for (blur, down, alpha) in [(6.0, 2.0, 0.16), (1.5, 0.75, 0.26)] {
          cg.saveGState()
          cg.setShadow(
            offset: CGSize(width: 0, height: CGFloat(down) * factor),
            blur: CGFloat(blur) * factor,
            color: shadow.withAlphaComponent(CGFloat(alpha)).cgColor)
          fill.setFill()
          pill.fill()
          cg.restoreGState()
        }
        if let circle = circle {
          let width = CGFloat(circle.ringWidth)
          let edge = UIBezierPath(ovalIn: shape.insetBy(dx: width / 2, dy: width / 2))
          edge.lineWidth = width
          ring.setStroke()
          edge.stroke()
        }
        // One baseline that centres the capitals and digits in the pill.
        var x = shape.midX - advance / 2
        for part in parts {
          if let font = part.attribute(.font, at: 0, effectiveRange: nil) as? UIFont {
            let baseline = shape.midY + font.capHeight / 2
            part.draw(at: CGPoint(x: x, y: baseline - font.ascender))
          }
          x += part.size().width
        }
      }

      // Everything that is drawn names the file, so the same chip overwrites itself.
      let drawn = [
        spec.kind,
        spec.runs.map { "\($0.bold):\($0.text)" }.joined(separator: "|"),
        spec.colours.ink,
        spec.colours.fill,
        spec.colours.ring,
        "\(spec.fontScale)x\(spec.pixelRatio)x\(spec.boldText)",
        "\(circle?.diameter ?? 0)",
        "\(spec.styleVersion)",
      ].joined(separator: "\n")
      let name = SHA256.hash(data: Data(drawn.utf8)).prefix(16).map { String(format: "%02x", $0) }.joined()
      let file = try self.directory().appendingPathComponent("\(name).png")
      try data.write(to: file, options: .atomic)
      return [
        "uri": file.absoluteString,
        "width": Double(size.width),
        "height": Double(size.height),
        "pixelRatio": spec.pixelRatio,
      ]
    }

    AsyncFunction("removeChipImage") { (uri: String) in
      // Only a file of this module's own directory is ever deleted.
      guard let file = URL(string: uri), file.isFileURL else { return }
      let own = try self.directory().standardizedFileURL.path
      if file.standardizedFileURL.deletingLastPathComponent().path == own {
        try? FileManager.default.removeItem(at: file)
      }
    }
  }
}
