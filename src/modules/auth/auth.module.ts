import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { mail_module } from '../mail/mail.module';
import { user_entity } from '../users/entities/user.entity';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { auth_provider_entity } from './entities/auth_provider.entity';
import { otp_code_entity } from './entities/otp_code.entity';
import { refresh_token_entity } from './entities/refresh_token.entity';
import { google_auth_service } from './services/google_auth.service';
import { otp_service } from './services/otp.service';
import { token_service } from './services/token.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([user_entity, otp_code_entity, refresh_token_entity, auth_provider_entity]),
    JwtModule.register({}),
    mail_module,
  ],
  controllers: [AuthController],
  providers: [AuthService, otp_service, token_service, google_auth_service],
})
export class AuthModule { }