-- This migration runs in a separate transaction after the column addition commits.
set lock_timeout = '5s';
alter table public.grills validate constraint grills_preview_first_name_check;
reset lock_timeout;
