import type { Metadata } from "next";
import { CleanAirPage } from "@/screens/CleanAirPage";

export const metadata: Metadata = { title: "Tempat Udara Bersih" };

export default function UdaraBersihPage() {
  return <CleanAirPage />;
}
