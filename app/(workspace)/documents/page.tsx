import Link from "next/link";
import { workspace } from "@/lib/supabase";
import { Documents } from "@/components/documents";
import { Empty, PageHead, Panel } from "@/components/presentation";
import { Button } from "@/components/ui/button";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  const [ctx, query] = await Promise.all([workspace(), searchParams]);
  if (!ctx)
    return (
      <>
        <PageHead title="Documents" />
        <Panel>
          <Empty
            title="Supabase setup required"
            detail="Add your Supabase environment variables to access documents."
            action={
              <Button asChild>
                <Link href="/login">Go to sign in</Link>
              </Button>
            }
          />
        </Panel>
      </>
    );
  return <Documents ctx={ctx} projectId={query.project} />;
}
