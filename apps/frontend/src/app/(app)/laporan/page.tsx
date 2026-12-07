import type { Metadata } from "next";
import { ReportPage } from "@/screens/ReportPage";

export const metadata: Metadata = { title: "Laporan Mingguan" };

export default function LaporanPage() {
  return <ReportPage />;
}
