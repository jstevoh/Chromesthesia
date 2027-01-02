// The engine's C interface (native/core/include/chroma_core.h) for Kotlin: Engine.kt's `Core`, one function
// for one. Nothing is decided here. `render` is for checks and exports; the app's speakers call
// chroma_render_at from C++, because a Java thread can be stopped by the garbage collector.
#include "chroma_core.h"
#include <algorithm>
#include <jni.h>
#include <string>
#include <vector>

#define CORE(type, name) extern "C" JNIEXPORT type JNICALL Java_org_omnibrains_chromesthesia_kit_Core_##name
static ChromaEngine *at(jlong engine) { return reinterpret_cast<ChromaEngine *>(engine); }
static jstring text(JNIEnv *env, const char *s) { return s ? env->NewStringUTF(s) : nullptr; }
/// Java's own UTF-8 writes a letter outside the first 65,536 as two halves. A formula has none that the parser takes.
struct Letters {
  JNIEnv *env; jstring from; const char *chars;
  Letters(JNIEnv *env, jstring from) : env(env), from(from), chars(env->GetStringUTFChars(from, nullptr)) {}
  ~Letters() { if (chars) env->ReleaseStringUTFChars(from, chars); }
};

CORE(jlong, create)(JNIEnv *, jobject, jdouble rate) { return reinterpret_cast<jlong>(chroma_create(rate)); }
CORE(void, destroy)(JNIEnv *, jobject, jlong e) { chroma_destroy(at(e)); }

CORE(jint, paramCount)(JNIEnv *, jobject) { return chroma_param_count(); }
CORE(jstring, paramKey)(JNIEnv *env, jobject, jint nth) { return text(env, chroma_param_info(nth).key); }
/// id, count, min, max, usual, stepped
CORE(jdoubleArray, paramNumbers)(JNIEnv *env, jobject, jint nth) {
  const ChromaParamInfo p = chroma_param_info(nth);
  const jdouble all[6] = {double(p.id), double(p.count), p.min, p.max, p.usual, p.stepped ? 1.0 : 0.0};
  jdoubleArray to = env->NewDoubleArray(6);
  if (to) env->SetDoubleArrayRegion(to, 0, 6, all);
  return to;
}
CORE(jstring, paramChoice)(JNIEnv *env, jobject, jint id, jint nth) { return text(env, chroma_param_choice(id, nth)); }
/// `usual` gets the slider's usual value.
CORE(jstring, effectSlider)(JNIEnv *env, jobject, jint params, jint effect, jint nth, jdoubleArray usual) {
  double value = 0;
  const char *key = chroma_effect_slider(params, effect, nth, &value);
  if (key) env->SetDoubleArrayRegion(usual, 0, 1, &value);
  return text(env, key);
}

CORE(void, set)(JNIEnv *, jobject, jlong e, jint id, jint index, jdouble value) { chroma_set(at(e), id, index, value); }
CORE(jdouble, get)(JNIEnv *, jobject, jlong e, jint id, jint index) { return chroma_get(at(e), id, index); }
CORE(void, begin)(JNIEnv *, jobject, jlong e) { chroma_begin(at(e)); }
CORE(void, end)(JNIEnv *, jobject, jlong e, jboolean fresh) { chroma_end(at(e), fresh); }

/// What is wrong with it, or null when it plays.
CORE(jstring, setFormula)(JNIEnv *env, jobject, jlong e, jint axis, jstring formula) {
  const Letters given(env, formula);
  char why[256] = "";
  if (!given.chars) return nullptr; // out of memory: Java throws by itself
  return chroma_set_formula(at(e), axis, given.chars, why, sizeof why) ? nullptr : text(env, why);
}
CORE(jboolean, isFormula)(JNIEnv *env, jobject, jstring formula) {
  const Letters given(env, formula);
  return given.chars && chroma_is_formula(given.chars);
}
/// times * points places on one axis, point 0 of the first time first. Null for a formula that can't be used.
CORE(jdoubleArray, trace)(JNIEnv *env, jobject, jstring formula, jdoubleArray times, jint points, jdouble width, jdouble height) {
  const Letters given(env, formula);
  if (!given.chars) return nullptr;
  std::vector<double> when(env->GetArrayLength(times)), out(when.size() * points);
  env->GetDoubleArrayRegion(times, 0, jsize(when.size()), when.data());
  if (!chroma_trace(given.chars, when.data(), int(when.size()), points, width, height, out.data())) return nullptr;
  jdoubleArray to = env->NewDoubleArray(jsize(out.size()));
  if (to) env->SetDoubleArrayRegion(to, 0, jsize(out.size()), out.data());
  return to;
}

