import AVFoundation
import ChromaKit
import Observation
import SwiftUI

/// Makes files of the sound, and films of the picture with its points: while it is played, or by
/// itself and faster. The files stay on the device until the person deletes them.
@MainActor @Observable
final class Recorder {
  enum Kind: String, CaseIterable, Identifiable { case sound = "Sound", film = "Video"; var id: String { rawValue } }
  /// The shape of an exported film.
  enum Shape: String, CaseIterable, Identifiable {
    case screen = "As on screen", tall = "Upright", square = "Square", wide = "Wide"
    var id: String { rawValue }
  }
  struct Take: Identifiable, Equatable {
    let url: URL, made: Date, seconds: Double, bytes: Int
    var id: URL { url }
    var isFilm: Bool { url.pathExtension == "mp4" }
  }

  private(set) var takes: [Take] = []
  /// While a recording is made: when it was asked for.
  private(set) var since: Date?
  /// When its first sound came. The speakers can take seconds to start, and nothing is recorded until then.
  private(set) var heard: Date?
  /// While an export is made: how much is done, 0 to 1.
  private(set) var done: Double?
  /// While the last of a recording is written.
  private(set) var isFinishing = false
  var trouble: String?

  @ObservationIgnored private let synth: Synth
  @ObservationIgnored private var recording: Recording?
  /// The file being made, which is not in the list yet.
  @ObservationIgnored private var current: URL?
  @ObservationIgnored private var filmSize: (width: Int, height: Int)?
  /// The video or camera whose frames go into the film.
  @ObservationIgnored private var filmed: (any LivePicture)?
  @ObservationIgnored private var export: Task<Void, Never>?
  @ObservationIgnored private var ringingOut: Task<Void, Never>?
  @ObservationIgnored private var watching: Task<Void, Never>?

  static let folder = URL.documentsDirectory.appending(path: "Recordings")

  init(_ synth: Synth) {
    self.synth = synth
    #if DEBUG
    if CommandLine.arguments.contains("--no-recordings-yet") { try? FileManager.default.removeItem(at: Self.folder) } // the UI tests' first visit
    #endif
    synth.onStop.append { [weak self] in self?.playingStopped() }
    synth.onPicture = { [weak self] in self?.pictureChanged() }
    synth.onLook = { [weak self] in self?.lookChanged(isPicture: $0) }
  }

  // MARK: While it is played

  /// Plays too, when nothing does.
  func start(_ kind: Kind) {
    guard recording == nil, done == nil, !isFinishing else { return }
    trouble = nil
    do {
      let art = kind == .film ? try art(.screen) : nil
      filmSize = art.map { ($0.width, $0.height) }
      let engine = synth.engine
      let recording = try Recording(to: url(kind), sampleRate: engine.sampleRate, art: art) { engine.points() }
      self.recording = recording
      if kind == .film { follow(synth.picture) }
      synth.listen { buffer, time in recording.hear(buffer, at: time.isHostTimeValid ? AVAudioTime.seconds(forHostTime: time.hostTime) : Recording.now) }
      since = .now
      stayAwake(true)
      if !synth.isPlaying { synth.play() }
      // A full disk is told at once, not when the person has played to the end.
      watching = Task { [weak self] in
        while (try? await Task.sleep(for: .seconds(0.25))) != nil {
          let state = recording.state
          if state.trouble != nil { self?.finish(); return }
          if state.seconds > 0, self?.heard == nil, self?.since != nil { self?.heard = .now - state.seconds }
        }
      }
    } catch { trouble = error.localizedDescription }
  }

  func finish() {
    guard let recording else { return }
    self.recording = nil
    filmSize = nil
    ringingOut?.cancel()
    watching?.cancel()
    since = nil
    heard = nil
    isFinishing = true
    synth.listen(nil)
    follow(nil)
    trouble = recording.state.trouble
    Task {
      do { _ = try await recording.finish() } catch { trouble = error.localizedDescription }
      isFinishing = false
      current = nil
      stayAwake(false)
      await look()
    }
  }

  /// The last notes ring out in the recording too, as they do in the speakers.
  private func playingStopped() {
    guard recording != nil else { return }
    ringingOut?.cancel()
    ringingOut = Task {
      try? await Task.sleep(for: .seconds(1.8))
      if !Task.isCancelled, !synth.isPlaying { finish() }
    }
  }
  private func pictureChanged() {
    guard let recording, let filmSize else { return }
    follow(synth.picture)
    let shape = Double(filmSize.width) / Double(filmSize.height)
    if let image = synth.picture.image(for: shape), let art = FilmArt(image, width: filmSize.width, height: filmSize.height, filter: synth.look.filter, style: synth.style) { recording.show(art) }
  }
  private func lookChanged(isPicture: Bool) {
    recording?.show(synth.look.filter, synth.style)
    if isPicture { pictureChanged() } // drawn again through the new filter
  }

