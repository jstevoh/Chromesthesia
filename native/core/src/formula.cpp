#include "formula.hpp"
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <limits>
#include <locale.h>
#if __has_include(<xlocale.h>)
#include <xlocale.h>
#endif

namespace chroma {
namespace {

using Op = Formula::Op;
constexpr int MAX_LENGTH = 2000, MAX_DEPTH = 100;
constexpr int ANY = 1 << 14;

enum Fn : uint8_t { SIN, COS, TAN, ASIN, ACOS, ATAN, ATAN2, SINH, COSH, TANH, ASINH, ACOSH, ATANH, EXP, EXPM1, LOG, LOG1P, LOG2, LOG10,
  SQRT, CBRT, POW, HYPOT, ABS, SIGN, FLOOR, CEIL, ROUND, TRUNC, MIN, MAX, RANDOM };
struct Function { std::string_view name; Fn fn; int min, max; };
constexpr Function FUNCTIONS[] = {
  {"sin", SIN, 1, 1}, {"cos", COS, 1, 1}, {"tan", TAN, 1, 1}, {"asin", ASIN, 1, 1}, {"acos", ACOS, 1, 1}, {"atan", ATAN, 1, 1}, {"atan2", ATAN2, 2, 2},
  {"sinh", SINH, 1, 1}, {"cosh", COSH, 1, 1}, {"tanh", TANH, 1, 1}, {"asinh", ASINH, 1, 1}, {"acosh", ACOSH, 1, 1}, {"atanh", ATANH, 1, 1},
  {"exp", EXP, 1, 1}, {"expm1", EXPM1, 1, 1}, {"log", LOG, 1, 1}, {"log1p", LOG1P, 1, 1}, {"log2", LOG2, 1, 1}, {"log10", LOG10, 1, 1},
  {"sqrt", SQRT, 1, 1}, {"cbrt", CBRT, 1, 1}, {"pow", POW, 2, 2}, {"hypot", HYPOT, 1, ANY}, {"abs", ABS, 1, 1}, {"sign", SIGN, 1, 1},
  {"floor", FLOOR, 1, 1}, {"ceil", CEIL, 1, 1}, {"round", ROUND, 1, 1}, {"trunc", TRUNC, 1, 1}, {"min", MIN, 1, ANY}, {"max", MAX, 1, ANY}, {"random", RANDOM, 0, 0},
};
struct Constant { std::string_view name; double value; };
constexpr Constant CONSTANTS[] = {
  {"PI", 3.141592653589793}, {"E", 2.718281828459045}, {"SQRT2", 1.4142135623730951}, {"SQRT1_2", 0.7071067811865476},
  {"LN2", 0.6931471805599453}, {"LN10", 2.302585092994046}, {"LOG2E", 1.4426950408889634}, {"LOG10E", 0.4342944819032518},
};
template <class T, size_t N> const T *find(const T (&table)[N], std::string_view name) {
  for (const T &row : table) if (row.name == name) return &row;
  return nullptr;
}

/// Operators between two parts, loosest first; `||` and `&&` are levels 0 and 1.
struct Join { std::string_view name; Op op; };
constexpr Join EQUAL[] = {{"==", Op::eq}, {"===", Op::eq}, {"!=", Op::ne}, {"!==", Op::ne}};
constexpr Join ORDER[] = {{"<", Op::lt}, {">", Op::gt}, {"<=", Op::le}, {">=", Op::ge}};
constexpr Join SUM[] = {{"+", Op::add}, {"-", Op::sub}};
constexpr Join TERM[] = {{"*", Op::mul}, {"/", Op::div}, {"%", Op::mod}};
constexpr int LEVELS = 6;

enum class Kind { number, name, sign, end };
struct Token { Kind kind; std::string text; };

bool digit(char c) { return c >= '0' && c <= '9'; }
bool letter(char c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_' || c == '$'; }
size_t characterAt(std::string_view s, size_t at) { // bytes in the UTF-8 character
  const auto c = static_cast<unsigned char>(s[at]);
  const size_t n = c < 0x80 ? 1 : c < 0xe0 ? 2 : c < 0xf0 ? 3 : 4;
  return std::min(n, s.size() - at);
}
int utf16Length(std::string_view s) {
  int n = 0;
  for (size_t at = 0; at < s.size();) { const size_t b = characterAt(s, at); n += b == 4 ? 2 : 1; at += b; }
  return n;
}

std::string quote(std::string_view s) { return "“" + (s.size() > 24 ? std::string(s.substr(0, 24)) + "…" : std::string(s)) + "”"; }
[[noreturn]] void fail(const std::string &why) { throw FormulaError(why); }

double toNumber(const std::string &s) {
  static const locale_t plain = newlocale(LC_ALL_MASK, "C", nullptr); // a host may use decimal commas
  return strtod_l(s.c_str(), nullptr, plain);
}

size_t numberAt(std::string_view s, size_t at) { // its length, 0 for none
  size_t p = at;
  const auto digits = [&] { while (p < s.size() && digit(s[p])) p++; };
  if (p < s.size() && digit(s[p])) {
    if (s[p] == '0') p++; else digits();
    if (p < s.size() && s[p] == '.') { p++; digits(); }
  } else if (p + 1 < s.size() && s[p] == '.' && digit(s[p + 1])) { p++; digits(); }
  else return 0;
  if (p < s.size() && (s[p] == 'e' || s[p] == 'E')) {
    size_t q = p + 1;
    if (q < s.size() && (s[q] == '+' || s[q] == '-')) q++;
    if (q < s.size() && digit(s[q])) { p = q; digits(); }
  }
  return p - at;
}

size_t starts(std::string_view s, size_t at, std::initializer_list<std::string_view> all) {
  for (auto one : all) if (s.substr(at, one.size()) == one) return one.size();
  return 0;
}
/// Signs JavaScript has and formulas don't, read whole so the message can name them.
size_t foreignAt(std::string_view s, size_t at) {
  const char c = s[at], d = at + 1 < s.size() ? s[at + 1] : '\0';
  if (const size_t n = starts(s, at, {"++", "--", "<<", ">>>", ">>", "=>", "??"})) return n;
  if (d == '=' && std::string_view("-+*/%").find(c) != std::string_view::npos) return 2;
  if (c == '/' && (d == '/' || d == '*')) return 2;
  if ((c == '&' || c == '|' || c == '=') && d != c) return 1;
  return c == '^' || c == '~' ? 1 : 0;
}
size_t signAt(std::string_view s, size_t at) {
  if (const size_t n = starts(s, at, {"**", "===", "!==", "==", "!=", "<=", ">=", "&&", "||"})) return n;
  return std::string_view("-+*/%<>!?:(),;.").find(s[at]) != std::string_view::npos ? 1 : 0;
}

std::vector<Token> tokens(std::string_view s) {
  std::vector<Token> out;
  for (size_t at = 0;;) {
    while (at < s.size()) {
      if (std::string_view(" \t\r\n").find(s[at]) != std::string_view::npos) at++;
      else if (s.substr(at, 2) == "\u00a0") at += 2;
      else break;
    }
    if (at >= s.size()) break;
    const size_t start = at;
    if (size_t n = numberAt(s, at)) {
      at += n;
      size_t end = at;
      while (end < s.size() && (letter(s[end]) || digit(s[end]) || s[end] == '.')) end++;
      if (end > at) {
        const std::string rest(s.substr(start, end - start)), head(s.substr(start, n));
        bool times = rest.size() > 1 && letter(rest.back()) && rest.back() != '_' && rest.back() != '$';
        for (size_t k = 0; k + 1 < rest.size(); k++) times = times && (digit(rest[k]) || rest[k] == '.');
        fail(times ? quote(rest) + " needs a sign: " + head + " * " + rest.substr(n) : quote(rest) + " isn't a number");
      }
      out.push_back({Kind::number, std::string(s.substr(start, n))});
    } else if (letter(s[at])) {
      while (at < s.size() && (letter(s[at]) || digit(s[at]))) at++;
      out.push_back({Kind::name, std::string(s.substr(start, at - start))});
    } else if (size_t f = foreignAt(s, at)) {
      const auto sign = s.substr(at, f);
      fail(sign == "^" ? "For a power, write ** in place of “^”" : sign == "=" ? "To compare, write == in place of “=”" : quote(sign) + " isn't used in formulas");
    } else if (size_t g = signAt(s, at)) {
      at += g;
      out.push_back({Kind::sign, std::string(s.substr(start, g))});
    } else fail(quote(s.substr(at, characterAt(s, at))) + " isn't used in formulas");
  }
  out.push_back({Kind::end, ""});
  return out;
}

bool yes(double v) { return v != 0 && !std::isnan(v); }
double power(double a, double b) { // JavaScript's, which differs from C's in two cases
  if (std::isnan(b) || (std::isinf(b) && std::fabs(a) == 1)) return std::numeric_limits<double>::quiet_NaN();
  return std::pow(a, b);
}

double call(uint8_t fn, const double *a, int n, uint64_t &seed) {
  switch (static_cast<Fn>(fn)) {
    case SIN: return std::sin(a[0]);
    case COS: return std::cos(a[0]);
    case TAN: return std::tan(a[0]);
    case ASIN: return std::asin(a[0]);
    case ACOS: return std::acos(a[0]);
    case ATAN: return std::atan(a[0]);
    case ATAN2: return std::atan2(a[0], a[1]);
    case SINH: return std::sinh(a[0]);
    case COSH: return std::cosh(a[0]);
    case TANH: return std::tanh(a[0]);
    case ASINH: return std::asinh(a[0]);
    case ACOSH: return std::acosh(a[0]);
    case ATANH: return std::atanh(a[0]);
    case EXP: return std::exp(a[0]);
    case EXPM1: return std::expm1(a[0]);
    case LOG: return std::log(a[0]);
    case LOG1P: return std::log1p(a[0]);
    case LOG2: return std::log2(a[0]);
    case LOG10: return std::log10(a[0]);
    case SQRT: return std::sqrt(a[0]);
    case CBRT: return std::cbrt(a[0]);
    case POW: return power(a[0], a[1]);
    case HYPOT: { double most = 0; bool nan = false;
      for (int k = 0; k < n; k++) { if (std::isinf(a[k])) return std::numeric_limits<double>::infinity(); nan = nan || std::isnan(a[k]); most = std::fmax(most, std::fabs(a[k])); }
      if (nan) return std::numeric_limits<double>::quiet_NaN();
      if (most == 0) return 0;
      double sum = 0; for (int k = 0; k < n; k++) sum += (a[k] / most) * (a[k] / most);
      return most * std::sqrt(sum); }
    case ABS: return std::fabs(a[0]);
    case SIGN: return a[0] > 0 ? 1 : a[0] < 0 ? -1 : a[0];
    case FLOOR: return std::floor(a[0]);
    case CEIL: return std::ceil(a[0]);
    case ROUND: { const double f = std::floor(a[0]); return std::copysign(a[0] - f >= 0.5 ? f + 1 : f, a[0]); } // -0.5 is -0, as in JavaScript
    case TRUNC: return std::trunc(a[0]);
    case MIN: case MAX: { double m = a[0]; // -0 is less than 0 here, though they are equal
      for (int k = 0; k < n; k++) {
        if (std::isnan(a[k])) return a[k];
        const bool less = a[k] < m || (a[k] == m && std::signbit(a[k])), more = a[k] > m || (a[k] == m && !std::signbit(a[k]));
        if (fn == MIN ? less : more) m = a[k];
      }
      return m; }
    case RANDOM: seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17; return static_cast<double>(seed >> 11) * 0x1p-53;
  }
  return 0;
}

} // namespace

class Parser {
public:
  explicit Parser(std::string_view text) : list(tokens(text)) {}
  Formula whole() {
    if (list[0].kind == Kind::end) fail("The formula is empty");
    const bool truth = choice();
    skip(";");
    if (next().kind != Kind::end) lost();
    if (truth) fail("This gives yes or no, not a position. Try it as a choice: i < 3 ? w/2 : w");
    out.stack.assign(static_cast<size_t>(deepest) + 1, 0);
    return std::move(out);
  }

private:
  std::vector<Token> list;
  Formula out;
  size_t at = 0;
  int depth = 0, held = 0, deepest = 0;

