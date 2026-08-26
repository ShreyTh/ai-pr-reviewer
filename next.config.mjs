/** @type {import('next').NextConfig} */
const nextConfig = {
  // @google/genai pulls in google-auth-library (for GCP service-account auth,
  // unused here since we authenticate with a plain API key) whose gaxios
  // dependency has an optional https-proxy-agent require that webpack can't
  // statically resolve. Treating it as an external server package skips
  // webpack bundling and lets Node's own require() handle it at runtime.
  experimental: {
    serverComponentsExternalPackages: ["@google/genai"],
  },
};

export default nextConfig;
