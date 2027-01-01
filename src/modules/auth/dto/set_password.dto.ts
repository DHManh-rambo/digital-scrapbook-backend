import { IsByteLength, IsNotEmpty, IsString, Matches } from 'class-validator';

export class set_password_dto {
    @IsString()
    @IsNotEmpty()
    registration_token!: string;

    // bcrypt only reads the first 72 bytes
    @IsByteLength(8, 72)
    @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
        message: 'password must have a lowercase letter, an uppercase letter and a number',
    })
    password!: string;

    @IsString()
    @IsNotEmpty()
    confirm_password!: string;
}