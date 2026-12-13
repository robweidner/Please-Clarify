# DM Sans for the Please Clarify link preview

`lib/cloud/answer-preview.tsx` reads these files to draw the preview image of a Please Clarify answer link. The image renderer accepts only static `ttf`, `otf` and `woff` files, so these are static copies of the variable font.

- Source: `ofl/dmsans/DMSans[opsz,wght].ttf` from https://github.com/google/fonts at commit `97b86ff`, downloaded on 2026-12-12.
- License: SIL Open Font License 1.1, in `OFL.txt` beside these files. The license names no Reserved Font Name.
- Changes: fixed instances made with fontTools 4.61.1 at optical size 14, the default of the family. Then subset to Basic Latin, Latin-1 Supplement, Latin Extended-A and a few punctuation marks, with hinting removed.
  - `DMSans-ExtraBold.ttf`: weight 800 (the heading).
  - `DMSans-Black.ttf`: weight 900 (the "Please Clarify" wordmark).
