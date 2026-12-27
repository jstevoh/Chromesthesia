#if DEBUG
import ChromaKit
import SwiftUI

/// Plays one take of the App Store's preview video by itself, with `-storeFilm 1` to 3 (roadmap 2.06), for
/// store-film.sh to film. Every take does the same at the same moment each time, so that its sound can be
/// recorded in a second go with `-storeFilmSound YES`: simctl films the screen and not the speakers, and the
/// record button would be seen.
@MainActor
enum StoreFilm: Int {
  case city = 1, video, sounds

  static let clip = UserDefaults.standard.string(forKey: "storeFilmClip").map { URL(filePath: $0) }

  static func roll(_ synth: Synth, _ recorder: Recorder, open: (MainView.Sheet?, SoundControls.Page) -> Void) async {
    guard let take = StoreFilm(rawValue: UserDefaults.standard.integer(forKey: "storeFilm")) else { return }
    let keepsSound = UserDefaults.standard.bool(forKey: "storeFilmSound")
    synth.shows.legend = false // it covers the picture, and nobody can read it in six seconds
    switch take {
    case .city: show("Night City", "Storm of Harps", synth)
    case .video:
      // A simulator has no camera, so a clip that a phone filmed stands where its picture would (`-storeFilmClip`). The
      // points and the sound take it as they take the camera's frames. Without a clip it is one of our videos.
      var picture: Picture?
      if let clip { picture = (try? await Movie([clip])).map { Picture(name: "Camera", live: $0) } }
      else if let koi = Picture.films.first(where: { $0.id == "koi" }) { picture = try? await Picture.film(koi) }
      guard let picture else { return fail("the video did not open") }
      load(clip == nil ? "Lantern Harp" : "Rain on Neon", synth)
      synth.show(picture)
    case .sounds: show("Rose Window", "Postcard on Tape", synth) // the list opens at it, and Color Symphony is the row above
    }
    // The first seconds after the launch are spent on the pictures and the fonts.
    try? await Task.sleep(for: .seconds(3))
    if take == .sounds { // a sheet's first opening holds the picture still for a second
      for (sheet, page) in [(MainView.Sheet.patches, SoundControls.Page.sound), (.sound, .scan)] {
        open(sheet, page); try? await Task.sleep(for: .seconds(3))
        open(nil, .sound); try? await Task.sleep(for: .seconds(2))
      }
    }
    if keepsSound { recorder.start(.sound) } else { synth.play() }
    while synth.isWaiting { try? await Task.sleep(for: .milliseconds(5)) }
    guard synth.isPlaying else { return fail(synth.trouble ?? "it does not play") }
    let start = ContinuousClock.now
    say("rolls \(Date.now.timeIntervalSince1970)")
    func at(_ seconds: Double) async { try? await Task.sleep(until: start + .seconds(seconds), clock: .continuous) }

    if take == .sounds {
      await at(0.6); open(.patches, .sound)
      await at(2.4); load("Color Symphony", synth)
      await at(3.8); open(nil, .sound)
      await at(5.2); open(.sound, .scan)
      for (moment, path) in [(6.6, "Rose Petals"), (8.3, "Five-Point Star"), (10, "Pendulum Wave")] {
        await at(moment)
        guard let path = ScanPath.shipped.first(where: { $0.name == path }) else { return fail("no path \(path)") }
        synth.play(path.formulas)
      }
      await at(11.7); open(nil, .scan)
    }
    await at(take == .sounds ? 17 : 8)
    say("ends")
    guard keepsSound else { return }
    recorder.finish()
    while recorder.isFinishing { try? await Task.sleep(for: .milliseconds(100)) }
    await recorder.look() // its own look comes after it says that it is finished
    guard let sound = recorder.takes.first else { return fail(recorder.trouble ?? "no sound was kept") }
    say("sound \(sound.url.path)")
  }

  private static func show(_ picture: String, _ patch: String, _ synth: Synth) {
    guard let picture = Picture.demos.first(where: { $0.name == picture }) else { return fail("no picture \(picture)") }
    load(patch, synth)
    synth.show(picture)
  }
  private static func load(_ name: String, _ synth: Synth) {
    guard let patch = Patch.shipped.first(where: { $0.name == name }) else { return fail("no patch \(name)") }
    synth.load(patch)
  }
  private static func fail(_ why: String) { say("fails: \(why)") }
  private static func say(_ words: String) { FileHandle.standardOutput.write(Data("store film \(words)\n".utf8)) }
}
#endif
