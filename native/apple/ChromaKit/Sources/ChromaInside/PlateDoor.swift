import ChromaKit
import Dispatch
import Synchronization
#if canImport(IOSurface)
import IOSurface
#endif

/// Where the frames come in. The program asks `wants` for each frame it has shown and hands over those that are: at most
/// `rate` a second, and none while one is still being read. The frame is read on a queue of its own, on the processor, so
/// neither the thread that draws nor the graphics chip waits. The program must not draw into the frame until `release`.
public final class PlateDoor: Sendable {
  /// What was read, for a report. The times are milliseconds.
  public struct Count: Equatable, Sendable { public var read = 0, refused = 0, slowest = 0.0, total = 0.0, exposure = 1.0 }

  /// The points move 60 times a second whatever this is. It is how old the colours under them may be: 33 ms at 30.
  public let rate: Double
  private struct State { var isOpen = false, isReading = false, exposes = true, last = -Double.infinity, count = Count() }
  private let state = Mutex(State())
  private let queue = DispatchQueue(label: "org.omnibrains.chromesthesia.plate", qos: .userInitiated)
  private let give: @Sendable (Pixels, _ at: Double) -> Void

  init(rate: Double = 30, give: @escaping @Sendable (Pixels, _ at: Double) -> Void) {
    self.rate = rate
    self.give = give
  }

  /// While it plays.
  var isOpen: Bool {
    get { state.withLock { $0.isOpen } }
    set { state.withLock { $0.isOpen = newValue } }
  }
  /// Brings a dark plate up to where the patches hear it, by up to four times. Off, a point plays the very colour that is shown.
  public var exposes: Bool {
    get { state.withLock { $0.exposes } }
    set { state.withLock { $0.exposes = newValue } }
  }
  public var count: Count { state.withLock { $0.count } }

  /// Whether to `push` the frame shown at `time`, in seconds of any clock that only goes forward.
  public func wants(at time: Double) -> Bool { state.withLock { Self.wants($0, time, rate) } }
  // A frame that comes a little early is the one that is due: screens don't keep time to the microsecond.
  private static func wants(_ state: State, _ time: Double, _ rate: Double) -> Bool { state.isOpen && !state.isReading && time - state.last > 0.9 / rate }

  /// `lend` calls what it is given with the frame's memory, or not at all when there is none to be had. When this returns true, `release` is called once, from the door's own queue. When
  /// it returns false it is not called, and the frame is the program's at once.
  public func push(_ shape: FrameShape, at time: Double, lend: @escaping @Sendable ((UnsafeRawPointer) -> Void) -> Void, release: @escaping @Sendable () -> Void) -> Bool {
    let taken: (seconds: Double, exposure: Double)?? = state.withLock { state in
      guard Self.wants(state, time, rate) else { return nil }
      state.isReading = true
      defer { state.last = time }
      guard state.exposes else { return .some(nil) }
      return state.count.read == 0 ? (0, 0) : (time - state.last, state.count.exposure)
    }
    guard let taken else { return false }
    queue.async { [self] in
      let from = ContinuousClock.now
      var pixels: Pixels?, exposure = 1.0
      lend { pixels = Pixels($0, shape) }
      release()
      if let (seconds, before) = taken, let dark = pixels {
        let (light, now) = dark.exposed(after: seconds, before: before)
        pixels = light
        exposure = now
      }
      if let pixels { give(pixels, time) }
      let took = (ContinuousClock.now - from) / .milliseconds(1)
      state.withLock {
        $0.isReading = false
        guard pixels != nil else { $0.count.refused += 1; return }
        $0.count.read += 1
        $0.count.exposure = exposure
        $0.count.total += took
        $0.count.slowest = max($0.count.slowest, took)
      }
    }
    return true
  }

  #if canImport(IOSurface)
  /// A frame that the graphics chip has finished: 'BGRA', or 'RGhA' in halves.
  public func push(_ surface: IOSurfaceRef, isP3: Bool, at time: Double, release: @escaping @Sendable () -> Void) -> Bool {
    let kind: FrameShape.Kind
    switch IOSurfaceGetPixelFormat(surface) {
    case 0x4247_5241: kind = .bgra8
    case 0x5247_6841: kind = .rgbaHalf
    default: return false
    }
    let shape = FrameShape(width: IOSurfaceGetWidth(surface), height: IOSurfaceGetHeight(surface), row: IOSurfaceGetBytesPerRow(surface), kind: kind, isP3: isP3)
    let held = Held(surface: surface)
    return push(shape, at: time, lend: { use in
      guard IOSurfaceLock(held.surface, .readOnly, nil) == 0 else { return }
      defer { IOSurfaceUnlock(held.surface, .readOnly, nil) }
      use(UnsafeRawPointer(IOSurfaceGetBaseAddress(held.surface)))
    }, release: release)
  }
  private struct Held: @unchecked Sendable { let surface: IOSurfaceRef } // only read, and by one queue
  #endif
}
