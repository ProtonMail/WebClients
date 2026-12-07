# EXIF date fixtures

Copies of `tests/drive/data/files/exif`, built by its `build_images.sh`: one photo per EXIF date tag (named after its exiftool name), stripped of every other tag. `valid/` holds `2014:05:14 00:00:00`, `invalid/` holds `2021:01:01 00:00:9000000`. They live here so `photosCaptureTime.test.ts` runs on its own: `tests/` is not published.
