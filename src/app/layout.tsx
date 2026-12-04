import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "SlotSync", template: "%s | SlotSync" },
  description: "Find a concert and hold your seats while you check out.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
