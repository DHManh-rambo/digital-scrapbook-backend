import { IsNotEmpty, IsString } from 'class-validator';

export class google_login_dto {
    @IsString()
    @IsNotEmpty()
    id_token!: string;
}