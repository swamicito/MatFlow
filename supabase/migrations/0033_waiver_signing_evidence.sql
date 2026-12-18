-- Waiver signing evidence + private PDF storage
-- 1. E-signature audit evidence on each signed waiver (IP, user agent,
--    student name snapshot, storage path of the generated PDF)
-- 2. Signed waivers are legal documents containing PII and signatures —
--    they must not sit in a public bucket. Flip signed-waivers to private;
--    access is through short-lived signed URLs generated server-side.

-- Note: waivers.ip_address already exists (migration 0003) and is reused.
alter table public.waivers
  add column if not exists user_agent text,
  add column if not exists student_name_snapshot text,
  add column if not exists pdf_path text;

-- Backfill pdf_path for legacy rows: PDFs were always uploaded to
-- {gym_id}/{student_id}/{waiver_id}.pdf, so the path is derivable.
update public.waivers w
set pdf_path = s.gym_id || '/' || w.student_id || '/' || w.id || '.pdf'
from public.students s
where s.id = w.student_id
  and w.pdf_path is null
  and w.pdf_url is not null;

-- Backfill pdf_path for rows signed before this migration. Legacy pdf_url
-- values are full public URLs of the form:
--   https://<project>.supabase.co/storage/v1/object/public/signed-waivers/<path>
update public.waivers
set pdf_path = regexp_replace(pdf_url, '^.*/object/public/signed-waivers/', '')
where pdf_url is not null
  and pdf_path is null
  and pdf_url like '%/object/public/signed-waivers/%';

create index if not exists waivers_pdf_path_idx on public.waivers (pdf_path);

-- Flip the signed-waivers bucket to private. Existing public URLs stop
-- working; the application now issues signed URLs instead.
update storage.buckets
set public = false
where id = 'signed-waivers';
