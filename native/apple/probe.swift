import AVFoundation
struct Way { var name: String; var live = false, colours = true, network = true, reorder: Bool? = nil, sound = true, pictures = true, realtimeKey: Bool? = nil, rate = false, w = 640, h = 320 }
func go(_ way: Way) async {
  let url = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).mp4")
  let writer = try! AVAssetWriter(url: url, fileType: .mp4)
  let sound = AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000.0, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 256_000])
  var press: [String: Any] = [AVVideoAverageBitRateKey: way.w * way.h * 6, AVVideoMaxKeyFrameIntervalDurationKey: 2]
  if let r = way.reorder { press[AVVideoAllowFrameReorderingKey] = r }
  if way.rate { press[AVVideoExpectedSourceFrameRateKey] = 30 }
  var set: [String: Any] = [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: way.w, AVVideoHeightKey: way.h, AVVideoCompressionPropertiesKey: press]
  if way.colours { set[AVVideoColorPropertiesKey] = [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2] }
  let pictures = AVAssetWriterInput(mediaType: .video, outputSettings: set)
  let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: pictures, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: way.w, kCVPixelBufferHeightKey as String: way.h])
  if way.pictures { pictures.expectsMediaDataInRealTime = way.live; writer.add(pictures) }
  if way.sound { sound.expectsMediaDataInRealTime = way.live; writer.add(sound) }
  writer.shouldOptimizeForNetworkUse = way.network
  guard writer.startWriting() else { print(way.name, "did not start", writer.error as Any); return }
  writer.startSession(atSourceTime: .zero)
  let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
  var p = way.pictures ? 0 : 120, s = way.sound ? 0 : 120, last = Date(), longest = 0.0, ended = (false, false)
  let began = Date()
  while p < 120 || s < 120 {
    var moved = false
    if p < 120, p <= s + 1, pictures.isReadyForMoreMediaData {
      var made: CVPixelBuffer?
      if CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &made) == 0, let made {
        CVPixelBufferLockBaseAddress(made, [])
        let base = CVPixelBufferGetBaseAddress(made)!, n = CVPixelBufferGetDataSize(made)
        for i in stride(from: 0, to: n, by: 97) { base.storeBytes(of: UInt8((i / 97 + p * 3) & 255), toByteOffset: i, as: UInt8.self) }
        CVPixelBufferUnlockBaseAddress(made, [])
        if !adaptor.append(made, withPresentationTime: CMTime(value: Int64(p) * 1600, timescale: 48000)) { print(way.name, "picture refused", p, writer.error as Any); return }
        p += 1; moved = true
        if p == 120 { pictures.markAsFinished(); ended.0 = true }
      }
    }
    if s < 120, s <= p + 1 || p == 120, sound.isReadyForMoreMediaData {
      let b = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 1600)!; b.frameLength = 1600
      for side in 0..<2 { for i in 0..<1600 { b.floatChannelData![side][i] = sinf(Float(s * 1600 + i) * 0.05) * 0.3 } }
      var t = CMSampleTimingInfo(duration: CMTime(value: 1, timescale: 48000), presentationTimeStamp: CMTime(value: Int64(s) * 1600, timescale: 48000), decodeTimeStamp: .invalid), made: CMSampleBuffer?
      CMSampleBufferCreate(allocator: nil, dataBuffer: nil, dataReady: false, makeDataReadyCallback: nil, refcon: nil, formatDescription: format.formatDescription, sampleCount: 1600, sampleTimingEntryCount: 1, sampleTimingArray: &t, sampleSizeEntryCount: 0, sampleSizeArray: nil, sampleBufferOut: &made)
      CMSampleBufferSetDataBufferFromAudioBufferList(made!, blockBufferAllocator: nil, blockBufferMemoryAllocator: nil, flags: 0, bufferList: b.audioBufferList)
      if !sound.append(made!) { print(way.name, "sound refused", s, writer.error as Any); return }
      s += 1; moved = true
      if s == 120 { sound.markAsFinished(); ended.1 = true }
    }
    if moved { longest = max(longest, Date().timeIntervalSince(last)); last = Date() } else {
      if Date().timeIntervalSince(last) > 12 { print("STUCK", way.name, "pictures", p, "sound", s, "ready", pictures.isReadyForMoreMediaData, sound.isReadyForMoreMediaData, "status", writer.status.rawValue, "longest wait before", longest, "at", last.timeIntervalSince(began)); writer.cancelWriting(); return }
      try? await Task.sleep(for: .milliseconds(2))
    }
  }
  await writer.finishWriting()
  print("ok   ", way.name, "took", Date().timeIntervalSince(began), "longest wait", longest, "status", writer.status.rawValue)
}
setbuf(stdout, nil)
await go(Way(name: "as it is"))
await go(Way(name: "as it is, again"))
await go(Way(name: "live", live: true))
await go(Way(name: "no colours", colours: false))
await go(Way(name: "not for the network", network: false))
await go(Way(name: "no reordering", reorder: false))
await go(Way(name: "rate given", rate: true))
await go(Way(name: "pictures alone", sound: false))
await go(Way(name: "sound alone", pictures: false))
await go(Way(name: "big, as it is", w: 1080, h: 1920))
await go(Way(name: "big, live", live: true, w: 1080, h: 1920))
await go(Way(name: "big, no reordering", reorder: false, w: 1080, h: 1920))
