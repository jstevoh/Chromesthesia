package org.omnibrains.chromesthesia.kit

/** The notices of other people's work that the engine follows. scripts/native/resources.mjs makes the file from the repository's own. */
object OtherWork {
  val text: String by lazy { Shared.text("third-party.txt") }
}
