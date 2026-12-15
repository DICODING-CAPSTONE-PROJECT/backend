import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import routes from './routes/index.js';
import dsAnalyticsRoutes from './routes/ds-analytics.routes.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware Global
app.use(cors());
app.use(express.json());

// Sajikan file gambar statis
app.use('/images', express.static(path.join(__dirname, '../public/images')));

// Cek status server
app.get('/', (req, res) => {
    res.json({ status: 'success', message: 'Kalerose Florist API v1 is running.' });
});

// Daftarkan seluruh API Route (HARUS sebelum handler 404)
app.use('/api/v1/ds', dsAnalyticsRoutes);
app.use('/api/v1', routes);

// Global Error Handler (jika ada route tidak ditemukan)
app.use((req, res) => {
    res.status(404).json({ status: 'error', message: 'Endpoint tidak ditemukan.' });
});

// Jalankan app.listen hanya di lokal, bukan saat di-deploy ke Vercel
if (!process.env.VERCEL) {
    app.listen(PORT, () => {
        console.log(`Server berjalan di http://localhost:${PORT}`);
    });
}

export default app;