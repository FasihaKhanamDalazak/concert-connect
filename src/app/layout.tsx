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
    default: "Concert Connect — concert tickets, held for you",
    template: "%s | Concert Connect",
  },
  description:
    "Find a concert and hold your tickets for 10 minutes while you decide. No one else can take them.",
};

export const viewport: Viewport = { themeColor: "#0b0a09", colorScheme: "dark" };

// Runs before first paint: plays the home page intro once per visit, never under reduced motion.
const introScript = `try{if(location.pathname==="/"&&!sessionStorage.getItem("cc-intro")&&!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.dataset.intro="play"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: introScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
