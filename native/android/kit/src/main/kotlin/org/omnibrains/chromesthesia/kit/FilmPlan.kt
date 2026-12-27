package org.omnibrains.chromesthesia.kit

import kotlin.math.pow

/** Where a video is going. Each place wants its own shape and takes its own longest video (PLAN.md, section 39, has where the numbers are from). */
enum class FilmPlace(
  val words: String,
  /** In seconds. TikTok takes an hour, but not such a large file from a phone. */
  private val longest: Int,
) {
  TIKTOK("TikTok", 600), REELS("Instagram Reels", 1200), SHORTS("YouTube Shorts", 180), YOUTUBE("YouTube", 3600), SQUARE("Square", 3600), SCREEN("As on screen", 3600);

  val lengths: List<Int> get() = LENGTHS.filter { it <= longest }
  /** The longest offered that is no longer than what was asked for. */
  fun nearest(seconds: Int): Int = lengths.lastOrNull { it <= seconds } ?: lengths[0]

  /** TikTok and Instagram show 1080 pixels across, whatever they are given. */
  val takes4K get() = this != TIKTOK && this != REELS

  /** The largest file it takes, where that is less than a video here could be. Not in TikTok's own words: its iPhone app is said to refuse more than 287 MB. */
  internal val most: Long? get() = 270_000_000L.takeIf { this == TIKTOK }

  /** What to know about a video of this length there. */
  fun remark(seconds: Int): String? = when {
    this == REELS && seconds > 180 -> "Instagram doesn’t suggest videos over 3 minutes to new people."
    this == YOUTUBE && seconds > 900 -> "YouTube takes videos over 15 minutes only from accounts with a confirmed phone number."
    else -> null
  }

  companion object { val LENGTHS = listOf(10, 15, 30, 60, 120, 180, 300, 600, 1200, 1800, 3600) }
}

/** The size of a film, how good it is, and the room it needs. */
data class FilmPlan(val width: Int, val height: Int, val seconds: Int, /** Bits a second for the pictures, on average. */ val pictureRate: Int) {
  val shape get() = width.toDouble() / height
  /** The largest the file should be. The encoder needs less for a picture that hardly changes. */
  val bytes get() = bytes(seconds)
  private fun bytes(seconds: Int) = ((pictureRate + SOUND_RATE) / 8.0 * seconds * 1.02).toLong()

  /** How many seconds of the film surely fit on a disk with this much free: all of them, or tens. */
  fun fits(free: Long): Int = if (free >= bytes + SPARE) seconds else minOf(seconds.toLong(), maxOf(0L, free - SPARE) / bytes(1) / 10 * 10).toInt()

  companion object {
    const val FRAMES_PER_SECOND = 30
    const val SOUND_RATE = 256_000
    /** Left free for the rest of the phone. */
    const val SPARE = 200_000_000L

    /** `screen` is the shape of the picture on the screen, width over height. */
    fun of(place: FilmPlace, seconds: Int, in4K: Boolean = false, screen: Double = 1.0): FilmPlan {
      val short = if (in4K && place.takes4K) 2160 else 1080
      val long = short * 16 / 9
      val (width, height) = when (place) {
        FilmPlace.TIKTOK, FilmPlace.REELS, FilmPlace.SHORTS -> short to long
        FilmPlace.YOUTUBE -> long to short
        FilmPlace.SQUARE -> short to short
        FilmPlace.SCREEN -> {
          val other = (long * (if (screen < 1) screen else 1 / screen).coerceIn(0.3, 1.0)).toInt() / 2 * 2
          if (screen < 1) other to long else long to other
        }
      }
      // 12 Mbit/s for 1080 by 1920 and 40 for 4K: YouTube asks for 8 and for 35 to 45.
      val rate = 12_000_000 * (width * height / 2_073_600.0).pow(0.87)
      return FilmPlan(width, height, seconds, minOf(rate, place.most?.let { it * 8.0 / seconds - SOUND_RATE } ?: rate).toInt())
    }
  }
}
