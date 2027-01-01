import { MigrationInterface, QueryRunner } from 'typeorm';

export class create_refresh_tokens_table1798588800003 implements MigrationInterface {
    // Create the table that stores login sessions
    public async up(query_runner: QueryRunner): Promise<void> {
        await query_runner.query(`
      CREATE TABLE refresh_tokens (
        id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id    BIGINT UNSIGNED NOT NULL,
        token_hash VARCHAR(255) NOT NULL COMMENT 'Never store the real token',
        expires_at DATETIME NOT NULL,
        revoked_at DATETIME NULL COMMENT 'Set when the user logs out',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_refresh_tokens_token_hash (token_hash),
        CONSTRAINT fk_refresh_tokens_user
          FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    }

    // Undo the change
    public async down(query_runner: QueryRunner): Promise<void> {
        await query_runner.query('DROP TABLE refresh_tokens');
    }
}