import type { Metadata } from "next";
import { ForecastPage } from "@/screens/ForecastPage";

export const metadata: Metadata = { title: "Prakiraan" };

export default function PrakiraanPage() {
  return <ForecastPage />;
}
