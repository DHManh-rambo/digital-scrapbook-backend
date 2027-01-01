import 'dotenv/config';
import { join } from 'path';
import { DataSource } from 'typeorm';

// This file is used by the TypeORM command line to run migrations
const app_data_source = new DataSource({
    type: 'mysql',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT ?? '3306', 10),
    username: process.env.DB_USER || 'scrapbook',
    password: process.env.DB_PASSWORD || 'scrapbook',
    database: process.env.DB_NAME || 'digital_scrapbook',
    charset: 'utf8mb4_unicode_ci',
    timezone: 'Z',
    synchronize: false,
    migrations: [join(__dirname, 'migrations', '*.{ts,js}')],
});

export default app_data_source;