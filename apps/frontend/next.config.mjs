/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ['127.0.0.1', '192.168.100.30'],
  reactStrictMode: true,
  output: 'standalone',
};

export default nextConfig;
