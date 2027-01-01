import { MigrationInterface, QueryRunner } from 'typeorm';

export class create_otp_codes_table1798588800002 implements MigrationInterface {
    // Create the table that stores OTP codes
    public async up(query_runner: QueryRunner): Promise<void> {
        await query_runner.query(`
      CREATE TABLE otp_codes (
        id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        email      VARCHAR(255) NOT NULL,
        code_hash  VARCHAR(255) NOT NULL COMMENT 'Never store the real code',
        attempts   TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Number of wrong tries',
        purpose    ENUM('register', 'reset_password', 'change_password') NOT NULL,
        expires_at DATETIME NOT NULL,
        used_at    DATETIME NULL COMMENT 'Set when used or replaced by a new code',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Used for resend waiting time',
        PRIMARY KEY (id),
        KEY idx_otp_codes_lookup (email, purpose, created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    }

    // Undo the change
    public async down(query_runner: QueryRunner): Promise<void> {
        await query_runner.query('DROP TABLE otp_codes');
    }
}