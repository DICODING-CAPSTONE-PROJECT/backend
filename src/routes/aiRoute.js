import express from 'express';
import {
    sendChat,
    getChatSession,
    resetChatSession,
    checkAiHealth
} from '../controllers/aiController.js';

const router = express.Router();

router.post('/chat', sendChat);
router.get('/sessions/:sessionId', getChatSession);
router.delete('/sessions/:sessionId', resetChatSession);
router.get('/health', checkAiHealth);

export default router;