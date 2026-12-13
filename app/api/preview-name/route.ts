import { body, response, route } from "@/lib/cloud/server";
import { isPreviewFirstName } from "@/lib/clarify/preview-name";

export const GET = route(async (_, db, owner) => {
  const { data } = await db.from("confirmed_preview_names").select("first_name")
    .eq("owner_id", owner).maybeSingle().throwOnError();
  return response({ first_name: data?.first_name ?? null });
});

export const PUT = route(async (req, db, owner) => {
  const { first_name, confirmed } = await body(req);
  if (confirmed !== true || !isPreviewFirstName(first_name)) throw Error("invalid_confirmation");
  await db.from("confirmed_preview_names").upsert({ owner_id: owner, first_name }).throwOnError();
  return response({ first_name });
});

export const DELETE = route(async (_, db, owner) => {
  await db.from("confirmed_preview_names").delete().eq("owner_id", owner).throwOnError();
  return response({ first_name: null });
});
