import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('auth_providers')
export class auth_provider_entity {
    @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
    id!: string;

    @Column({ type: 'bigint', unsigned: true })
    user_id!: string;

    @Column({ type: 'enum', enum: ['google'] })
    provider!: 'google';

    @Column({ type: 'varchar', length: 255 })
    provider_uid!: string;
}