  const Token &next() const { return list[at]; }
  bool is(std::string_view sign) const { return next().kind == Kind::sign && next().text == sign; }
  bool skip(std::string_view sign) { if (!is(sign)) return false; at++; return true; }
  [[noreturn]] void lost() const {
    if (next().kind == Kind::end) fail("The formula stops before it is finished");
    fail(at ? quote(next().text) + " can't come after " + quote(list[at - 1].text) : "A formula can't start with " + quote(next().text));
  }
  void need(std::string_view sign) {
    if (skip(sign)) return;
    if (next().kind == Kind::end) fail("A " + quote(sign) + " is missing at the end");
    lost();
  }
  template <class F> bool inside(F read) {
    if (++depth > MAX_DEPTH) fail("The formula is nested too deep (100 levels at most)");
    const bool truth = read();
    depth--;
    return truth;
  }
  size_t emit(Formula::Step step, int leaves) { // `leaves`: how many more numbers are on the stack after it
    out.steps.push_back(step);
    held += leaves;
    deepest = std::max(deepest, held);
    return out.steps.size() - 1;
  }
  void land(size_t jump) { out.steps[jump].value = static_cast<double>(out.steps.size()); }

  // Each reads one part, and says whether it is a yes or no.
  bool choice() {
    const bool test = level(0);
    if (!skip("?")) return test;
    const size_t no = emit({Op::jumpIfNo}, -1);
    const bool a = inside([&] { return choice(); });
    const size_t done = emit({Op::jump}, 0);
    need(":");
    held--; // only one of the two is worked out
    land(no);
    const bool b = inside([&] { return choice(); });
    land(done);
    return a || b;
  }
  const Join *joinAt(int k) const {
    if (next().kind != Kind::sign) return nullptr;
    const std::string_view s = next().text;
    return k == 2 ? find(EQUAL, s) : k == 3 ? find(ORDER, s) : k == 4 ? find(SUM, s) : find(TERM, s);
  }
  bool level(int k) {
    if (k == LEVELS) return sign();
    bool truth = level(k + 1);
    if (k < 2) {
      while (skip(k ? "&&" : "||")) {
        const size_t jump = emit({k ? Op::andJump : Op::orJump}, -1);
        const bool right = level(k + 1);
        land(jump);
        truth = truth || right;
      }
      return truth;
    }
    while (const Join *join = joinAt(k)) {
      at++;
      level(k + 1);
      emit({join->op}, -1);
      truth = k < 4;
    }
    return truth;
  }
  bool sign() {
    const auto signs = [&] { return is("-") || is("+") || is("!"); };
    if (!signs()) return powerOf();
    const std::string s = next().text;
    at++;
    inside([&] { return signs() ? sign() : single(); });
    if (is("**")) fail("Before **, put the " + quote(s) + " and its number in brackets");
    if (s == "-") emit({Op::neg}, 0);
    if (s == "!") emit({Op::not_}, 0);
    return s == "!";
  }
  bool powerOf() {
    const bool truth = single();
    if (!skip("**")) return truth;
    inside([&] { return sign(); });
    emit({Op::pow}, -1);
    return false;
  }
  bool single() {
    const Token token = next();
    const std::string &s = token.text;
    if (skip("(")) {
      const bool truth = inside([&] { return choice(); });
      need(")");
      return truth;
    }
    if (token.kind == Kind::number) { at++; emit({Op::number, 0, 0, toNumber(s)}, 1); return false; }
    if (token.kind != Kind::name) lost();
    at++;
    constexpr std::string_view variables = "tinwh";
    if (const size_t v = s.size() == 1 ? variables.find(s[0]) : std::string_view::npos; v != std::string_view::npos) {
      emit({static_cast<Op>(static_cast<int>(Op::t) + static_cast<int>(v))}, 1);
      return false;
    }
    if (s == "Math") { fromMath(); return false; }
    if (find(FUNCTIONS, s) || find(CONSTANTS, s)) fail("Write Math." + s + " in place of " + quote(s));
    fail(quote(s) + " isn't a name formulas know. They have t, i, n, w, h and Math");
  }
  void fromMath() {
    if (!skip(".") || next().kind != Kind::name) fail("After “Math” comes a dot and a name, as in Math.sin(t)");
    const std::string name = list[at++].text;
    if (const Constant *c = find(CONSTANTS, name)) { emit({Op::number, 0, 0, c->value}, 1); return; }
    const Function *f = find(FUNCTIONS, name);
    if (!f) fail("Formulas have no " + quote("Math." + name));
    if (!skip("(")) fail("Math." + name + " needs brackets after it, as in Math." + name + "(" + (name == "random" ? "" : "t") + ")");
    int args = 0;
    if (!is(")")) do { inside([&] { return choice(); }); args++; } while (skip(","));
    need(")");
    if (args < f->min || args > f->max) {
      const std::string count = f->min == 0 ? "no numbers" : std::to_string(f->min) + " number" + (f->min > 1 ? "s" : "");
      fail("Math." + name + " takes " + (f->max > f->min ? "at least " : "") + count + ", not " + std::to_string(args));
    }
    emit({Op::call, static_cast<uint8_t>(f->fn), static_cast<uint16_t>(args)}, 1 - args);
  }
};

Formula Formula::parse(std::string_view text) {
  if (utf16Length(text) > MAX_LENGTH) fail("The formula is too long (2000 characters at most)");
  return Parser(text).whole();
}

double Formula::at(double t, double i, double n, double w, double h) const {
  double *top = stack.data(); // the next free place
  const size_t count = steps.size();
  for (size_t k = 0; k < count; k++) {
    const Step &s = steps[k];
    const auto join = [&](auto f) { top--; top[-1] = f(top[-1], top[0]); };
    switch (s.op) {
      case Op::number: *top++ = s.value; break;
      case Op::t: *top++ = t; break;
      case Op::i: *top++ = i; break;
      case Op::n: *top++ = n; break;
      case Op::w: *top++ = w; break;
      case Op::h: *top++ = h; break;
      case Op::add: join([](double a, double b) { return a + b; }); break;
      case Op::sub: join([](double a, double b) { return a - b; }); break;
      case Op::mul: join([](double a, double b) { return a * b; }); break;
      case Op::div: join([](double a, double b) { return a / b; }); break;
      case Op::mod: join([](double a, double b) { return std::fmod(a, b); }); break;
      case Op::pow: join(power); break;
      case Op::eq: join([](double a, double b) { return a == b ? 1.0 : 0.0; }); break;
      case Op::ne: join([](double a, double b) { return a != b ? 1.0 : 0.0; }); break;
      case Op::lt: join([](double a, double b) { return a < b ? 1.0 : 0.0; }); break;
      case Op::gt: join([](double a, double b) { return a > b ? 1.0 : 0.0; }); break;
      case Op::le: join([](double a, double b) { return a <= b ? 1.0 : 0.0; }); break;
      case Op::ge: join([](double a, double b) { return a >= b ? 1.0 : 0.0; }); break;
      case Op::neg: top[-1] = -top[-1]; break;
      case Op::not_: top[-1] = yes(top[-1]) ? 0 : 1; break;
      case Op::jump: k = static_cast<size_t>(s.value) - 1; break;
      case Op::jumpIfNo: if (!yes(*--top)) k = static_cast<size_t>(s.value) - 1; break;
      case Op::orJump: if (yes(top[-1])) k = static_cast<size_t>(s.value) - 1; else top--; break;
      case Op::andJump: if (!yes(top[-1])) k = static_cast<size_t>(s.value) - 1; else top--; break;
      case Op::call: top -= s.args; *top = call(s.fn, top, s.args, seed); top++; break;
    }
  }
  return stack[0];
}

namespace {
/// A point with no number stays where `out` had it. False if no point has a finite one.
bool fill(const Formula &f, float *out, double t, double w, double h, int count = ScanFormula::POINTS) {
  bool finite = false;
  const double apart = static_cast<double>(ScanFormula::POINTS) / std::max(ScanFormula::POINTS, count);
  for (int i = 0; i < std::max(ScanFormula::POINTS, count); i++) {
    const double v = f.at(t, i * apart, ScanFormula::POINTS, w, h);
    finite = finite || std::isfinite(v);
    if (!std::isnan(v)) out[i] = static_cast<float>(v);
  }
  return finite;
}
} // namespace

ScanFormula::ScanFormula(std::string_view s) : playing(Formula::parse(s)), previous(playing), start(playing) {}

Formula ScanFormula::tried(std::string_view text) {
  Formula f = Formula::parse(text);
  float trial[POINTS] = {};
  for (const auto &[t, name] : {std::pair{0.0, "0"}, {0.37, "0.37"}, {1.9, "1.9"}, {7.3, "7.3"}, {61.2, "61.2"}})
    if (!fill(f, trial, t, 320, 180)) fail(std::string("No point has a position at t = ") + name);
  return f;
}

void ScanFormula::set(Formula &next) {
  std::swap(previous, playing); // `next` takes away the oldest, for the caller to free
  std::swap(playing, next);
}

void ScanFormula::positions(double t, double w, double h, float *out, int count) {
  if (fill(playing, out, t, w, h, count)) return;
  std::swap(playing, previous);
  if (fill(playing, out, t, w, h, count)) return;
  fill(start, out, t, w, h, count);
}

} // namespace chroma
