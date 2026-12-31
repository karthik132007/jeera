-- Keep dependent deletes atomic without granting direct delete access to child tables.
create function public.delete_project(w uuid, p uuid, confirmation text)
returns text[] language plpgsql security definer set search_path='' as $$
declare project_key text; paths text[];
begin
 select key into project_key from public.projects
 where id=p and workspace_id=w for update;
 if not found or not public.manages_project(p) then
  raise exception 'Project not found or you cannot delete it.';
 end if;
 if confirmation is distinct from project_key then
  raise exception 'Enter the project key exactly to confirm deletion.';
 end if;

 -- Storage objects must be removed through the Storage API after commit.
 select array(
  select d.path from public.workspace_documents d where d.project_id=p
  union all
  select a.path from public.issue_attachments a join public.issues i on i.id=a.issue_id
  where i.project_id=p
 ) into paths;

 delete from public.notifications where workspace_id=w and
  (href='/projects/'||p or href like '/projects/'||p||'/%'
   or href in (select '/issues/'||id from public.issues where project_id=p));
 delete from public.github_repositories where project_id=p;
 delete from public.activity_logs where project_id=p;
 delete from public.issues where project_id=p;
 delete from public.projects where id=p;
 return paths;
end $$;

revoke execute on function public.delete_project(uuid,uuid,text) from public,anon;
grant execute on function public.delete_project(uuid,uuid,text) to authenticated;
