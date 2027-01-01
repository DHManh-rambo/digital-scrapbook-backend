import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { AuthService } from './auth.service';
import { register_dto } from './dto/register.dto';
import { resend_otp_dto } from './dto/resend_otp.dto';
import { set_password_dto } from './dto/set_password.dto';
import { verify_otp_dto } from './dto/verify_otp.dto';
import { login_dto } from './dto/login.dto';
import { forgot_password_dto } from './dto/forgot_password.dto';
import { google_login_dto } from './dto/google_login.dto';
import { reset_password_dto } from './dto/reset_password.dto';
import { refresh_token_dto } from './dto/refresh_token.dto';

@Controller('auth')
export class AuthController {
    constructor(private readonly auth_service: AuthService) { }

    @Post('register')
    register(@Body() data: register_dto) {
        return this.auth_service.register(data);
    }

    @Post('register/verify-otp')
    @HttpCode(200)
    verify_register_otp(@Body() data: verify_otp_dto) {
        return this.auth_service.verify_register_otp(data);
    }

    @Post('register/set-password')
    @HttpCode(200)
    set_password(@Body() data: set_password_dto) {
        return this.auth_service.set_password(data);
    }

    @Post('otp/resend')
    @HttpCode(200)
    resend_register_otp(@Body() data: resend_otp_dto) {
        return this.auth_service.resend_register_otp(data);
    }
    @Post('login')
    @HttpCode(200)
    login(@Body() data: login_dto) {
        return this.auth_service.login(data);
    }

    @Post('password/forgot')
    @HttpCode(200)
    forgot_password(@Body() data: forgot_password_dto) {
        return this.auth_service.forgot_password(data);
    }

    @Post('password/reset')
    @HttpCode(200)
    reset_password(@Body() data: reset_password_dto) {
        return this.auth_service.reset_password(data);
    }

    @Post('google')
    @HttpCode(200)
    google_login(@Body() data: google_login_dto) {
        return this.auth_service.google_login(data);
    }
    @Post('refresh')
    @HttpCode(200)
    refresh(@Body() data: refresh_token_dto) {
        return this.auth_service.refresh(data);
    }

    @Post('logout')
    @HttpCode(200)
    logout(@Body() data: refresh_token_dto) {
        return this.auth_service.logout(data);
    }
}