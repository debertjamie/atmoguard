import type { Metadata } from "next";
import { PlanPage } from "@/screens/PlanPage";

export const metadata: Metadata = { title: "Rencana Hari Ini" };

export default function RencanaPage() {
  return <PlanPage />;
}
