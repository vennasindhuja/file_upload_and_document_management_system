import 'reflect-metadata';
import * as express from 'express';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { env } from './config';
import { rateLimitMiddleware, securityMiddleware } from './middlewares';

async function bootstrap() {
  // Body parsing is disabled globally so /documents/upload can stream the raw
  // multipart request to Storage. JSON is parsed only for non-multipart calls.
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  app.enableCors({ origin: env.corsOrigins });
  app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.is?.('multipart/form-data')) return next();
    return express.json()(req, res, next);
  });
  app.use(securityMiddleware as any);
  app.use(rateLimitMiddleware as any);

  const swaggerConfig = new DocumentBuilder()
    .setTitle('DocuVault API')
    .setDescription('Public API gateway for authentication, documents, and file storage.')
    .setVersion('1.0.0')
    .addServer(env.publicUrl)
    .addTag('Gateway', 'Gateway health and status')
    .addTag('Authentication', 'Registration, login, and account recovery')
    .addTag('Documents', 'Document metadata and organization')
    .addTag('Storage', 'File upload, preview, and download')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'bearerAuth',
    )
    .build();
  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api-docs', app, swaggerDocument, { jsonDocumentUrl: 'api-docs-json' });

  await app.listen(env.port, '127.0.0.1');
  console.log(`[gateway] listening on http://127.0.0.1:${env.port}`);
}
bootstrap();
