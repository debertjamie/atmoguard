import type { Metadata } from "next";
import { ReportHazePage } from "@/screens/ReportHazePage";

export const metadata: Metadata = { title: "Lapor Asap" };

export default function LaporAsapPage() {
  return <ReportHazePage />;
}
