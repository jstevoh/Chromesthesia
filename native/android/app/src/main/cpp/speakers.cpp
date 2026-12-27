// The way to the speakers, in C++ from end to end: a Java thread can be stopped by the garbage collector.
#include "chroma_core.h"
#include <algorithm>
#include <atomic>
#include <jni.h>
#include <memory>
#include <mutex>
#include <oboe/Oboe.h>
#include <vector>

namespace {

class Speakers : public oboe::AudioStreamDataCallback, public oboe::AudioStreamErrorCallback {
public:
  Speakers(ChromaEngine *engine, int rate) : engine(engine), rate(rate) {}
  ~Speakers() override { stop(); }

  /// What is wrong, or null when it plays.
  const char *start() {
    const std::lock_guard<std::mutex> one(turn);
    wanted = true;
    return stream ? nullptr : open();
  }
  void stop() {
    std::shared_ptr<oboe::AudioStream> last;
    {
      const std::lock_guard<std::mutex> one(turn);
      wanted = false;
      last.swap(stream);
    }
    // Outside the lock: it waits for the callback, and an error's callback waits for the lock.
    if (last) { last->stop(); last->close(); }
  }
  /// The second of the phone's clock at which the first sample of all was heard, had there been no pauses; 0 when it can't be told.
  double began() {
    const std::lock_guard<std::mutex> one(turn);
    if (!stream) return 0;
    const auto now = stream->getTimestamp(CLOCK_MONOTONIC);
    if (!now) return 0;
    return static_cast<double>(now.value().timestamp) / 1e9 - static_cast<double>(before + now.value().position) / rate;
  }
  /// From now on, or no longer, what the speakers take is kept for `take`. The first time makes room for it.
  void listen(bool on) {
    if (on && kept.empty()) kept.resize(ROOM * 2);
    if (on) {
      from.store(-1, std::memory_order_relaxed);
      isShort.store(false, std::memory_order_relaxed);
      taken.store(written.load(std::memory_order_acquire), std::memory_order_release);
    }
    listens.store(on, std::memory_order_release);
  }
  /// The next of it, left and right in turn, for one thread. Returns how many samples, or -1 once some were lost because nobody came for 4 s.
  int32_t take(float *to, int32_t most) {
    if (isShort.load(std::memory_order_relaxed)) return -1;
    const int64_t at = taken.load(std::memory_order_relaxed);
    const int32_t count = static_cast<int32_t>(std::min<int64_t>(most, written.load(std::memory_order_acquire) - at));
    for (int32_t k = 0; k < count; k++) {
      const size_t place = static_cast<size_t>((at + k) % ROOM) * 2;
      *to++ = kept[place];
      *to++ = kept[place + 1];
    }
    taken.store(at + count, std::memory_order_release);
    return count;
  }
  /// The second of `played` at which that sound begins, or under 0 before its first.
  double heardFrom() const { return static_cast<double>(from.load(std::memory_order_acquire)) / rate; }
  double played() const { return static_cast<double>(frames.load(std::memory_order_relaxed)) / rate; }

  oboe::DataCallbackResult onAudioReady(oboe::AudioStream *, void *to, int32_t count) override {
    auto *out = static_cast<float *>(to);
    int64_t at = frames.load(std::memory_order_relaxed);
    for (int32_t done = 0; done < count;) {
      const int32_t n = std::min(count - done, MOST);
      chroma_render_at(engine, left, right, n, static_cast<double>(at) / rate);
      for (int32_t k = 0; k < n; k++) { *out++ = left[k]; *out++ = right[k]; }
      keep(n, at);
      done += n;
      at += n;
    }
    frames.store(at, std::memory_order_relaxed);
    return oboe::DataCallbackResult::Continue;
  }
  /// Headphones went in or out, or the system took the stream away. Oboe has closed it, on a thread of its own.
  void onErrorAfterClose(oboe::AudioStream *gone, oboe::Result) override {
    const std::lock_guard<std::mutex> one(turn);
    if (stream.get() != gone) return;
    stream.reset();
    if (wanted) open();
  }

private:
  static constexpr int32_t MOST = 512;
  ChromaEngine *const engine;
  const int rate;
  std::mutex turn;
  std::shared_ptr<oboe::AudioStream> stream;
  bool wanted = false;
  std::atomic<int64_t> frames{0};
  int64_t before = 0; // the frames of the streams before this one
  float left[MOST]{}, right[MOST]{};

