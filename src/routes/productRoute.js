import express from 'express';
import { getProducts, createProduct, updateProduct, updateProductStock, deleteProduct } from '../controllers/productController.js';
import { verifyAdmin } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Publik (untuk katalog di halaman user)
router.get('/', getProducts);

// Admin (CRUD produk & toggle stok harian)
router.post('/', verifyAdmin, createProduct);
router.put('/:id', verifyAdmin, updateProduct);
router.put('/:id/stock', verifyAdmin, updateProductStock);
router.delete('/:id', verifyAdmin, deleteProduct);

export default router;