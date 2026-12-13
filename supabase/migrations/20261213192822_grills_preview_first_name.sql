-- The first name that the public link preview of a Please Clarify answer link may show.
--
--   grills.preview_first_name: one first name, or null.
--     Null is the default, and it means that the asker gave no permission: the preview is anonymous.
--     The grill function writes a name only when the asker allowed it for that clarification.
--     The preview function reads this one column for the web app. Nothing else reads it.
--
-- The column is the permission and the public value in one place. A link preview is public, so the
-- check below lets the column hold one first name and nothing else: 2 to 20 letters, with a hyphen
-- or an apostrophe inside. It cannot hold a space, so it cannot hold a last name. It cannot hold an
-- email address, a link or a number. lib/clarify/preview-name.ts holds the same rule for the code.
-- Only a Please Clarify clarification can hold a name. The preview of every other one does not change.
--
-- This file adds one column and its check to public.grills. Each row gets null, so no row is rewritten.
-- The statement takes a short exclusive lock on the table and reads each row one time for the check.
-- It stops after 5 seconds when it cannot get the lock, so it cannot hold up the reads and writes of
-- the service behind a long transaction. Run the file again in that case.
--
-- The file grants nothing. The signed-in role reads `grills` through column grants, and it gets none
-- on this column. The anonymous role has no grant on the table. The service role reads and writes
-- the column, as it does every other one.

set lock_timeout = '5s';

alter table public.grills
  add column preview_first_name text,
  add constraint grills_preview_first_name_check check (
    preview_first_name is null
    or (
      brand_variant = 'please-clarify'
      and preview_first_name ~ '^[A-Za-zÀ-ÖØ-öø-ſ][A-Za-zÀ-ÖØ-öø-ſ''’-]{0,18}[A-Za-zÀ-ÖØ-öø-ſ]$'
    )
  );

reset lock_timeout;

comment on column public.grills.preview_first_name is
  'The first name that the public link preview may show. Null: the asker gave no permission, and the preview is anonymous.';
