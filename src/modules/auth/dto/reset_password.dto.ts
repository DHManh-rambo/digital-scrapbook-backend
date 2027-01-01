import { Transform } from 'class-transformer';
import { IsByteLength, IsEmail, IsNotEmpty, IsString, Matches } from 'class-validator';

export class reset_password_dto {
    @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
    @IsEmail()
    email!: string;

    @Matches(/^\d{6}$/)
    code!: string;

    // bcrypt only reads the first 72 bytes
    @IsByteLength(8, 72)
    @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/)
    password!: string;

    @IsString()
    @IsNotEmpty()
    confirm_password!: string;
}