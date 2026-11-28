# Kalerose Florist — Backend REST API

REST API berbasis **Node.js**, **Express.js**, dan **PostgreSQL** untuk sistem operasional, analitik dashboard admin (termasuk dukungan migrasi 1.949 transaksi historis), manajemen produk & workshop, serta orkestrasi AI RAG Floral Assistant.

## Tech Stack
- **Runtime & Framework:** Node.js (ESM), Express.js
- **Database:** PostgreSQL (`pg`)
- **Authentication:** JSON Web Token (`jsonwebtoken`) & `bcrypt` (RBAC: `admin` & `superadmin`)
- **Validation & ID:** Joi, `nanoid` / `crypto`
- **AI Integration:** Axios → FastAPI RAG Service

## Prasyarat
- Node.js v18+
- PostgreSQL v14+
- Layanan FastAPI AI Chatbot aktif di port `8000` (khusus fitur `/api/v1/ai/*`)

## Cara Setup & Menjalankan Lokal

1. **Install dependencies:**
   ```bash
   npm install