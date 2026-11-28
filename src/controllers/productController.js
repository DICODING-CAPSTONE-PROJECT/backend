import Joi from 'joi';
import { nanoid } from 'nanoid';
import db from '../config/database.js';

const productSchema = Joi.object({
    sku: Joi.string().max(50).required(),
    name: Joi.string().min(2).max(150).required(),
    category: Joi.string().min(2).max(50).required(),
    occasion: Joi.string().max(100).required(),
    price: Joi.number().integer().min(0).required(),
    stock: Joi.number().integer().min(0).default(0),
    stock_status: Joi.string().valid('Available', 'Sold Out Today').default('Available'),
    tags: Joi.string().allow('', null),
    description: Joi.string().allow('', null),
    image_url: Joi.string().uri().allow('', null)
});

export const getProducts = async (req, res) => {
    try {
        const { rows } = await db.query('SELECT * FROM products ORDER BY created_at DESC');
        return res.json({ status: 'success', data: rows });
    } catch (err) {
        console.error('getProducts error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat katalog produk.' });
    }
};

export const createProduct = async (req, res) => {
    const { error, value } = productSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ status: 'error', message: error.details[0].message });
    }

    const { sku, name, category, occasion, price, stock, stock_status, tags, description, image_url } = value;
    const id = `prd-${nanoid(10)}`;

    try {
        const { rows } = await db.query(
            `INSERT INTO products (
                id, sku, name, category, occasion, price, stock, stock_status, tags, description, image_url
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             RETURNING *`,
            [
                id,
                sku,
                name,
                category,
                occasion,
                price,
                stock,
                stock_status,
                tags || null,
                description || null,
                image_url || null
            ]
        );
        return res.status(201).json({
            status: 'success',
            message: 'Produk berhasil ditambahkan.',
            data: rows[0]
        });
    } catch (err) {
        if (err.code === '23505') {
            return res.status(409).json({ status: 'error', message: 'SKU produk sudah digunakan.' });
        }
        console.error('createProduct error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal menambah produk.' });
    }
};

export const updateProduct = async (req, res) => {
    const { error, value } = productSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ status: 'error', message: error.details[0].message });
    }

    const { sku, name, category, occasion, price, stock, stock_status, tags, description, image_url } = value;

    try {
        const { rows, rowCount } = await db.query(
            `UPDATE products
             SET sku = $1,
                 name = $2,
                 category = $3,
                 occasion = $4,
                 price = $5,
                 stock = $6,
                 stock_status = $7,
                 tags = $8,
                 description = $9,
                 image_url = $10,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $11
             RETURNING *`,
            [
                sku,
                name,
                category,
                occasion,
                price,
                stock,
                stock_status,
                tags || null,
                description || null,
                image_url || null,
                req.params.id
            ]
        );

        if (rowCount === 0) {
            return res.status(404).json({ status: 'error', message: 'Produk tidak ditemukan.' });
        }

        return res.json({
            status: 'success',
            message: 'Produk berhasil diperbarui.',
            data: rows[0]
        });
    } catch (err) {
        if (err.code === '23505') {
            return res.status(409).json({ status: 'error', message: 'SKU produk sudah digunakan.' });
        }
        console.error('updateProduct error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memperbarui produk.' });
    }
};

export const updateProductStock = async (req, res) => {
    const { stock_status } = req.body;
    if (!['Available', 'Sold Out Today'].includes(stock_status)) {
        return res.status(400).json({ status: 'error', message: 'Status stok tidak valid.' });
    }

    try {
        const result = await db.query(
            `UPDATE products
             SET stock_status = $1, updated_at = CURRENT_TIMESTAMP
             WHERE id = $2`,
            [stock_status, req.params.id]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({ status: 'error', message: 'Produk tidak ditemukan.' });
        }

        return res.json({ status: 'success', message: 'Status stok berhasil diperbarui.' });
    } catch (err) {
        console.error('updateProductStock error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal mengubah status stok.' });
    }
};

export const deleteProduct = async (req, res) => {
    try {
        const result = await db.query('DELETE FROM products WHERE id = $1', [req.params.id]);
        if (result.rowCount === 0) {
            return res.status(404).json({ status: 'error', message: 'Produk tidak ditemukan.' });
        }
        return res.json({ status: 'success', message: 'Produk berhasil dihapus.' });
    } catch (err) {
        console.error('deleteProduct error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal menghapus produk.' });
    }
};