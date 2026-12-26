// The scan path's formula language (docs/formula-grammar.md), as src/lib/formula.ts has it.
// Text becomes a short list of steps for a stack machine, so that playing a formula needs no
// memory and no recursion on the audio thread.
#pragma once
#include <cstdint>
#include <stdexcept>
#include <string>
#include <string_view>
#include <vector>

namespace chroma {

/// What is wrong with a formula, in words for the person who typed it.
struct FormulaError : std::runtime_error { using std::runtime_error::runtime_error; };

class Formula {
public:
  /// Throws FormulaError. `text` is UTF-8.
  static Formula parse(std::string_view text);
  /// Not for two threads at once: it works in its own stack.
  double at(double t, double i, double n, double w, double h) const;

  enum class Op : uint8_t {
    number, t, i, n, w, h,
    add, sub, mul, div, mod, pow, eq, ne, lt, gt, le, ge, neg, not_,
    jump, jumpIfNo, orJump, andJump, // orJump and andJump keep the value they jump with, or drop it
    call,
  };
  struct Step { Op op; uint8_t fn = 0; uint16_t args = 0; double value = 0; }; // value: a number, or where to jump
private:
  friend class Parser;
  std::vector<Step> steps;
  mutable std::vector<double> stack;
  mutable uint64_t seed = 0x9e3779b97f4a7c15u;
};

/// One axis of the scan path (src/lib/scanFormula.ts): a formula is tried before it plays, and
/// one that fails later gives way to the one before it.
class ScanFormula {
public:
  static constexpr int POINTS = 16; // what a formula is told `n` is
  explicit ScanFormula(std::string_view start);
  /// Tries `text` at a few times. Throws FormulaError if it can't be used.
  static Formula tried(std::string_view text);
  void set(Formula &next); // swaps, so that nothing is freed here
  /// All sixteen points, or `count` if that is more. Past POINTS of them they share the path out evenly: with 32,
  /// every other one is halfway between two of the sixteen, and `i` is 0.5, 1.5 and so on.
  void positions(double t, double w, double h, float *out, int count = POINTS);
private:
  Formula playing, previous, start;
};

} // namespace chroma
