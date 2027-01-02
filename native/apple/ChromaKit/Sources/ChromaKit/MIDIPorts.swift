import ChromaCore
import CoreMIDI
import Foundation
import OSLog
import Synchronization

/// The clock that audio and MIDI are dated by, in seconds.
public enum HostClock {
  private static let tick: Double = { // seconds
    var base = mach_timebase_info_data_t()
    mach_timebase_info(&base)
    return Double(base.numer) / Double(base.denom) / 1e9
  }()
  public static func seconds(_ ticks: UInt64) -> Double { Double(ticks) * tick }
  static func ticks(_ seconds: Double) -> UInt64 { UInt64(max(0, seconds) / tick) }
  public static var now: Double { seconds(mach_absolute_time()) }
}

/// MIDI in and out through the system. It listens to every device and, under the app's name, to
/// other apps, and sends the engine's notes to one of them. Every call to the system is made on a
/// thread of its own, because the first can take seconds.
public final class MIDIPorts: @unchecked Sendable { // what changes is the queue's own or behind a lock
  /// Where the notes go, and whose clock is followed.
  public enum Output: Codable, Hashable, Sendable {
    case none
    /// To whichever app listens to this one, by its name.
    case apps
    /// To a device, or to an app that takes notes, by its name: it may be unplugged and come back.
    case device(String)
  }
  /// What the system has.
  public struct State: Equatable, Sendable {
    public var inputs: [String] = [], outputs: [String] = []
    /// Whether the chosen output is there.
    public var isSending = false
    /// Why there is no MIDI.
    public var trouble: String?
    public init() {}
  }
  public struct Message: Sendable {
    public let status, a, b: UInt8
    /// The device or the app it came from, and nil from an app that sends to this one.
    public let from: String?
    /// The second it is for and the second it came, on the host's clock.
    let at, arrived: Double
  }

  /// Both are called on the system's threads, and set before `open`.
  public var onChange: @Sendable (State) -> Void = { _ in }
  public var onMessage: @Sendable (Message) -> Void = { _ in }
  public var state: State { shared.withLock { $0.state } }

  private struct Shared { var state = State(), names: [MIDIEndpointRef: String] = [:], leader = Output.none, led: Engine? }
  private let shared = Mutex(Shared())
  private let name: String
  private let queue = DispatchQueue(label: "org.omnibrains.chromesthesia.midi", qos: .userInteractive)

  // The queue's own.
  private var client = MIDIClientRef(), input = MIDIPortRef(), port = MIDIPortRef()
  private var source = MIDIEndpointRef(), destination = MIDIEndpointRef() // this app, as others see it
  private var connected: Set<MIDIEndpointRef> = []
  private var output = Output.none, chosen = MIDIEndpointRef()
  private var sendsClock = false
  private var engine: Engine?
  private var timer: (any DispatchSourceTimer)?
  private var waiting: [ChromaMidi] = [] // by date
  private var held: Set<UInt16> = [] // channel and note of those that sound where they were sent
  private var isClocking = false // Start was sent, and no Stop
  private var isWanted = false, tries = 0
  /// For the tests: so many times more the system's MIDI doesn't answer.
  var refusals = 0

  public init(name: String) { self.name = name }

