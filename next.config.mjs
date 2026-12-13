/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Gera somente arquivos estáticos (pasta out/). Na Vercel o site é servido sem funções de servidor,
  // o que mantém o uso bem abaixo dos limites do plano gratuito.
  output: "export",
  images: { unoptimized: true },
};

export default nextConfig;
