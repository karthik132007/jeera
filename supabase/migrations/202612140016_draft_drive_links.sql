alter table public.assignment_drafts add column drive_url text
  check (length(drive_url)<=2000 and drive_url ~* '^https://(drive|docs)[.]google[.]com/[^[:space:]]+$');

-- Keep three-argument callers working while the new client rolls out.
drop function public.save_assignment_draft(uuid,uuid,text);
-- A null body clones the starter or the latest returned submission.
create function public.save_assignment_draft(t uuid, expected uuid, body text, link text default null)
returns void language plpgsql security definer set search_path='' as $$
declare starter text; previous public.assignment_submissions;
begin
 if not public.target_owner(t) then raise exception 'Assignment access required'; end if;
 select a.template into starter from public.assignment_targets x
 join public.assignments a on a.id=x.assignment_id where x.id=t for update of x;
 if (select revision from public.assignment_drafts where target_id=t) is distinct from expected then
  raise exception 'This draft changed. Copy your edits and reload before continuing.';
 end if;
 select * into previous from public.assignment_submissions where target_id=t order by version desc limit 1;
 if previous.id is not null and (select status from public.assignment_evaluations
   where submission_id=previous.id order by created_at desc,id desc limit 1) is distinct from 'Revision Requested'
 then raise exception 'A revision request is required to edit submitted work'; end if;
 if expected is not null and body is null then raise exception 'Draft already exists'; end if;
 insert into public.assignment_drafts(target_id,response,drive_url)
 values(t,coalesce(body,previous.response,starter),nullif(coalesce(link,previous.drive_url),''))
 on conflict(target_id) do update set response=excluded.response,
 drive_url=case when link is null then public.assignment_drafts.drive_url else excluded.drive_url end,
 revision=excluded.revision, updated_at=now();
 update public.assignment_targets set started_at=coalesce(started_at,now()) where id=t;
end $$;
revoke execute on function public.save_assignment_draft from public,anon;
grant execute on function public.save_assignment_draft to authenticated;
