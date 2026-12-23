// The one call of 07 §6.4: renderChipImage(spec) writes a PNG into the cache directory, off the UI thread, and
// answers its file URI and size in dp. It logs nothing and reads nothing but what it is handed.
package app.cousj.chipimage

import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import java.security.MessageDigest

class RunRecord : Record {
  @Field val text: String = ""
  @Field val bold: Boolean = false
}

class ColoursRecord : Record {
  @Field val ink: String = ""
  @Field val fill: String = ""
  @Field val ring: String = ""
  @Field val shadow: String = ""
}

class CircleRecord : Record {
  @Field val diameter: Float = 0f
  @Field val ringWidth: Float = 0f
}

class ChipSpecRecord : Record {
  @Field val kind: String = ""
  @Field val runs: List<RunRecord> = emptyList()
  @Field val colours: ColoursRecord = ColoursRecord()
  @Field val circle: CircleRecord? = null
  @Field val fontScale: Float = 1f
  @Field val pixelRatio: Float = 1f
  @Field val boldText: Boolean = false
  @Field val styleVersion: Int = 0
}

class ChipImageModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun directory() = File(context.cacheDir, "chips").apply { mkdirs() }

  override fun definition() = ModuleDefinition {
    Name("ChipImage")

    // An AsyncFunction runs off the UI thread.
    AsyncFunction("renderChipImage") { spec: ChipSpecRecord ->
      // The cluster teardrop belongs to Home's clustering and is not drawn yet.
      require(spec.kind != "clusterCount") { "chip kind not drawn yet" }
      val adjustment = if (Build.VERSION.SDK_INT >= 31) {
        context.resources.configuration.fontWeightAdjustment.takeIf { it in -1000..1000 } ?: 0
      } else {
        0
      }
      val painted = ChipPainter.paint(
        ChipDrawing(
          runs = spec.runs.map { Run(it.text, it.bold) },
          ink = Color.parseColor(spec.colours.ink),
          fill = Color.parseColor(spec.colours.fill),
          ring = Color.parseColor(spec.colours.ring),
          shadow = Color.parseColor(spec.colours.shadow),
          fontScale = spec.fontScale,
          pixelRatio = spec.pixelRatio,
          weightAdjustment = adjustment,
          circle = spec.circle?.let { Circle(it.diameter, it.ringWidth) },
        ),
      )
      // Everything that is drawn names the file, so the same chip overwrites itself.
      val drawn = listOf(
        spec.kind,
        spec.runs.joinToString("|") { "${it.bold}:${it.text}" },
        spec.colours.ink,
        spec.colours.fill,
        spec.colours.ring,
        "${spec.fontScale}x${spec.pixelRatio}x$adjustment",
        "${spec.circle?.diameter}",
        "${spec.styleVersion}",
      ).joinToString("\n")
      val name = MessageDigest.getInstance("SHA-256").digest(drawn.toByteArray())
        .take(16).joinToString("") { "%02x".format(it) }
      val file = File(directory(), "$name.png")
      file.outputStream().use { painted.bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
      painted.bitmap.recycle()
      mapOf(
        "uri" to Uri.fromFile(file).toString(),
        "width" to painted.width,
        "height" to painted.height,
        "pixelRatio" to spec.pixelRatio,
      )
    }

    AsyncFunction("removeChipImage") { uri: String ->
      // Only a file of this module's own directory is ever deleted.
      val file = Uri.parse(uri).path?.let { File(it) }
      if (file != null && file.canonicalFile.parentFile == directory().canonicalFile) file.delete()
      Unit
    }
  }
}
