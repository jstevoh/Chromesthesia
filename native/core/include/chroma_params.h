// Every number the engine plays by: P(id, NAME, key, how many, min, max, usual).
//
// `key` is the name in a saved patch (src/patch/patchFormat.ts), so a patch made on the web
// opens here; the few that no patch holds (droneTrim, in dB), and those the web hasn't
// (soundMode, which says what plays the picture), are listed in scripts/native-patches-check.mjs. The ids are for good: hosts save them with a song (AUv3), so add at the end,
// never renumber, and never reuse one. A list of choices holds the place in the list, whose
// names are in params.cpp. An effect's sliders are numbers 0 to 4 of its slot's `...Params`;
// chroma_effect_slider has their names. The drone sequencer's sixteen steps in each of four voices
// are numbers voice × 16 + step. (SEQ_... is that sequencer; SEQUENCER_ENABLED, the older name in
// a patch, has the scanner play in steps.) `scannerTrim` is the app's own, not a patch's: the dB
// that bring a shipped patch to the level of the others (src/audio/levels.ts). The last three
// traits of `voiceMappings` (edges, texture, size) are the app's own too: the website has the first seven.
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
  P(19, VOICE_COUNT,      "voiceCount",         1, 1, 32, 16) \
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
  P(37, FEW_VOICE_ON,     "fewVoicesOn",       15, 0, 1, 1) \
  P(38, ATTACK,           "adsr.attack",       16, 0, 60, 0.1) \
  P(39, DECAY,            "adsr.decay",        16, 0, 60, 0.2) \
  P(40, SUSTAIN,          "adsr.sustain",      16, 0, 1, 0.5) \
  P(41, RELEASE,          "adsr.release",      16, 0, 60, 0.8) \
  P(42, MAP_FREQUENCY,    "voiceMappings.frequency", 16, 0, 9, 1) \
  P(43, MAP_AMPLITUDE,    "voiceMappings.amplitude", 16, 0, 9, 0) \
  P(44, MAP_CUTOFF,       "voiceMappings.cutoff",    16, 0, 9, 3) \
  P(45, MAP_Q,            "voiceMappings.q",         16, 0, 9, 2) \
  P(46, MAP_PAN,          "voiceMappings.pan",       16, 0, 9, 4) \
  P(47, MAP_ATTACK,       "voiceMappings.attack",    16, 0, 9, 0) \
  P(48, MAP_DECAY,        "voiceMappings.decay",     16, 0, 9, 2) \
  P(49, MAP_SUSTAIN,      "voiceMappings.sustain",   16, 0, 9, 3) \
  P(50, MAP_RELEASE,      "voiceMappings.release",   16, 0, 9, 1) \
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
  P(130, SEQ_ENABLED, "isDroneSequencerEnabled", 1, 0, 1, 0) \
  P(131, SEQ_BPM, "droneSequencerBpm", 1, 20, 300, 120) \
  P(132, SEQ_SWING, "droneSequencerSwing", 1, 0, 1, 0) \
  P(133, SEQ_LINKED, "droneSequencerLinkToMatrix", 1, 0, 1, 0) \
  P(134, SEQ_SYNCED, "droneSequencerSyncToGlobal", 1, 0, 1, 0) \
  P(135, SEQ_VOLUME, "droneSequencerOverallVolume", 1, 0, 1, 1) \
  P(136, SEQ_GENERATIVE, "isSequencerGenerative", 1, 0, 1, 0) \
  P(137, SEQ_MUTATION_RATE, "sequencerMutationRate", 1, 0, 1, 0.05) \
  P(138, SEQ_VOICE_VOLUME, "droneSequencerMasterVolumes", 4, 0, 1, 0.8) \
  P(139, SEQ_STEP_ON, "droneSequencerVoices.steps", 64, 0, 1, 0) \
  P(140, SEQ_STEP_CHANCE, "droneSequencerVoices.probability", 64, 0, 1, 1) \
  P(141, SEQ_STEP_LENGTH, "droneSequencerVoices.duration", 64, 0, 16, 0.5) \
  P(142, SEQ_STEP_NOTE, "droneSequencerVoices.pitch", 64, 0, 127, 60) \
  P(143, SEQ_STEP_VOLUME, "droneSequencerVoices.volume", 64, 0, 1, 0.5) \
  P(144, SEQ_ATTACK, "droneSequencerVoices.adsr.attack", 4, 0, 60, 0.01) \
  P(145, SEQ_DECAY, "droneSequencerVoices.adsr.decay", 4, 0, 60, 0.1) \
  P(146, SEQ_SUSTAIN, "droneSequencerVoices.adsr.sustain", 4, 0, 1, 0.5) \
  P(147, SEQ_RELEASE, "droneSequencerVoices.adsr.release", 4, 0, 60, 0.2) \
  P(148, SEQ_WAVE, "droneSequencerVoices.type", 4, 0, 12, 1) \
  P(149, SEQ_RACK_TIMBRE, "seqRack.timbre", 1, 0, 1, 0.4) \
  P(150, SEQ_RACK_TONE, "seqRack.tone", 1, 0, 1, 0.55) \
  P(151, SEQ_RACK_DECAY, "seqRack.decay", 1, 0, 1, 0.5) \
  P(152, SEQ_RACK_HOLD, "seqRack.hold", 1, 0, 1, 0) \
  P(153, SEQ_RACK_BODY, "seqRack.body", 1, 0, 1, 0.3) \
  P(154, SEQ_RACK_DRIFT, "seqRack.drift", 1, 0, 1, 0.3) \
  P(155, SEQ_RACK_SPACE, "seqRack.space", 1, 0, 1, 0.3) \
  P(156, SEQ_RACK_SIZE, "seqRack.size", 1, 0, 1, 0.55) \
  P(157, SEQ_RACK_SHIMMER, "seqRack.shimmer", 1, 0, 1, 0) \
  P(158, SEQ_RACK_ECHO, "seqRack.echo", 1, 0, 1, 0.25) \
  P(159, SEQ_RACK_ECHO_TIME, "seqRack.echoTime", 1, 0.03, 1.9, 0.36) \
  P(160, SEQ_RACK_ECHO_FEEDBACK, "seqRack.echoFeedback", 1, 0, 1, 0.4) \
  P(161, SEQ_RACK_RATE, "seqRack.rate", 1, 0, 1, 0.45) \
  P(162, SEQ_RACK_CABLE_FROM, "seqRack.cables.from", 4, 0, 3, 0) \
  P(163, SEQ_RACK_CABLE_TO, "seqRack.cables.to", 4, 0, 7, 0) \
  P(164, SEQ_RACK_CABLE_AMOUNT, "seqRack.cables.amount", 4, -1, 1, 0) \
  P(165, SEQ_CHARACTER_EFFECT, "seqCharacterEffect", 1, 0, 6, 0) \
  P(166, SEQ_MOVEMENT_EFFECT, "seqMovementEffect", 1, 0, 6, 0) \
  P(167, SEQ_DIFFUSION_EFFECT, "seqDiffusionEffect", 1, 0, 6, 0) \
  P(168, SEQ_TEXTURE_EFFECT, "seqTextureEffect", 1, 0, 6, 0) \
  P(169, SEQ_CHARACTER_PARAMS, "seqCharacterParams", 5, 0, 1, 0.5) \
  P(170, SEQ_MOVEMENT_PARAMS, "seqMovementParams", 5, 0, 1, 0.5) \
  P(171, SEQ_DIFFUSION_PARAMS, "seqDiffusionParams", 5, 0, 1, 0.5) \
  P(172, SEQ_TEXTURE_PARAMS, "seqTextureParams", 5, 0, 1, 0.5) \
  P(173, SOUND_MODE, "soundMode", 1, 0, 3, 0) \
  P(174, LANDSCAPE_REACH, "landscapeReach", 1, 0.02, 1, 0.35) \
  P(175, LANDSCAPE_SMOOTH, "landscapeSmooth", 1, 0, 1, 0.25) \
  P(176, SCORE_ROWS, "scoreRows", 1, 0, 2, 1) \
  P(177, SCORE_LOW, "scoreLow", 1, 20, 2000, 110) \
  P(178, SCORE_OCTAVES, "scoreOctaves", 1, 1, 9, 5) \
  P(179, SCORE_TIME, "scoreTime", 1, 0.5, 120, 8) \
  P(180, SCORE_SYNCED, "scoreSynced", 1, 0, 1, 0) \
  P(181, SCORE_DIRECTION, "scoreDirection", 1, 0, 2, 0) \
  P(182, SCORE_DETAIL, "scoreDetail", 1, 0, 1, 0.5) \
  P(183, SCORE_FADE, "scoreFade", 1, 0.005, 5, 0.12) \
  P(184, SCORE_WIDTH, "scoreWidth", 1, 0, 1, 0.6) \
  P(185, COLOUR_COUNT, "colourCount", 1, 2, 6, 4) \
  P(186, COLOUR_SPREAD, "colourSpread", 1, 0, 2, 2) \
  P(187, COLOUR_TONE, "colourTone", 1, 0, 1, 0) \
  P(188, COLOUR_ON, "colourOn", 6, 0, 1, 1) \
  P(189, PLAY_ON_MOTION,  "playOnMotion",       1, 0, 1, 0) \
  P(190, MOTION_AMOUNT,   "motionAmount",       1, 0.02, 0.5, 0.05) \
  P(191, MOTION_BEND,     "motionBend",         1, 0, 12, 2) \
  P(192, MOTION_PAN,      "motionPan",          1, 0, 1, 0.5)
// clang-format on
