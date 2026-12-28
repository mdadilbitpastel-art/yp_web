import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // react-pdf (pdfjs-dist) optionally requires the native `canvas` module for
  // Node-side rendering; we only render PDFs client-side, so mark it external
  // to keep the bundler from trying to resolve it.
  //
  // `pdf-parse` is a Node-only library used by the /api/cv-extract route to
  // turn an uploaded CV PDF into plain text. Marking it external stops the
  // bundler from trying to statically inline its internals (which reference a
  // debug-only test PDF) so it loads at runtime on the Node.js server.
  allowedDevOrigins: ['*.trycloudflare.com'],
  serverExternalPackages: ["canvas", "pdf-parse"],
  // Production sits behind Google Cloud CDN (load balancer yp-lb, backend
  // service yp-web-backend) with "Dynamic compression: Automatic". Only ONE
  // layer may compress: when Next.js also gzipped, the CDN stored some files
  // as a gzip body with the uncompressed Content-Length, and browsers with an
  // empty cache hung on them (2026-12-15, header icons blank in incognito).
  // So Next.js sends uncompressed responses and the CDN compresses them.
  // Local `next dev` / `next start` without the CDN will be uncompressed — fine.
  compress: false,
  // Server Actions reject request bodies over 1 MB by DEFAULT. The resume upload
  // is a multipart Server Action (update-profile, see src/app/actions/profile.ts)
  // and the app allows CVs up to 5 MB (RESUME_MAX_SIZE_BYTES). Without this, a CV
  // over 1 MB fails with "Body exceeded 1 MB limit" → 500 (shown as the minified
  // React #441 in production). Raise it to comfortably fit a full 5 MB CV plus
  // multipart overhead and the other profile fields sent alongside it.
  experimental: {
    serverActions: {
      bodySizeLimit: "8mb",
    },
  },
  images: {
    // domains: ["34.41.203.136", "34.42.218.255"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "youngprofessionals.global",
      },
      {
        protocol: "https",
        hostname: "admin.youngprofessionals.global",
      },
      {
        protocol: "https",
        hostname: "storage.googleapis.com",
      }
    ]
  },
  async headers() {
    return [
      {
        // Universal Links / App Links association files live in
        // public/.well-known/. `assetlinks.json` gets application/json from its
        // extension, but Apple's file is deliberately extension-less, so the
        // static handler can't infer a MIME type for it — iOS rejects the
        // association unless it is served as application/json. Setting it here
        // works because `send` leaves Content-Type alone when it's already set.
        source: "/.well-known/apple-app-site-association",
        headers: [{ key: "Content-Type", value: "application/json" }],
      },
    ];
  },
};

export default nextConfig;
