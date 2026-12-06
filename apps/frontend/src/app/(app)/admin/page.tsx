import type { Metadata } from "next";
import { AdminPage } from "@/screens/AdminPage";

export const metadata: Metadata = { title: "Panel Admin" };

export default function AdminRoute() {
  return <AdminPage />;
}
