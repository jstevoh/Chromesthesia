// The machine's side on Linux, for the checks: pictures are read and written, and there are no windows (test/pictures.cpp
// draws them into files).
#include "platform.hpp"
#include <algorithm>
#ifdef HAS_JPEG
#include <csetjmp>
#include <cstdio>
#include <cstdlib>
#include <jpeglib.h>
#endif

namespace chroma::desktop {

#ifdef HAS_JPEG
namespace {
struct Trouble { jpeg_error_mgr base; std::jmp_buf back; };
void leave(j_common_ptr all) { std::longjmp(reinterpret_cast<Trouble *>(all->err)->back, 1); }
void quiet(j_common_ptr) {}
} // namespace

std::optional<Image> readPicture(std::string_view file, int) {
  Image image; // outside of what a jump would leave
  jpeg_decompress_struct in{};
  Trouble trouble;
  in.err = jpeg_std_error(&trouble.base);
  trouble.base.error_exit = leave;
  trouble.base.output_message = quiet;
  if (setjmp(trouble.back)) { jpeg_destroy_decompress(&in); return {}; }
  jpeg_create_decompress(&in);
  jpeg_mem_src(&in, reinterpret_cast<const unsigned char *>(file.data()), file.size());
  jpeg_read_header(&in, TRUE);
  in.out_color_space = JCS_EXT_RGBA;
  jpeg_start_decompress(&in);
  image.width = static_cast<int>(in.output_width);
  image.height = static_cast<int>(in.output_height);
  image.rgba.resize(static_cast<size_t>(image.width) * static_cast<size_t>(image.height) * 4);
  while (in.output_scanline < in.output_height) {
    JSAMPROW row = image.rgba.data() + static_cast<size_t>(in.output_scanline) * static_cast<size_t>(image.width) * 4;
    jpeg_read_scanlines(&in, &row, 1);
  }
  jpeg_finish_decompress(&in);
  jpeg_destroy_decompress(&in);
  return image;
}

std::string writeJpeg(const Image &image) {
  jpeg_compress_struct out{};
  jpeg_error_mgr trouble;
  out.err = jpeg_std_error(&trouble);
  jpeg_create_compress(&out);
  unsigned char *bytes = nullptr;
  unsigned long size = 0;
  jpeg_mem_dest(&out, &bytes, &size);
  out.image_width = static_cast<unsigned>(image.width);
  out.image_height = static_cast<unsigned>(image.height);
  out.input_components = 4;
  out.in_color_space = JCS_EXT_RGBA;
  jpeg_set_defaults(&out);
  jpeg_set_quality(&out, 88, TRUE);
  jpeg_start_compress(&out, TRUE);
  while (out.next_scanline < out.image_height) {
    JSAMPROW row = const_cast<uint8_t *>(image.rgba.data()) + static_cast<size_t>(out.next_scanline) * static_cast<size_t>(image.width) * 4;
    jpeg_write_scanlines(&out, &row, 1);
  }
  jpeg_finish_compress(&out);
  std::string made(reinterpret_cast<char *>(bytes), size);
  jpeg_destroy_compress(&out);
  std::free(bytes);
  return made;
}
#else
// Without a JPEG library every picture is the same one, which is enough for what a song keeps: soft colours, and light
// bars from side to side, because score mode plays only what stands out from what is around it.
std::optional<Image> readPicture(std::string_view file, int) {
  if (file.size() < 3 || file.substr(0, 2) != "\xff\xd8") return {};
  Image image{320, 200, {}};
  for (int y = 0; y < 200; y++) for (int x = 0; x < 320; x++) for (const int v : {x * 255 / 319, y * 255 / 199, 255 - x * 255 / 319, 255}) image.rgba.push_back(static_cast<uint8_t>(y % 40 < 4 ? 255 : v));
  return image;
}
std::string writeJpeg(const Image &) { return "\xff\xd8\xff"; }
#endif

std::unique_ptr<View> makeView(Window &) { return nullptr; }

} // namespace chroma::desktop
