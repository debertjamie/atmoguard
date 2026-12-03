import type { Metadata } from "next";
import { CitySearchPage } from "@/screens/CitySearchPage";

export const metadata: Metadata = { title: "Cari Kota" };

export default function KotaPage() {
  return <CitySearchPage />;
}
