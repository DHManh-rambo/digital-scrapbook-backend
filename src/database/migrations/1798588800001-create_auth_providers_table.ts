import { MigrationInterface, QueryRunner } from 'typeorm';

export class create_auth_providers_table1798588800001 implements MigrationInterface {
    // Create the table that links users with Google accounts
    public async up(query_runner: QueryRunner): Promise<void> {
        await query_runner.query(`
      CREATE TABLE auth_providers (
        id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id      BIGINT UNSIGNED NOT NULL,
        provider     ENUM('google') NOT NULL,
        provider_uid VARCHAR(255) NOT NULL COMMENT 'User ID given by the provider',
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_auth_providers_provider_uid (provider, provider_uid),
        UNIQUE KEY uq_auth_providers_user_provider (user_id, provider),
        CONSTRAINT fk_auth_providers_user
          FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    }

    // Undo the change
    public async down(query_runner: QueryRunner): Promise<void> {
        await query_runner.query('DROP TABLE auth_providers');
    }
}