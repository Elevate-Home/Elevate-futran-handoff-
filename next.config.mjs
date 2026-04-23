/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  // Next.js defaults Server Actions to a 1MB body limit, which causes phone
  // photos (3-5MB) to be rejected with a generic "unexpected response" error.
  // We also compress client-side, but this raises the ceiling as a safety net.
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
}

export default nextConfig
