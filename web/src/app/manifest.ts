import type { MetadataRoute } from "next";

/** Lets the web app be added to a phone's home screen and open without browser bars. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Hyalotech",
    short_name: "Hyalotech",
    description: "Farm management for Hyalosustainers",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f4f6fb",
    theme_color: "#0c1d4e",
    icons: [
      { src: "/brand/logo.png", sizes: "128x128", type: "image/png" },
      { src: "/brand/logo-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/logo-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
