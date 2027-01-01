import { MigrationInterface, QueryRunner } from 'typeorm';

export class create_users_table1798588800000 implements MigrationInterface {
    // Create the table
    public async up(query_runner: QueryRunner): Promise<void> {
        await query_runner.query(`
      CREATE TABLE users (
        id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        email            VARCHAR(255) NOT NULL,
        password_hash    VARCHAR(255) NULL COMMENT 'NULL if the user only uses Google',
        name             VARCHAR(100) NOT NULL,
        phone            VARCHAR(20) NULL,
        date_of_birth    DATE NULL,
        gender           ENUM('male', 'female', 'other') NULL,
        avatar_url       VARCHAR(500) NULL,
        avatar_public_id VARCHAR(255) NULL COMMENT 'Used to delete old image on Cloudinary',
        role             ENUM('user', 'admin') NOT NULL DEFAULT 'user',
        status           ENUM('active', 'locked') NOT NULL DEFAULT 'locked',
        activated_at     DATETIME NULL COMMENT 'NULL means registration is not finished',
        language         VARCHAR(10) NOT NULL DEFAULT 'vi',
        theme            ENUM('light', 'dark', 'system') NOT NULL DEFAULT 'system',
        settings         JSON NULL COMMENT 'Privacy and other options',
        created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_users_email (email)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    }

    // Undo the change
    public async down(query_runner: QueryRunner): Promise<void> {
        await query_runner.query('DROP TABLE users');
    }
}