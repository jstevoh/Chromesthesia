import AVFoundation
import AudioToolbox
import CoreAudioKit
import ChromaKit
import Foundation
import Synchronization

/// Chromesthesia as an instrument in Logic, GarageBand and other hosts (AUv3, roadmap 2.50). A host may use it from any
/// thread and with no window open, so all that a song needs is here; the window (PlugIn/) shows it and changes it.
public final class ChromaUnit: AUAudioUnit, @unchecked Sendable { // what changes is behind a lock, atomic, or the host's to take turns with
  /// Which plug-in this is, for good: songs hold it.
  public static let kind = AudioComponentDescription(componentType: kAudioUnitType_MusicDevice, componentSubType: 0x4368_726d, componentManufacturer: 0x4f6d_4272, componentFlags: 0, componentFlagsMask: 0) // aumu Chrm OmBr

  public let engine: Engine
  private let kernel: Kernel
  private let bus: AUAudioUnitBus
  private var outputs: AUAudioUnitBusArray!
  private var tree: AUParameterTree!
  private let controls: [AUParameterAddress: AUParameter]

  private struct Kept {
    var patch: Patch, sound: Patch, picture: SongPicture, playing = Playing(), preset: (number: Int, name: String)? = nil
    var onLoad: (@Sendable () -> Void)?
    var onSize: (@Sendable (CGSize) -> Void)?
    /// What the host was last told of each control.
    var told: [AUParameterAddress: AUValue] = [:]
  }
  private let kept: Mutex<Kept>

  public override init(componentDescription: AudioComponentDescription, options: AudioComponentInstantiationOptions = []) throws {
    let first = Patch.shipped.first ?? Patch(name: "Chromesthesia", fields: [:]), format = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 2)!
    engine = Engine(sampleRate: format.sampleRate)
    kernel = Kernel(engine)
    bus = try AUAudioUnitBus(format: format)
    kept = Mutex(Kept(patch: first, sound: first, picture: .usual))
    let groups = Control.all.reduce(into: [(name: String, made: [AUParameter])]()) { all, control in
      // Apple's code throws at two groups of one name.
      if let at = all.firstIndex(where: { $0.name == control.group }) { all[at].made.append(control.made) } else { all.append((control.group, [control.made])) }
    }
    controls = Dictionary(uniqueKeysWithValues: groups.flatMap(\.made).map { ($0.address, $0) })
    try super.init(componentDescription: componentDescription, options: options)
    outputs = AUAudioUnitBusArray(audioUnit: self, busType: .output, busses: [bus])
    maximumFramesToRender = 4096

