// Every number the engine plays by: P(id, NAME, key, how many, min, max, usual).
//
// `key` is the name in a saved patch (src/patch/patchFormat.ts), so a patch made on the web
// opens here; the few that no patch holds (droneTrim, in dB), and those the web hasn't
// (soundMode, which says what plays the picture), are listed in scripts/native-patches-check.mjs. The ids are for good: hosts save them with a song (AUv3), so add at the end,
// never renumber, and never reuse one. A list of choices holds the place in the list, whose
// names are in params.cpp. An effect's sliders are numbers 0 to 4 of its slot's `...Params`;
// chroma_effect_slider has their names. `scannerTrim` is the app's own, not a patch's: the dB
// that bring a shipped patch to the level of the others (src/audio/levels.ts).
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
  P(51, RACK_MODEL,         "rack.model",         1, 0, 4, 0) \
  P(52, RACK_BED,           "rack.bed",           1, 0, 4, 0) \
  P(53, RACK_TIMBRE,        "rack.timbre",        1, 0, 1, 0.4) \
  P(54, RACK_TONE,          "rack.tone",          1, 0, 1, 0.5) \
  P(55, RACK_ATTACK,        "rack.attack",        1, 0, 1, 0) \
  P(56, RACK_DECAY,         "rack.decay",         1, 0, 1, 0.5) \
  P(57, RACK_HOLD,          "rack.hold",          1, 0, 1, 0) \
  P(58, RACK_BODY,          "rack.body",          1, 0, 1, 0.3) \
  P(59, RACK_DRIFT,         "rack.drift",         1, 0, 1, 0.3) \
  P(60, RACK_LEVEL,         "rack.level",         1, 0, 1, 0.5) \
  P(61, RACK_STRUM,         "rack.strum",         1, 0, 1, 0.3) \
  P(62, RACK_SPACE,         "rack.space",         1, 0, 1, 0.35) \
  P(63, RACK_SIZE,          "rack.size",          1, 0, 1, 0.6) \
  P(64, RACK_SHIMMER,       "rack.shimmer",       1, 0, 1, 0) \
  P(65, RACK_ECHO,          "rack.echo",          1, 0, 1, 0.2) \
  P(66, RACK_ECHO_TIME,     "rack.echoTime",      1, 0.03, 1.9, 0.38) \
  P(67, RACK_ECHO_FEEDBACK, "rack.echoFeedback",  1, 0, 1, 0.4) \
  P(68, RACK_RATE,          "rack.rate",          1, 0, 1, 0.45) \
  P(69, RACK_CABLE_FROM,    "rack.cables.from",   4, 0, 3, 0) \
  P(70, RACK_CABLE_TO,      "rack.cables.to",     4, 0, 7, 0) \
  P(71, RACK_CABLE_AMOUNT,  "rack.cables.amount", 4, -1, 1, 0) \
  P(72, MASTER_REVERB_SEND,   "masterReverbSend",   1, 0, 1, 0) \
  P(73, MASTER_COMPRESSION,   "masterCompression",  1, 0, 1, 0) \
  P(74, MASTER_SATURATION,    "masterSaturation",   1, 0, 1, 0) \
  P(75, MASTER_FILTER_CUTOFF, "masterFilterCutoff", 1, 0, 1, 1) \
  P(76, SCANNER_TRIM,     "scannerTrim",        1, -60, 18, 0) \
  P(77, CHARACTER_EFFECT, "characterEffect",    1, 0, 6, 0) \
  P(78, MOVEMENT_EFFECT,  "movementEffect",     1, 0, 6, 0) \
  P(79, DIFFUSION_EFFECT, "diffusionEffect",    1, 0, 6, 0) \
  P(80, TEXTURE_EFFECT,   "textureEffect",      1, 0, 6, 0) \
  P(81, CHARACTER_PARAMS, "characterParams",    5, 0, 1, 0.5) \
  P(82, MOVEMENT_PARAMS,  "movementParams",     5, 0, 1, 0.5) \
  P(83, DIFFUSION_PARAMS, "diffusionParams",    5, 0, 1, 0.5) \
  P(84, TEXTURE_PARAMS,   "textureParams",      5, 0, 1, 0.5) \
  P(85, DRONE_ENABLED,    "isDroneEnabled",     1, 0, 1, 0) \
  P(86, DRONE_VOLUME,     "droneMasterVolume",  1, 0, 1, 0.5) \
  P(87, DRONE_TRIM,       "droneTrim",          1, -24, 24, 0) \
  P(88, DRONE_CUTOFF,     "droneFilterCutoff",  1, 20, 20000, 2000) \
  P(89, DRONE_RESONANCE,  "droneFilterResonance", 1, 0, 50, 1) \
  P(90, DRONE_SPREAD,     "droneSpread",        1, 0, 1, 0.1) \
  P(91, DRONE_LFO_FREQ,   "droneLfoFreq",       1, 0, 20, 0.5) \
  P(92, DRONE_LFO_AMOUNT, "droneLfoAmount",     1, 0, 2000, 0) \
  P(93, DRONE_LFO_TARGET, "droneLfoTarget",     1, 0, 4, 0) \
  P(94, DRONE_SATURATION, "droneSaturation",    1, 0, 1, 0) \
  P(95, DRONE_REVERB_SEND,"droneReverbSend",    1, 0, 1, 0) \
  P(96, DRONE_SUB_AMOUNT, "droneSubAmount",     1, 0, 1, 0) \
  P(97, DRONE_WAVE,       "droneVoices.type",   4, 0, 12, 1) \
  P(98, DRONE_FREQ,       "droneVoices.freq",   4, 1, 20000, 55) \
  P(99, DRONE_VOICE_VOLUME, "droneVoices.volume", 4, 0, 1, 0.5) \
  P(100, DRONE_DETUNE,     "droneVoices.detune", 4, -1200, 1200, 0) \
  P(101, DRONE_PAN,        "droneVoices.pan",    4, -1, 1, 0) \
  P(102, DRONE_ATTACK,     "droneVoices.adsr.attack",  4, 0, 60, 0.1) \
  P(103, DRONE_DECAY,      "droneVoices.adsr.decay",   4, 0, 60, 0.2) \
  P(104, DRONE_SUSTAIN,    "droneVoices.adsr.sustain", 4, 0, 1, 0.7) \
  P(105, DRONE_RELEASE,    "droneVoices.adsr.release", 4, 0, 60, 1) \
  P(106, DRONE_RACK_TIMBRE, "droneRack.timbre", 1, 0, 1, 0.35) \
  P(107, DRONE_RACK_TONE, "droneRack.tone", 1, 0, 1, 0.5) \
  P(108, DRONE_RACK_DECAY, "droneRack.decay", 1, 0, 1, 0.7) \
  P(109, DRONE_RACK_HOLD, "droneRack.hold", 1, 0, 1, 1) \
  P(110, DRONE_RACK_BODY, "droneRack.body", 1, 0, 1, 0.5) \
  P(111, DRONE_RACK_DRIFT, "droneRack.drift", 1, 0, 1, 0.6) \
  P(112, DRONE_RACK_SPACE, "droneRack.space", 1, 0, 1, 0.45) \
  P(113, DRONE_RACK_SIZE, "droneRack.size", 1, 0, 1, 0.75) \
  P(114, DRONE_RACK_SHIMMER, "droneRack.shimmer", 1, 0, 1, 0.1) \
  P(115, DRONE_RACK_ECHO, "droneRack.echo", 1, 0, 1, 0) \
  P(116, DRONE_RACK_ECHO_TIME, "droneRack.echoTime", 1, 0.03, 1.9, 0.5) \
  P(117, DRONE_RACK_ECHO_FEEDBACK, "droneRack.echoFeedback", 1, 0, 1, 0.4) \
  P(118, DRONE_RACK_RATE, "droneRack.rate", 1, 0, 1, 0.45) \
  P(119, DRONE_RACK_CABLE_FROM, "droneRack.cables.from", 4, 0, 3, 0) \
  P(120, DRONE_RACK_CABLE_TO, "droneRack.cables.to", 4, 0, 7, 0) \
  P(121, DRONE_RACK_CABLE_AMOUNT, "droneRack.cables.amount", 4, -1, 1, 0) \
  P(122, DRONE_CHARACTER_EFFECT, "droneCharacterEffect", 1, 0, 6, 0) \
  P(123, DRONE_MOVEMENT_EFFECT, "droneMovementEffect", 1, 0, 6, 0) \
  P(124, DRONE_DIFFUSION_EFFECT, "droneDiffusionEffect", 1, 0, 6, 0) \
  P(125, DRONE_TEXTURE_EFFECT, "droneTextureEffect", 1, 0, 6, 0) \
  P(126, DRONE_CHARACTER_PARAMS, "droneCharacterParams", 5, 0, 1, 0.5) \
  P(127, DRONE_MOVEMENT_PARAMS, "droneMovementParams", 5, 0, 1, 0.5) \
  P(128, DRONE_DIFFUSION_PARAMS, "droneDiffusionParams", 5, 0, 1, 0.5) \
  P(129, DRONE_TEXTURE_PARAMS, "droneTextureParams", 5, 0, 1, 0.5) \
  P(130, SOUND_MODE, "soundMode", 1, 0, 2, 0) \
  P(131, LANDSCAPE_REACH, "landscapeReach", 1, 0.02, 1, 0.35) \
  P(132, LANDSCAPE_SMOOTH, "landscapeSmooth", 1, 0, 1, 0.25) \
  P(133, SCORE_ROWS, "scoreRows", 1, 0, 2, 1) \
  P(134, SCORE_LOW, "scoreLow", 1, 20, 2000, 110) \
  P(135, SCORE_OCTAVES, "scoreOctaves", 1, 1, 9, 5) \
  P(136, SCORE_TIME, "scoreTime", 1, 0.5, 120, 8) \
  P(137, SCORE_SYNCED, "scoreSynced", 1, 0, 1, 0) \
  P(138, SCORE_DIRECTION, "scoreDirection", 1, 0, 2, 0) \
  P(139, SCORE_DETAIL, "scoreDetail", 1, 0, 1, 0.5) \
  P(140, SCORE_FADE, "scoreFade", 1, 0.005, 5, 0.12) \
  P(141, SCORE_WIDTH, "scoreWidth", 1, 0, 1, 0.6)
// clang-format on
