// Edge Function copy of lib/clarify/preview-name.ts. Deploys upload only supabase/functions, so this cannot be imported
// from lib/. Keep everything below these two lines the same as that file. tests/answer-link.test.tsx compares them.
// Letters that the typeface of the preview image can draw: Basic Latin, Latin-1 and Latin Extended-A.
const LETTER = "A-Za-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u017F";
// One word of 2 to 20 characters. It starts and ends with a letter. Inside, a hyphen or an apostrophe is fine.
// The migration that adds grills.preview_first_name holds the same rule as a check on the column.
const FIRST_NAME = new RegExp(`^[${LETTER}][${LETTER}'’-]{0,18}[${LETTER}]$`);

// True for text that a preview may show as it is. Each reader of a stored first name asks this again,
// so a value of another shape never reaches a preview.
export function isPreviewFirstName(value: unknown): value is string {
  return typeof value === "string" && FIRST_NAME.test(value);
}
