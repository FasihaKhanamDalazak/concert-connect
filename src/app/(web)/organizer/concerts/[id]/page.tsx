import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { OrganizerConcert } from "@/components/OrganizerConcert";
import kit from "@/components/ui/kit.module.css";

// The title follows the concert once it loads; see OrganizerConcert.
export const metadata: Metadata = { title: "Manage concert" };

export default function Page({ params }: PageProps<"/organizer/concerts/[id]">) {
  return (
    <div className={kit.page}>
      <Link href="/organizer" className={kit.back}>
        ← Your concerts
      </Link>
      <Suspense>
        <Manage params={params} />
      </Suspense>
    </div>
  );
}

async function Manage({ params }: Pick<PageProps<"/organizer/concerts/[id]">, "params">) {
  const { id } = await params;
  return <OrganizerConcert key={id} id={id} />;
}
