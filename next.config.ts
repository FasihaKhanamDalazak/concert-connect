import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  // Swagger UI assets are read from node_modules at runtime; make sure the deployment includes them.
  outputFileTracingIncludes: {
    "/api/docs/[asset]": [
      "./node_modules/swagger-ui-dist/swagger-ui.css",
      "./node_modules/swagger-ui-dist/swagger-ui-bundle.js",
    ],
  },
};

export default nextConfig;
