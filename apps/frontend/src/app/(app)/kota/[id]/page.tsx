import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CityPage } from "@/screens/CityPage";

export const metadata: Metadata = { title: "Kualitas Udara Kota" };

export default async function KotaDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id)) notFound();
  return <CityPage id={Number(id)} />;
}
