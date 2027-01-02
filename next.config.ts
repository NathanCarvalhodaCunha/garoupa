import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";

const csp = [
  "default-src 'self'",
  // O Next injeta scripts embutidos para enviar a página aos poucos; sem eles nada carrega.
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${dev ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // O botão flutuante do modo de desenvolvimento cobria a barra de baixo no celular. Os erros continuam aparecendo.
  devIndicators: false,
  // Só a foto de quem criou o Garoupa. O servidor busca e entrega, e o navegador de quem visita não fala com o GitHub.
  images: { remotePatterns: [new URL("https://avatars.githubusercontent.com/u/163904847")], minimumCacheTTL: 86400 },
  // Um extrato longo e uma cópia completa passam do limite padrão de 1 MB.
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  serverExternalPackages: ["@electric-sql/pglite"],
  // As migrações são lidas do disco ao conectar no banco embutido.
  outputFileTracingIncludes: { "/**": ["./drizzle/**"] },
  output: process.env.GAROUPA_STANDALONE ? "standalone" : undefined,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
      ],
    },
  ],
};

export default nextConfig;
