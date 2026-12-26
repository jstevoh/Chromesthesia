#include "json.hpp"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <locale>
#include <sstream>
#include <utility>

namespace chroma::desktop {
namespace {

constexpr int DEEPEST = 32;

class Reader {
public:
  explicit Reader(std::string_view text) : text(text) {}

  std::optional<Json> all() {
    auto value = one(0);
    blank();
    return value && at == text.size() ? value : std::nullopt;
  }

private:
  std::string_view text;
  size_t at = 0;

  void blank() { while (at < text.size() && (text[at] == ' ' || text[at] == '\n' || text[at] == '\r' || text[at] == '\t')) at++; }
  bool take(char c) { blank(); if (at >= text.size() || text[at] != c) return false; at++; return true; }
  bool word(std::string_view w) { if (text.substr(at, w.size()) != w) return false; at += w.size(); return true; }

  std::optional<Json> one(int depth) {
    blank();
    if (at >= text.size() || depth > DEEPEST) return {};
    switch (text[at]) {
      case '{': {
        at++;
        Json::Group group;
        if (take('}')) return Json(std::move(group));
        do {
          blank();
          auto key = string();
          if (!key || !take(':')) return {};
          auto value = one(depth + 1);
          if (!value) return {};
          group.insert_or_assign(std::move(*key), std::move(*value));
        } while (take(','));
        return take('}') ? std::optional(Json(std::move(group))) : std::nullopt;
      }
      case '[': {
        at++;
        Json::List list;
        if (take(']')) return Json(std::move(list));
        do {
          auto value = one(depth + 1);
          if (!value) return {};
          list.push_back(std::move(*value));
        } while (take(','));
        return take(']') ? std::optional(Json(std::move(list))) : std::nullopt;
      }
      case '"': {
        auto s = string();
        return s ? std::optional(Json(std::move(*s))) : std::nullopt;
      }
      case 't': return word("true") ? std::optional(Json(true)) : std::nullopt;
      case 'f': return word("false") ? std::optional(Json(false)) : std::nullopt;
      case 'n': return word("null") ? std::optional(Json()) : std::nullopt;
      default: return number();
    }
  }

  std::optional<Json> number() {
    const size_t from = at;
    while (at < text.size() && at - from < 64 && (std::string_view("+-.eE").find(text[at]) != std::string_view::npos || (text[at] >= '0' && text[at] <= '9'))) at++;
    // Not strtod: a host may have set a language in which 0.5 is written 0,5.
    std::istringstream in{std::string(text.substr(from, at - from))};
    in.imbue(std::locale::classic());
    double value = 0;
    if (!(in >> value) || in.peek() != std::char_traits<char>::eof() || !std::isfinite(value)) return {};
    return Json(value);
  }

  std::optional<uint32_t> hex() {
    uint32_t value = 0;
    for (int k = 0; k < 4; k++, at++) {
      if (at >= text.size()) return {};
      const char c = text[at];
      const int digit = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1;
      if (digit < 0) return {};
      value = value * 16 + static_cast<uint32_t>(digit);
    }
    return value;
  }

