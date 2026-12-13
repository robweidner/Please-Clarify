// The address of the Edge Functions, with no slash at the end.
// GRILL_THEM_FUNCTIONS_URL points this web app at the functions of another project, for example a test project.
// next.config.ts uses the address for the /api rewrites when the app builds. lib/cloud/preview-name.ts uses
// it when the app runs, for the first name on a link preview. This file has no import, so both can load it.
export function functionsUrl(value = process.env.GRILL_THEM_FUNCTIONS_URL) {
  return (value || "https://zllvbbqyylomeqqpyllu.supabase.co/functions/v1").replace(/\/+$/, "");
}
