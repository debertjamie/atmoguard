import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SchoolPage } from "@/screens/SchoolPage";

export const metadata: Metadata = { title: "Status Kegiatan Sekolah" };

export default async function SekolahPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id)) notFound();
  return <SchoolPage id={Number(id)} />;
}
