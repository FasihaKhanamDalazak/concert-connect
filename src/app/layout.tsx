import type { Metadata, Viewport } from "next";
import { Archivo, Instrument_Serif } from "next/font/google";
import "./globals.css";

// Archivo's width axis gives condensed poster headlines and a normal-width text face from one file.
const sans = Archivo({ variable: "--font-sans", subsets: ["latin"], axes: ["wdth"] });
// A serif italic for the one word in a headline that should feel like a voice, not a sign.
const serif = Instrument_Serif({
  variable: "--font-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: {
    default: "Concert Connect — find a concert, get your tickets",
    template: "%s | Concert Connect",
  },
  description:
    "Find a concert and we save your tickets for 2 minutes while you decide. No one else can take them.",
};

export const viewport: Viewport = { themeColor: "#f6f7fb", colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
