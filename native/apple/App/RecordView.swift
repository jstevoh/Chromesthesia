import ChromaKit
import QuickLook
import SwiftUI

/// Opens the recordings. While one is made it is red and ends it.
struct RecordButton: View {
  @Environment(Recorder.self) private var recorder
  let show: () -> Void

  var body: some View {
    let isRecording = recorder.since != nil
    Button { if isRecording { recorder.finish() }; show() } label: {
      Image(systemName: isRecording ? "stop.circle.fill" : "record.circle").font(.title3).foregroundStyle(isRecording ? Color.red : .white).frame(width: 48, height: 48).contentShape(Rectangle())
    }
    .accessibilityLabel(isRecording ? "Stop recording" : "Record").accessibilityIdentifier("record")
  }
}

/// Record what is played, or export the patch without waiting, and the files made so far.
struct RecordView: View {
  @Environment(Synth.self) private var synth
  @Environment(Recorder.self) private var recorder
  @Environment(\.dismiss) private var dismiss
  @AppStorage("recordingKind") private var kind = Recorder.Kind.film
  @AppStorage("exportSeconds") private var seconds = 30
  @AppStorage("exportShape") private var shape = Recorder.Shape.tall
  @State private var seen: URL?
  @State private var deleted: Recorder.Take?
  #if os(iOS)
  @State private var height = PresentationDetent.medium
  /// Something was made since the screen opened.
  @State private var wasMaking = false
  #endif
  let isWide: Bool

  private static let lengths = [10, 30, 60, 120, 300]

  var body: some View {
    NavigationStack {
      Form {
        Group {
          Section {
            Picker("Make", selection: $kind) { ForEach(Recorder.Kind.allCases) { Text($0.rawValue).tag($0) } }.pickerStyle(.segmented).labelsHidden().disabled(isBusy)
          } footer: { Text(kind == .sound ? "The sound as a WAV file, 24 bits." : "The picture with its points and the sound, as an MP4 video.") }
          live
          if recorder.canExport { export }
          if let trouble = recorder.trouble { Section { Text(trouble).foregroundStyle(.orange) } }
          if !recorder.takes.isEmpty { Section("Yours") { ForEach(recorder.takes) { row($0) } } }
        }
        .listRowBackground(Color.row)
      }
      .formStyle(.grouped).scrollContentBackground(.hidden).background(Color.panel)
      .navigationTitle("Record")
      #if os(iOS)
      .navigationBarTitleDisplayMode(.inline)
      #endif
      .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
    }
    .task { await recorder.look() }
    .quickLookPreview($seen)
    .onChange(of: seen) { if seen != nil, synth.isPlaying, recorder.since == nil { synth.stop() } } // or both are heard
    .confirmationDialog("Delete this recording?", isPresented: Binding { deleted != nil } set: { if !$0 { deleted = nil } }, presenting: deleted) { take in
      Button("Delete", role: .destructive) { recorder.delete(take) }
    } message: { Text("“\($0.url.lastPathComponent)” can’t be brought back.") }
    #if os(macOS)
    .frame(width: 460, height: 560)
    #else
    .presentationDetents(isWide ? [.large] : [.medium, .large], selection: isWide ? .constant(.large) : $height)
    // What was made, or what went wrong, stands below the half of the screen.
    .onChange(of: recorder.takes.count) { old, new in if new > old, wasMaking { height = .large } }
    .onChange(of: recorder.trouble) { if recorder.trouble != nil { height = .large } }
    .onChange(of: isBusy) { if isBusy { wasMaking = true } }
    .presentationBackground(Color.panel)
    #endif
  }

  private var isBusy: Bool { recorder.since != nil || recorder.done != nil || recorder.isFinishing }

  private var live: some View {
    Section {
      if recorder.since != nil {
        Button { recorder.finish() } label: {
          HStack {
            Label("Stop recording", systemImage: "stop.circle.fill")
            Spacer()
            if let heard = recorder.heard { Text(timerInterval: heard...Date.distantFuture, countsDown: false).monospacedDigit() } else { Text("Waiting for the speakers").font(.callout) }
          }
        }
        .foregroundStyle(.red).accessibilityIdentifier("finish")
      } else {
        Button { recorder.start(kind) } label: { Label(recorder.isFinishing ? "Finishing the file" : "Start recording", systemImage: "record.circle") }
          .disabled(isBusy).accessibilityIdentifier("start")
      }
    } header: { Text("While you play") } footer: {
      if synth.picture.live is Movie { Text("The video’s own sound is not in the recording yet. Export needs a picture that stands still.") }
      else if !recorder.canExport { Text("Export needs a picture that stands still.") }
    }
  }

  private var export: some View {
    Section {
      Picker("Length", selection: $seconds) { ForEach(Self.lengths, id: \.self) { Text(Self.words($0)).tag($0) } }.tint(.lilac).accessibilityIdentifier("length")
      if kind == .film { Picker("Shape", selection: $shape) { ForEach(Recorder.Shape.allCases) { Text($0.rawValue).tag($0) } }.tint(.lilac) }
      if let done = recorder.done {
        HStack {
          ProgressView(value: done).accessibilityLabel("Export")
          Button("Cancel") { recorder.cancelExport() }.buttonStyle(.borderless)
        }
      } else {
        Button { recorder.export(kind, seconds: seconds, shape: shape) } label: { Label("Export", systemImage: "square.and.arrow.down") }
          .disabled(isBusy).accessibilityIdentifier("export")
      }
    } header: { Text("Without waiting") } footer: { Text("This sound from its start, made faster than it plays.") }
  }

  private func row(_ take: Recorder.Take) -> some View {
    HStack(spacing: 4) {
      Button { seen = take.url } label: {
        HStack(spacing: 12) {
          Image(systemName: take.isFilm ? "film" : "waveform").frame(width: 24)
          VStack(alignment: .leading, spacing: 2) {
            Text(take.url.deletingPathExtension().lastPathComponent).lineLimit(2)
            Text("\(Self.clock(take.seconds)), \(take.bytes.formatted(.byteCount(style: .file)))").font(.caption).foregroundStyle(.secondary)
          }
          Spacer(minLength: 0)
        }
        .contentShape(Rectangle())
      }
      .accessibilityHint("Plays it").accessibilityIdentifier("take")
      ShareLink(item: take.url) { Image(systemName: "square.and.arrow.up").frame(width: 44, height: 44).contentShape(Rectangle()) }
        .accessibilityLabel("Share \(take.url.lastPathComponent)")
      Menu {
        #if os(macOS)
        Button("Show in Finder", systemImage: "folder") { NSWorkspace.shared.activateFileViewerSelecting([take.url]) }
        #endif
        Button("Delete", systemImage: "trash", role: .destructive) { deleted = take }
      } label: { Image(systemName: "ellipsis").foregroundStyle(.secondary).frame(width: 44, height: 44).contentShape(Rectangle()) }
      .menuStyle(.button).menuIndicator(.hidden).fixedSize().accessibilityLabel("More for \(take.url.lastPathComponent)")
    }
    .buttonStyle(.plain)
  }

  private static func words(_ seconds: Int) -> String { seconds < 60 ? "\(seconds) seconds" : seconds == 60 ? "1 minute" : "\(seconds / 60) minutes" }
  private static func clock(_ seconds: Double) -> String { Duration.seconds(seconds).formatted(.time(pattern: .minuteSecond)) }
}
