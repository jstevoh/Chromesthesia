#!/bin/bash
# Writes shots/ into the log, where scripts/native/pictures.mjs reads them back.
set -euo pipefail
for picture in shots/*.png; do
  name=$(basename "$picture" .png)
  sips -s format jpeg -s formatOptions 70 -Z 1600 "$picture" --out "$RUNNER_TEMP/$name.jpg" > /dev/null
  echo "picture $name of $(stat -f %z "$RUNNER_TEMP/$name.jpg") bytes"
  base64 -i "$RUNNER_TEMP/$name.jpg" | fold -w 4000 | sed "s/^/picture $name /"
  echo # a last line without an end
done
