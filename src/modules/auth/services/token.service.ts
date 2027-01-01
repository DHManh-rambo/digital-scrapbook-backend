import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'crypto';
import { IsNull, Repository } from 'typeorm';
import { user_entity } from '../../users/entities/user.entity';
import { refresh_token_entity } from '../entities/refresh_token.entity';

const access_token_lifetime_seconds = 15 * 60;
const refresh_token_lifetime_ms = 30 * 24 * 60 * 60 * 1000;

type session_tokens = { access_token: string; refresh_token: string };

@Injectable()
export class token_service {
    constructor(
        @InjectRepository(refresh_token_entity)
        private readonly refresh_token_repository: Repository<refresh_token_entity>,
        @InjectRepository(user_entity)
        private readonly user_repository: Repository<user_entity>,
        private readonly jwt_service: JwtService,
        private readonly config_service: ConfigService,
    ) { }

    async create_session(user: user_entity): Promise<session_tokens> {
        const access_token = await this.jwt_service.signAsync(
            { user_id: user.id, role: user.role },
            {
                secret: this.config_service.getOrThrow<string>('JWT_ACCESS_SECRET'),
                expiresIn: access_token_lifetime_seconds,
            },
        );

        const refresh_token = randomBytes(64).toString('hex');
        const now = new Date();

        // Only the hash is saved in the database
        await this.refresh_token_repository.save({
            user_id: user.id,
            token_hash: this.hash_token(refresh_token),
            expires_at: new Date(now.getTime() + refresh_token_lifetime_ms),
            created_at: now,
        });

        return { access_token, refresh_token };
    }

    // Replace an old refresh token with a new pair of tokens
    async refresh_session(refresh_token: string): Promise<session_tokens> {
        const invalid_message = 'Session expired, please log in again';
        const stored_token = await this.refresh_token_repository.findOne({
            where: { token_hash: this.hash_token(refresh_token) },
        });

        if (!stored_token || stored_token.revoked_at || stored_token.expires_at.getTime() < Date.now()) {
            throw new UnauthorizedException(invalid_message);
        }

        const user = await this.user_repository.findOne({ where: { id: stored_token.user_id } });

        if (!user) {
            throw new UnauthorizedException(invalid_message);
        }

        if (user.status === 'locked') {
            throw new ForbiddenException('This account is locked');
        }

        // Only one request can use this token, even if two arrive together
        const revoke_result = await this.refresh_token_repository.update(
            { id: stored_token.id, revoked_at: IsNull() },
            { revoked_at: new Date() },
        );

        if (revoke_result.affected !== 1) {
            throw new UnauthorizedException(invalid_message);
        }

        return this.create_session(user);
    }

    // Log out one device. An unknown token is ignored
    async revoke_session(refresh_token: string): Promise<void> {
        await this.refresh_token_repository.update(
            { token_hash: this.hash_token(refresh_token), revoked_at: IsNull() },
            { revoked_at: new Date() },
        );
    }

    // Log the user out on all devices
    async revoke_all_sessions(user_id: string): Promise<void> {
        await this.refresh_token_repository.update(
            { user_id, revoked_at: IsNull() },
            { revoked_at: new Date() },
        );
    }

    private hash_token(token: string): string {
        return createHash('sha256').update(token).digest('hex');
    }
}