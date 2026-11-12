import type { MetadataRoute } from "next";

/** PWA: "Adicionar à tela inicial" abre o Sobra como app, sem a barra do navegador. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Sobra",
    short_name: "Sobra",
    description: "Quanto sobrou este mês?",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#000000", // tela de abertura combina com o ícone (S branco no preto)
    theme_color: "#F6F1E8",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