/// Engine.kt has looked at the size.
CORE(void, setPicture)(JNIEnv *env, jobject, jlong e, jbyteArray rgba, jint width, jint height) {
  jbyte *bytes = env->GetByteArrayElements(rgba, nullptr);
  if (!bytes) return;
  chroma_set_picture(at(e), reinterpret_cast<const uint8_t *>(bytes), width, height);
  env->ReleaseByteArrayElements(rgba, bytes, JNI_ABORT);
}
/// The same for the next frame of something that moves, from a buffer of Java's that isn't copied: Engine.kt has looked at both.
CORE(void, setFrame)(JNIEnv *env, jobject, jlong e, jobject rgba, jint width, jint height, jdouble seconds) {
  if (const void *bytes = env->GetDirectBufferAddress(rgba)) chroma_set_frame(at(e), static_cast<const uint8_t *>(bytes), width, height, seconds);
}
/// x, y, hertz and whether it shows, for each of CHROMA_POINTS. Returns how many sound.
CORE(jint, read)(JNIEnv *env, jobject, jlong e, jfloatArray to) {
  ChromaPoint points[CHROMA_POINTS];
  const int sounding = chroma_read(at(e), points);
  jfloat all[CHROMA_POINTS * 4];
  for (int k = 0; k < CHROMA_POINTS; k++) { all[k * 4] = points[k].x; all[k * 4 + 1] = points[k].y; all[k * 4 + 2] = points[k].hz; all[k * 4 + 3] = points[k].shown ? 1 : 0; }
  env->SetFloatArrayRegion(to, 0, CHROMA_POINTS * 4, all);
  return sounding;
}
/// In landscape mode, x and y in turn of the loop that is a point's wave. Returns how many places it wrote.
CORE(jint, loop)(JNIEnv *env, jobject, jlong e, jint point, jfloatArray xy) {
  jfloat *to = env->GetFloatArrayElements(xy, nullptr);
  if (!to) return 0;
  const int count = chroma_loop(at(e), point, to, env->GetArrayLength(xy) / 2);
  env->ReleaseFloatArrayElements(xy, to, 0);
  return count;
}
CORE(jdouble, playhead)(JNIEnv *, jobject, jlong e) { return chroma_playhead(at(e)); }
/// Red, green and blue as the picture has them and the share of it, for each of its main colors.
CORE(jfloatArray, colors)(JNIEnv *env, jobject, jlong e) {
  ChromaColour colours[CHROMA_COLOURS];
  const int count = chroma_read_colours(at(e), colours);
  jfloat all[CHROMA_COLOURS * 4];
  for (int k = 0; k < count; k++) { all[k * 4] = colours[k].red; all[k * 4 + 1] = colours[k].green; all[k * 4 + 2] = colours[k].blue; all[k * 4 + 3] = colours[k].share; }
  jfloatArray to = env->NewFloatArray(count * 4);
  if (to) env->SetFloatArrayRegion(to, 0, count * 4, all);
  return to;
}
CORE(jstring, instrument)(JNIEnv *env, jobject, jlong e, jint nth) {
  ChromaColour colours[CHROMA_COLOURS];
  return nth >= 0 && nth < chroma_read_colours(at(e), colours) ? text(env, colours[nth].instrument) : nullptr;
}
CORE(jint, step)(JNIEnv *, jobject, jlong e) { return chroma_step(at(e)); }
CORE(void, playStep)(JNIEnv *, jobject, jlong e, jint voice, jint step) { chroma_play_step(at(e), voice, step); }
CORE(void, sendMidi)(JNIEnv *, jobject, jlong e, jint mode, jint channel) { chroma_send_midi(at(e), static_cast<ChromaMidiMode>(mode), channel); }
/// The messages that wait, no more than fit: when each is heard, and its three bytes. Returns how many.
CORE(jint, takeMidi)(JNIEnv *env, jobject, jlong e, jdoubleArray times, jbyteArray bytes) {
  ChromaMidi all[64];
  const int count = chroma_take_midi(at(e), all, std::min<int>(std::min<int>(64, env->GetArrayLength(times)), env->GetArrayLength(bytes) / 3));
  for (int k = 0; k < count; k++) { env->SetDoubleArrayRegion(times, k, 1, &all[k].at); env->SetByteArrayRegion(bytes, k * 3, 3, reinterpret_cast<const jbyte *>(all[k].bytes)); }
  return count;
}
CORE(jlong, createInput)(JNIEnv *, jobject, jlong e, jdouble rate) { return reinterpret_cast<jlong>(chroma_input_create(at(e), rate)); }
CORE(void, releaseInput)(JNIEnv *, jobject, jlong input) { chroma_input_release(reinterpret_cast<ChromaInput *>(input)); }
CORE(void, setInput)(JNIEnv *, jobject, jlong e, jlong input) { chroma_set_input(at(e), reinterpret_cast<ChromaInput *>(input)); }
CORE(void, setInputLevel)(JNIEnv *, jobject, jlong e, jdouble level, jboolean effects) { chroma_set_input_level(at(e), level, effects); }
CORE(jdouble, busDelay)(JNIEnv *, jobject, jlong e) { return chroma_bus_delay(at(e)); }
CORE(void, writeInput)(JNIEnv *env, jobject, jlong input, jfloatArray left, jfloatArray right, jint frames, jdouble ahead, jboolean fresh) {
  jfloat *l = env->GetFloatArrayElements(left, nullptr), *r = l ? env->GetFloatArrayElements(right, nullptr) : nullptr;
  if (r) chroma_input_write(reinterpret_cast<ChromaInput *>(input), l, r, frames, ahead, fresh);
  if (r) env->ReleaseFloatArrayElements(right, r, JNI_ABORT);
  if (l) env->ReleaseFloatArrayElements(left, l, JNI_ABORT);
}
CORE(void, followClock)(JNIEnv *, jobject, jlong e, jboolean follows) { chroma_follow_clock(at(e), follows); }
CORE(void, hearClock)(JNIEnv *, jobject, jlong e, jint status, jint a, jint b, jdouble seconds) { chroma_hear_clock(at(e), static_cast<uint8_t>(status), static_cast<uint8_t>(a), static_cast<uint8_t>(b), seconds); }
CORE(jdouble, clockTempo)(JNIEnv *, jobject, jlong e) { return chroma_clock_tempo(at(e)); }
CORE(void, sendClock)(JNIEnv *, jobject, jlong e, jboolean sends) { chroma_send_clock(at(e), sends); }
CORE(jfloat, peak)(JNIEnv *, jobject, jlong e) { float peak = 0, reduction = 0; chroma_meter(at(e), &peak, &reduction); return peak; }
CORE(void, setPlaying)(JNIEnv *, jobject, jlong e, jboolean playing) { chroma_set_playing(at(e), playing); }
CORE(void, render)(JNIEnv *env, jobject, jlong e, jfloatArray left, jfloatArray right, jint frames) {
  jfloat *l = env->GetFloatArrayElements(left, nullptr), *r = l ? env->GetFloatArrayElements(right, nullptr) : nullptr;
  if (r) chroma_render(at(e), l, r, frames);
  if (r) env->ReleaseFloatArrayElements(right, r, 0);
  if (l) env->ReleaseFloatArrayElements(left, l, 0);
}
