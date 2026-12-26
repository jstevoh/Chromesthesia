#if DEBUG && os(macOS)
import AppKit
import ChromaKit

/// For tools/try-second-screen.sh, with `-checkShow YES`: puts the picture on the Mac's other screen, then a
/// video, a filter and black, and says on a line each what is there. Each stays long enough for a photograph.
@MainActor
enum ShowCheck {
  static func run(_ synth: Synth, _ projector: Projector) async {
    guard UserDefaults.standard.bool(forKey: "checkShow") else { return }
    NSApp.activate()
    for _ in 0..<60 where projector.screens.isEmpty { await wait(0.5) }
    guard let screen = projector.screens.first else { return say("show picture: WRONG, no other screen was found") }
    await wait(3) // until the app's window has its size: before that the shape is only the one it starts with
    let before = synth.shape
    synth.play()
    projector.chosen = screen.id
    await wait(4)
    let place = projector.window?.frame ?? .zero, whole = projector.window?.screen?.frame ?? .zero
    let shape = synth.showing.shape ?? 0, keys = NSApp.keyWindow?.title ?? "nothing"
    let isRight = place == whole && whole.width > 0 && abs(synth.shape - shape) < 0.01 && keys == "Chromesthesia"
    say("show picture: \(await pace(synth)) on \(screen.name), \(words(place.size)) of \(words(whole.size)); the points read a shape of \(two(synth.shape)), the wall's is \(two(shape)), it was \(two(before)); the keyboard is on \(keys)\(isRight ? "" : ", WRONG")")
    await wait(8)

    do {
      let film = Picture.films.first { $0.id == "koi" } ?? Picture.films[0]
      synth.show(try await Picture.film(film))
      await wait(4)
      say("show video: \(await pace(synth))")
      await wait(8)
    } catch { say("show video: WRONG, \(error.localizedDescription)") }

    // Each change makes the wall's view anew. Once the old one left after the new had come, and took its frames away: black.
    let trippy = PictureFilter.all.first { $0.id == "trippy" } ?? .plain
    var fed = 0
    for turn in 0..<11 {
      synth.look.filter = turn.isMultiple(of: 2) ? trippy : .plain
      await wait(0.5)
      if (synth.picture.live as? Movie)?.mirrors == 1 { fed += 1 }
    }
    await wait(1)
    say("show filter: \(synth.look.filter.name), the video came to the wall after \(fed) of 11 changes\(fed == 11 ? "" : ", WRONG")")
    await wait(8)

    synth.showing.isBlack = true
    await wait(2)
    say("show black: the sound goes on: \(synth.isPlaying ? "yes" : "no, WRONG")")
    await wait(8)

    projector.chosen = nil
    await wait(2)
    let isOver = !synth.showing.isShowing && !synth.showing.isBlack && abs(synth.shape - before) < 0.01
    say("show ended: the points read a shape of \(two(synth.shape)) again\(isOver ? "" : ", WRONG")")
  }

  private static func pace(_ synth: Synth) async -> String {
    let from = synth.showing.drawings
    await wait(2)
    let drawn = synth.showing.drawings - from
    return "\(drawn) drawings of the points in 2 s\(drawn > 6 ? "" : ", WRONG")" // four a second with Reduce Motion
  }
  private static func wait(_ seconds: Double) async { try? await Task.sleep(for: .seconds(seconds)) }
  private static func two(_ number: Double) -> String { String(format: "%.2f", number) }
  private static func words(_ size: CGSize) -> String { "\(Int(size.width)) by \(Int(size.height))" }
  private static func say(_ words: String) { FileHandle.standardOutput.write(Data((words + "\n").utf8)) }
}
#endif
