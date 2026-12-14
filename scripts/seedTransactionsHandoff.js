import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import db from '../src/config/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CSV_PATH = path.resolve(__dirname, '../seeds/transactions_handoff.csv');
const DATA_SOURCE = 'historical_pdf';
const ID_PREFIX = 'hist-';

const parseCsvLine = (line) => {
    const result = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i += 1;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (ch === ',' && !inQuotes) {
            result.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    result.push(current.trim());
    return result;
};

const readCsv = (filePath) => {
    const content = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
    const lines = content.split(/\r?\n/).filter((line) => line.trim() !== '');
    if (lines.length < 2) return [];

    const headers = parseCsvLine(lines[0]);
    return lines.slice(1).map((line) => {
        const values = parseCsvLine(line);
        const row = {};
        headers.forEach((header, idx) => {
            row[header] = values[idx] ?? '';
        });
        return row;
    });
};

const cleanHistoricalData = async (client) => {
    const itemRes = await client.query("DELETE FROM order_items WHERE id LIKE 'itm-hist-%'");
    const orderRes = await client.query("DELETE FROM orders WHERE id LIKE 'hist-%'");
    console.log(`Terhapus: ${orderRes.rowCount} orders dan ${itemRes.rowCount} order_items historis.`);
};

const seedTransactionsHandoff = async () => {
    const isCleanMode = process.argv.includes('--clean');
    const client = await db.connect();

    try {
        await client.query('BEGIN');

        if (isCleanMode) {
            await cleanHistoricalData(client);
            await client.query('COMMIT');
            return;
        }

        if (!fs.existsSync(CSV_PATH)) {
            throw new Error(`File CSV tidak ditemukan di: ${CSV_PATH}`);
        }

        const rows = readCsv(CSV_PATH);
        let insertedOrders = 0;
        let insertedItems = 0;

        for (const row of rows) {
            const txId = row.transaction_id;
            const orderId = `${ID_PREFIX}${txId}`;
            const itemId = `itm-${ID_PREFIX}${txId}`;

            const orderDate = row.order_date || null;
            const dateQuality = row.date_quality || 'not_recorded';
            const flowerType = row.flower_type ? row.flower_type.trim() : null;

            const flowerPrice = Math.round(Number(row.flower_price));
            const shippingFee = Math.round(Number(row.shipping_cost));
            const totalPrice = Math.round(Number(row.total_amount));

            const notes = `Batch ${row.source_batch} | ${row.source_group} P${row.source_page} R${row.source_row} | ${row.record_status}`;

            const orderRes = await client.query(
                `INSERT INTO orders (
                    id, admin_id, customer_name, whatsapp, order_date,
                    date_quality, shipping_fee, total_price, status,
                    notes, data_source, is_historical
                 ) VALUES ($1, NULL, NULL, NULL, $2, $3, $4, $5, 'completed', $6, $7, TRUE)
                 ON CONFLICT (id) DO NOTHING`,
                [
                    orderId,
                    orderDate,
                    dateQuality,
                    shippingFee,
                    totalPrice,
                    notes,
                    DATA_SOURCE
                ]
            );

            if (orderRes.rowCount > 0) {
                insertedOrders += 1;
            }

            const itemRes = await client.query(
                `INSERT INTO order_items (
                    id, order_id, product_id, product_name_snapshot, quantity, price_at_purchase
                 ) VALUES ($1, $2, NULL, $3, 1, $4)
                 ON CONFLICT (id) DO NOTHING`,
                [itemId, orderId, flowerType, flowerPrice]
            );

            if (itemRes.rowCount > 0) {
                insertedItems += 1;
            }
        }

        await client.query('COMMIT');
        console.log(`Seed selesai: ${insertedOrders} orders dan ${insertedItems} order_items masuk ke kalerose_db.`);
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Gagal menjalankan seedTransactionsHandoff:', err.message);
        process.exitCode = 1;
    } finally {
        client.release();
        await db.end();
    }
};

seedTransactionsHandoff();