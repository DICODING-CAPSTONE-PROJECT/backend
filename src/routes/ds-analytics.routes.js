import express from "express";
import fs from "node:fs";
import path from "node:path";

const router = express.Router();
const processedDir = path.resolve(process.cwd(), "data", "processed");

// 1. Endpoint Business Intelligence
router.get("/bi", (req, res) => {
  try {
    const filePath = path.join(processedDir, "analytics", "business_intelligence_v1.json");
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "File business_intelligence_v1.json belum tersedia." });
    }
    const payload = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    return res.json(payload);
  } catch (err) {
    return res.status(500).json({ error: "Gagal membaca data Business Intelligence." });
  }
});

// 2. Endpoint Katalog Produk DS (langsung dari folder snapshots/)
router.get("/catalog", (req, res) => {
  try {
    const snapshotsDir = path.join(processedDir, "catalog", "snapshots");
    const directPath = path.join(snapshotsDir, "catalog_dashboard_v1.json");
    const activePath = path.join(processedDir, "catalog", "active");

    // Cek jika langsung berada di folder snapshots/, jika tidak cek subfolder active
    const filePath = fs.existsSync(directPath)
      ? directPath
      : path.join(snapshotsDir, fs.readFileSync(activePath, "utf-8").trim(), "catalog_dashboard_v1.json");

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "File catalog_dashboard_v1.json tidak ditemukan." });
    }

    const payload = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    return res.json(payload);
  } catch (err) {
    return res.status(500).json({ error: "Gagal membaca data katalog DS." });
  }
});

// 3. Endpoint Foto Produk Katalog DS (mendukung /images/<snapshot>/<kategori>/<file.jpg>)
router.get("/catalog/images/*", (req, res) => {
  const relPath = req.params[0] || "";
  if (!relPath || relPath.includes("..") || !/^[a-zA-Z0-9._/-]+$/.test(relPath)) {
    return res.status(400).json({ error: "Path foto tidak valid." });
  }

  const dataDir = path.resolve(process.cwd(), "data");
  const parts = relPath.split("/");
  const fileName = parts[parts.length - 1];
  const categoryFolder = parts.length >= 2 ? parts[parts.length - 2] : "";

  const candidates = [
    path.join(processedDir, "catalog", "snapshots", relPath),
    path.join(processedDir, "catalog", "snapshots", "images", relPath),
    categoryFolder ? path.join(processedDir, "catalog", "snapshots", "images", categoryFolder, fileName) : null,
    path.join(processedDir, "catalog", "snapshots", "images", fileName),
    path.join(processedDir, "catalog", relPath),
    path.join(dataDir, "catalog", relPath),
    path.join(dataDir, "raw", relPath),
  ].filter(Boolean);

  const imgPath = candidates.find((p) => fs.existsSync(p));

  if (!imgPath) {
    return res.status(404).json({ error: "Foto tidak ditemukan.", relPath, tried: candidates[0] });
  }

  const ext = path.extname(imgPath).toLowerCase();
  const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";

  res.setHeader("Content-Type", mime);
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  return res.sendFile(imgPath);
});

export default router;