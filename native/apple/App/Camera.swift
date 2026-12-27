import AVFoundation
import ChromaKit
import Observation

/// The camera as the picture. What it sees goes to the screen and to the engine, and nowhere else.
@MainActor @Observable
final class Camera: LivePicture {
  /// The camera in use, by its own name.
  private(set) var name = ""
  /// Why the picture stands still, for the person to read.
  private(set) var note: String?
  private(set) var hasOthers = false

  @ObservationIgnored let preview: AVCaptureVideoPreviewLayer
  @ObservationIgnored var shape = 1.0 { didSet { capture.fill(shape) } }
  @ObservationIgnored private let capture = Capture()
  @ObservationIgnored private var device: AVCaptureDevice?
  @ObservationIgnored private var level: AVCaptureDevice.RotationCoordinator?
  @ObservationIgnored private var turning: NSKeyValueObservation?
  @ObservationIgnored private var watching: [any NSObjectProtocol] = []

  /// Asks for leave the first time. Throws a `LiveTrouble` when there is no camera or no leave.
  static func open() async throws -> Camera {
    // First: a Mac without a camera should not ask for leave to use it.
    guard let first = firstChoice else { throw LiveTrouble("There is no camera on this device.") }
    guard await AVCaptureDevice.requestAccess(for: .video) else {
      throw LiveTrouble("The camera is turned off for Chromesthesia. Turn it on in Settings, under Privacy & Security, Camera.")
    }
    let camera = Camera()
    try await camera.use(first)
    return camera
  }

  private init() {
    preview = AVCaptureVideoPreviewLayer(session: capture.session)
    preview.videoGravity = .resizeAspectFill
    watch()
  }

  func start(filling shape: Double, _ onFrame: @escaping @Sendable (Pixels) -> Void) {
    self.shape = shape
    capture.sink.open(onFrame)
  }
  /// It shows what it sees while the sound is stopped too, to point it by.
  func follow(playing: Bool, seen: Bool) { capture.see(seen) }

  func film(_ give: (@Sendable (Frame) -> Void)?) { if let give { capture.film.open(give) } else { capture.film.close() } }

  func mirror(_ screen: UUID, _ give: (@Sendable (Frame) -> Void)?) { if let give { capture.walls.open(screen, give) } else { capture.walls.close(screen) } }

  func end() {
    turning = nil
    level = nil
    for one in watching { NotificationCenter.default.removeObserver(one) }
    watching = []
    capture.stop()
  }

  // MARK: Which one

  private static var all: [AVCaptureDevice] {
    #if os(iOS)
    let kinds: [AVCaptureDevice.DeviceType] = [.builtInWideAngleCamera, .external]
    #else
    let kinds: [AVCaptureDevice.DeviceType] = [.builtInWideAngleCamera, .external, .continuityCamera]
    #endif
    return AVCaptureDevice.DiscoverySession(deviceTypes: kinds, mediaType: .video, position: .unspecified).devices
  }
  private static var firstChoice: AVCaptureDevice? {
    #if os(iOS)
    all.first { $0.position == .back } ?? all.first
    #else
    AVCaptureDevice.systemPreferredCamera ?? all.first
    #endif
  }

  /// The next of the device's cameras: from the back one to the front one, on a phone.
  func change() {
    let all = Self.all, at = all.firstIndex { $0.uniqueID == device?.uniqueID }
    guard let next = at.map({ all[($0 + 1) % all.count] }) ?? all.first else {
      note = "The camera was unplugged."
      return
    }
    Task {
      do { try await use(next) } catch { note = error.localizedDescription }
    }
  }

  private func use(_ next: AVCaptureDevice) async throws {
    try await capture.use(next.uniqueID)
    device = next
    name = next.localizedName
    note = nil
    hasOthers = Self.all.count > 1
    let level = AVCaptureDevice.RotationCoordinator(device: next, previewLayer: preview)
    self.level = level
    turning = level.observe(\.videoRotationAngleForHorizonLevelPreview, options: [.initial, .new]) { [weak self] level, _ in
      let angle = level.videoRotationAngleForHorizonLevelPreview
      Task { @MainActor in self?.turn(angle) }
    }
  }

  /// The screen and the engine get the same picture: upright, and mirrored when it faces the person.
  private func turn(_ angle: Double) {
    guard let device else { return }
    #if os(iOS)
    let facesPerson = device.position == .front
    #else
    let facesPerson = device.deviceType == .builtInWideAngleCamera
    #endif
    if let shown = preview.connection { Capture.set(shown, angle, mirrored: facesPerson) }
    capture.turn(angle, mirrored: facesPerson)
  }

