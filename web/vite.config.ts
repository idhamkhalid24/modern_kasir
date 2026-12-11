import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";

function generateVersionManifestPlugin(): Plugin {
  return {
    name: "generate-version-manifest",
    writeBundle(options) {
      const outDir = options.dir || path.resolve(__dirname, "dist");
      const releaseCfgPath = path.resolve(__dirname, "public/app-release.json");
      let releaseInfo = {
        latestAndroidVersionCode: 1,
        minAndroidVersionCode: 1,
        latestAndroidVersionName: "1.0.0",
        forceUpdate: false,
        apkDownloadUrl: "https://github.com/idhamkhalid24/modern_kasir/releases/latest/download/app-release.apk",
        changelog: "Rilis awal KasirKU"
      };
      if (fs.existsSync(releaseCfgPath)) {
        try {
          releaseInfo = { ...releaseInfo, ...JSON.parse(fs.readFileSync(releaseCfgPath, "utf8")) };
        } catch {
          // keep fallback
        }
      }

      const webVersion =
        process.env.GITHUB_SHA?.slice(0, 8) ||
        `build-${new Date().toISOString().replace(/[:.]/g, "-")}`;

      const manifest = {
        webVersion,
        buildTime: new Date().toISOString(),
        ...releaseInfo
      };

      fs.writeFileSync(path.join(outDir, "version.json"), JSON.stringify(manifest, null, 2), "utf8");
    }
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), generateVersionManifestPlugin()],
  build: {
    outDir: "dist",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom"],
          supabase: ["@supabase/supabase-js"],
          scanner: ["html5-qrcode"],
        },
      },
    },
  },
});
