import AVFoundation
import ChromaKit
import SwiftUI

// What the app's screens expect and a plug-in doesn't have. The host plays the sound, and a song has one still
// picture, with no camera or video in it.

@MainActor
final class AudioOutput {
  var onStop: (String?) -> Void = { _ in }
  var onRestart: () -> Void = {}
  var missed: Double { 0 }
  var played: @Sendable () -> Double { { 0 } }
  init(engine: Engine) {}
  func start(_ done: @escaping @MainActor (String?) -> Void) { done(nil) }
  func stopWhenQuiet() {}
  func listen(_ ear: Speakers.Ear?) {}
}

enum Speakers { typealias Ear = @Sendable (AVAudioPCMBuffer, AVAudioTime) -> Void }

/// The page for the app's own MIDI, which a plug-in never shows.
struct MidiControls: View { var body: some View { EmptyView() } }

/// The picture on a projector, which the app alone offers.
@MainActor
final class Show {
  var shape: Double? { nil }
  func draws() -> Bool { false }
  func style(from device: PointStyle) -> PointStyle { device }
}

struct LiveStage: View {
  let live: any LivePicture
  var body: some View { Color.black }
}
