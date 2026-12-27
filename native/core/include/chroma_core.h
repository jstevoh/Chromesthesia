// Chromesthesia's sound engine, for the native apps. No Web Audio and no web view: C++ inside,
// this C interface outside, so Swift, an AUv3 and later Android all drive the same code.
//
// Two threads. `chroma_render` runs on the audio thread: it never locks, allocates or waits.
// Everything else runs on one control thread, usually the main one; `chroma_read` may be
// called from any. chroma_set may also be called from the audio thread (a host's automation).
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "chroma_params.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct ChromaEngine ChromaEngine;

enum { CHROMA_POINTS = 32, CHROMA_STEPS = 16 }; // the most there can be; CHROMA_VOICE_COUNT says how many there are. Steps: of the drone sequencer's round

typedef enum ChromaParam {
#define CHROMA_ID(id, NAME, key, count, min, max, usual) CHROMA_##NAME = id,
  CHROMA_PARAMS(CHROMA_ID)
#undef CHROMA_ID
} ChromaParam;

typedef struct ChromaParamInfo {
  int id;
  const char *key;  // its name in a saved patch
  int count;        // 1, one for each voice, or one for each voice's steps: voice × CHROMA_STEPS + step
  double min, max, usual;
  bool stepped;     // whole numbers only: a switch or a choice
} ChromaParamInfo;

// What the scanner is doing now, for the picture. Places are 0 to 1 across the picture.
typedef struct ChromaPoint {
  float x, y;
  float hz;   // 0 when the voice is quiet
  bool shown; // false for the points a smaller voice count leaves out
} ChromaPoint;

// A message of the scanner's notes, and the second it is heard at, on the clock chroma_render_at
// was given.
typedef struct ChromaMidi {
  double at;
  uint8_t bytes[3];
} ChromaMidi;
// Every point on one channel, each pitch rounded to its nearest note, or a channel for each point,
// with pitch bend (2 semitones) for what lies between the notes.
typedef enum ChromaMidiMode { CHROMA_MIDI_OFF = 0, CHROMA_MIDI_ONE = 1, CHROMA_MIDI_EACH = 2 } ChromaMidiMode;

ChromaEngine *chroma_create(double sample_rate);
void chroma_destroy(ChromaEngine *engine);

int chroma_param_count(void);
ChromaParamInfo chroma_param_info(int nth);
// The name a saved patch uses for a choice ("oklab", "Pentatonic Minor"), or NULL past the end
// and for a parameter that is a plain number or switch.
const char *chroma_param_choice(int id, int nth);

// The notes of the scale that is choice `nth` of CHROMA_SCALE, in semitones over its root. Returns how many.
int chroma_scale_notes(int nth, int notes[12]);

// The name a saved patch uses for a slider of an effect, and where the slider is when the patch
// doesn't say. `params` is the parameter that holds the sliders, such as CHROMA_CHARACTER_PARAMS,
// `effect` the value of the one that chooses the effect. NULL past the end.
const char *chroma_effect_slider(int params, int effect, int nth, double *usual);

// Values outside the range go to its nearest end. `index` is the voice, or 0.
void chroma_set(ChromaEngine *engine, int id, int index, double value);
double chroma_get(const ChromaEngine *engine, int id, int index);

// Several changes heard together, as when a patch loads: nothing between the two is heard
// until the end. `fresh` also forgets the patch before: its pitches, its hues and its echoes. It
// can take some milliseconds, to make a reverb.
void chroma_begin(ChromaEngine *engine);
void chroma_end(ChromaEngine *engine, bool fresh);

// The scan path; `axis` is 0 for x, 1 for y. A formula that can't be used is turned down and
// what is wrong with it written to `why`; the one before plays on.
bool chroma_set_formula(ChromaEngine *engine, int axis, const char *text, char *why, size_t why_size);
// The same question with no engine, which takes 50 ms to make.
bool chroma_is_formula(const char *text);
// Where one axis of a path is at each of `times`, for a picture of the path that nothing plays:
// `points` places a time, point 0 first, into `out`, which holds times * points of them. Not kept
// inside the picture, as the scanner does. False, and `out` untouched, for a formula that can't be used.
bool chroma_trace(const char *text, const double *times, int time_count, int points, double width, double height, double *out);

// The picture under the points: RGBA, 8 bits each, rows from the top, no padding. Copied.
void chroma_set_picture(ChromaEngine *engine, const uint8_t *rgba, int width, int height);
// The same for the next frame of a video or a camera, `seconds` into it or by any clock that runs
// on, for CHROMA_PLAY_ON_MOTION. From the thread that sets the pictures; a millisecond or two when it is on.
void chroma_set_frame(ChromaEngine *engine, const uint8_t *rgba, int width, int height, double seconds);

// A sound from outside, such as a video's own, played beside the engine's: through the master bus and the
// limiter, and through the scanner's effects first when asked. Make one for each source, which hands its sound
// over in pieces from any one thread, also one that must not wait: chroma_input_write takes no lock and no
// memory. `ahead` is the seconds until the last sample of the piece is due; from it the engine
// keeps the sound at its place, also after either of them stood still. `fresh` says that the piece doesn't
// follow the one before, as when a video goes round. While the engine is stopped the sound waits.
typedef struct ChromaInput ChromaInput;
ChromaInput *chroma_input_create(const ChromaEngine *engine, double sample_rate); // from any thread
void chroma_input_release(ChromaInput *input); // the engine lets go of it by itself
void chroma_input_write(ChromaInput *input, const float *left, const float *right, int frames, double ahead, bool fresh);
// The one to play, in place of the one before; NULL for none. From any thread but the audio one, one at a time.
void chroma_set_input(ChromaEngine *engine, const ChromaInput *input);
void chroma_set_input_level(ChromaEngine *engine, double level, bool through_effects);
// Seconds by which the master bus holds back every sound, this one too. It never changes. From any thread.
double chroma_bus_delay(const ChromaEngine *engine);

