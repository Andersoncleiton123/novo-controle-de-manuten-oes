/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Gera somente arquivos estáticos (pasta out/) para hospedagem gratuita no Cloudflare Pages.
  output: "export",
  images: { unoptimized: true },
};

export default nextConfig;
