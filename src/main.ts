import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');

  app.enableCors();

  const dataSource = app.get(DataSource);
  await dataSource.query('SELECT 1');
  logger.log(`Đã kết nối database: ${String(dataSource.options.database)}`);

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  logger.log(`Server chạy tại: http://localhost:${port}`);
}
void bootstrap();