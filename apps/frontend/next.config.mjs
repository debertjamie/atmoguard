/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  allowedDevOrigins: ['127.0.0.1', '192.168.100.30'],
  reactStrictMode: true,
};

export default nextConfig;
