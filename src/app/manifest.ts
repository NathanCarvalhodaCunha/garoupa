import type { MetadataRoute } from "next";

/** Deixa pôr o Garoupa na tela inicial do celular e abrir sem a barra do navegador. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Garoupa",
    short_name: "Garoupa",
    description: "Controle financeiro pessoal de código aberto.",
    lang: "pt-BR",
    start_url: "/painel",
    display: "standalone",
    background_color: "#dbe8ed",
    theme_color: "#dbe8ed",
    categories: ["finance"],
    icons: [
      { src: "/icones/garoupa-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icones/garoupa-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icones/garoupa-recorte.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
