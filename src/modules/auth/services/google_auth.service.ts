import { ForbiddenException, Injectable, UnauthorizedException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { OAuth2Client, TokenPayload } from 'google-auth-library';
import { Repository } from 'typeorm';
import { user_entity } from '../../users/entities/user.entity';
import { auth_provider_entity } from '../entities/auth_provider.entity';

@Injectable()
export class google_auth_service {
    private readonly google_client = new OAuth2Client();

    constructor(
        @InjectRepository(user_entity)
        private readonly user_repository: Repository<user_entity>,
        @InjectRepository(auth_provider_entity)
        private readonly provider_repository: Repository<auth_provider_entity>,
        private readonly config_service: ConfigService,
    ) { }

    // Return the user who owns this Google account
    async find_or_create_user(id_token: string): Promise<user_entity> {
        const profile = await this.verify_token(id_token);
        const link = await this.provider_repository.findOne({
            where: { provider: 'google', provider_uid: profile.sub },
        });

        if (link) {
            const linked_user = await this.user_repository.findOneByOrFail({ id: link.user_id });
            this.check_not_locked(linked_user);
            return linked_user;
        }

        const email = profile.email!.toLowerCase();
        let user = await this.user_repository.findOne({ where: { email } });

        if (user) {
            this.check_not_locked(user);

            // Google only fully controls Gmail and Google Workspace addresses
            if (user.activated_at && !email.endsWith('@gmail.com') && !profile.hd) {
                throw new ConflictException('Please log in with your password');
            }
        }

        if (!user || !user.activated_at) {
            // New account, or registration was not finished
            user = await this.user_repository.save({
                id: user?.id,
                email,
                name: (profile.name ?? email).slice(0, 100),
                avatar_url: profile.picture?.slice(0, 500) ?? null,
                phone: null,
                date_of_birth: null,
                gender: null,
                password_hash: null,
                status: 'active',
                activated_at: new Date(),
            });
        }

        await this.provider_repository.save({ user_id: user!.id, provider: 'google', provider_uid: profile.sub });

        return this.user_repository.findOneByOrFail({ id: user!.id });
    }

    private async verify_token(id_token: string): Promise<TokenPayload> {
        let profile: TokenPayload | undefined;

        try {
            const ticket = await this.google_client.verifyIdToken({
                idToken: id_token,
                audience: this.config_service.getOrThrow<string>('GOOGLE_CLIENT_ID'),
            });
            profile = ticket.getPayload();
        } catch {
            throw new UnauthorizedException('Google login failed');
        }

        if (!profile || !profile.email || !profile.email_verified) {
            throw new UnauthorizedException('Google login failed');
        }
        return profile;
    }

    private check_not_locked(user: user_entity): void {
        if (user.activated_at && user.status === 'locked') {
            throw new ForbiddenException('This account is locked');
        }
    }
}