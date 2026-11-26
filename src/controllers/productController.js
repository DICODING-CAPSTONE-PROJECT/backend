import Joi from 'joi';
import db from '../config/database.js';

const productSchema = Joi.object({
    sku: Joi.string().max(50).required(),
    name: Joi.string().min(2).max(150).required(),
    category: Joi.string().valid('Bouquet', 'Arrangement', 'Custom').required(),
    occasion: Joi.string().max(50).required(),
    price: Joi.number().min(0).required(),
    stock_status: Joi.string().valid('Available', 'Sold Out Today').default('Available'),
    description: Joi.string().allow('', null),
    image_url: Joi.string().uri().allow('', null)
});

export const getProducts = async (req, res) => {
    try {
        const [products] = await db.query('SELECT * FROM products ORDER BY created_at DESC');
        return res.json({ status: 'success', data: products });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal memuat katalog produk.' });
    }
};

export const createProduct = async (req, res) => {
    const { error, value } = productSchema.validate(req.body);
    if (error) return res.status(400).json({ status: 'error', message: error.details[0].message });

    const { sku, name, category, occasion, price, stock_status, description, image_url } = value;
    try {
        await db.query(
            'INSERT INTO products (sku, name, category, occasion, price, stock_status, description, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [sku, name, category, occasion, price, stock_status, description || null, image_url || null]
        );
        return res.status(201).json({ status: 'success', message: 'Produk berhasil ditambahkan.' });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ status: 'error', message: 'SKU produk sudah digunakan.' });
        }
        return res.status(500).json({ status: 'error', message: 'Gagal menambah produk.' });
    }
};

export const updateProduct = async (req, res) => {
    const { error, value } = productSchema.validate(req.body);
    if (error) return res.status(400).json({ status: 'error', message: error.details[0].message });

    const { sku, name, category, occasion, price, stock_status, description, image_url } = value;
    try {
        const [result] = await db.query(
            'UPDATE products SET sku=?, name=?, category=?, occasion=?, price=?, stock_status=?, description=?, image_url=? WHERE id=?',
            [sku, name, category, occasion, price, stock_status, description || null, image_url || null, req.params.id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ status: 'error', message: 'Produk tidak ditemukan.' });
        return res.json({ status: 'success', message: 'Produk berhasil diperbarui.' });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal memperbarui produk.' });
    }
};

export const updateProductStock = async (req, res) => {
    const { stock_status } = req.body;
    if (!['Available', 'Sold Out Today'].includes(stock_status)) {
        return res.status(400).json({ status: 'error', message: 'Status stok tidak valid.' });
    }

    try {
        const [result] = await db.query('UPDATE products SET stock_status = ? WHERE id = ?', [stock_status, req.params.id]);
        if (result.affectedRows === 0) return res.status(404).json({ status: 'error', message: 'Produk tidak ditemukan.' });
        return res.json({ status: 'success', message: 'Status stok berhasil diperbarui.' });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal mengubah status stok.' });
    }
};

export const deleteProduct = async (req, res) => {
    try {
        const [result] = await db.query('DELETE FROM products WHERE id = ?', [req.params.id]);
        if (result.affectedRows === 0) return res.status(404).json({ status: 'error', message: 'Produk tidak ditemukan.' });
        return res.json({ status: 'success', message: 'Produk berhasil dihapus.' });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal menghapus produk.' });
    }
};