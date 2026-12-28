import { registerAs } from '@nestjs/config';

export default registerAs('database', () => ({
    type: 'mysql' as const,
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT ?? '3306', 10),
    username: process.env.DB_USER || 'scrapbook',
    password: process.env.DB_PASSWORD || 'scrapbook',
    database: process.env.DB_NAME || 'digital_scrapbook',
    charset: 'utf8mb4_unicode_ci',
    timezone: '+07:00',
    autoLoadEntities: true,
    synchronize: process.env.NODE_ENV !== 'production',
    logging: ['error', 'warn'] as const,
}));