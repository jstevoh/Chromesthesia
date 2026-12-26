import ChromaKit
import CoreGraphics
import Foundation
import ImageIO

/// The picture a song plays: one of ours by its file's name, or a person's own, as JPEG data in the song itself.
public enum SongPicture: Equatable, Sendable {
  case demo(String), photo(name: String, jpeg: Data)

  /// The shape the plug-in shows every picture in, width over height. The sound hangs on it, so it is the same in every
  /// window and with none.
  public static let shape = 1.6
  static let usual = SongPicture.demo("lake")
  /// Where our pictures are: the plug-in's own files.
  nonisolated(unsafe) static var folder = Bundle.main.resourceURL // the tests set it once, before anything is read

  /// Read as the app reads a file (App/Picture.swift). nil for one that isn't there or is no picture.
  var pixels: Pixels? {
    let source: CGImageSource? = switch self {
    case .demo(let file): Self.folder.flatMap { CGImageSourceCreateWithURL($0.appending(path: "\(file)-wide.jpg") as CFURL, nil) }
    case .photo(_, let jpeg): CGImageSourceCreateWithData(jpeg as CFData, nil)
    }
    let options = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 2560] as CFDictionary
    return source.flatMap { CGImageSourceCreateThumbnailAtIndex($0, 0, options) }.flatMap { Pixels($0, filling: Self.shape) }
  }
}

/// How the plug-in is played. Part of the song, not of a patch.
public struct Playing: Equatable, Sendable {
  public var plays = Engine.Plays.withKeys
  /// A key chooses the root and the register, a chord the scale too.
  public var keysPick = true
  /// The steps keep to the song's tempo and beat.
  public var followsTempo = true
  public init() {}
}

/// All that a song keeps of the plug-in, beside what Apple's own class writes: the sound in the app's form, the picture,
/// and how it is played.
struct Song {
  var last: LastSound, picture: SongPicture, playing: Playing

  private enum Key { static let sound = "chromesthesia-sound", demo = "chromesthesia-demo", photo = "chromesthesia-photo", name = "chromesthesia-photo-name", plays = "chromesthesia-plays", keys = "chromesthesia-keys", tempo = "chromesthesia-tempo" }
  /// Larger than any that the plug-in writes.
  private static let mostBytes = 16 * 1024 * 1024

  init(last: LastSound, picture: SongPicture, playing: Playing) { self.last = last; self.picture = picture; self.playing = playing }

  /// nil when there is no sound of ours in it. What makes no sense is left out, as from a patch file.
  init?(_ state: [String: Any]) {
    guard let data = state[Key.sound] as? Data, data.count <= Self.mostBytes, let last = LastSound(data: data) else { return nil }
    self.last = last
    if let jpeg = state[Key.photo] as? Data, jpeg.count <= Self.mostBytes { picture = .photo(name: PatchFile.clean(state[Key.name] as? String ?? ""), jpeg: jpeg) }
    else if let file = state[Key.demo] as? String, !file.contains("/") { picture = .demo(file) }
    else { picture = .usual }
    playing = Playing()
    if let plays = (state[Key.plays] as? NSNumber).flatMap({ Engine.Plays(rawValue: $0.uint32Value) }) { playing.plays = plays }
    if let keys = state[Key.keys] as? NSNumber { playing.keysPick = keys.boolValue }
    if let tempo = state[Key.tempo] as? NSNumber { playing.followsTempo = tempo.boolValue }
  }

  var state: [String: Any] {
    var state: [String: Any] = [Key.plays: NSNumber(value: playing.plays.rawValue), Key.keys: playing.keysPick, Key.tempo: playing.followsTempo]
    state[Key.sound] = try? last.data()
    switch picture {
    case .demo(let file): state[Key.demo] = file
    case .photo(let name, let jpeg): state[Key.photo] = jpeg; state[Key.name] = name
    }
    return state
  }
}
