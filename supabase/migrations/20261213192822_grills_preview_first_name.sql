-- Add the nullable snapshot without scanning existing rows under the exclusive lock.
set lock_timeout = '5s';

alter table public.grills
  add column preview_first_name text,
  add constraint grills_preview_first_name_check check (
    preview_first_name is null
    or (
      brand_variant = 'please-clarify'
      and preview_first_name ~ '^[A-Za-zÀ-ÖØ-öø-ſ][A-Za-zÀ-ÖØ-öø-ſ''’-]{0,18}[A-Za-zÀ-ÖØ-öø-ſ]$'
    )
  ) not valid;

reset lock_timeout;

comment on column public.grills.preview_first_name is
  'The first name that the public link preview may show. Null: the asker gave no permission, and the preview is anonymous.';
