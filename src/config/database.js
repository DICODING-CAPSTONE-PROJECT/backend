import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

function isLocalOrInternalHost(hostname = '') {
    const host = hostname.toLowerCase();
    return (
        !host ||
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host === '[::1]' ||
        host.endsWith('.internal') ||
        !host.includes('.')
    );
}

function shouldUseSsl(connectionString, host) {
    const envSsl = process.env.DB_SSL?.trim().toLowerCase();
    if (envSsl === 'true') return true;
    if (envSsl === 'false') return false;

    if (connectionString) {
        try {
            const url = new URL(connectionString);
            const sslMode = url.searchParams.get('sslmode')?.toLowerCase();
            if (sslMode === 'disable') return false;
            if (sslMode) return true;
            return !isLocalOrInternalHost(url.hostname);
        } catch {
            return false;
        }
    }

    return !isLocalOrInternalHost(host);
}

const connectionString = process.env.DATABASE_URL?.trim();
const host = process.env.DB_HOST || '127.0.0.1';
const useSsl = shouldUseSsl(connectionString, host);

const poolConfig = connectionString
    ? {
          connectionString,
          max: 10,
          ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      }
    : {
          host,
          port: Number(process.env.DB_PORT) || 5432,
          user: process.env.DB_USER || 'postgres',
          password: process.env.DB_PASSWORD || '',
          database: process.env.DB_NAME || 'kalerose_db',
          max: 10,
          ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      };

const db = new Pool(poolConfig);

export default db;