    _ = Control.byAddress.count // made here, not on the audio thread
    tree = AUParameterTree.createTree(withChildren: groups.map { AUParameterTree.createGroup(withIdentifier: $0.name.replacing(" ", with: "_"), name: $0.name, children: $0.made) })
    let engine = engine, echo = Echo()
    tree.implementorValueObserver = { parameter, value in
      let address = parameter.address, onMain = Thread.isMainThread, now = DispatchTime.now().uptimeNanoseconds
      guard let control = Control.byAddress[address], !echo.isOld(value, of: address, onMain: onMain, at: now) else { return }
      engine.move(control, to: value)
    }
    tree.implementorValueProvider = { parameter in Control.byAddress[parameter.address].map { engine.value(of: $0) } ?? 0 }
    tree.implementorStringFromValueCallback = { parameter, value in Control.byAddress[parameter.address]?.said(Double(value?.pointee ?? parameter.value)) ?? "" }
    start(Song(last: LastSound(patch: first, sound: first, device: engine.device), picture: .usual, playing: Playing()))
  }

  // MARK: What it is

  public override var outputBusses: AUAudioUnitBusArray { outputs }
  public override var channelCapabilities: [NSNumber]? { [0, 2] }
  public override var parameterTree: AUParameterTree? {
    get { tree }
    set {}
  }
  public override var latency: TimeInterval { engine.busDelay }
  /// The longest room rings for 4 s, and a drone lets go before that.
  public override var tailTime: TimeInterval { 10 }
  public override var supportsUserPresets: Bool { true }
  public override func parametersForOverview(withCount count: Int) -> [NSNumber] {
    ["Brightness", "Speed", "Size", "Reverb", "Lowest", "Release", "Filter cutoff", "Volume"].prefix(max(0, count))
      .compactMap { name in Control.all.first { $0.name == name }.map { NSNumber(value: $0.address) } }
  }

  // MARK: The sound

  public override func shouldChange(to format: AVAudioFormat, for bus: AUAudioUnitBus) -> Bool { format.channelCount == 2 && super.shouldChange(to: format, for: bus) }

  public override func allocateRenderResources() throws {
    try super.allocateRenderResources()
    // Nothing of what was played before belongs in a bounce.
    if kernel.hasRendered || bus.format.sampleRate != engine.sampleRate { engine.restart(sampleRate: bus.format.sampleRate) }
    kernel.prepare(frames: Int(maximumFramesToRender), context: musicalContextBlock, transport: transportStateBlock)
    engine.setPlaying(true)
  }
  public override func deallocateRenderResources() {
    engine.setPlaying(false)
    kernel.release()
    super.deallocateRenderResources()
  }
  public override func reset() {
    super.reset()
    kernel.letGo.store(true, ordering: .relaxed)
  }
  public override var internalRenderBlock: AUInternalRenderBlock { kernel.block }

  // MARK: The song

  /// All as it is now, whoever moved it.
  private var song: Song {
    let (patch, sound, picture, playing) = kept.withLock { ($0.patch, $0.sound, $0.picture, $0.playing) }
    return Song(last: LastSound(patch: patch, sound: engine.sound(of: sound), device: engine.device), picture: picture, playing: playing)
  }
  public var last: LastSound { song.last }
  public var picture: SongPicture { kept.withLock { $0.picture } }

  private func start(_ song: Song) {
    engine.together {
      engine.device = song.last.device
    }
    engine.load(song.last.sound)
    show(song.picture)
    // Never none: a host in another process asks for it at once, and Apple's code there throws when there is none, which
    // ended the plug-in and failed auval. -1 is a patch of the person's own.
    let patch = song.last.patch, preset = (Patch.shipped.firstIndex { $0.name == patch.name } ?? -1, patch.name)
    kept.withLock { $0.patch = patch; $0.sound = song.last.sound; $0.preset = preset }
    playing = song.playing
    let onLoad = kept.withLock { kept in
      for control in Control.all { kept.told[control.address] = engine.value(of: control) }
      return kept.onLoad
    }
    onLoad?()
  }

  public override var fullState: [String: Any]? {
    get { (super.fullState ?? [:]).merging(song.state) { $1 } }
    set {
      // Apple's class puts the controls back, as floats and inside their sliders' ends. The sound itself comes after it.
      super.fullState = newValue
      guard let newValue, let song = Song(newValue) else { return }
      start(song)
      sayAllMoved()
    }
  }
  /// The host reads every control again.
  private func sayAllMoved() {
    willChangeValue(forKey: "allParameterValues")
    didChangeValue(forKey: "allParameterValues")
  }

  // MARK: Presets

  public override var factoryPresets: [AUAudioUnitPreset]? {
    Patch.shipped.enumerated().map { Self.preset($0, $1.name) }
  }
  private static func preset(_ number: Int, _ name: String) -> AUAudioUnitPreset {
    let preset = AUAudioUnitPreset()
    preset.number = number
    preset.name = name
    return preset
  }
  public override var currentPreset: AUAudioUnitPreset? {
    get { kept.withLock { $0.preset }.map { Self.preset($0.number, $0.name) } }
    set {
      guard let newValue else { return }
      if newValue.number >= 0 {
        guard Patch.shipped.indices.contains(newValue.number) else { return }
        let next = Patch.shipped[newValue.number].keepingDrone(of: last.sound)
        var song = song
        song.last = LastSound(patch: next, sound: next, device: song.last.device)
        start(song)
        sayAllMoved()
      } else if userPresets.contains(where: { $0.number == newValue.number }), let state = try? presetState(for: newValue) { fullState = state }
      // Any other is a name that the host gives to what plays.
      let number = newValue.number, name = newValue.name
      kept.withLock { $0.preset = (number, name) }
    }
  }

  // MARK: The window

  /// How it is played.
  public var playing: Playing {
    get { kept.withLock { $0.playing } }
    set {
      kept.withLock { $0.playing = newValue }
      engine.setHost(newValue.plays, keysPick: newValue.keysPick, followsTempo: newValue.followsTempo)
    }
  }
  /// `tell` is called, on any thread, when the host has loaded another sound.
  public func onLoad(_ tell: (@Sendable () -> Void)?) { kept.withLock { $0.onLoad = tell } }

  /// The sizes a host offers for the window. Under it the picture and a row of buttons are too small to use.
  public override func supportedViewConfigurations(_ offered: [AUAudioUnitViewConfiguration]) -> IndexSet {
    IndexSet(offered.indices.filter { [offered[$0].width, offered[$0].height].allSatisfy { $0 == 0 || $0 >= 240 } }) // 0 is all there is
  }
  public override func select(_ size: AUAudioUnitViewConfiguration) {
    guard size.width > 0, size.height > 0 else { return }
    kept.withLock { $0.onSize }?(CGSize(width: size.width, height: size.height))
  }
  /// `tell` is called, on any thread, when the host has chosen one.
  public func onSize(_ tell: (@Sendable (CGSize) -> Void)?) { kept.withLock { $0.onSize = tell } }

  public func show(_ picture: SongPicture) {
    if let pixels = picture.pixels { engine.setPicture(pixels) }
    kept.withLock { $0.picture = picture }
  }

  /// The person changed something in the window: `patch` is the one that was loaded, `sound` as it is now. The host hears of
  /// each control that moved, and may record it.
  public func edited(_ patch: Patch, sound: Patch) {
    let moved = kept.withLock { kept in
      kept.patch = patch
      kept.sound = sound
      return news(&kept)
    }
    for (address, value) in moved { controls[address]?.value = value }
  }
  /// Whether the host moved a control since the last call. The window asks while it is open.
  public func hostMoved() -> Bool { !kept.withLock { news(&$0) }.isEmpty }

  private func news(_ kept: inout Kept) -> [(AUParameterAddress, AUValue)] {
    Control.all.compactMap { control in
      let value = engine.value(of: control)
      guard kept.told.updateValue(value, forKey: control.address) != value else { return nil }
      return (control.address, value)
    }
  }
}

