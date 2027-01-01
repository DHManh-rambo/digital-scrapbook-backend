import { Module } from '@nestjs/common';
import { mail_service } from './mail.service';

@Module({
    providers: [mail_service],
    exports: [mail_service],
})
export class mail_module { }