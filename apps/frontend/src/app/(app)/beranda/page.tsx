import type { Metadata } from "next";
import { Gabarito } from "next/font/google";
import { HomePage } from "@/screens/HomePage";

export const metadata: Metadata = { title: "Beranda" };

// Menimpa --font-outfit supaya judul di komponen bersama ikut memakai Gabarito.
const gabarito = Gabarito({ subsets: ["latin"], variable: "--font-outfit" });

export default function BerandaPage() {
  return (
    <div className={`theme-sky ${gabarito.className} ${gabarito.variable} -mb-24 min-h-dvh pb-24 lg:mb-0 lg:pb-0`}>
      <HomePage />
    </div>
  );
}