  public func open() {
    queue.async { [self] in
      guard !isWanted else { return }
      isWanted = true
      start()
    }
  }
  /// The system's MIDI may not answer while the device is busy, as just after it started. So it is asked again, until it does.
  private func start() {
    guard isWanted else { return }
    tries += 1
    if client == 0 {
      var made = OSStatus(-1)
      if refusals > 0 { refusals -= 1 } else {
        (made, client) = Self.onTheLoop { [name, weak self] in
          var client = MIDIClientRef()
          let made = MIDIClientCreateWithBlock(name as CFString, &client) { [weak self] _ in
            guard let self else { return }
            self.queue.async { self.look() }
          }
          return (made, client)
        }
      }
      guard made == noErr else {
        client = 0
        tell { $0.trouble = "The system's MIDI did not answer (\(made))." }
        return again("no client, \(made)")
      }
      MIDIInputPortCreateWithProtocol(client, "In" as CFString, ._1_0, &input) { [weak self] list, from in
        self?.receive(list, from: MIDIEndpointRef(UInt(bitPattern: from)))
      }
      MIDIOutputPortCreate(client, "Out" as CFString, &port)
    }
    // Without these two, devices still work.
    if source == 0, MIDISourceCreateWithProtocol(client, name as CFString, ._1_0, &source) == noErr { MIDIObjectSetIntegerProperty(source, kMIDIPropertyUniqueID, Self.number(of: "\(name) out")) }
    if destination == 0, MIDIDestinationCreateWithProtocol(client, name as CFString, ._1_0, &destination, { [weak self] list, _ in self?.receive(list, from: nil) }) == noErr {
      MIDIObjectSetIntegerProperty(destination, kMIDIPropertyUniqueID, Self.number(of: "\(name) in"))
    }
    look()
    if source == 0 || destination == 0 { again("other apps don't see it") } else { Self.log.notice("MIDI is there, asked \(self.tries) times") }
  }

  /// The system tells of a device that comes or goes on the run loop of the thread that made the first client, and without one it
  /// neither tells nor counts it: made on a queue, as it was, a keyboard joined later was never seen (measured on macOS 27.2.1).
  /// Not the main thread's, because making a client can take seconds. One for the whole process, and for as long as it runs.
  private static let loop: LoopOfItsOwn = {
    let own = LoopOfItsOwn(), isThere = DispatchSemaphore(value: 0)
    let thread = Thread {
      own.loop = CFRunLoopGetCurrent()
      RunLoop.current.add(NSMachPort(), forMode: .default) // or it would end at once
      isThere.signal()
      while true { CFRunLoopRun() }
    }
    thread.name = "MIDI"
    thread.qualityOfService = .userInitiated
    thread.start()
    isThere.wait()
    return own
  }()
  private final class LoopOfItsOwn: @unchecked Sendable { var loop: CFRunLoop? } // written once, before anyone reads it
  private static func onTheLoop<T: Sendable>(_ make: @escaping @Sendable () -> T) -> T {
    let answer = Answer<T>(), isDone = DispatchSemaphore(value: 0)
    CFRunLoopPerformBlock(loop.loop, CFRunLoopMode.defaultMode.rawValue) {
      answer.made = make()
      isDone.signal()
    }
    CFRunLoopWakeUp(loop.loop)
    isDone.wait()
    return answer.made!
  }
  private final class Answer<T>: @unchecked Sendable { var made: T? } // written before the semaphore, read after it

  private func again(_ why: String) {
    Self.log.error("MIDI, asked \(self.tries) times: \(why, privacy: .public)")
    queue.asyncAfter(deadline: .now() + Double(min(tries, 15))) { [weak self] in self?.start() }
  }
  private static let log = Logger(subsystem: "org.omnibrains.chromesthesia", category: "midi")

  /// The same at every launch, so that another app finds this one again in a song it saved.
  private static func number(of text: String) -> Int32 {
    Int32(bitPattern: text.utf8.reduce(2_166_136_261) { ($0 ^ UInt32($1)) &* 16_777_619 } & 0x7fff_ffff)
  }

#if DEBUG
  /// For the UI test: a keyboard is joined while the app runs. The test can't be one, because iOS lets only an app that plays in the
  /// background have an end of its own.
  public func joinAKeyboard() {
    queue.async { [self] in
      var keyboard = MIDIEndpointRef()
      let made = MIDISourceCreateWithProtocol(client, "Late keyboard" as CFString, ._1_0, &keyboard)
      Self.log.notice("a keyboard for the test: \(made)")
    }
  }
#endif