  // What was played, for a recording: written by the audio thread, which never waits, and read by one other.
  static constexpr int64_t ROOM = 4 * 48000;
  std::vector<float> kept;
  std::atomic<bool> listens{false}, isShort{false};
  std::atomic<int64_t> written{0}, taken{0}, from{-1};

  void keep(int32_t count, int64_t at) {
    if (!listens.load(std::memory_order_acquire)) return;
    const int64_t next = written.load(std::memory_order_relaxed);
    if (next + count - taken.load(std::memory_order_acquire) > ROOM) return isShort.store(true, std::memory_order_relaxed);
    for (int32_t k = 0; k < count; k++) {
      const size_t place = static_cast<size_t>((next + k) % ROOM) * 2;
      kept[place] = left[k];
      kept[place + 1] = right[k];
    }
    if (from.load(std::memory_order_relaxed) < 0) from.store(at, std::memory_order_release);
    written.store(next + count, std::memory_order_release);
  }

  const char *open() {
    oboe::AudioStreamBuilder builder;
    builder.setPerformanceMode(oboe::PerformanceMode::LowLatency)
      ->setSharingMode(oboe::SharingMode::Shared)
      ->setUsage(oboe::Usage::Media)
      ->setContentType(oboe::ContentType::Music)
      ->setFormat(oboe::AudioFormat::Float)
      ->setFormatConversionAllowed(true)
      ->setChannelCount(oboe::ChannelCount::Stereo)
      ->setChannelConversionAllowed(true)
      // The engine keeps the rate it was made for, whatever the speakers have.
      ->setSampleRate(rate)
      ->setSampleRateConversionQuality(oboe::SampleRateConversionQuality::High)
      ->setDataCallback(this)
      ->setErrorCallback(this);
    before = frames.load(std::memory_order_relaxed);
    oboe::Result went = builder.openStream(stream);
    if (went == oboe::Result::OK) went = stream->requestStart();
    if (went == oboe::Result::OK) return nullptr;
    if (stream) { stream->close(); stream.reset(); }
    return oboe::convertToText(went);
  }
};

Speakers *at(jlong speakers) { return reinterpret_cast<Speakers *>(speakers); }

} // namespace

#define SPEAKERS(type, name) extern "C" JNIEXPORT type JNICALL Java_org_omnibrains_chromesthesia_SpeakersCore_##name
SPEAKERS(jlong, create)(JNIEnv *, jobject, jlong engine, jint rate) { return reinterpret_cast<jlong>(new Speakers(reinterpret_cast<ChromaEngine *>(engine), rate)); }
SPEAKERS(void, destroy)(JNIEnv *, jobject, jlong s) { delete at(s); }
SPEAKERS(jstring, start)(JNIEnv *env, jobject, jlong s) { const char *why = at(s)->start(); return why ? env->NewStringUTF(why) : nullptr; }
SPEAKERS(void, stop)(JNIEnv *, jobject, jlong s) { at(s)->stop(); }
SPEAKERS(jdouble, began)(JNIEnv *, jobject, jlong s) { return at(s)->began(); }
SPEAKERS(jdouble, played)(JNIEnv *, jobject, jlong s) { return at(s)->played(); }
SPEAKERS(void, listen)(JNIEnv *, jobject, jlong s, jboolean on) { at(s)->listen(on); }
SPEAKERS(jdouble, heardFrom)(JNIEnv *, jobject, jlong s) { return at(s)->heardFrom(); }
SPEAKERS(jint, take)(JNIEnv *env, jobject, jlong s, jfloatArray to) {
  float *place = env->GetFloatArrayElements(to, nullptr);
  if (!place) return 0;
  const jint count = at(s)->take(place, env->GetArrayLength(to) / 2);
  env->ReleaseFloatArrayElements(to, place, 0);
  return count;
}
