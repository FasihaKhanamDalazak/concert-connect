import type { Metadata } from "next";
import { Suspense } from "react";
import { HoldPage } from "@/components/HoldPage";

// The title follows the tickets' state (countdown, confirmed, ended); see HoldPage.
export const metadata: Metadata = { title: "Your tickets" };

export default function Page({ params }: PageProps<"/holds/[id]">) {
  return (
    <Suspense>
      <Hold params={params} />
    </Suspense>
  );
}

async function Hold({ params }: Pick<PageProps<"/holds/[id]">, "params">) {
  const { id } = await params;
  return <HoldPage key={id} id={id} />;
}
