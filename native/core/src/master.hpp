// The master bus: what the scanner, the drone and the sequencer go through together on their
// way to the speakers. It is buildMasterBus of src/audio/masterBus.ts:
//
//   volume → filter → saturation → its make-up → glue compressor → dry ─┬→ play/stop → limiter
//                                                       └→ reverb → wet ┘   and soft clip
#pragma once
#include "convolver.hpp"
#include "dsp.hpp"
#include "output.hpp"
#include "oversampler.hpp"
#include <memory>

namespace chroma {

/// The Master Bus sliders, each 0 to 1.
struct MasterEffects {
  double reverbSend, compression, saturation, filterCutoff;
  bool operator==(const MasterEffects &) const = default;
};

class Master {
public:
  /// The reverb's impulse: 4 s, spacey.
  static Stereo room(double rate, uint32_t seed = 1) { return roomImpulse(rate, 4, 1.2, 0.4, seed); }

  /// Silent, with its effects neutral, until told otherwise. Takes memory; nothing after does.
  Master(double rate, std::shared_ptr<const Impulse> room);
  /// The volume, 0 to 1, and whether it is heard at all: not when stopped.
  void setLevel(double volume, bool heard, Sample now);
  void setEffects(const MasterEffects &e, Sample now);
  /// The level no peak passes, in dB.
  void setCeiling(double db) { stage.setCeiling(db); }
  /// In place, at most BLOCK samples.
  void render(float *left, float *right, Sample from, int n);
  /// dB the limiter takes away now, 0 or more.
  double reduction() const { return stage.reduction(); }
  /// Seconds from a sound's going in to its coming out: 0.016 at 48 kHz.
  double delay() const { return static_cast<double>(static_cast<size_t>(saturation[0].delay()) + glue.delaySamples() + stage.delaySamples()) / rate; }

private:
  double rate;
  Glide volume{0.5}, gate{0}, cutoff{20000}, makeUp{1}, wet{0}, dry{1};
  double setHz = 0, drive = 1; // the filter as last worked out; how hard the saturation is driven
  Lowpass filters[2];
  Oversampler saturation[2]{Oversampler(4), Oversampler(4)};
  Compressor glue;
  Convolver reverb;
  OutputStage stage;
};

} // namespace chroma