  /// Ends every note, for when the app quits. Waits for that, but not for a system that doesn't answer.
  public func close() {
    let done = DispatchSemaphore(value: 0)
    queue.async { [self] in
      release()
      timer?.cancel()
      timer = nil
      if client != 0 { MIDIClientDispose(client) } // and its ports with it
      client = 0
      source = 0
      destination = 0
      isWanted = false
      done.signal()
    }
    _ = done.wait(timeout: .now() + 0.5)
  }

  // MARK: What is there

  private static func name(of end: MIDIEndpointRef) -> String {
    var name: Unmanaged<CFString>?
    guard MIDIObjectGetStringProperty(end, kMIDIPropertyDisplayName, &name) == noErr, let name else { return "MIDI" }
    return name.takeRetainedValue() as String
  }
  private static func isThere(_ end: MIDIEndpointRef) -> Bool {
    var offline: Int32 = 0
    return end != 0 && (MIDIObjectGetIntegerProperty(end, kMIDIPropertyOffline, &offline) != noErr || offline == 0)
  }

  private func look() {
    guard client != 0 else { return }
    let sources = (0..<MIDIGetNumberOfSources()).map { MIDIGetSource($0) }.filter { $0 != source && Self.isThere($0) }
    let outputs = (0..<MIDIGetNumberOfDestinations()).map { MIDIGetDestination($0) }.filter { $0 != destination && Self.isThere($0) }
    let names = Dictionary(sources.map { ($0, Self.name(of: $0)) }) { $1 }
    shared.withLock { $0.names = names }
    for end in connected.subtracting(sources) { MIDIPortDisconnectSource(input, end) }
    connected.formIntersection(sources)
    for end in sources where !connected.contains(end) && MIDIPortConnectSource(input, end, UnsafeMutableRawPointer(bitPattern: UInt(end))) == noErr { connected.insert(end) }

    let next: MIDIEndpointRef = switch output {
    case .none: 0
    case .apps: source
    case .device(let name): outputs.first { Self.name(of: $0) == name } ?? 0
    }
    if next != chosen {
      release()
      chosen = next
      engine?.sendClock(sendsClock && next != 0) // whoever is new is told where the song is
    }
    tell {
      $0.inputs = Self.once(sources.compactMap { names[$0] })
      $0.outputs = Self.once(outputs.map { Self.name(of: $0) })
      $0.isSending = next != 0
      $0.trouble = nil
    }
  }
  private static func once(_ names: [String]) -> [String] { names.reduce(into: []) { if !$0.contains($1) { $0.append($1) } } }

  private func tell(_ change: (inout State) -> Void) {
    let new: State? = shared.withLock { shared in
      let old = shared.state
      change(&shared.state)
      return shared.state == old ? nil : shared.state
    }
    if let new { onChange(new) }
  }

  // MARK: In

  /// On the system's own thread.
  private func receive(_ list: UnsafePointer<MIDIEventList>, from end: MIDIEndpointRef?) {
    let from = end.map { end in shared.withLock { $0.names[end] } ?? "MIDI" }, arrived = HostClock.now
    for packet in list.unsafeSequence() {
      let words = UnsafeRawPointer(packet).advanced(by: MemoryLayout<MIDIEventPacket>.offset(of: \.words)!)
      let at = packet.pointee.timeStamp == 0 ? arrived : HostClock.seconds(packet.pointee.timeStamp)
      for k in 0..<Int(packet.pointee.wordCount) {
        let word = words.loadUnaligned(fromByteOffset: 4 * k, as: UInt32.self)
        // One word is a channel's message, or the system's: the port asks for MIDI 1.0.
        guard word >> 28 == 2 || word >> 28 == 1 else { continue }
        if word >> 28 == 1 {
          let status = UInt8(word >> 16 & 0xff)
          guard [0xf2, 0xf8, 0xfa, 0xfb, 0xfc].contains(status) else { continue }
          let sender = from.map { Output.device($0) } ?? Output.apps
          let isLeader = shared.withLock { shared in
            guard shared.leader == sender else { return false }
            shared.led?.hearClock(status, UInt8(word >> 8 & 0x7f), UInt8(word & 0x7f), at: at)
            return true
          }
          guard isLeader, status > 0xf8 else { continue } // Start, Continue and Stop are the app's too
        }
        onMessage(Message(status: UInt8(word >> 16 & 0xff), a: UInt8(word >> 8 & 0x7f), b: UInt8(word & 0x7f), from: from, at: at, arrived: arrived))
      }
    }
  }

