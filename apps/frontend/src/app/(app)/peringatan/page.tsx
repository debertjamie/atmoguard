import type { Metadata } from "next";
import { AlertsPage } from "@/screens/AlertsPage";

export const metadata: Metadata = { title: "Peringatan" };

export default function PeringatanPage() {
  return <AlertsPage />;
}