// A large frame made into such a picture, `to_width` by `to_height`: for a program that draws many a second, such as
// ChromaGlass. Any thread but the audio one, and no engine. The halves are red, green, blue and alpha as sRGB
// codes them, where 1 is white and more is white too. `p3` is for Display P3's colours, which become sRGB's. The alpha
// isn't read. false, and nothing written, for a size or a row that can't be.
typedef enum ChromaPixels { CHROMA_BGRA8 = 0, CHROMA_RGBA_HALF = 1 } ChromaPixels;
bool chroma_shrink(const void *pixels, int width, int height, size_t row_bytes, ChromaPixels kind, bool p3, uint8_t *rgba, int to_width, int to_height);
// Brings a dark one up to where the patches hear it, hues kept. `seconds` since the one before, and what this gave for it, 0 for the
// first: how much brighter it was made, 1 to 4, which follows slowly.
double chroma_expose(uint8_t *rgba, int width, int height, double seconds, double before);

void chroma_set_playing(ChromaEngine *engine, bool playing);

// ---------- As an instrument in a host (the plug-in) ----------
// When it sounds, once it is playing: always, while a key or the pedal is held, or while the song moves.
typedef enum ChromaPlays { CHROMA_ALWAYS = 0, CHROMA_WITH_KEYS = 1, CHROMA_WITH_SONG = 2 } ChromaPlays;
// Any thread. `keys_pick` has a key choose the root and the register, and a chord the scale too, over
// the settings and not in them. `follows_tempo` has the song's tempo and beat lead. An engine that is never
// told has no host.
void chroma_host(ChromaEngine *engine, ChromaPlays plays, bool keys_pick, bool follows_tempo);
// The audio thread, between two renders: a MIDI message, heard from the next sample on, and where the song is at
// that sample, in quarter notes. NAN for a beat and 0 for a tempo that the host doesn't know.
void chroma_midi(ChromaEngine *engine, uint8_t status, uint8_t a, uint8_t b);
void chroma_song(ChromaEngine *engine, double tempo, double beat, bool moving);
// ---------- One tempo with others (the app), by MIDI clock ----------
// Not for an engine in a host. `follows` has another's clock lead the steps, the synced scan and the synced
// drone sequencer; without one, or before its Start, the engine goes on by itself, at its tempo once that is known.
void chroma_follow_clock(ChromaEngine *engine, bool follows);
// The clock's messages (0xF8, 0xFA, 0xFB, 0xFC, 0xF2; others do nothing), each with the second it is for, on the
// clock chroma_render_at is given. From one thread at a time. A `status` of 0 forgets the one before, for another's clock.
void chroma_hear_clock(ChromaEngine *engine, uint8_t status, uint8_t a, uint8_t b, double seconds);
// The tempo of the clock that is heard, or 0. Any thread.
double chroma_clock_tempo(const ChromaEngine *engine);
// Leaves the engine's own clock among the messages of chroma_take_midi: `bytes` is then one of those above.
// Each call begins it again from where the song is, so call it too when it is to go somewhere else.
void chroma_send_clock(ChromaEngine *engine, bool sends);

// Adds nothing and keeps nothing: writes `frames` samples to each side.
void chroma_render(ChromaEngine *engine, float *left, float *right, int frames);

// The picture's main colours, from low to high, for the number of them asked for (colourCount);
// a picture may have fewer. Not from the audio thread. Returns how many there are.
enum { CHROMA_COLOURS = 6 };
typedef struct ChromaColour {
  uint8_t red, green, blue;
  float share;            // of the picture, 0 to 1
  const char *instrument; // "Reed"
} ChromaColour;
int chroma_read_colours(ChromaEngine *engine, ChromaColour colours[CHROMA_COLOURS]);

// The same, told at which second the first of the samples is heard.
void chroma_render_at(ChromaEngine *engine, float *left, float *right, int frames, double seconds);

// Turns the scanner's voices into MIDI notes, on `channel` 0 to 15. Each call first lets go of the
// notes that sound, so call it too when they are to go somewhere else.
void chroma_send_midi(ChromaEngine *engine, ChromaMidiMode mode, int channel);
// Takes the messages that wait, in the order they were made; some are dated up to 0.7 s ahead, by
// the Rack's strum. Returns how many. Any one thread may call it, while the others go on.
int chroma_take_midi(ChromaEngine *engine, ChromaMidi *messages, int most);

// The points as last scanned. Returns how many voices sound.
int chroma_read(const ChromaEngine *engine, ChromaPoint points[CHROMA_POINTS]);
// In landscape mode, the loop over the picture that is a point's wave: `count` places on it, x and y in
// turn, 0 to 1. Returns 0 in another mode, or for a point that isn't shown. Not for the audio thread.
int chroma_loop(ChromaEngine *engine, int point, float *xy, int count);
// The step the drone sequencer played last, 0 to 15, or -1 before its first. In Generative mode it
// changes its own steps as it plays: chroma_get has them as they are now.
int chroma_step(const ChromaEngine *engine);
// Plays one step of one of its voices now, on or not, as when it is tapped. Heard while playing.
void chroma_play_step(ChromaEngine *engine, int voice, int step);
// In score mode: where the picture is read, 0 to 1 across it. Under 0 when it isn't. The points
// are then the loudest rows there, all of them `shown`.
double chroma_playhead(const ChromaEngine *engine);
// The loudest sample since the last call, 0 to 1, and how many dB the limiter takes away. From any one thread.
void chroma_meter(ChromaEngine *engine, float *peak, float *reduction_db);

#ifdef __cplusplus
}
#endif
