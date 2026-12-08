import type { Metadata } from "next";
import { CheckinPage } from "@/screens/CheckinPage";

export const metadata: Metadata = { title: "Catat Gejala" };

export default function GejalaPage() {
  return <CheckinPage />;
}
