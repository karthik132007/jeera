import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const workspace = "00000000-0000-4000-8000-000000000030";
const mentor = "10000000-0000-4000-8000-000000000001";
const lead = "10000000-0000-4000-8000-000000000002";
const student = "10000000-0000-4000-8000-000000000003";
const other = "10000000-0000-4000-8000-000000000004";
const outsider = "10000000-0000-4000-8000-000000000005";

test("migrations and RLS support the JEERA workflow", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema storage;
  create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(bucket_id text,name text);
  alter table storage.objects enable row level security;
  create publication supabase_realtime;
  grant usage on schema auth,storage to authenticated,service_role;
  grant select,insert,update,delete on storage.objects to authenticated;
  alter default privileges in schema public grant select,insert,update,delete on tables to authenticated,anon,service_role;
 `);
  for (const name of (await readdir("supabase/migrations")).sort())
    await db.exec(await readFile("supabase/migrations/" + name, "utf8"));
  const as = async (user: string) => {
    await db.exec("reset role; set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user,
    ]);
  };
  const scalar = async <T>(sql: string, params: unknown[] = []) =>
    (await db.query<{ result: T }>(sql, params)).rows[0]?.result;
  assert.equal(
    await scalar("select name result from workspaces where id=$1", [workspace]),
    "Personal Workspace",
  );
  for (const [index, user] of [
    mentor,
    lead,
    student,
    other,
    outsider,
  ].entries()) {
    await db.query("insert into auth.users values($1,$2,now(),$3)", [
      user,
      "user" + index + "@example.com",
      JSON.stringify({ full_name: "User " + index }),
    ]);
  }
  await as(outsider);
  await db.exec("select public.redeem_workspace_invites()");
  assert.equal(await scalar("select count(*)::int result from workspaces"), 0);
  await db.exec("reset role");
  for (const [index, user] of [mentor, lead, student, other].entries()) {
    if (user === student) {
      await db.query(
        "insert into invitations(workspace_id,email) values($1,$2)",
        [workspace, "user" + index + "@example.com"],
      );
      await as(student);
      await db.exec("select public.redeem_workspace_invites()");
      await db.exec("reset role");
    } else {
      await db.query("insert into profiles(id,full_name) values($1,$2)", [
        user,
        "User " + index,
      ]);
      await db.query(
        "insert into workspace_members(workspace_id,user_id,email,role) values($1,$2,$3,$4)",
        [
          workspace,
          user,
          "user" + index + "@example.com",
          user === mentor ? "mentor" : "student",
        ],
      );
    }
  }
  await as(student);
  assert.equal(
    await scalar("select role result from workspace_members"),
    "student",
  );
  await assert.rejects(db.query("update workspace_members set role='mentor'"));
  await assert.rejects(db.query("update profiles set github_user_id=42"));
  assert.equal(
    await scalar(
      "select github_onboarding_complete result from profiles where id=$1",
      [student],
    ),
    false,
  );
  await assert.rejects(
    db.query("update profiles set github_onboarding_complete=true"),
  );
  await as(lead);
  const team = await scalar<string>(
    "select create_team($1,'Engineers','Engineering','{}','{}',3,null,true) result",
    [workspace],
  );
  await as(student);
  await db.query("select team_request($1,$2,'request')", [team, student]);
  await assert.rejects(
    db.query("select team_request($1,$2,'request')", [team, student]),
  );
  await assert.rejects(
    db.query("select resolve_team_request($1,$2,'request','accepted')", [
      team,
      student,
    ]),
  );
  await as(lead);
  await db.query("select resolve_team_request($1,$2,'request','accepted')", [
    team,
    student,
  ]);
  const project = await scalar<string>(
    "insert into projects(workspace_id,team_id,key,name,lead_id) values($1,$2,'JEA','JEERA',$3) returning id result",
    [workspace, team, lead],
  );
  await as(mentor);
  assert.equal(
    await scalar("select count(*)::int result from projects where id=$1", [
      project,
    ]),
    1,
  );
  assert.equal(
    await scalar("select manages_project($1) result", [project]),
    true,
  );
  await assert.rejects(
    db.query("select create_team($1,'Mentor Team','x','{}','{}',3,null,true)", [
      workspace,
    ]),
    /Only students can create teams/,
  );
  await assert.rejects(
    db.query("select team_request($1,$2,'request')", [team, mentor]),
    /Only students can join teams/,
  );
  await assert.rejects(
    db.query("select team_request($1,$2,'invitation')", [team, mentor]),
    /Only students can join teams/,
  );
  assert.equal(
    await scalar(
      "select count(*)::int result from team_members where user_id=$1",
      [mentor],
    ),
    0,
  );
  await as(lead);
  const create = (
    kind: string,
    parent: string | null,
    assignee: string | null = null,
  ) =>
    scalar<string>(
      "insert into issues(project_id,type,parent_id,title,assignee_id) values($1,$2::issue_type,$3,$2::issue_type::text,$4) returning id result",
      [project, kind, parent, assignee],
    );
  const epic = await create("epic", null);
  const story = await create("story", epic);
  await assert.rejects(create("task", epic));
  const task = await create("task", story, student);
  const subtask = await create("subtask", task, student);
  assert.equal(
    await scalar("select issue_key result from issues where id=$1", [subtask]),
    "JEA-4",
  );
  await assert.rejects(
    db.query("update issues set parent_id=id where id=$1", [task]),
  );
  await as(other);
  assert.equal(await scalar("select count(*)::int result from projects"), 0);
  assert.equal(await scalar("select count(*)::int result from issues"), 0);
  await as(student);
  await assert.rejects(
    db.query("update issues set title='Changed' where id=$1", [task]),
  );
  await db.query("update issues set status='Done' where id=$1", [task]);
  assert.equal(
    await scalar("select status result from issues where id=$1", [task]),
    "Done",
  );
  await db.query(
    "insert into issue_comments(issue_id,body) values($1,'Ready for review')",
    [task],
  );
  await assert.rejects(
    db.query(
      "insert into issue_comments(issue_id,body,author_id) values($1,'Spoofed',$2)",
      [task, mentor],
    ),
  );
  await as(mentor);
  const assignment = await scalar<string>(
    "select create_assignment($1,$2,$3,false,true,'[]') result",
    [
      workspace,
      JSON.stringify({
        title: "Build JEERA",
        description: "Description",
        instructions: "Instructions",
        template_kind: "code",
        template: "  // TODO",
        type: "individual",
        deadline: "2030-01-01T00:00:00Z",
        max_marks: 50,
        criteria: "Code quality",
        requirements: "GitHub repository",
      }),
      [student],
    ],
  );
  await as(other);
  assert.equal(await scalar("select count(*)::int result from assignments"), 0);
  await as(student);
  const target = await scalar<string>(
    "select id result from assignment_targets where assignment_id=$1",
    [assignment],
  );
  const clone = () =>
    db.query("select save_assignment_draft($1,null,null)", [target]);
  const draftRevision = () =>
    scalar<string>(
      "select revision result from assignment_drafts where target_id=$1",
      [target],
    );
  const draftText = () =>
    scalar<string>(
      "select response result from assignment_drafts where target_id=$1",
      [target],
    );
  await clone();
  assert.equal(await draftText(), "  // TODO");
  const original = await draftRevision();
  assert.ok(original);
  await db.query("select save_assignment_draft($1,$2,'First version')", [
    target,
    original,
  ]);
  assert.equal(await draftText(), "First version");
  await assert.rejects(
    db.query("select save_assignment_draft($1,$2,'Old edit')", [
      target,
      original,
    ]),
    /draft changed/,
  );
  assert.equal(
    await scalar("select template result from assignments where id=$1", [
      assignment,
    ]),
    "  // TODO",
  );
  for (const viewer of [mentor, other]) {
    await as(viewer);
    assert.equal(await draftText(), undefined);
    await assert.rejects(clone(), /access required/);
  }
  await as(student);
  const content = JSON.stringify({
    revision: await draftRevision(),
    response: "First version",
    notes: "",
    repository_url: "",
    deployment_url: "",
  });
  await db.query(
    "insert into storage.objects(bucket_id,name) values('jeera-files',$1)",
    ["submission/" + target + "/" + student + "/file"],
  );
  await assert.rejects(
    db.query(
      "insert into storage.objects(bucket_id,name) values('jeera-files',$1)",
      ["submission/" + target + "/" + other + "/file"],
    ),
  );
  const sub = await scalar<string>(
    "select submit_assignment($1,$2,$3) result",
    [
      target,
      content,
      JSON.stringify([
        {
          path: "submission/" + target + "/" + student + "/file",
          filename: "work.txt",
        },
      ]),
    ],
  );
  assert.equal(await draftText(), undefined);
  await assert.rejects(clone(), /revision request/);
  await assert.rejects(
    db.query("select submit_assignment($1,$2,'[]')", [target, content]),
  );
  await assert.rejects(
    db.query("select review_assignment($1,'Evaluated',50,'Spoofed')", [sub]),
  );
  await assert.rejects(
    db.query(
      "insert into assignment_evaluations(submission_id,evaluator_id,status,marks) values($1,$2,'Evaluated',50)",
      [sub, student],
    ),
  );
  await as(mentor);
  await db.query(
    "select review_assignment($1,'Revision Requested',null,'Revise the README')",
    [sub],
  );
  await as(student);
  await clone();
  assert.equal(await draftText(), "First version");
  const link = "https://drive.google.com/file/d/example/view?usp=sharing";
  const beforeLink = await draftRevision();
  await assert.rejects(
    db.query("select save_assignment_draft($1,$2,'',$3)", [
      target,
      beforeLink,
      "https://drive.google.com.example.org/file",
    ]),
  );
  await db.query("select save_assignment_draft($1,$2,'',$3)", [
    target,
    beforeLink,
    link,
  ]);
  assert.equal(
    await scalar(
      "select drive_url result from assignment_drafts where target_id=$1",
      [target],
    ),
    link,
  );
  const revision = await draftRevision();
  assert.notEqual(revision, beforeLink);
  const submitLink = (drive_url: string) =>
    scalar<string>("select submit_assignment($1,$2,'[]') result", [
      target,
      JSON.stringify({
        ...JSON.parse(content),
        revision,
        response: "",
        drive_url,
      }),
    ]);
  await assert.rejects(
    submitLink("https://drive.google.com.example.org/file"),
    /Invalid Google Drive link/,
  );
  await assert.rejects(submitLink(""), /Add a response/);

  const second = await submitLink(link);
  assert.notEqual(second, sub);
  await as(mentor);
  assert.equal(
    await scalar(
      "select drive_url result from assignment_submissions where id=$1",
      [second],
    ),
    link,
  );
  await assert.rejects(
    db.query("select review_assignment($1,'Evaluated',51,'Too high')", [
      second,
    ]),
  );
  await db.query("select review_assignment($1,'Evaluated',48,'Pass')", [
    second,
  ]);
  await as(student);
  assert.equal(
    await scalar("select count(*)::int result from assignment_submissions"),
    2,
  );
  assert.equal(
    await scalar(
      "select marks::int result from assignment_evaluations where submission_id=$1",
      [second],
    ),
    48,
  );
  assert.ok(
    (await scalar<number>("select count(*)::int result from notifications")) >=
      4,
  );
  await assert.rejects(
    db.query("select link_github_repo($1,'{}','{}')", [project]),
  );
  await db.exec("reset role; set role service_role");
  await db.query("select link_github_repo($1,$2,$3)", [
    project,
    JSON.stringify({ id: 7, account: "acme" }),
    JSON.stringify({
      id: 9,
      full_name: "acme/jeera",
      html_url: "https://github.com/acme/jeera",
      private: true,
    }),
  ]);
  const event = JSON.stringify([
    {
      kind: "pull_request",
      id: "2",
      title: "JEA-3 Add callback",
      actor: "student",
      url: "https://github.com/acme/jeera/pull/2",
      state: "Open",
      date: "2026-12-14T00:00:00Z",
      keys: ["JEA-3"],
    },
  ]);
  for (let i = 0; i < 2; i++)
    await db.query(
      "select ingest_github('delivery','pull_request',7,9,$1,null,'{}',null)",
      [event],
    );
  assert.equal(
    await scalar("select count(*)::int result from github_webhook_events"),
    1,
  );
  assert.equal(
    await scalar("select issue_id result from github_activity"),
    task,
  );
  const statusEvent = JSON.stringify([
    {
      kind: "commit_status",
      id: "sha:checks",
      title: "checks: passed",
      actor: "student",
      url: "https://github.com/acme/jeera/commit/sha",
      state: "success",
      date: "2026-12-14T01:00:00Z",
      keys: [],
    },
  ]);
  await db.query(
    "select ingest_github('delivery-status','status',7,9,$1,null,'{}',null)",
    [statusEvent],
  );
  assert.equal(
    await scalar(
      "select count(*)::int result from github_activity where kind='commit_status'",
    ),
    1,
  );
  await as(other);
  assert.equal(
    await scalar("select count(*)::int result from github_activity"),
    0,
  );
  assert.equal(
    await scalar("select count(*)::int result from storage.objects"),
    0,
  );
  await as(student);
  assert.equal(
    await scalar("select count(*)::int result from storage.objects"),
    1,
  );
  await as(mentor);
  await db.query("update workspace_members set active=false where user_id=$1", [
    student,
  ]);
  await as(student);
  assert.equal(await scalar("select count(*)::int result from issues"), 0);
  assert.equal(
    await scalar("select count(*)::int result from assignment_submissions"),
    0,
  );

  await as(other);
  const personalProject = await scalar<string>(
    "insert into projects(workspace_id,team_id,key,name,lead_id) values($1,null,'PER','Personal Project',$2) returning id result",
    [workspace, other],
  );
  assert.equal(
    await scalar("select can_project($1) result", [personalProject]),
    true,
  );
  assert.equal(
    await scalar("select manages_project($1) result", [personalProject]),
    true,
  );
  const personalEpic = await scalar<string>(
    "insert into issues(project_id,type,title) values($1,'epic','Personal epic') returning id result",
    [personalProject],
  );
  const personalStory = await scalar<string>(
    "insert into issues(project_id,type,parent_id,title) values($1,'story',$2,'Personal story') returning id result",
    [personalProject, personalEpic],
  );
  const personalIssue = await scalar<string>(
    "insert into issues(project_id,type,parent_id,title) values($1,'task',$2,'Personal todo') returning id result",
    [personalProject, personalStory],
  );
  assert.ok(personalIssue);
  await as(lead);
  assert.equal(
    await scalar("select count(*)::int result from projects where id=$1", [
      personalProject,
    ]),
    0,
  );
  assert.equal(
    await scalar(
      "select count(*)::int result from issues where project_id=$1",
      [personalProject],
    ),
    0,
  );
  await as(mentor);
  assert.equal(
    await scalar("select can_project($1) result", [personalProject]),
    false,
  );
  assert.equal(
    await scalar("select manages_project($1) result", [personalProject]),
    false,
  );
  assert.equal(
    await scalar("select count(*)::int result from projects where id=$1", [
      personalProject,
    ]),
    0,
  );
  assert.equal(
    await scalar(
      "select count(*)::int result from issues where project_id=$1",
      [personalProject],
    ),
    0,
  );
  assert.equal(
    await scalar(
      "select count(*)::int result from activity_logs where project_id=$1",
      [personalProject],
    ),
    0,
  );
  await as(other);
  const todo = await scalar<string>(
    "insert into personal_todos(workspace_id,title) values($1,'Prepare demo') returning id result",
    [workspace],
  );
  assert.equal(
    await scalar("select count(*)::int result from personal_todos"),
    1,
  );
  await as(lead);
  assert.equal(
    await scalar("select count(*)::int result from personal_todos"),
    0,
  );
  await assert.rejects(
    db.query(
      "insert into personal_todos(workspace_id,user_id,title) values($1,$2,'Spoofed')",
      [workspace, other],
    ),
  );
  await db.query("update personal_todos set completed=true where id=$1", [
    todo,
  ]);
  await as(other);
  assert.equal(
    await scalar("select completed result from personal_todos where id=$1", [
      todo,
    ]),
    false,
  );
  await db.query("update personal_todos set completed=true where id=$1", [
    todo,
  ]);
  assert.equal(
    await scalar("select completed result from personal_todos where id=$1", [
      todo,
    ]),
    true,
  );
  await db.query("delete from personal_todos where id=$1", [todo]);
  assert.equal(
    await scalar("select count(*)::int result from personal_todos"),
    0,
  );
  await as(other);
  const documentPath = "documents/" + workspace + "/" + other + "/doc1";
  const documentId = await scalar<string>(
    "insert into workspace_documents(workspace_id,uploaded_by,kind,title,path,filename) values($1,$2,'assignment','Week 1',$3,'week1.pdf') returning id result",
    [workspace, other, documentPath],
  );
  await db.query(
    "insert into storage.objects(bucket_id,name) values('jeera-files',$1)",
    [documentPath],
  );
  assert.equal(
    await scalar("select count(*)::int result from storage.objects"),
    1,
  );
  await as(lead);
  assert.equal(
    await scalar("select count(*)::int result from workspace_documents"),
    1,
  );
  assert.equal(
    await scalar("select count(*)::int result from storage.objects"),
    1,
  );
  await assert.rejects(
    db.query(
      "insert into workspace_documents(workspace_id,uploaded_by,kind,title,path,filename) values($1,$2,'document','Notes',$3,'notes.pdf')",
      [workspace, lead, "documents/" + workspace + "/" + lead + "/doc2"],
    ),
  );
  await assert.rejects(
    db.query(
      "insert into storage.objects(bucket_id,name) values('jeera-files',$1)",
      ["documents/" + workspace + "/" + other + "/other"],
    ),
  );
  await as(mentor);
  await db.query(
    "insert into workspace_documents(workspace_id,uploaded_by,kind,title,path,filename) values($1,$2,'document','Syllabus',$3,'syllabus.pdf')",
    [workspace, mentor, "documents/" + workspace + "/" + mentor + "/doc3"],
  );
  await db.query("delete from workspace_documents where id=$1", [documentId]);
  await db.query(
    "delete from storage.objects where bucket_id='jeera-files' and name=$1",
    [documentPath],
  );
  await as(other);
  assert.equal(
    await scalar("select count(*)::int result from workspace_documents"),
    1,
  );
  const sharedPath = "project-documents/" + project + "/" + lead + "/notes";
  await as(mentor);
  await db.query("update workspace_members set active=true where user_id=$1", [
    student,
  ]);
  await as(lead);
  await db.query(
    "insert into storage.objects(bucket_id,name) values('jeera-files',$1)",
    [sharedPath],
  );
  await db.query(
    "insert into workspace_documents(workspace_id,project_id,kind,title,path,filename) values($1,$2,'document','Team notes',$3,'notes.pdf')",
    [workspace, project, sharedPath],
  );
  await assert.rejects(
    db.query(
      "insert into workspace_documents(workspace_id,kind,title,path,filename) values($1,'assignment','Leaked',$2,'leaked.pdf')",
      [workspace, "project-documents/" + project + "/" + lead + "/leaked"],
    ),
  );
  await as(student);
  assert.equal(
    await scalar(
      "select count(*)::int result from workspace_documents where project_id=$1",
      [project],
    ),
    1,
  );
  assert.equal(
    await scalar(
      "select count(*)::int result from storage.objects where name=$1",
      [sharedPath],
    ),
    1,
  );
  assert.equal(
    (
      await db.query(
        "delete from storage.objects where name=$1 returning name",
        [sharedPath],
      )
    ).rows.length,
    0,
  );
  await as(other);
  await assert.rejects(
    db.query(
      "insert into workspace_documents(workspace_id,project_id,kind,title,path,filename) values($1,$2,'document','Private notes',$3,'private.pdf')",
      [
        workspace,
        personalProject,
        "project-documents/" + personalProject + "/" + other + "/private",
      ],
    ),
  );
  assert.equal(
    await scalar(
      "select count(*)::int result from workspace_documents where project_id=$1",
      [project],
    ),
    0,
  );
  assert.equal(
    await scalar(
      "select count(*)::int result from storage.objects where name=$1",
      [sharedPath],
    ),
    0,
  );
  await as(mentor);
  assert.equal(
    (
      await db.query(
        "delete from storage.objects where name=$1 returning name",
        [sharedPath],
      )
    ).rows.length,
    1,
  );
  const removeProject = (id: string, key: string) =>
    scalar<string[]>("select delete_project($1,$2,$3) result", [
      workspace,
      id,
      key,
    ]);
  await assert.rejects(removeProject(personalProject, "PER"), /cannot delete/);
  await as(student);
  await assert.rejects(removeProject(project, "JEA"), /cannot delete/);
  await as(lead);
  await assert.rejects(removeProject(project, "PER"), /project key/);
  assert.deepEqual(await removeProject(project, "JEA"), [sharedPath]);
  await as(other);
  assert.deepEqual(await removeProject(personalProject, "PER"), []);
  await db.exec("reset role");
  for (const table of [
    "projects",
    "issues",
    "issue_comments",
    "github_repositories",
    "github_activity",
  ]) {
    assert.equal(
      await scalar(`select count(*)::int result from ${table}`),
      0,
      table,
    );
  }
  for (const table of ["workspace_documents", "activity_logs"]) {
    assert.equal(
      await scalar(
        `select count(*)::int result from ${table} where project_id is not null`,
      ),
      0,
      table,
    );
  }
  await db.query(
    "update workspace_members set active=false where workspace_id=$1",
    [workspace],
  );
  const classWorkspace = await scalar<string>(
    "insert into workspaces(name,slug,created_at) values('Class Workspace','class-workspace',now() - interval '1 day') returning id result",
  );
  const founder = "10000000-0000-4000-8000-000000000006";
  const classmate = "10000000-0000-4000-8000-000000000008";
  const unverified = "10000000-0000-4000-8000-000000000007";
  await db.query("insert into auth.users values($1,$2,now(),$3)", [
    founder,
    "founder@example.com",
    JSON.stringify({ full_name: "Founder" }),
  ]);
  await db.query("insert into auth.users values($1,$2,now(),$3)", [
    classmate,
    "classmate@example.com",
    JSON.stringify({ full_name: "Classmate" }),
  ]);
  await db.query("insert into auth.users values($1,$2,null,$3)", [
    unverified,
    "unverified@example.com",
    JSON.stringify({ full_name: "Unverified" }),
  ]);
  await as(founder);
  assert.equal(
    await scalar("select public.join_shared_workspace() result"),
    classWorkspace,
  );
  assert.equal(
    await scalar(
      "select role result from workspace_members where workspace_id=$1 and user_id=$2",
      [classWorkspace, founder],
    ),
    "student",
  );
  assert.equal(
    await scalar("select full_name result from profiles where id=$1", [
      founder,
    ]),
    "Founder",
  );
  await as(classmate);
  assert.equal(
    await scalar("select public.join_shared_workspace() result"),
    classWorkspace,
  );
  assert.equal(
    await scalar(
      "select role result from workspace_members where workspace_id=$1 and user_id=$2",
      [classWorkspace, classmate],
    ),
    "student",
  );
  await as(founder);
  assert.equal(
    await scalar("select public.join_shared_workspace() result"),
    classWorkspace,
  );
  await db.exec("reset role");
  assert.equal(
    await scalar(
      "select count(*)::int result from workspace_members where workspace_id=$1",
      [classWorkspace],
    ),
    2,
  );
  await as(unverified);
  await assert.rejects(db.query("select public.join_shared_workspace()"));
});
