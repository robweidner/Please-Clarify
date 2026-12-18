-- Voice and screen clips that a recipient records with an answer.
--
-- The recording function hands the answer page a signed upload URL for one clip at a time and lists the clip
-- in grills.recordings with sent = false. The answer function marks the clips that went out with the answer
-- as sent and deletes the rest. The bucket has no policy: nobody reads or writes it with their own
-- credentials. The status function gives the asker short-lived signed links to the sent clips.
--
-- A clip is kept while its clarification is useful. The recording function deletes the clips of an expired
-- clarification, and of an answered one after 30 days, and then sets recordings_purged_at.
alter table public.grills add column if not exists recordings jsonb;
alter table public.grills add column if not exists recordings_purged_at timestamptz;

create index if not exists grills_recordings_to_purge_idx on public.grills (status, answered_at)
  where recordings is not null and recordings_purged_at is null;

-- Private. 250 MB a clip. The answer page uploads the plain type, with no codecs part.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'answer-recordings', 'answer-recordings', false, 262144000,
  array['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/x-m4a', 'video/webm', 'video/mp4', 'video/quicktime']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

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
