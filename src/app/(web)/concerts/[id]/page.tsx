import type { Metadata } from "next";
import { Suspense } from "react";
import { ConcertDetails } from "@/components/ConcertDetails";

// The real title is set by ConcertDetails once the concert has loaded.
export const metadata: Metadata = { title: "Concert" };

export default function ConcertPage({ params }: PageProps<"/concerts/[id]">) {
  return (
    <Suspense>
      <Concert params={params} />
    </Suspense>
  );
}

async function Concert({ params }: Pick<PageProps<"/concerts/[id]">, "params">) {
  const { id } = await params;
  // key: moving between concerts starts from a fresh loading state.
  return <ConcertDetails key={id} id={id} />;
}