  // MARK: What can happen to it

  private func watch() {
    func on(_ name: Notification.Name, _ object: Any?, _ act: @escaping @MainActor (Camera, _ gone: String?) -> Void) {
      watching.append(NotificationCenter.default.addObserver(forName: name, object: object, queue: .main) { [weak self] told in
        let id = (told.object as? AVCaptureDevice)?.uniqueID
        MainActor.assumeIsolated { if let self { act(self, id) } }
      })
    }
    on(AVCaptureSession.runtimeErrorNotification, capture.session) { me, _ in me.capture.goOn() }
    on(AVCaptureDevice.wasDisconnectedNotification, nil) { me, gone in if gone == me.device?.uniqueID { me.change() } }
    #if os(iOS)
    // A call with video, or another app beside this one. In the background nobody reads it.
    on(AVCaptureSession.wasInterruptedNotification, capture.session) { me, _ in me.note = "Something else is using the camera." }
    on(AVCaptureSession.interruptionEndedNotification, capture.session) { me, _ in me.note = nil }
    #endif
  }
}

/// The camera's session. All of it but the preview is used on one queue, which starting and
/// stopping hold up for a moment.
private final class Capture: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate, @unchecked Sendable {
  let session = AVCaptureSession()
  let sink = FrameSink<Pixels>(), film = FrameSink<Frame>(), walls = FrameFan()
  private let queue = DispatchQueue(label: "org.omnibrains.chromesthesia.camera", qos: .userInitiated)
  private let output = AVCaptureVideoDataOutput()
  private var input: AVCaptureDeviceInput?
  private var shape = 1.0, isSeen = true, isStopped = false

  func fill(_ shape: Double) { queue.async { self.shape = shape } }
  func see(_ seen: Bool) { queue.async { self.isSeen = seen } }
  func turn(_ angle: Double, mirrored: Bool) {
    queue.async { if let read = self.output.connection(with: .video) { Self.set(read, angle, mirrored: mirrored) } }
  }
  func goOn() { queue.async { if !self.isStopped && !self.session.isRunning { self.session.startRunning() } } }
  func stop() {
    sink.close()
    film.close()
    walls.close()
    queue.async {
      self.isStopped = true
      self.session.stopRunning()
    }
  }

  func use(_ id: String) async throws {
    try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, any Error>) in
      queue.async { done.resume(with: Result { try self.connect(id) }) }
    }
  }

  private func connect(_ id: String) throws {
    guard let device = AVCaptureDevice(uniqueID: id), let next = try? AVCaptureDeviceInput(device: device) else { throw LiveTrouble("The camera could not be opened.") }
    session.beginConfiguration()
    if let input { session.removeInput(input) }
    session.sessionPreset = .high // every camera has it
    guard session.canAddInput(next) else {
      if let input { session.addInput(input) }
      session.commitConfiguration()
      throw LiveTrouble("The camera could not be opened.")
    }
    session.addInput(next)
    input = next
    if session.outputs.isEmpty {
      #if os(iOS)
      session.automaticallyConfiguresCaptureDeviceForWideColor = false // the engine takes the numbers as sRGB
      session.automaticallyConfiguresApplicationAudioSession = false // no microphone here, and the sound goes on
      if session.isMultitaskingCameraAccessSupported { session.isMultitaskingCameraAccessEnabled = true }
      #endif
      output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
      output.alwaysDiscardsLateVideoFrames = true
      output.setSampleBufferDelegate(self, queue: queue)
      if session.canAddOutput(output) { session.addOutput(output) }
    }
    if session.canSetSessionPreset(.hd1920x1080) { session.sessionPreset = .hd1920x1080 }
    session.commitConfiguration()
    if !session.isRunning && !isStopped { session.startRunning() }
  }

  static func set(_ connection: AVCaptureConnection, _ angle: Double, mirrored: Bool) {
    if connection.isVideoRotationAngleSupported(angle) { connection.videoRotationAngle = angle }
    if connection.isVideoMirroringSupported {
      connection.automaticallyAdjustsVideoMirroring = false
      connection.isVideoMirrored = mirrored
    }
  }

  func captureOutput(_ output: AVCaptureOutput, didOutput sample: CMSampleBuffer, from connection: AVCaptureConnection) {
    guard isSeen, let buffer = CMSampleBufferGetImageBuffer(sample) else { return }
    film.send(Frame(buffer))
    walls.send(Frame(buffer))
    if let pixels = Pixels(Frame(buffer), filling: shape) { sink.send(pixels) }
  }
}
