import type { Metadata } from "next";
import { ProfilePage } from "@/screens/ProfilePage";

export const metadata: Metadata = { title: "Profil" };

export default function ProfilPage() {
  return <ProfilePage />;
}
