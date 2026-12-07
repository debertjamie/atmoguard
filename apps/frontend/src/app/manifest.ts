import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AtmoGuard",
    short_name: "AtmoGuard",
    description: "Cek udara sebelum keluar rumah",
    lang: "id",
    start_url: "/beranda",
    display: "standalone",
    background_color: "#eef7fb",
    theme_color: "#eef7fb",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
