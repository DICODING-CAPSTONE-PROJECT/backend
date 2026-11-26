import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import routes from './routes/index.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware Global
app.use(cors());
app.use(express.json());

// Cek status server
app.get('/', (req, res) => {
    res.json({ status: 'success', message: 'Kalerose Florist API v1 is running.' });
});

// Daftarkan seluruh API Route
app.use('/api/v1', routes);

// Global Error Handler (jika ada route tidak ditemukan)
app.use((req, res) => {
    res.status(404).json({ status: 'error', message: 'Endpoint tidak ditemukan.' });
});

app.listen(PORT, () => {
    console.log(`Server berjalan di http://localhost:${PORT}`);
});