  /// Takes the frames of a picture that moves, and no longer those of the one before.
  private func follow(_ picture: Picture?) {
    let live = picture?.live
    if live === filmed { return }
    filmed?.film(nil)
    filmed = live
    if let recording { live?.film { recording.show($0) } }
  }

  // MARK: Without waiting

  /// A video or the camera has no picture of its own to make a file from: it is recorded while it plays.
  var canExport: Bool { synth.picture.live == nil }

  func export(_ kind: Kind, seconds: Int, shape: Shape) {
    guard canExport, recording == nil, done == nil, !isFinishing else { return }
    trouble = nil
    do {
      let art = kind == .film ? try art(shape) : nil
      // Its own engine, so that the one that plays goes on. The points see what the film shows.
      let engine = synth.engine.twin(formulas: [.x: synth.sound.formula(.x), .y: synth.sound.formula(.y)]), across = art.map { Double($0.width) / Double($0.height) } ?? synth.shape
      guard let image = synth.picture.image(for: across), let pixels = Pixels(image, filling: across) else { throw CocoaError(.featureUnsupported) }
      engine.setPicture(pixels)
      let url = try url(kind)
      done = 0
      stayAwake(true)
      export = Task {
        do {
          try await Self.write(engine, to: url, seconds: seconds, art: art) { part in Task { @MainActor in if self.done != nil { self.done = part } } }
        } catch is CancellationError {} catch { trouble = error.localizedDescription }
        done = nil
        current = nil
        stayAwake(false)
        await look()
      }
    } catch { trouble = error.localizedDescription }
  }
  func cancelExport() { export?.cancel() }

  private nonisolated static func write(_ engine: Engine, to url: URL, seconds: Int, art: FilmArt?, heard: @escaping @Sendable (Double) -> Void) async throws {
    try await engine.export(to: url, seconds: seconds, art: art, heard: heard)
  }

  // MARK: The files

  /// Reads the list again.
  func look() async {
    let files = (try? FileManager.default.contentsOfDirectory(at: Self.folder, includingPropertiesForKeys: [.contentModificationDateKey, .fileSizeKey])) ?? []
    var found: [Take] = []
    for url in files where ["wav", "mp4"].contains(url.pathExtension) && url.lastPathComponent != current?.lastPathComponent {
      let values = try? url.resourceValues(forKeys: [.contentModificationDateKey, .fileSizeKey])
      let seconds = (try? await AVURLAsset(url: url).load(.duration).seconds) ?? 0
      found.append(Take(url: url, made: values?.contentModificationDate ?? .distantPast, seconds: seconds, bytes: values?.fileSize ?? 0))
    }
    takes = found.sorted { $0.made > $1.made }
  }

  func delete(_ take: Take) {
    do { try FileManager.default.removeItem(at: take.url) } catch { trouble = "It could not be deleted: \(error.localizedDescription)" }
    takes.removeAll { $0 == take }
  }

  /// "First Light 2026-12-24 at 08.15.30.wav"
  private func url(_ kind: Kind) throws -> URL {
    try FileManager.default.createDirectory(at: Self.folder, withIntermediateDirectories: true)
    let when = Date.now.formatted(Date.VerbatimFormatStyle(format: "\(year: .defaultDigits)-\(month: .twoDigits)-\(day: .twoDigits) at \(hour: .twoDigits(clock: .twentyFourHour, hourCycle: .zeroBased)).\(minute: .twoDigits).\(second: .twoDigits)", timeZone: .current, calendar: .init(identifier: .gregorian)))
    let name = String(synth.patch.name.map { "/:\\".contains($0) ? "-" : $0 }.prefix(60))
    let url = Self.folder.appending(path: "\(name) \(when).\(kind == .sound ? "wav" : "mp4")")
    current = url
    return url
  }

  private func art(_ shape: Shape) throws -> FilmArt {
    let size = switch shape {
    case .tall: (1080, 1920)
    case .square: (1080, 1080)
    case .wide: (1920, 1080)
    case .screen: synth.shape < 1 ? (Int(1920 * max(0.3, synth.shape)), 1920) : (1920, Int(1920 / min(3.3, synth.shape)))
    }
    if synth.picture.live != nil { return FilmArt(blackWidth: size.0, height: size.1, filter: synth.look.filter, style: synth.style) }
    guard let image = synth.picture.image(for: Double(size.0) / Double(size.1)), let art = FilmArt(image, width: size.0, height: size.1, filter: synth.look.filter, style: synth.style) else { throw CocoaError(.featureUnsupported) }
    return art
  }

  /// A phone that falls asleep would end a film.
  private func stayAwake(_ awake: Bool) {
    #if os(iOS)
    UIApplication.shared.isIdleTimerDisabled = awake
    #endif
  }
  /// The system takes the video encoder away from an app that is out of sight; what is recorded is kept.
  func outOfSight() { if filmSize != nil { finish() } }
}
