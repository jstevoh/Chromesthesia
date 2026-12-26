// JSON, as much of it as patches and songs need: read, change, write. A number that is read and written again is the
// same double. What is read may come from anyone, so the depth is bounded and damage is an empty result, not a crash.
#pragma once
#include <map>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace chroma::desktop {

class Json {
public:
  enum class Kind { null, boolean, number, text, list, group };
  using List = std::vector<Json>;
  using Group = std::map<std::string, Json, std::less<>>;

  Json() = default;
  Json(bool value) : kind(Kind::boolean), amount(value) {}
  Json(double value) : kind(Kind::number), amount(value) {}
  Json(int value) : Json(static_cast<double>(value)) {}
  Json(std::string value) : kind(Kind::text), words(std::move(value)) {}
  Json(const char *value) : Json(std::string(value)) {}
  Json(List value) : kind(Kind::list), items(std::move(value)) {}
  Json(Group value) : kind(Kind::group), parts(std::move(value)) {}

  static std::optional<Json> read(std::string_view text);
  std::string write() const;

  bool isNull() const { return kind == Kind::null; }
  bool isBool() const { return kind == Kind::boolean; }
  bool isNumber() const { return kind == Kind::number; }
  bool isText() const { return kind == Kind::text; }
  bool isList() const { return kind == Kind::list; }
  bool isGroup() const { return kind == Kind::group; }

  /// Of a number, or of a switch as 1 and 0.
  std::optional<double> number() const { return isNumber() || isBool() ? std::optional(amount) : std::nullopt; }
  const std::string *text() const { return isText() ? &words : nullptr; }
  const List &list() const { return items; } // empty for what is no list
  const Group &group() const { return parts; }
  /// nullptr for what isn't there.
  const Json *find(std::string_view key) const {
    const auto found = parts.find(key);
    return found == parts.end() ? nullptr : &found->second;
  }
  const std::string *textAt(std::string_view key) const { const Json *found = find(key); return found ? found->text() : nullptr; }
  double numberAt(std::string_view key, double otherwise) const { const Json *found = find(key); return found ? found->number().value_or(otherwise) : otherwise; }

  /// To change: anything else that it was is gone.
  Group &asGroup() { if (!isGroup()) *this = Json(Group()); return parts; }
  List &asList() { if (!isList()) *this = Json(List()); return items; }

private:
  Kind kind = Kind::null;
  double amount = 0;
  std::string words;
  List items;
  Group parts;
  void write(std::string &out) const;
};

std::string toBase64(std::string_view bytes);
/// Nothing for what is no base64.
std::optional<std::string> fromBase64(std::string_view letters);

} // namespace chroma::desktop
