import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { env } from './config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: env.corsOrigins });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  const config = new DocumentBuilder()
    .setTitle('DocuVault File Storage API')
    .setDescription('Internal file upload, signed access, and cleanup endpoints')
    .setVersion('1.0.0')
    .addTag('Storage')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api-docs', app, document, { jsonDocumentUrl: 'api-docs-json' });

  await app.listen(env.port, '127.0.0.1');
  console.log(`[storage] listening on http://127.0.0.1:${env.port} (dir: ${env.storageDir})`);
}
bootstrap();
