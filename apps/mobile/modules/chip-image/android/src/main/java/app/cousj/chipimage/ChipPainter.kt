// Draws one chip or numbered circle (design 07 §6.4 "Chip images"): the phone's own font, the colours the app
// passes in. Only android.graphics here, so this file type-checks against a plain framework jar.
package app.cousj.chipimage

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Build
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.roundToInt

class Run(val text: String, val bold: Boolean)

class Circle(val diameter: Float, val ringWidth: Float)

class ChipDrawing(
  val runs: List<Run>,
  val ink: Int,
  val fill: Int,
  val ring: Int,
  val shadow: Int,
  val fontScale: Float,
  val pixelRatio: Float,
  /** Android's Bold Text: `Configuration.fontWeightAdjustment`, 0 when off. */
  val weightAdjustment: Int,
  val circle: Circle?,
)

class Painted(val bitmap: Bitmap, val width: Float, val height: Float)

private const val PILL_HEIGHT = 24f
private const val PILL_PADDING = 9f
private const val MARGIN = 6f
private const val TEXT_SIZE = 12f
private const val BOLD_TEXT_SIZE = 13f

object ChipPainter {
  private fun face(bold: Boolean, adjustment: Int): Typeface {
    val face = Typeface.create(if (bold) "sans-serif" else "sans-serif-medium", Typeface.NORMAL)
    val weight = if (bold) 700 else 500
    return if (Build.VERSION.SDK_INT >= 28) {
      Typeface.create(face, (weight + adjustment).coerceIn(1, 1000), false)
    } else {
      Typeface.create(face, if (bold) Typeface.BOLD else Typeface.NORMAL)
    }
  }

  private fun textPaint(run: Run, size: Float, drawing: ChipDrawing) =
    Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
      typeface = face(run.bold, drawing.weightAdjustment)
      textSize = size
      color = drawing.ink
      fontFeatureSettings = "tnum"
    }

  /** The fill with 07 §6.4's two-layer soft shadow: 6 dp blur 2 dp down, then 1.5 dp blur 0.75 dp down. */
  private fun shadowed(canvas: Canvas, shape: RectF, radius: Float, drawing: ChipDrawing, dp: Float) {
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = drawing.fill }
    for ((blur, down, alpha) in listOf(Triple(6f, 2f, 0.16f), Triple(1.5f, 0.75f, 0.26f))) {
      val tint = (drawing.shadow and 0x00ffffff) or ((alpha * 255).roundToInt() shl 24)
      // setShadowLayer's radius is about 1.7 times the Gaussian sigma a canvas blur of `blur` has (blur / 2).
      paint.setShadowLayer(blur * dp * 0.866f, 0f, down * dp, tint)
      canvas.drawRoundRect(shape, radius, radius, paint)
    }
  }

  fun paint(drawing: ChipDrawing): Painted {
    // Everything is measured in dp, then the canvas is scaled to device pixels.
    val circle = drawing.circle
    val paints = drawing.runs.map { run ->
      val size = if (run.bold && circle == null) BOLD_TEXT_SIZE else TEXT_SIZE
      textPaint(run, size, drawing)
    }
    val advance = drawing.runs.indices.sumOf { paints[it].measureText(drawing.runs[it].text).toDouble() }.toFloat()
    val inner = circle?.diameter ?: ceil(advance + 2 * PILL_PADDING)
    val innerHeight = circle?.diameter ?: PILL_HEIGHT
    val width = (inner + 2 * MARGIN) * drawing.fontScale
    val height = (innerHeight + 2 * MARGIN) * drawing.fontScale
    val scale = drawing.fontScale * drawing.pixelRatio
    val bitmap = Bitmap.createBitmap(
      max(1, (width * drawing.pixelRatio).roundToInt()),
      max(1, (height * drawing.pixelRatio).roundToInt()),
      Bitmap.Config.ARGB_8888,
    )
    val canvas = Canvas(bitmap)
    canvas.scale(scale, scale)

    val shape = RectF(MARGIN, MARGIN, MARGIN + inner, MARGIN + innerHeight)
    // A shadow layer's radius and offset are not scaled by the canvas, so they are given in pixels.
    shadowed(canvas, shape, innerHeight / 2, drawing, scale)
    if (circle != null) {
      val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = circle.ringWidth
        color = drawing.ring
      }
      canvas.drawCircle(shape.centerX(), shape.centerY(), (circle.diameter - circle.ringWidth) / 2, ring)
    }

    // One baseline that centres the capitals and digits, on a whole device pixel.
    val reference = paints.firstOrNull() ?: return Painted(bitmap, width, height)
    val bounds = android.graphics.Rect()
    reference.getTextBounds("0", 0, 1, bounds)
    val baseline = ((shape.centerY() - bounds.exactCenterY()) * scale).roundToInt() / scale
    var x = shape.centerX() - advance / 2
    drawing.runs.forEachIndexed { index, run ->
      canvas.drawText(run.text, x, baseline, paints[index])
      x += paints[index].measureText(run.text)
    }
    return Painted(bitmap, width, height)
  }
}
