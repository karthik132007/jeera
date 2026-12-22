alter table public.assignments
 add column template text not null default '' check (length(template)<=100000),
 add column template_kind text not null default 'page' check(template_kind in ('page','code'));

create table public.assignment_drafts (
 target_id uuid primary key references public.assignment_targets on delete cascade,
 response text not null check(length(response)<=100000),
 revision uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now()
);
alter table public.assignment_drafts enable row level security;
revoke all on public.assignment_drafts from public, anon, authenticated;
grant select on public.assignment_drafts to authenticated;
create policy drafts_read on public.assignment_drafts for select to authenticated
 using(public.target_owner(target_id));

-- A null body clones the starter or the latest returned submission.
create function public.save_assignment_draft(t uuid, expected uuid, body text)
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
 insert into public.assignment_drafts(target_id,response) values(t,coalesce(body,previous.response,starter))
 on conflict(target_id) do update set response=excluded.response, revision=excluded.revision, updated_at=now();
 update public.assignment_targets set started_at=coalesce(started_at,now()) where id=t;
end $$;
revoke execute on function public.save_assignment_draft from public,anon;
grant execute on function public.save_assignment_draft to authenticated;

create or replace function public.create_assignment(w uuid, details jsonb, recipients uuid[], full_batch boolean, publish boolean, files jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare aid uuid; k text; x record; member_id uuid; f jsonb;
begin
 if not public.is_mentor(w) then raise exception 'Mentor access required'; end if;
 k:=details->>'type';
 insert into public.assignments(workspace_id,title,description,instructions,type,deadline,max_marks,criteria,requirements,template,template_kind,published_at)
 values(w,details->>'title',details->>'description',details->>'instructions',k,(details->>'deadline')::timestamptz,
 (details->>'max_marks')::numeric,details->>'criteria',details->>'requirements',
 coalesce(details->>'template',''),coalesce(details->>'template_kind','page'),case when publish then now() end) returning id into aid;
 if k='team' then
  insert into public.assignment_targets(assignment_id,team_id) select aid,id from public.teams where workspace_id=w and (full_batch or id=any(recipients));
 else
  insert into public.assignment_targets(assignment_id,user_id)
  select aid,user_id from public.workspace_members where workspace_id=w and active and role='student' and (full_batch or user_id=any(recipients));
 end if;
 for f in select value from jsonb_array_elements(files) loop
  if split_part(f->>'path','/',1)<>'reference' or split_part(f->>'path','/',2)<>w::text or split_part(f->>'path','/',3)<>auth.uid()::text
   or not exists(select 1 from storage.objects where bucket_id='jeera-files' and name=f->>'path') then raise exception 'Invalid reference file'; end if;
  insert into public.assignment_attachments(assignment_id,path,filename) values(aid,f->>'path',f->>'filename');
 end loop;
 if publish then
  if not exists(select 1 from public.assignment_targets where assignment_id=aid) then raise exception 'Choose at least one assignment recipient'; end if;
  for x in select * from public.assignment_targets where assignment_id=aid loop
   for member_id in select x.user_id where x.user_id is not null union select user_id from public.team_members where team_id=x.team_id loop
    perform public.notify(w,member_id,'New assignment · '||(details->>'title'),'/assignments/'||aid);
   end loop;
  end loop;
 end if;
 return aid;
end $$;

alter table public.assignment_submissions add column drive_url text;

create or replace function public.submit_assignment(t uuid, content jsonb, files jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare target public.assignment_targets; item public.assignments; previous public.assignment_submissions; verdict text; sid uuid; f jsonb;
begin
 select * into target from public.assignment_targets where id=t for update;
 if not public.target_owner(t) then raise exception 'Assignment access required'; end if;
 if (select revision from public.assignment_drafts where target_id=t) is distinct from (content->>'revision')::uuid then
  raise exception 'This draft changed. Copy your edits and reload before submitting.';
 end if;
 delete from public.assignment_drafts where target_id=t;
 select * into item from public.assignments where id=target.assignment_id;
 select * into previous from public.assignment_submissions where target_id=t order by version desc limit 1;
 if previous.id is not null then
  select status into verdict from public.assignment_evaluations where submission_id=previous.id order by created_at desc,id desc limit 1;
  if verdict is distinct from 'Revision Requested' then raise exception 'A revision request is required to resubmit'; end if;
 end if;
 if coalesce(content->>'drive_url','')<>'' and
    (length(content->>'drive_url')>2000 or content->>'drive_url' !~* '^https://(drive|docs)[.]google[.]com/[^[:space:]]+$')
 then raise exception 'Invalid Google Drive link'; end if;
 if coalesce(length(trim(content->>'response')),0)=0 and coalesce(content->>'drive_url','')='' and coalesce(content->>'repository_url','')='' and coalesce(content->>'deployment_url','')='' and jsonb_array_length(files)=0 then
  raise exception 'Add a response, link, or file';
 end if;
 if coalesce(content->>'repository_url','') not in ('') and content->>'repository_url' !~ '^https://github[.]com/' then raise exception 'Invalid repository URL'; end if;
 if coalesce(content->>'deployment_url','') not in ('') and content->>'deployment_url' !~ '^https?://' then raise exception 'Invalid deployment URL'; end if;
 insert into public.assignment_submissions(target_id,version,submitted_by,response,drive_url,repository_url,deployment_url,notes)
 values(t,coalesce(previous.version,0)+1,auth.uid(),content->>'response',nullif(content->>'drive_url',''),nullif(content->>'repository_url',''),nullif(content->>'deployment_url',''),content->>'notes') returning id into sid;
 for f in select value from jsonb_array_elements(files) loop
  if split_part(f->>'path','/',1)<>'submission' or split_part(f->>'path','/',2)<>t::text or split_part(f->>'path','/',3)<>auth.uid()::text
   or not exists(select 1 from storage.objects where bucket_id='jeera-files' and name=f->>'path') then raise exception 'Invalid submission file'; end if;
  insert into public.submission_attachments(submission_id,path,filename) values(sid,f->>'path',f->>'filename');
 end loop;
 insert into public.activity_logs(workspace_id,actor_id,action,detail) values(item.workspace_id,auth.uid(),'assignment.submitted',item.title);
 return sid;
end $$;
