import type { TypeOrmModuleOptions } from '@nestjs/typeorm';

export const getDatabaseConfig = (): TypeOrmModuleOptions => ({
    type: 'mysql' as const,
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT ?? '3306', 10),
    username: process.env.DB_USER || 'scrapbook',
    password: process.env.DB_PASSWORD || 'scrapbook',
    database: process.env.DB_NAME || 'digital_scrapbook',
    charset: 'utf8mb4_unicode_ci',
    // Read and write time as UTC
    timezone: 'Z',
    autoLoadEntities: true,
    // Only migrations can change tables
    synchronize: false,
    logging: ['error', 'warn'],
});