  std::optional<std::string> string() {
    if (at >= text.size() || text[at] != '"') return {};
    at++;
    std::string out;
    while (at < text.size()) {
      const char c = text[at++];
      if (c == '"') return out;
      if (static_cast<unsigned char>(c) < 0x20) return {};
      if (c != '\\') { out += c; continue; }
      if (at >= text.size()) return {};
      switch (const char e = text[at++]) {
        case '"': case '\\': case '/': out += e; break;
        case 'b': out += '\b'; break;
        case 'f': out += '\f'; break;
        case 'n': out += '\n'; break;
        case 'r': out += '\r'; break;
        case 't': out += '\t'; break;
        case 'u': {
          auto code = hex();
          if (!code) return {};
          if (*code >= 0xd800 && *code < 0xdc00) { // the first half of a pair
            if (!word("\\u")) return {};
            const auto low = hex();
            if (!low || *low < 0xdc00 || *low > 0xdfff) return {};
            code = 0x10000 + ((*code - 0xd800) << 10) + (*low - 0xdc00);
          } else if (*code >= 0xdc00 && *code < 0xe000) return {};
          const uint32_t u = *code;
          const auto put = [&](uint32_t byte) { out += static_cast<char>(byte); };
          if (u < 0x80) put(u);
          else if (u < 0x800) { put(0xc0 | u >> 6); put(0x80 | (u & 63)); }
          else if (u < 0x10000) { put(0xe0 | u >> 12); put(0x80 | (u >> 6 & 63)); put(0x80 | (u & 63)); }
          else { put(0xf0 | u >> 18); put(0x80 | (u >> 12 & 63)); put(0x80 | (u >> 6 & 63)); put(0x80 | (u & 63)); }
          break;
        }
        default: return {};
      }
    }
    return {};
  }
};

void quote(std::string &out, const std::string &text) {
  out += '"';
  for (const char c : text) {
    if (c == '"' || c == '\\') { out += '\\'; out += c; }
    else if (static_cast<unsigned char>(c) < 0x20) { char code[8]; std::snprintf(code, sizeof code, "\\u%04x", c); out += code; }
    else out += c;
  }
  out += '"';
}

} // namespace

std::optional<Json> Json::read(std::string_view text) { return Reader(text).all(); }

std::string Json::write() const {
  std::string out;
  write(out);
  return out;
}

void Json::write(std::string &out) const {
  switch (kind) {
    case Kind::null: out += "null"; break;
    case Kind::boolean: out += amount != 0 ? "true" : "false"; break;
    case Kind::number: {
      if (!std::isfinite(amount)) { out += "null"; break; }
      char digits[40];
      std::snprintf(digits, sizeof digits, "%.17g", amount);
      std::replace(digits, digits + sizeof digits, ',', '.'); // a host's language again
      out += digits;
      break;
    }
    case Kind::text: quote(out, words); break;
    case Kind::list:
      out += '[';
      for (size_t k = 0; k < items.size(); k++) { if (k) out += ','; items[k].write(out); }
      out += ']';
      break;
    case Kind::group: {
      out += '{';
      bool isFirst = true;
      for (const auto &[key, value] : parts) {
        if (!isFirst) out += ',';
        isFirst = false;
        quote(out, key);
        out += ':';
        value.write(out);
      }
      out += '}';
      break;
    }
  }
}

namespace { constexpr char LETTERS[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; }

std::string toBase64(std::string_view bytes) {
  std::string out;
  out.reserve((bytes.size() + 2) / 3 * 4);
  for (size_t k = 0; k < bytes.size(); k += 3) {
    uint32_t three = 0;
    const size_t have = std::min<size_t>(3, bytes.size() - k);
    for (size_t j = 0; j < 3; j++) three = three << 8 | (j < have ? static_cast<unsigned char>(bytes[k + j]) : 0u);
    for (size_t j = 0; j < 4; j++) out += j <= have ? LETTERS[three >> (18 - 6 * j) & 63] : '=';
  }
  return out;
}

std::optional<std::string> fromBase64(std::string_view letters) {
  if (letters.size() % 4) return {};
  while (!letters.empty() && letters.back() == '=') letters.remove_suffix(1);
  std::string out;
  out.reserve(letters.size() / 4 * 3 + 2);
  uint32_t bits = 0;
  int have = 0;
  for (const char c : letters) {
    const auto place = std::string_view(LETTERS, 64).find(c);
    if (place == std::string_view::npos) return {};
    bits = bits << 6 | static_cast<uint32_t>(place);
    if ((have += 6) >= 8) { have -= 8; out += static_cast<char>(bits >> have & 0xff); }
  }
  return out;
}

} // namespace chroma::desktop
