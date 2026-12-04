import { Cities } from "@/components/home/Cities";
import { Closing } from "@/components/home/Closing";
import { Hero } from "@/components/home/Hero";
import { HoldDemo } from "@/components/home/HoldDemo";
import { Intro } from "@/components/home/Intro";
import { OnSale } from "@/components/home/OnSale";
import { Ticker } from "@/components/home/Ticker";

export default function HomePage() {
  return (
    <>
      <Intro />
      <Hero />
      <Ticker />
      <OnSale />
      <Cities />
      <HoldDemo />
      <Closing />
    </>
  );
}
