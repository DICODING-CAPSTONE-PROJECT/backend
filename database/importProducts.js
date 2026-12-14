import 'dotenv/config';
import fs from 'fs/promises';
import path from 'path';
import db from '../src/config/database.js';

// Default mengarah ke folder kalerose-catalog-extraction yang sejajar dengan kalerose_backend
const EXTRACTION_DIR = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(process.cwd(), '..', 'kalerose-catalog-extraction');

const CSV_PATH = path.join(EXTRACTION_DIR, 'outputs', 'handover', 'product_master.csv');
const SOURCE_IMAGES_DIR = path.join(EXTRACTION_DIR, 'data', 'interim', 'images');
const TARGET_IMAGES_DIR = path.join(process.cwd(), 'public', 'images', 'products');

/**
 * Parser CSV standar RFC-4180 (mendukung koma & tanda kutip di dalam kolom)
 */
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        row.push(field);
        field = '';
      } else if (char === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (char === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += char;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const [headers, ...dataRows] = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  return dataRows.map((cells) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h.trim()] = (cells[idx] ?? '').trim();
    });
    return obj;
  });
}

function normalizeImageUrl(imageFile) {
  if (!imageFile) return null;
  const cleaned = imageFile
    .replace(/\\/g, '/')
    .replace(/^data\/interim\/images\//, '');
  return `/images/products/${cleaned}`;
}

function parsePrice(priceStr) {
  if (!priceStr) return null;
  const num = Number(priceStr);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num);
}

async function syncImages() {
  try {
    await fs.access(SOURCE_IMAGES_DIR);
    await fs.mkdir(TARGET_IMAGES_DIR, { recursive: true });
    await fs.cp(SOURCE_IMAGES_DIR, TARGET_IMAGES_DIR, { recursive: true, force: true });
    console.log(`1. Aset gambar disalin ke: ${TARGET_IMAGES_DIR}`);
  } catch (err) {
    console.warn(`Peringatan: folder gambar tidak ditemukan di ${SOURCE_IMAGES_DIR} (${err.message})`);
  }
}

async function run() {
  try {
    console.log(`Membaca katalog dari: ${CSV_PATH}`);

    // Pastikan struktur kolom siap
    await db.query(`ALTER TABLE products ALTER COLUMN price DROP NOT NULL`);
    await db.query(`
      ALTER TABLE products
        ADD COLUMN IF NOT EXISTS sku VARCHAR(50),
        ADD COLUMN IF NOT EXISTS collection VARCHAR(100),
        ADD COLUMN IF NOT EXISTS price_status VARCHAR(50) DEFAULT 'ok',
        ADD COLUMN IF NOT EXISTS validation_status VARCHAR(50) DEFAULT 'candidate',
        ADD COLUMN IF NOT EXISTS review_reasons TEXT
    `);

    await syncImages();

    const csvRaw = await fs.readFile(CSV_PATH, 'utf-8');
    const records = parseCSV(csvRaw);

    let imported = 0;
    let nullPriceCount = 0;

    for (const item of records) {
      const id = item.product_id;
      const name = item.name_std || item.name_raw;
      const category = item.product_type; // fresh_flower | artificial_flower | special_arrangement
      const collection = item.collection || null;
      const price = parsePrice(item.price_idr);
      const priceStatus = item.price_status || (price === null ? 'missing_in_source' : 'ok');
      const imageUrl = normalizeImageUrl(item.image_file);
      const validationStatus = item.validation_status || 'candidate';
      const reviewReasons = item.review_reasons || null;

      if (price === null) nullPriceCount++;

      await db.query(
        `INSERT INTO products (
            id, sku, name, category, collection, price, price_status,
            stock_status, image_url, validation_status, review_reasons
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'Available', $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET
            sku = EXCLUDED.sku,
            name = EXCLUDED.name,
            category = EXCLUDED.category,
            collection = EXCLUDED.collection,
            price = EXCLUDED.price,
            price_status = EXCLUDED.price_status,
            image_url = EXCLUDED.image_url,
            validation_status = EXCLUDED.validation_status,
            review_reasons = EXCLUDED.review_reasons`,
        [
          id,
          id,
          name,
          category,
          collection,
          price,
          priceStatus,
          imageUrl,
          validationStatus,
          reviewReasons,
        ]
      );

      imported++;
    }

    console.log(`2. Berhasil mengimpor/update ${imported} produk ke PostgreSQL.`);
    console.log(`3. Produk dengan harga NULL (belum dikonfirmasi): ${nullPriceCount}`);
  } catch (err) {
    console.error('Gagal mengimpor produk:', err.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}

run();