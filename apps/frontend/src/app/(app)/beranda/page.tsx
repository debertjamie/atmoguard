import type { Metadata } from "next";
import { HomePage } from "@/screens/HomePage";

export const metadata: Metadata = { title: "Beranda" };

export default function BerandaPage() {
  return <HomePage />;
}
