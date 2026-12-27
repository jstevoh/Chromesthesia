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
  @AppStorage("exportFor") private var place = FilmPlace.tiktok
  @AppStorage("exportIn4K") private var in4K = false
  @State private var seen: URL?
  @State private var deleted: Recorder.Take?
  #if os(iOS)
  @State private var height = PresentationDetent.medium
  /// Something was made since the screen opened.
  @State private var wasMaking = false
  #endif
  let isWide: Bool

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
      if !recorder.canExport { Text("The camera can only be recorded while you play.") }
    }
  }

  /// The length that is made: a place may not take the one that was chosen for another.
  private var length: Int { kind == .film ? place.nearest(seconds) : FilmPlace.youtube.nearest(seconds) }
  private var plan: FilmPlan { recorder.plan(for: place, seconds: length, in4K: in4K) }

  private var remark: String {
    if kind == .sound { return "This sound from its start, made faster than it plays." }
    let what = synth.picture.live is Movie ? "with the video, round and round its loop, and its points" : "with the picture and its points"
    return "This sound from its start, \(what). Share it from the list below when it is done."
  }

  private var export: some View {
    Section {
      if kind == .film { Picker("For", selection: $place) { ForEach(FilmPlace.allCases) { Text($0.rawValue).tag($0) } }.tint(.lilac).accessibilityIdentifier("place") }
      Picker("Length", selection: Binding { length } set: { seconds = $0 }) { ForEach(kind == .film ? place.lengths : FilmPlace.lengths, id: \.self) { Text(Self.words($0)).tag($0) } }.tint(.lilac).accessibilityIdentifier("length")
      if kind == .film, place.takes4K { Toggle("4K", isOn: $in4K).accessibilityIdentifier("4K") }
      if let done = recorder.done { progress(done) } else {
        if kind == .film { about }
        Button { recorder.export(seconds: length, kind == .film ? plan : nil) } label: { Label("Export", systemImage: "square.and.arrow.down") }
          .disabled(isBusy || (kind == .film && plan.fits(in: recorder.room) == 0)).accessibilityIdentifier("export")
      }
    } header: { Text("Without waiting") } footer: { Text(remark) }
      .disabled(recorder.isFinishing)
  }

  /// The video before it is made: its size, and what could be in the way.
  private var about: some View {
    VStack(alignment: .leading, spacing: 4) {
      let fits = plan.fits(in: recorder.room)
      Text("\(plan.width.formatted(.number.grouping(.never))) × \(plan.height.formatted(.number.grouping(.never))), up to \(plan.bytes.formatted(.byteCount(style: .file)))").foregroundStyle(.secondary)
      if fits == 0 { Text("There is not enough room on this device: \(recorder.room.formatted(.byteCount(style: .file))) free.").foregroundStyle(.orange) }
      else if fits < length { Text("This device may only have room for the first \(Self.clock(Double(fits))).").foregroundStyle(.orange) }
      if let remark = place.remark(length) { Text(remark).foregroundStyle(.secondary) }
    }
    .font(.callout).accessibilityElement(children: .combine).accessibilityIdentifier("about")
  }

  private func progress(_ done: FilmProgress) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack {
        ProgressView(value: done.done).accessibilityLabel("Export")
        Button("Cancel") { recorder.cancelExport() }.buttonStyle(.borderless)
      }
      #if os(iOS)
      let stay = kind == .film ? " Stay in the app: a video waits while you are in another." : ""
      #else
      let stay = ""
      #endif
      Text((done.left.map { Self.left($0) } ?? "Working out how long it takes.") + stay).font(.caption).foregroundStyle(.secondary)
    }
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

  private static func words(_ seconds: Int) -> String { seconds < 60 ? "\(seconds) seconds" : seconds == 60 ? "1 minute" : seconds == 3600 ? "1 hour" : "\(seconds / 60) minutes" }
  private static func clock(_ seconds: Double) -> String { Duration.seconds(seconds).formatted(seconds < 3600 ? .time(pattern: .minuteSecond) : .time(pattern: .hourMinuteSecond)) }
  private static func left(_ seconds: Double) -> String { seconds < 60 ? "Less than a minute left." : "About \(words(Int((seconds / 60).rounded(.up)) * 60)) left." }
}
