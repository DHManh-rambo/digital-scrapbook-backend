import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { OAuth2Client } from 'google-auth-library';
import { createHash } from 'crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { mail_service } from '../src/modules/mail/mail.service';

const base_database_name = process.env.DB_NAME || 'digital_scrapbook';
const default_test_database_name = base_database_name.endsWith('_e2e')
    ? base_database_name
    : `${base_database_name}_e2e`;
const test_database_name = process.env.TEST_DB_NAME || default_test_database_name;

if (!test_database_name.endsWith('_e2e')) {
    throw new Error(`Test database name must end with "_e2e", received "${test_database_name}"`);
}

// Set DB_NAME before loading AppModule
process.env.DB_NAME = test_database_name;

type sent_otp_record = {
    email: string;
    code: string;
};

function assert_safe_test_database(database_name: unknown): void {
    if (typeof database_name !== 'string' || !database_name.endsWith('_e2e')) {
        throw new Error(`Refusing to modify unsafe database "${String(database_name)}". Expected suffix "_e2e".`);
    }
}

function hash_refresh_token(refresh_token: string): string {
    return createHash('sha256').update(refresh_token).digest('hex');
}

describe('Auth Session E2E (Refresh and Logout)', () => {
    let app: INestApplication;
    let data_source: DataSource;
    let sent_otps: sent_otp_record[] = [];
    let verify_id_token_spy: jest.SpyInstance;

    const mock_mail_service = {
        send_otp_email: jest.fn(async (email: string, code: string): Promise<void> => {
            sent_otps.push({ email, code });
        }),
    };

    const get_latest_otp_code = (email: string): string => {
        const normalized_email = email.trim().toLowerCase();
        const matching_otps = sent_otps.filter((item) => item.email === normalized_email);
        const latest_otp = matching_otps[matching_otps.length - 1];
        if (!latest_otp) {
            throw new Error(`No OTP email was sent to ${normalized_email}`);
        }
        return latest_otp.code;
    };

    const check_current_database = async (target_data_source: DataSource): Promise<void> => {
        const rows = (await target_data_source.query('SELECT DATABASE() AS database_name')) as Array<{
            database_name: string | null;
        }>;
        assert_safe_test_database(rows[0]?.database_name);
    };

    const clear_database = async (): Promise<void> => {
        await check_current_database(data_source);
        await data_source.query('DELETE FROM refresh_tokens');
        await data_source.query('DELETE FROM auth_providers');
        await data_source.query('DELETE FROM otp_codes');
        await data_source.query('DELETE FROM users');
    };

    const find_token_row = async (refresh_token: string) => {
        const rows = (await data_source.query(
            'SELECT id, user_id, revoked_at, expires_at FROM refresh_tokens WHERE token_hash = ?',
            [hash_refresh_token(refresh_token)],
        )) as Array<{ id: string; user_id: string; revoked_at: Date | null; expires_at: Date }>;
        return rows[0] ?? null;
    };

    const create_active_user = async (
        email = 'session@example.com',
        password = 'Password1',
    ): Promise<{ email: string; password: string; access_token: string; refresh_token: string }> => {
        await request(app.getHttpServer())
            .post('/auth/register')
            .send({ name: 'Session User', email })
            .expect(201);

        const code = get_latest_otp_code(email);
        const verify_response = await request(app.getHttpServer())
            .post('/auth/register/verify-otp')
            .send({ email, code })
            .expect(200);

        const set_password_response = await request(app.getHttpServer())
            .post('/auth/register/set-password')
            .send({
                registration_token: verify_response.body.registration_token as string,
                password,
                confirm_password: password,
            })
            .expect(200);

        return {
            email,
            password,
            access_token: set_password_response.body.access_token as string,
            refresh_token: set_password_response.body.refresh_token as string,
        };
    };

    const login_user = async (
        email: string,
        password: string,
    ): Promise<{ access_token: string; refresh_token: string }> => {
        const response = await request(app.getHttpServer())
            .post('/auth/login')
            .send({ email, password })
            .expect(200);

        return {
            access_token: response.body.access_token as string,
            refresh_token: response.body.refresh_token as string,
        };
    };

    beforeAll(async () => {
        const admin_data_source = new DataSource({
            type: 'mysql',
            host: process.env.DB_HOST || 'localhost',
            port: parseInt(process.env.DB_PORT ?? '3306', 10),
            username: process.env.DB_USER || 'scrapbook',
            password: process.env.DB_PASSWORD || 'scrapbook',
            charset: 'utf8mb4_unicode_ci',
            timezone: 'Z',
        });

        await admin_data_source.initialize();
        try {
            await admin_data_source.query(
                `CREATE DATABASE IF NOT EXISTS \`${test_database_name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
            );
        } finally {
            await admin_data_source.destroy();
        }

        const migration_data_source = new DataSource({
            type: 'mysql',
            host: process.env.DB_HOST || 'localhost',
            port: parseInt(process.env.DB_PORT ?? '3306', 10),
            username: process.env.DB_USER || 'scrapbook',
            password: process.env.DB_PASSWORD || 'scrapbook',
            database: test_database_name,
            charset: 'utf8mb4_unicode_ci',
            timezone: 'Z',
            synchronize: false,
            migrations: ['src/database/migrations/*.{ts,js}'],
        });
        await migration_data_source.initialize();
        try {
            await check_current_database(migration_data_source);
            await migration_data_source.runMigrations();
        } finally {
            await migration_data_source.destroy();
        }

        verify_id_token_spy = jest
            .spyOn(OAuth2Client.prototype, 'verifyIdToken')
            .mockRejectedValue(new Error('Unexpected Google call in test'));

        const { AppModule } = await import('../src/app.module');
        const module_fixture: TestingModule = await Test.createTestingModule({
            imports: [AppModule],
        })
            .overrideProvider(mail_service)
            .useValue(mock_mail_service)
            .compile();

        app = module_fixture.createNestApplication();
        app.useGlobalPipes(
            new ValidationPipe({
                whitelist: true,
                forbidNonWhitelisted: true,
                transform: true,
            }),
        );
        await app.init();

        data_source = app.get(DataSource);
        await check_current_database(data_source);
    });

    beforeEach(async () => {
        sent_otps = [];
        mock_mail_service.send_otp_email.mockClear();
        verify_id_token_spy.mockReset();
        verify_id_token_spy.mockRejectedValue(new Error('Unexpected Google call in test'));
        await clear_database();
    });

    afterAll(async () => {
        if (verify_id_token_spy) {
            verify_id_token_spy.mockRestore();
        }
        if (app) {
            await app.close();
        }
    });

    describe('Refresh token (RF)', () => {
        it('RF01 returns 200 with a new token pair and sets revoked_at on the old token', async () => {
            const user = await create_active_user('rf01@example.com');

            const response = await request(app.getHttpServer())
                .post('/auth/refresh')
                .send({ refresh_token: user.refresh_token })
                .expect(200);

            expect(typeof response.body.access_token).toBe('string');
            expect(typeof response.body.refresh_token).toBe('string');
            expect(response.body.refresh_token).not.toBe(user.refresh_token);

            const old_row = await find_token_row(user.refresh_token);
            const new_row = await find_token_row(response.body.refresh_token as string);

            expect(old_row).not.toBeNull();
            expect(old_row?.revoked_at).not.toBeNull();
            expect(new_row).not.toBeNull();
            expect(new_row?.revoked_at).toBeNull();
        });

        it('RF02 returns 401 when reusing an old refresh token', async () => {
            const user = await create_active_user('rf02@example.com');

            await request(app.getHttpServer())
                .post('/auth/refresh')
                .send({ refresh_token: user.refresh_token })
                .expect(200);

            await request(app.getHttpServer())
                .post('/auth/refresh')
                .send({ refresh_token: user.refresh_token })
                .expect(401);
        });

        it('RF03 returns 200 when refreshing with the new refresh token', async () => {
            const user = await create_active_user('rf03@example.com');

            const first_refresh = await request(app.getHttpServer())
                .post('/auth/refresh')
                .send({ refresh_token: user.refresh_token })
                .expect(200);

            const second_refresh = await request(app.getHttpServer())
                .post('/auth/refresh')
                .send({ refresh_token: first_refresh.body.refresh_token as string })
                .expect(200);

            expect(typeof second_refresh.body.access_token).toBe('string');
            expect(typeof second_refresh.body.refresh_token).toBe('string');

            const first_new_row = await find_token_row(first_refresh.body.refresh_token as string);
            const second_new_row = await find_token_row(second_refresh.body.refresh_token as string);

            expect(first_new_row?.revoked_at).not.toBeNull();
            expect(second_new_row?.revoked_at).toBeNull();
        });

        it('RF04 returns 401 when refresh token does not exist', async () => {
            await request(app.getHttpServer())
                .post('/auth/refresh')
                .send({ refresh_token: 'non-existent-refresh-token' })
                .expect(401);
        });

        it('RF05 returns 401 when refresh token is expired', async () => {
            const user = await create_active_user('rf05@example.com');
            await check_current_database(data_source);
            await data_source.query(
                'UPDATE refresh_tokens SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 SECOND) WHERE token_hash = ?',
                [hash_refresh_token(user.refresh_token)],
            );

            await request(app.getHttpServer())
                .post('/auth/refresh')
                .send({ refresh_token: user.refresh_token })
                .expect(401);
        });

        it('RF06 returns 403 when the account is locked', async () => {
            const user = await create_active_user('rf06@example.com');
            await check_current_database(data_source);
            await data_source.query('UPDATE users SET status = ? WHERE email = ?', ['locked', user.email]);

            await request(app.getHttpServer())
                .post('/auth/refresh')
                .send({ refresh_token: user.refresh_token })
                .expect(403);

            const token_row = await find_token_row(user.refresh_token);
            expect(token_row?.revoked_at).toBeNull();
        });

        it('RF07 returns 400 when refresh_token is missing or empty', async () => {
            await request(app.getHttpServer()).post('/auth/refresh').send({}).expect(400);
            await request(app.getHttpServer()).post('/auth/refresh').send({ refresh_token: '' }).expect(400);
        });

        it('RF08 returns one 200 and one 401 when two requests arrive concurrently with the same token', async () => {
            const user = await create_active_user('rf08@example.com');

            const [first_response, second_response] = await Promise.all([
                request(app.getHttpServer()).post('/auth/refresh').send({ refresh_token: user.refresh_token }),
                request(app.getHttpServer()).post('/auth/refresh').send({ refresh_token: user.refresh_token }),
            ]);

            const statuses = [first_response.status, second_response.status].sort((a, b) => a - b);
            expect(statuses).toEqual([200, 401]);

            const old_row = await find_token_row(user.refresh_token);
            expect(old_row?.revoked_at).not.toBeNull();

            const active_rows = (await data_source.query(
                'SELECT id FROM refresh_tokens WHERE user_id = ? AND revoked_at IS NULL',
                [old_row?.user_id],
            )) as Array<{ id: string }>;
            expect(active_rows).toHaveLength(1);
        });
    });

    describe('Logout (LO)', () => {
        it('LO01 returns 200 and sets revoked_at on logout', async () => {
            const user = await create_active_user('lo01@example.com');

            await request(app.getHttpServer())
                .post('/auth/logout')
                .send({ refresh_token: user.refresh_token })
                .expect(200);

            const token_row = await find_token_row(user.refresh_token);
            expect(token_row).not.toBeNull();
            expect(token_row?.revoked_at).not.toBeNull();
        });

        it('LO02 returns 401 when refreshing with a logged-out token', async () => {
            const user = await create_active_user('lo02@example.com');

            await request(app.getHttpServer())
                .post('/auth/logout')
                .send({ refresh_token: user.refresh_token })
                .expect(200);

            await request(app.getHttpServer())
                .post('/auth/refresh')
                .send({ refresh_token: user.refresh_token })
                .expect(401);
        });

        it('LO03 returns 200 when logging out with a non-existent token', async () => {
            await request(app.getHttpServer())
                .post('/auth/logout')
                .send({ refresh_token: 'non-existent-refresh-token' })
                .expect(200);
        });

        it('LO04 returns 400 when refresh_token is missing or empty on logout', async () => {
            await request(app.getHttpServer()).post('/auth/logout').send({}).expect(400);
            await request(app.getHttpServer()).post('/auth/logout').send({ refresh_token: '' }).expect(400);
        });

        it('LO05 keeps the second session able to refresh after logging out the first session', async () => {
            const first_session = await create_active_user('lo05@example.com', 'Password1');
            const second_session = await login_user('lo05@example.com', 'Password1');

            await request(app.getHttpServer())
                .post('/auth/logout')
                .send({ refresh_token: first_session.refresh_token })
                .expect(200);

            const first_row = await find_token_row(first_session.refresh_token);
            const second_row = await find_token_row(second_session.refresh_token);

            expect(first_row?.revoked_at).not.toBeNull();
            expect(second_row?.revoked_at).toBeNull();

            await request(app.getHttpServer())
                .post('/auth/refresh')
                .send({ refresh_token: second_session.refresh_token })
                .expect(200);
        });
    });
});
