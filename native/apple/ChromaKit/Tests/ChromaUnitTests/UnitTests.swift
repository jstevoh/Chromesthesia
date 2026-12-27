import AVFoundation
import ChromaKit
import Foundation
import Synchronization
import Testing
@testable import ChromaUnit

// The plug-in as a host uses it, but for the window and the system's own list of plug-ins, which auval tries
// (plug-in.sh). One at a time: they share the pictures' folder.
@Suite(.serialized) struct UnitTests {
  init() { SongPicture.folder = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../../App/Pictures").standardizedFileURL }

  /// Asks the unit for sound as a host does, with its events and its song.
  private final class Host {
    let unit: ChromaUnit, rate: Double
    var tempo = 120.0, beat = 0.0, isMoving = false
    private var time = 0.0
    private let block: AURenderBlock, buffer: AVAudioPCMBuffer

    init(_ unit: ChromaUnit, rate: Double = 48000, frames: Int = 512) throws {
      self.unit = unit
      self.rate = rate
      let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2)!
      try unit.outputBusses[0].setFormat(format)
      unit.maximumFramesToRender = AUAudioFrameCount(frames)
      buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(frames))!
      block = unit.renderBlock
      unit.musicalContextBlock = { [unowned self] tempo, _, _, beat, _, _ in
        tempo?.pointee = self.tempo
        beat?.pointee = self.beat
        return true
      }
      unit.transportStateBlock = { [unowned self] flags, _, _, _ in
        flags?.pointee = self.isMoving ? [.moving] : []
        return true
      }
      try unit.allocateRenderResources()
    }
    deinit { unit.deallocateRenderResources() }

