import type { Metadata } from "next";
import { Big_Shoulders, Hanken_Grotesk } from "next/font/google";
import "./globals.css";

// Big Shoulders comes from Chicago's street and venue signage; it carries the listings.
const display = Big_Shoulders({
  variable: "--font-display",
  subsets: ["latin"],
  // Next has no metrics to size a fallback for this font; a narrow system face shifts less.
  adjustFontFallback: false,
  fallback: ["Arial Narrow", "sans-serif-condensed", "sans-serif"],
});
const body = Hanken_Grotesk({ variable: "--font-body", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "SlotSync", template: "%s | SlotSync" },
  description: "Find a concert and hold your seats while you check out.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
