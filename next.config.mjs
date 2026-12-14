/** @type {import('next').NextConfig} */
const CATALOGUE_PRIVE = [
  "./catalogue/_generateur/**",
  "./catalogue/*.md",
  "./catalogue/*.csv",
  "./catalogue/index.json",
  "./catalogue/etude-publique.json",
  "./catalogue/packs/*/rentabilite.json",
  "./catalogue/packs/*/controle-qualite.json",
  "./catalogue/packs/*/specifications.json",
  "./catalogue/packs/*/composition.json",
  "./catalogue/packs/*/*.md",
  "./catalogue/packs/*/sources/**",
  "./catalogue/packs/*/videos/**",
  "./catalogue/packs/*/images/manifest.json",
  "./tests/**",
];

const nextConfig = {
  // Le catalogue est lu au runtime (fs). On n'embarque que ce que les pages servent : pack.json, images SVG, guides PDF.
  // Coûts, marges, générateur, sources et scripts restent hors du déploiement.
  outputFileTracingExcludes: {
    "/packs": CATALOGUE_PRIVE,
    "/packs/**": CATALOGUE_PRIVE,
  },

  allowedDevOrigins: ["127.0.0.1", "localhost", "192.168.100.33"],

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options",    value: "nosniff" },
          { key: "X-Frame-Options",           value: "SAMEORIGIN" },
          { key: "Referrer-Policy",           value: "strict-origin-when-cross-origin" },
          { key: "X-DNS-Prefetch-Control",    value: "on" },
        ],
      },
      {
        source: "/_next/static/(.*)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
    ];
  },

  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "picsum.photos",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "fastly.picsum.photos",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        port: "",
        pathname: "/**",
      },
    ],
    localPatterns: [
      { pathname: "/uploads/**" },
    ],
  },
};

export default nextConfig;