    /// Both sides in turn.
    func run(_ seconds: Double) throws -> [Float] {
      var all: [Float] = []
      for _ in 0..<Int(seconds * rate / Double(buffer.frameCapacity)) {
        var flags = AudioUnitRenderActionFlags(), stamp = AudioTimeStamp()
        stamp.mSampleTime = time
        stamp.mFlags = .sampleTimeValid
        buffer.frameLength = buffer.frameCapacity
        #expect(block(&flags, &stamp, buffer.frameLength, 0, buffer.mutableAudioBufferList, nil) == noErr)
        for k in 0..<Int(buffer.frameLength) { all.append(buffer.floatChannelData![0][k]); all.append(buffer.floatChannelData![1][k]) }
        time += Double(buffer.frameLength)
        if isMoving { beat += Double(buffer.frameLength) / rate * tempo / 60 }
      }
      return all
    }
    func key(_ note: UInt8, _ isDown: Bool) { unit.scheduleMIDIEventBlock?(AUEventSampleTimeImmediate, 0, 3, [isDown ? 0x90 : 0x80, note, 100]) }
  }
  private func made() throws -> ChromaUnit { try ChromaUnit(componentDescription: ChromaUnit.kind) }
  private func most(_ sound: some Collection<Float>) -> Float { sound.reduce(0) { max($0, abs($1)) } }
  private func parameter(_ unit: ChromaUnit, _ name: String) throws -> AUParameter {
    let control = try #require(Control.all.first { $0.name == name })
    return try #require(unit.parameterTree?.parameter(withAddress: control.address))
  }

  @Test(arguments: [44100.0, 48000, 96000]) func aKeyPlaysIt(rate: Double) throws {
    let host = try Host(made(), rate: rate)
    #expect(try most(host.run(0.5)) == 0, "it sounds before a key")
    host.key(57, true)
    let held = try host.run(1.5)
    #expect(most(held) > 0.01, "a key is not heard")
    #expect(held.allSatisfy(\.isFinite) && most(held) <= 1)
    host.key(57, false)
    _ = try host.run(16)
    #expect(try most(host.run(0.5)) < 1e-4, "it goes on after the key")
    // The host is told how late all of it is, and takes that off. The core's blocks make it 14 to 16.4 ms, by the rate.
    let late = host.unit.latency, first = Double(held.firstIndex { $0 != 0 } ?? 0) / 2 / rate
    #expect(late > 0.013 && late < 0.017 && first >= late && first < late + 0.03, "told \(late) s, heard after \(first) s")
  }

  @Test func theSongPlaysIt() throws {
    let host = try Host(made())
    host.unit.playing.plays = .withSong
    #expect(try most(host.run(0.5)) == 0)
    host.isMoving = true
    #expect(try most(host.run(1)) > 0.01, "the song is not heard")
  }

  @Test func aSongOpensAsItWasSaved() throws {
    let unit = try made()
    unit.currentPreset = unit.factoryPresets?[7]
    try parameter(unit, "Brightness").value = 1234
    try parameter(unit, "Drone").value = 1
    try unit.engine.setFormula("(t * 123) % w", for: .x)
    var fields = unit.last.sound.fields
    fields["formulaX"] = "(t * 123) % w"
    unit.edited(unit.last.patch, sound: Patch(id: unit.last.patch.id, name: unit.last.patch.name, trim: unit.last.patch.trim, fields: fields))
    unit.playing = { var p = Playing(); p.plays = .withSong; p.keysPick = false; return p }()
    unit.show(.demo("aurora"))
    let state = try #require(unit.fullState), song = try PropertyListSerialization.data(fromPropertyList: state, format: .binary, options: 0)

    let other = try made(), read = try PropertyListSerialization.propertyList(from: song, format: nil)
    other.fullState = read as? [String: Any]
    for p in Parameter.all { for nth in 0..<p.count { #expect(other.engine[p, nth] == unit.engine[p, nth], "\(p.key) \(nth)") } }
    #expect(other.last.sound.formula(.x) == "(t * 123) % w")
    #expect(other.last.patch.name == Patch.shipped[7].name)
    #expect(other.picture == .demo("aurora"))
    #expect(other.playing == unit.playing)
    // And the same sound, to the sample.
    let a = try Host(unit), b = try Host(other)
    a.isMoving = true
    b.isMoving = true
    let (one, two) = (try a.run(2), try b.run(2))
    #expect(most(one) > 0.001)
    #expect(one == two, "the song sounds otherwise when it is opened again")
  }

  @Test func aPersonsPictureIsInTheSong() throws {
    let unit = try made(), jpeg = try Data(contentsOf: #require(SongPicture.folder).appending(path: "meadow-wide.jpg"))
    unit.show(.photo(name: "Mine", jpeg: jpeg))
    let other = try made()
    other.fullState = unit.fullState
    #expect(other.picture == .photo(name: "Mine", jpeg: jpeg))
  }

  @Test func whatIsNoSongOfOursChangesNothing() throws {
    let unit = try made(), before = unit.last.sound.fields.count
    var state = try #require(unit.fullState)
    state["chromesthesia-sound"] = Data("nonsense".utf8)
    unit.fullState = state
    unit.fullState = nil
    #expect(unit.last.sound.fields.count == before)
    #expect(unit.last.patch.name == Patch.shipped[0].name)
  }

  @Test func theHostMovesControls() throws {
    let unit = try made(), host = try Host(unit), volume = try parameter(unit, "Volume")
    _ = unit.hostMoved()
    #expect(!unit.hostMoved())
    unit.scheduleParameterBlock(AUEventSampleTimeImmediate, 0, volume.address, 0.25)
    _ = try host.run(0.1)
    #expect(volume.value == 0.25 && unit.engine[.named("volume")] == 0.25)
    #expect(unit.hostMoved() && !unit.hostMoved(), "the window hears of it once")
    // The number a host was told, sent back as it is, moves nothing.
    let exact = unit.engine[.named("scanScale")]
    unit.engine[.named("scanScale")] = 0.8
    let size = try parameter(unit, "Size")
    size.value = size.value
    #expect(unit.engine[.named("scanScale")] == 0.8, "\(exact)")
    // Nor does the number of a control for every voice, when each voice has its own.
    let attack = try parameter(unit, "Attack"), each = Parameter.named("adsr.attack")
    for nth in 0..<each.count { unit.engine[each, nth] = 0.125 * Double(nth + 1) }
    attack.value = attack.value
    #expect((0..<each.count).allSatisfy { unit.engine[each, $0] == 0.125 * Double($0 + 1) }, "the voices are made alike")
    attack.value = 0.5
    #expect((0..<each.count).allSatisfy { unit.engine[each, $0] == 0.5 })
  }

  @Test func theWindowTellsTheHost() throws {
    let unit = try made(), size = try parameter(unit, "Size")
    let heard = Mutex<[AUParameterAddress: AUValue]>([:])
    let token = try #require(unit.parameterTree).token(byAddingParameterObserver: { address, value in heard.withLock { $0[address] = value } })
    unit.engine[.named("scanScale")] = 0.5
    unit.edited(unit.last.patch, sound: unit.last.sound)
    Thread.sleep(forTimeInterval: 0.5) // the system tells it a little later
    #expect(heard.withLock { $0 }[size.address] == 0.5)
    unit.parameterTree?.removeParameterObserver(token)
  }

  @Test func aNewStartHasNothingOfTheLast() throws {
    let unit = try made()
    func bounce() throws -> [Float] {
      let host = try Host(unit)
      host.key(60, true)
      return try host.run(1)
    }
    let first = try bounce()
    #expect(most(first) > 0.01)
    #expect(try bounce() == first)
  }

  @Test func everyControlIsFitForAHost() {
    print("\(Control.all.count) controls")
    #expect(Set(Control.all.map(\.address)).count == Control.all.count)
    #expect(Set(Control.all.map(\.identifier)).count == Control.all.count)
    #expect(Set(Control.all.map(\.name)).count == Control.all.count)
    let engine = Engine(sampleRate: 48000)
    for patch in Patch.shipped {
      engine.load(patch)
      for c in Control.all where c.group != "Drone" {
        #expect(c.range.contains(engine[c.parameter, c.places.lowerBound]), "\(patch.name): \(c.name) is \(engine[c.parameter, c.places.lowerBound])")
      }
    }
    // The ids of what songs hold, for good.
    for (name, address) in [("Volume", 33 << 8), ("Brightness", 10 << 8), ("Attack", 38 << 8 | 255), ("Character 2", 81 << 8 | 1), ("Drone 3 volume", 99 << 8 | 2)] {
      #expect(Control.all.first { $0.name == name }?.address == AUParameterAddress(address), "\(name) has moved")
    }
  }

  /// What came on GitHub's Mac, in milliseconds: the last line is Apple's own, late and old.
  @Test func anOldNumberHandedBackIsLeftOut() {
    let echo = Echo(), ms: UInt64 = 1_000_000
    for (at, value) in [(854.242, 50), (854.268, -50), (854.299, 50), (854.325, -1.8249397)] as [(Double, AUValue)] {
      #expect(!echo.isOld(value, of: 1, onMain: false, at: UInt64(at * 1e6)))
    }
    #expect(echo.isOld(50, of: 1, onMain: true, at: 871 * ms))
    #expect(!echo.isOld(-1.8249397, of: 1, onMain: true, at: 871 * ms)) // the last one, handed back
    #expect(!echo.isOld(7, of: 1, onMain: true, at: 871 * ms)) // a new one
    #expect(!echo.isOld(50, of: 2, onMain: true, at: 871 * ms)) // another control
    #expect(!echo.isOld(50, of: 1, onMain: true, at: 2000 * ms)) // long after
    #expect(!echo.isOld(50, of: 1, onMain: false, at: 872 * ms)) // the host's
    // A host in the same process, all on the main thread.
    for value in [1, 0, 1, 0.5, 1] as [AUValue] { #expect(!echo.isOld(value, of: 3, onMain: true, at: 10 * ms)) }
  }
}
