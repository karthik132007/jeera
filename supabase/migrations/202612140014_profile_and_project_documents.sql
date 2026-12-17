-- Existing accounts keep access. New profiles complete GitHub onboarding once.
alter table public.profiles add column github_onboarding_complete boolean not null default true;
alter table public.profiles alter column github_onboarding_complete set default false;

-- Photos are public so team avatars can render without per-viewer signed URLs.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('jeera-avatars','jeera-avatars',true,5242880,array['image/png','image/jpeg','image/webp'])
 on conflict(id) do nothing;

create policy jeera_avatar_insert on storage.objects for insert to authenticated
 with check(bucket_id='jeera-avatars' and split_part(name,'/',1)=auth.uid()::text);
create policy jeera_avatar_read on storage.objects for select to authenticated
 using(bucket_id='jeera-avatars' and split_part(name,'/',1)=auth.uid()::text);
create policy jeera_avatar_delete on storage.objects for delete to authenticated
 using(bucket_id='jeera-avatars' and split_part(name,'/',1)=auth.uid()::text);

alter table public.workspace_documents
 add column project_id uuid references public.projects(id) on delete cascade;
create index workspace_documents_project_idx on public.workspace_documents(project_id,title)
 where project_id is not null;

create function public.can_share_project_files(w uuid,p uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.projects
  where id=p and workspace_id=w and team_id is not null and public.can_project(p)
 )
$$;
revoke execute on function public.can_share_project_files(uuid,uuid) from public,anon;
grant execute on function public.can_share_project_files(uuid,uuid) to authenticated;

drop policy workspace_documents_read on public.workspace_documents;
create policy workspace_documents_read on public.workspace_documents for select to authenticated
 using(case when project_id is null then public.is_member(workspace_id)
  else public.can_share_project_files(workspace_id,project_id) end);

drop policy workspace_documents_insert on public.workspace_documents;
create policy workspace_documents_insert on public.workspace_documents for insert to authenticated
 with check(
  uploaded_by=auth.uid() and (
   (project_id is null and public.is_member(workspace_id)
    and (kind='assignment' or public.is_mentor(workspace_id))
    and split_part(path,'/',1)='documents'
    and split_part(path,'/',2)=workspace_id::text
    and split_part(path,'/',3)=uploaded_by::text)
   or (project_id is not null and public.can_share_project_files(workspace_id,project_id)
    and split_part(path,'/',1)='project-documents'
    and split_part(path,'/',2)=project_id::text
    and split_part(path,'/',3)=uploaded_by::text)
  )
 );

drop policy workspace_documents_delete on public.workspace_documents;
create policy workspace_documents_delete on public.workspace_documents for delete to authenticated
 using(
  (uploaded_by=auth.uid() or public.is_mentor(workspace_id))
  and (case when project_id is null then public.is_member(workspace_id)
       else public.can_share_project_files(workspace_id,project_id) end)
 );

create or replace function public.file_access(p text, writing boolean) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare folder text[]:=string_to_array(p,'/'); scope_id uuid;
begin
 if array_length(folder,1)<>4 or folder[2]!~'^[a-f0-9-]{36}$' then return false; end if;
 scope_id:=folder[2]::uuid;
 if writing then
  if folder[3] is distinct from auth.uid()::text then return false; end if;
  return case folder[1] when 'issue' then public.can_issue(scope_id)
   when 'submission' then public.target_owner(scope_id) when 'reference' then public.is_mentor(scope_id)
   when 'documents' then public.is_member(scope_id)
   when 'project-documents' then exists(select 1 from public.projects pr
    where pr.id=scope_id and public.can_share_project_files(pr.workspace_id,pr.id))
   else false end;
 end if;
 if folder[1]='project-documents' then
  return exists(select 1 from public.workspace_documents
   where path=p and project_id=scope_id and public.can_share_project_files(workspace_id,project_id));
 end if;
 return exists(select 1 from public.issue_attachments where path=p and public.can_issue(issue_id))
 or exists(select 1 from public.submission_attachments where path=p and public.can_submission(submission_id))
 or exists(select 1 from public.assignment_attachments where path=p and public.can_assignment(assignment_id))
 or exists(select 1 from public.workspace_documents where path=p
  and project_id is null and public.is_member(workspace_id));
exception when invalid_text_representation then return false;
end $$;

-- Storage requires SELECT for cleanup of uploads that never got a file row.
create policy jeera_project_document_cleanup_read on storage.objects for select to authenticated using(
 bucket_id='jeera-files' and split_part(name,'/',1)='project-documents'
 and public.file_access(name,true)
);

create policy jeera_project_document_delete on storage.objects for delete to authenticated using(
 bucket_id='jeera-files' and split_part(name,'/',1)='project-documents'
 and exists(select 1 from public.workspace_documents d where d.path=name and d.project_id is not null
  and public.can_share_project_files(d.workspace_id,d.project_id)
  and (d.uploaded_by=auth.uid() or public.is_mentor(d.workspace_id)))
);