  /// Another's clock leads this engine from now on: a device's by its name, or that of any app that sends to this one.
  public func follow(_ leader: Output, with engine: Engine) {
    shared.withLock {
      if $0.leader != leader { engine.forgetClock() }
      $0.leader = leader
      $0.led = engine
    }
    queue.async { engine.followClock(leader != .none) }
  }

  // MARK: Out

  /// Sends the engine's notes there from now on. Call `Engine.sendMIDI` when `State.isSending` says that it is there.
  /// `clock` has the engine's tempo go along, for the other to follow.
  public func send(_ engine: Engine, to output: Output, clock: Bool = false) {
    queue.async { [self] in
      self.engine = engine
      self.output = output
      let was = sendsClock
      sendsClock = clock
      look()
      if clock != was { engine.sendClock(clock && chosen != 0) }
      if output == .none { timer?.cancel(); timer = nil }
      else if timer == nil {
        let timer = DispatchSource.makeTimerSource(flags: .strict, queue: queue)
        timer.schedule(deadline: .now(), repeating: .milliseconds(5), leeway: .milliseconds(1))
        timer.setEventHandler { [weak self] in self?.pass() }
        timer.resume()
        self.timer = timer
      }
    }
  }

  /// Ends the notes that sound, for when the engine is not asked for samples any more, and so can't.
  public func letGo() { queue.async { self.release() } }

  /// Sends what is due. The rest waits here, because an app may play what it gets without a look at its date.
  private func pass() {
    let from = waiting.count
    engine?.takeMIDI { waiting.append($0) }
    if waiting.count > from { waiting = waiting.enumerated().sorted { ($0.element.at, $0.offset) < ($1.element.at, $1.offset) }.map(\.element) }
    let due = waiting.prefix { $0.at < HostClock.now + 0.006 }
    for m in due { send(m.bytes, at: m.at) }
    waiting.removeFirst(due.count)
  }

  private func send(_ bytes: (UInt8, UInt8, UInt8), at second: Double) {
    let key = UInt16(bytes.0 & 15) << 8 | UInt16(bytes.1)
    switch bytes.0 & 0xf0 {
    case 0x90: held.insert(key)
    case 0x80: if held.remove(key) == nil { return } // let go of already, or never sent there
    default: break
    }
    if bytes.0 == 0xfa || bytes.0 == 0xfb { isClocking = true } else if bytes.0 == 0xfc { isClocking = false }
    var list = MIDIEventList(), word = (bytes.0 >= 0xf0 ? 0x1000_0000 : 0x2000_0000) | UInt32(bytes.0) << 16 | UInt32(bytes.1) << 8 | UInt32(bytes.2)
    if chosen == 0 { return }
    withUnsafeMutablePointer(to: &list) { list in
      _ = MIDIEventListAdd(list, MemoryLayout<MIDIEventList>.size, MIDIEventListInit(list, ._1_0), HostClock.ticks(second), 1, &word)
      if chosen == source { MIDIReceivedEventList(source, list) } else { MIDISendEventList(port, chosen, list) }
    }
  }

  private func release() {
    engine?.takeMIDI { _ in }
    waiting = []
    for key in held { send((0x80 | UInt8(key >> 8), UInt8(key & 127), 0), at: HostClock.now) }
    if isClocking { send((0xfc, 0, 0), at: HostClock.now) }
  }

  /// A message of its own, for the tests.
  func give(_ bytes: [UInt8]) { queue.async { self.send((bytes[0], bytes[1], bytes[2]), at: HostClock.now) } }
}