/// The audio thread's part. Its block takes no memory, no lock and no message to an object of the host's.
private final class Kernel: @unchecked Sendable {
  private let engine: Engine
  private var context: AUHostMusicalContextBlock?, transport: AUHostTransportStateBlock?
  /// For a host that brings no memory of its own.
  private var own: [UnsafeMutablePointer<Float>] = [], room = 0
  let letGo = Atomic<Bool>(false)
  private let rendered = Atomic<Bool>(false)
  /// Since the last call.
  var hasRendered: Bool { rendered.exchange(false, ordering: .relaxed) }

  init(_ engine: Engine) { self.engine = engine }
  deinit { release() }

  func prepare(frames: Int, context: AUHostMusicalContextBlock?, transport: AUHostTransportStateBlock?) {
    release()
    own = (0..<2).map { _ in
      let side = UnsafeMutablePointer<Float>.allocate(capacity: frames)
      side.initialize(repeating: 0, count: frames)
      return side
    }
    room = frames
    self.context = context
    self.transport = transport
  }
  func release() {
    for side in own { side.deallocate() }
    own = []
    room = 0
    context = nil
    transport = nil
  }

  var block: AUInternalRenderBlock {
    { [self] _, time, frames, _, output, events, _ in
      let sides = UnsafeMutableAudioBufferListPointer(output), count = Int(frames)
      guard count <= room else { return kAudioUnitErr_TooManyFramesToProcess }
      guard sides.count == 2 else { return kAudioUnitErr_FormatNotSupported }
      for k in 0..<2 {
        if sides[k].mData == nil { sides[k].mData = UnsafeMutableRawPointer(own[k]) }
        sides[k].mDataByteSize = UInt32(count * MemoryLayout<Float>.size)
      }
      guard let left = sides[0].mData?.assumingMemoryBound(to: Float.self), let right = sides[1].mData?.assumingMemoryBound(to: Float.self) else { return kAudioUnitErr_InvalidParameter }
      rendered.store(true, ordering: .relaxed)
      if letGo.exchange(false, ordering: .relaxed) { engine.midi(0xb0, 120, 0) }
      tellSong()

      let start = AUEventSampleTime(time.pointee.mSampleTime)
      var at = 0, next = events
      while let event = next {
        let when = Int(min(AUEventSampleTime(count), max(AUEventSampleTime(at), event.pointee.head.eventSampleTime - start)))
        if when > at {
          engine.render(left: left + at, right: right + at, frames: when - at)
          at = when
        }
        switch event.pointee.head.eventType {
        case .MIDI:
          let bytes = event.pointee.MIDI.data
          if event.pointee.MIDI.length >= 2 { engine.midi(bytes.0, bytes.1, event.pointee.MIDI.length > 2 ? bytes.2 : 0) }
        case .parameter, .parameterRamp:
          if let control = Control.byAddress[event.pointee.parameter.parameterAddress] { engine.move(control, to: event.pointee.parameter.value) }
        default: break
        }
        next = UnsafePointer(event.pointee.head.next)
      }
      if at < count { engine.render(left: left + at, right: right + at, frames: count - at) }
      return noErr
    }
  }

  private func tellSong() {
    var tempo = 0.0, beat = Double.nan, flags = AUHostTransportStateFlags()
    if let context, !context(&tempo, nil, nil, &beat, nil, nil) { tempo = 0; beat = .nan }
    let isMoving = transport.map { $0(&flags, nil, nil, nil) } ?? false && flags.contains(.moving)
    engine.song(tempo: tempo, beat: beat, isMoving: isMoving)
  }
}
