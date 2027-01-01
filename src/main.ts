import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');

  app.enableCors();

  // Check all input data using the DTO rules
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const data_source = app.get(DataSource);
  await data_source.query('SELECT 1');
  logger.log(`Đã kết nối database: ${String(data_source.options.database)}`);

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  logger.log(`Server chạy tại: http://localhost:${port}`);
}
void bootstrap();