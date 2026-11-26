import express from 'express';
import {
    getEvents, createEvent, updateEvent, deleteEvent,
    getParticipants, registerParticipant, updatePaymentStatus, deleteParticipant
} from '../controllers/eventController.js';
import { verifyAdmin } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Publik (untuk pengunjung website melihat jadwal & mendaftar)
router.get('/', getEvents);
router.post('/participants', registerParticipant);

// Admin (mengelola event & peserta)
router.post('/', verifyAdmin, createEvent);
router.put('/:id', verifyAdmin, updateEvent);
router.delete('/:id', verifyAdmin, deleteEvent);

router.get('/participants', verifyAdmin, getParticipants);
router.put('/participants/:id/payment', verifyAdmin, updatePaymentStatus);
router.delete('/participants/:id', verifyAdmin, deleteParticipant);

export default router;