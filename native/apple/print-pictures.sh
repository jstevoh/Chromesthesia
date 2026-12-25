#!/bin/bash
# Writes the pictures in shots/ into the job's log, as text. scripts/native/pictures.mjs reads them
# back, where the artifact's own host is out of reach.
set -euo pipefail
for picture in shots/*.png; do
  name=$(basename "$picture" .png)
  sips -s format jpeg -s formatOptions 70 -Z 1600 "$picture" --out "$RUNNER_TEMP/$name.jpg" > /dev/null
  echo "picture $name of $(stat -f %z "$RUNNER_TEMP/$name.jpg") bytes"
  base64 -i "$RUNNER_TEMP/$name.jpg" | fold -w 4000 | sed "s/^/picture $name /"
  echo # a last line without an end
done
