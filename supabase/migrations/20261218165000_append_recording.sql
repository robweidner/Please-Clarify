-- Lists one more clip on a waiting clarification in one statement, so two uploads at once both stay listed.
-- The recording function checks the answer token first. Null when the clarification is not waiting or is full.
create or replace function public.append_recording(grill_id uuid, clip jsonb, max_clips int)
returns boolean
language sql
security definer
set search_path = ''
as $$
  update public.grills
  set recordings = coalesce(recordings, '[]'::jsonb) || jsonb_build_array(clip)
  where id = grill_id
    and status = 'pending'
    and expires_at > now()
    and jsonb_array_length(coalesce(recordings, '[]'::jsonb)) < max_clips
  returning true;
$$;
revoke all on function public.append_recording(uuid, jsonb, int) from public, anon, authenticated;
grant execute on function public.append_recording(uuid, jsonb, int) to service_role;
