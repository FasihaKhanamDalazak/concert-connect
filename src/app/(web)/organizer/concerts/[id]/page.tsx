import type { Metadata } from "next";
import { Suspense } from "react";
import { OrganizerConcert } from "@/components/OrganizerConcert";

// The title follows the concert once it loads; see OrganizerConcert.
export const metadata: Metadata = { title: "Manage concert" };

export default function Page({ params }: PageProps<"/organizer/concerts/[id]">) {
  return (
    <Suspense>
      <Manage params={params} />
    </Suspense>
  );
}

async function Manage({ params }: Pick<PageProps<"/organizer/concerts/[id]">, "params">) {
  const { id } = await params;
  return <OrganizerConcert key={id} id={id} />;
}
