#include "rack_voice.hpp"

namespace chroma {
namespace {

constexpr double PI = TAU / 2;
/// Partials of a struck free plate, as ratios of the lowest: no two in a simple proportion.
constexpr double PLATE[] = {1, 1.58, 2.24, 2.92, 3.46, 4.12, 5.08, 5.93, 6.71, 7.9, 9.07, 10.4};

/// The step a saw or square would alias on, rounded off over a sample each side.
double blep(double t, double dt) {
  if (t < dt) { const double u = t / dt; return u + u - u * u - 1; }
  if (t > 1 - dt) { const double u = (t - 1) / dt; return u * u + u + u + 1; }
  return 0;
}
int whole(double x) { return static_cast<int>(std::floor(x + 0.5)); }
void turn(double &phase, double by) { phase += by; if (phase >= 1) phase -= 1; }

} // namespace

RackVoice::RackVoice(double r, int index) : rate(r), noise(static_cast<uint32_t>(index + 11)) {
  int n = 1;
  while (n < rate / 24) n *= 2;
  lineA.resize(static_cast<size_t>(n)); lineB.resize(static_cast<size_t>(n));
  mask = n - 1;
  p1 = noise.next() * 0.5 + 0.5;
  p3 = noise.next() * 0.5 + 0.5;
}

void RackVoice::silence() {
  std::fill(lineA.begin(), lineA.end(), 0.0f); std::fill(lineB.begin(), lineB.end(), 0.0f);
  re.fill(0); im.fill(0);
  s1 = s2 = s3 = s4 = env = dcX = dcY = lpA = lpB = bow = energy = peak = heard = 0;
  pulse = burst = kickLeft = 0;
  open = false;
}

void RackVoice::strike(const RackSettings &s) {
  if (quiet()) { timbreNow = s.timbre; bodyNow = s.body; }
  vel = level;
  energy = 1;
  const double hard = std::min(1.0, 0.25 + 0.5 * s.timbre + 0.4 * level * bright);
  if (s.model == RackModel::string) {
    freq = hz;
    exHard = hard;
    pick = 0.08 + 0.34 * (1 - s.timbre);
    burstLen = burst = std::max(16, whole(rate / std::max(60.0, hz)));
  } else if (s.model == RackModel::bell) {
    freq = hz;
    tuneModes(s, freq);
    // The mallet: a harder one touches for less time and wakes more of the high modes. It
    // never rests longer than half a cycle, or a high bell would be damped as it is hit.
    kickLen = kickLeft = std::max(8, whole(rate * std::min(0.5 / hz, 0.0035 - 0.003 * hard)));
    const double roll = 0.5 + 0.42 * s.tone * (0.5 + 0.5 * bright) + 0.12 * hard;
    double sum = 0;
    for (size_t k = 0; k < MODES; k++) {
      const double nth = static_cast<double>(k), place = std::fabs(std::sin((nth + 1) * PI * 0.23)) + 0.15;
      sum += kick[k] = cr[k] == 0 ? 0 : place * std::pow(roll, nth * 0.8);
    }
    for (double &k : kick) k *= vel / (sum * kickLen);
  } else {
    if (env < 0.02) freq = hz;
    pulse = whole(rate * (0.012 + 1.5 * s.attack * s.attack));
  }
}

void RackVoice::tuneModes(const RackSettings &s, double to) {
  tuned = to;
  // 0: a string's whole-number partials. 1: a struck plate's, spread and off the harmonics.
  const double skew = std::pow(std::max(0.0, s.timbre), 1.5), t60 = 0.5 + 9 * s.decay * s.decay;
  for (size_t k = 0; k < MODES; k++) {
    const double nth = static_cast<double>(k), n = nth + 1;
    const double ratio = n * std::sqrt(1 + 0.0006 * n * n) * (1 - skew) + PLATE[k] * skew;
    const double f = to * ratio * (1 + (k & 1 ? 1 : -1) * 0.0008 * s.body);
    if (f > rate * 0.42) { cr[k] = ci[k] = 0; continue; }
    // High modes die first, faster on a dark setting.
    const double t = t60 / (1 + (0.08 + 0.55 * (1 - s.tone)) * nth * (0.4 + f / 4000));
    const double r = std::exp(-6.91 / (std::max(0.03, t) * rate)), a = TAU * f / rate;
    cr[k] = r * std::cos(a); ci[k] = r * std::sin(a);
  }
}

void RackVoice::control(const RackSettings &s) {
  const double dt = CONTROL / rate, cents = wanderPitch.step(noise, dt) * 10 * s.drift + bend;
  driftTone = wanderTone.step(noise, dt) * s.drift;
  driftFold = wanderPhase.step(noise, dt) * s.drift;
  const bool bells = s.model == RackModel::bell;
  // Pitch slides over about 12 ms; strings and bells are retuned only when struck.
  if (!bells || follow) freq += (hz - freq) * (1 - std::exp(-dt / 0.012));
  const double f = freq * std::pow(2, cents / 1200);
  inc = f / rate;
  if (bells && follow && std::fabs(f / tuned - 1) > 0.0001) tuneModes(s, f);
  if (s.hold > 0 && open) vel += (level - vel) * 0.004;
  foldTo = 8 * s.timbre * (0.45 + 0.55 * bright);
  const double lift = 0.35 + 0.65 * bright;

  if (s.model == RackModel::ladder) {
    const double top = 200 + 11000 * std::pow(s.tone, 1.4) * lift * std::pow(2, 0.9 * driftTone) + freq * 0.8;
    g = std::tan(PI * std::min(0.3, (50 + top * std::pow(env, 1.5)) / (2 * rate)));
  } else if (s.model == RackModel::fold) {
    const double top = 500 + 15000 * std::pow(s.tone, 1.3) * lift * std::pow(2, 0.7 * driftTone) + freq;
    g = std::tan(PI * std::min(0.4, (25 + top * std::pow(env, 1.25)) / rate));
  } else if (s.model == RackModel::string) {
    const double cut = 500 + 9000 * s.tone * lift + 2 * freq, a = 1 - std::exp(-TAU * std::min(cut, rate * 0.4) / rate);
    loopLp = a;
    // The loop filter delays the string too; taking that off the line keeps it in tune.
    const double turns = TAU * inc, b = 1 - a, lag = std::atan2(b * std::sin(turns), 1 - b * std::cos(turns)) / turns;
    const double loss = a / std::sqrt(1 - 2 * b * std::cos(turns) + b * b);
    const double t60 = (0.35 + 9 * s.decay * s.decay) * std::min(1.6, std::pow(220 / freq, 0.35));
    loopGain = std::min(0.9999, std::pow(10, -3 / (t60 * freq)) / loss);
    const double spread = 1 + 0.0011 * s.body;
    lenA = std::min(mask - 4.0, 1 / inc * spread - lag);
    lenB = std::min(mask - 4.0, 1 / inc / spread - lag);
  }
}

void RackVoice::render(float *out, int n, const RackSettings &s) {
  if (quiet() && !(s.hold > 0 && open)) { velNow = 0; return; }
  ran = true;
  const auto play = [&](auto next) {
    for (int i = 0; i < n; i++) {
      if (count-- <= 0) { control(s); count = CONTROL - 1; }
      const double y = next();
      out[i] = static_cast<float>(out[i] + y);
      peak = std::max(peak, std::fabs(y));
    }
  };
  switch (s.model) {
    case RackModel::fold: play([&] { return fold(s); }); break;
    case RackModel::ladder: play([&] { return ladder(s); }); break;
    case RackModel::string: play([&] { return string(s); }); break;
    case RackModel::bell: play([&] { return bell(s); }); break;
    case RackModel::none: break;
  }
}

void RackVoice::envelope(const RackSettings &s) {
  double target = open ? s.hold : 0;
  if (pulse > 0) { pulse--; target = 1; }
  if (target > env) env += (target - env) / (rate * (0.0022 + 0.5 * s.attack * s.attack));
  else // A vactrol: quick at first, slower and slower as it closes.
    env += (target - env) / (rate * (0.03 + 1.1 * s.decay * s.decay) * (0.35 + 1.9 * (1 - env) * (1 - env)));
}

double RackVoice::fold(const RackSettings &s) {
  envelope(s);
  velNow += (vel - velNow) * 0.004;
  foldNow += (foldTo - foldNow) * 0.001;
  timbreNow += (s.timbre - timbreNow) * 0.001;
  bodyNow += (s.body - bodyNow) * 0.001;
  foldDrift += (driftFold - foldDrift) * 0.001;
  turn(p1, inc); turn(p2, inc * 1.5); turn(p3, inc * 0.5);
  const double carrier = std::sin(TAU * p1 + std::sin(TAU * p2) * (0.05 + 0.55 * timbreNow * timbreNow) * env);
  // Folding sin through sin: every fold adds odd harmonics, the bias even ones, and none
  // reach far enough up to alias.
  const double high = std::min(1.0, 900 / (freq + 300) + 0.25);
  const double amount = 0.9 + (foldNow * (0.35 + 0.65 * env) + 0.7 * foldDrift * timbreNow) * high;
  const double x = std::sin(amount * carrier + 0.45 * timbreNow + 0.25 * foldDrift) * 0.8 + std::sin(TAU * p3) * 0.55 * bodyNow;
  // The gate's filter: two poles with no resonance.
  const double k = g / (1 + g);
  double v = (x - s1) * k; const double a = v + s1; s1 = a + v;
  v = (a - s2) * k; const double b = v + s2; s2 = b + v;
  const double y = b - dcX + 0.9985 * dcY; dcX = b; dcY = y;
  return y * env * velNow * 0.75;
}

double RackVoice::ladder(const RackSettings &s) {
  envelope(s);
  velNow += (vel - velNow) * 0.004;
  const double det = 1.0032 + 0.002 * driftFold, dt = inc * 0.5 / std::sqrt(det);
  const double res = 0.25 + 3.4 * s.timbre * s.timbre, drive = 0.8 + 1.4 * s.timbre;
  const double h = g / (1 + g), G = h * h * h * h, d = 1 / (1 + g);
  double y = 0;
  for (int k = 0; k < 2; k++) { // twice the sample rate, for the saws and the saturation
    turn(p1, dt); turn(p2, dt * det); turn(p3, dt * 0.5);
    const double saws = 2 * p1 - 1 - blep(p1, dt) + 2 * p2 - 1 - blep(p2, dt * det), half = p3 < 0.5 ? p3 + 0.5 : p3 - 0.5;
    const double sub = (p3 < 0.5 ? 1 : -1) + blep(p3, dt / 2) - blep(half, dt / 2);
    const double x = (saws * 0.42 + sub * 0.4 * s.body) * drive;
    // Four one-pole stages in a zero-delay loop, the feedback solved first and saturated.
    const double S = d * (s4 + h * (s3 + h * (s2 + h * s1)));
    double u = soft((x * (1 + 0.45 * res) - res * S) / (1 + res * G));
    for (double *stage : {&s1, &s2, &s3, &s4}) { const double v = (u - *stage) * h; u = v + *stage; *stage = u + v; }
    y += u * 0.5;
  }
  return y * std::sqrt(env) * velNow * 0.8;
}

double RackVoice::read(const std::vector<float> &line, double len) const {
  // Four-point interpolation: a straight line between samples would dull the string.
  const double at = w - len, whole = std::floor(at), f = at - whole;
  const int i = static_cast<int>(whole);
  const auto from = [&](int k) { return static_cast<double>(line[static_cast<size_t>((i + k) & mask)]); };
  const double a = from(-1), b = from(0), c = from(1), d = from(2);
  const double c1 = c - a / 3 - b / 2 - d / 6, c2 = (a + c) / 2 - b, c3 = (d - a) / 6 + (b - c) / 2;
  return ((c3 * f + c2) * f + c1) * f + b;
}

double RackVoice::string(const RackSettings &s) {
  double ex = 0;
  if (burst > 0) {
    const double u = 1 - static_cast<double>(burst--) / burstLen;
    exLp += (noise.next() - exLp) * (0.08 + 0.85 * exHard * exHard);
    ex = exLp * (0.7 + 0.3 * std::cos(TAU * u)) * vel * (1.5 - 0.7 * exHard) * std::max(0.0, 1 - 2 * s.attack);
  }
  bow += ((open ? s.hold : 0) - bow) / (rate * (0.08 + 0.8 * s.attack));
  velNow += (vel - velNow) * 0.001;
  if (bow > 1e-4) {
    bowLp += (noise.next() - bowLp) * 0.05;
    bowLp2 += (bowLp - bowLp2) * 0.12;
    ex += bowLp2 * bow * velNow * 0.3;
  }
  const double a = read(lineA, lenA), b = read(lineB, lenB);
  lpA += (a - lpA) * loopLp;
  lpB += (b - lpB) * loopLp;
  lineA[static_cast<size_t>(w)] = static_cast<float>(ex + lpA * loopGain);
  lineB[static_cast<size_t>(w)] = static_cast<float>(ex + lpB * loopGain);
  // Where the string is picked: the partials with a node there go missing.
  const int p = static_cast<int>(std::floor(lenA * pick)) + 1;
  const double x = (a + b) * 0.5 - 0.7 * static_cast<double>(lineA[static_cast<size_t>((w - p) & mask)]);
  w = (w + 1) & mask;
  const double y = x - dcX + 0.997 * dcY; dcX = x; dcY = y;
  return y * 0.9;
}

double RackVoice::bell(const RackSettings &s) {
  double hit = 0, breath = 0;
  if (kickLeft > 0) { hit = 1 - std::cos(TAU * kickLeft / kickLen); kickLeft--; }
  if (s.hold > 0) {
    bow += ((open ? s.hold : 0) - bow) / (rate * (0.1 + 0.9 * s.attack));
    velNow += (vel - velNow) * 0.001;
    breath = noise.next() * bow * velNow * 0.004;
  }
  double y = 0;
  for (size_t k = 0; k < MODES; k++) {
    const double r = re[k], m = im[k];
    im[k] = r * ci[k] + m * cr[k];
    re[k] = r * cr[k] - m * ci[k] + hit * kick[k] + breath;
    y += im[k];
  }
  return y * 1.5;
}

} // namespace chroma
