/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ['127.0.0.1', '192.168.100.30'],
  reactStrictMode: true,
  output: 'standalone',
  // Browser kadang tetap meminta /favicon.ico walau halaman sudah memasang icon.svg.
  async rewrites() {
    return [{ source: '/favicon.ico', destination: '/icon.svg' }];
  },
};

export default nextConfig;
