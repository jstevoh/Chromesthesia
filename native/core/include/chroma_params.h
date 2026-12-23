// Every number the engine plays by: P(id, NAME, key, how many, min, max, usual).
//
// `key` is the name in a saved patch (src/patch/patchFormat.ts), so a patch made on the web
// opens here. The ids are for good: hosts save them with a song (AUv3), so add at the end,
// never renumber, and never reuse one. A list of choices holds the place in the list, whose
// names are in params.cpp.
//
// clang-format off
#define CHROMA_PARAMS(P) \
  P(0,  BASE_FREQ,        "baseFreq",           1, 1, 20000, 110) \
  P(1,  FREQ_RANGE,       "freqRange",          1, 0, 20000, 880) \
  P(2,  FREQ_MOD,         "freqMod",            1, 0, 20000, 200) \
  P(3,  PITCH_MODE,       "pitchMode",          1, 0, 2, 0) \
  P(4,  HUE_WHEEL,        "hueWheel",           1, 0, 3, 0) \
  P(5,  COLOUR_MODE,      "colourMode",         1, 0, 1, 0) \
  P(6,  SCALE_LOCKED,     "isScaleLocked",      1, 0, 1, 0) \
  P(7,  GLIDE,            "glide",              1, 0.001, 10, 0.05) \
  P(8,  PITCH_MOD_SEMIS,  "pitchModSemis",      1, 0, 60, 12) \
  P(9,  AMP_MOD,          "ampMod",             1, 0, 5, 1) \
  P(10, CUTOFF_MOD,       "cutoffMod",          1, 0, 20000, 4000) \
  P(11, Q_MOD,            "qMod",               1, 0, 50, 15) \
  P(12, SCAN_SPEED,       "scanSpeed",          1, 0, 10, 1) \
  P(13, SCAN_SPEED_SYNCED,"isScanSpeedSynced",  1, 0, 1, 0) \
  P(14, SCAN_CENTER_X,    "scanCenterX",        1, 0, 1, 0.5) \
  P(15, SCAN_CENTER_Y,    "scanCenterY",        1, 0, 1, 0.5) \
  P(16, SCAN_SCALE,       "scanScale",          1, 0.05, 5, 1) \
  P(17, SCAN_POINT_SIZE,  "scanPointSize",      1, 1, 30, 1) \
  P(18, TRIGGER_THRESHOLD,"triggerThreshold",   1, 0, 1, 0.1) \
  P(19, VOICE_COUNT,      "voiceCount",         1, 0, 2, 2) \
  P(20, PLAY_ON_CHANGE,   "playOnChange",       1, 0, 1, 0) \
  P(21, CHANGE_AMOUNT,    "changeAmount",       1, 0.02, 0.5, 0.12) \
  P(22, SYNTH_ENABLED,    "isSynthMatrixEnabled", 1, 0, 1, 1) \
  P(23, SYNTH_VOLUME,     "synthMatrixVolume",  1, 0, 1, 1) \
  P(24, LOUDNESS_CONTOUR, "loudnessContour",    1, 0, 1, 0.7) \
  P(25, AUTO_LEVEL,       "autoLevel",          1, 0, 1, 1) \
  P(26, SEQUENCER_ENABLED,"isSequencerEnabled", 1, 0, 1, 0) \
  P(27, BPM,              "bpm",                1, 20, 300, 120) \
  P(28, SCALE,            "scaleName",          1, 0, 12, 0) \
  P(29, ROOT_NOTE,        "rootNoteIndex",      1, 0, 11, 0) \
  P(30, QUANTIZE_AMOUNT,  "quantizeAmount",     1, 0, 1, 1) \
  P(31, EVOLVING,         "isEvolving",         1, 0, 1, 0) \
  P(32, MUTATION_AMOUNT,  "mutationAmount",     1, 0, 1, 0.1) \
  P(33, MASTER_VOLUME,    "volume",             1, 0, 1, 0.5) \
  P(34, LIMITER_CEILING,  "limiterCeiling",     1, -6, -0.3, -1) \
  P(35, VOICE_WAVE,       "voiceWaveShapes",   16, 0, 8, 0) \
  P(36, VOICE_ON,         "enabledVoices",     16, 0, 1, 1) \
  P(37, FEW_VOICE_ON,     "fewVoicesOn",        8, 0, 1, 1) \
  P(38, ATTACK,           "adsr.attack",       16, 0, 60, 0.1) \
  P(39, DECAY,            "adsr.decay",        16, 0, 60, 0.2) \
  P(40, SUSTAIN,          "adsr.sustain",      16, 0, 1, 0.5) \
  P(41, RELEASE,          "adsr.release",      16, 0, 60, 0.8) \
  P(42, MAP_FREQUENCY,    "voiceMappings.frequency", 16, 0, 6, 1) \
  P(43, MAP_AMPLITUDE,    "voiceMappings.amplitude", 16, 0, 6, 0) \
  P(44, MAP_CUTOFF,       "voiceMappings.cutoff",    16, 0, 6, 3) \
  P(45, MAP_Q,            "voiceMappings.q",         16, 0, 6, 2) \
  P(46, MAP_PAN,          "voiceMappings.pan",       16, 0, 6, 4) \
  P(47, MAP_ATTACK,       "voiceMappings.attack",    16, 0, 6, 0) \
  P(48, MAP_DECAY,        "voiceMappings.decay",     16, 0, 6, 2) \
  P(49, MAP_SUSTAIN,      "voiceMappings.sustain",   16, 0, 6, 3) \
  P(50, MAP_RELEASE,      "voiceMappings.release",   16, 0, 6, 1) \
  P(51, MASTER_REVERB_SEND,   "masterReverbSend",   1, 0, 1, 0) \
  P(52, MASTER_COMPRESSION,   "masterCompression",  1, 0, 1, 0) \
  P(53, MASTER_SATURATION,    "masterSaturation",   1, 0, 1, 0) \
  P(54, MASTER_FILTER_CUTOFF, "masterFilterCutoff", 1, 0, 1, 1)
// clang-format on
