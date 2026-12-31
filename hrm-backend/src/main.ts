import 'dotenv/config';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

type RequestHandler = (req: unknown, res: unknown) => unknown;

let cachedServer: RequestHandler | null = null;
let initPromise: Promise<RequestHandler> | null = null;

export function resolveCorsOrigin(): boolean | string[] {
  const raw =
    process.env.CORS_ORIGIN ??
    process.env.FRONTEND_URL ??
    'http://localhost:5173';
  const origins = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (origins.length === 1 && origins[0] === '*') {
    return true;
  }
  return origins;
}

export async function createConfiguredApp(): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableCors({
    origin: resolveCorsOrigin(),
    credentials: true,
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('SSFTW HRM API')
    .setDescription('HRM Backend API documentation')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  app.enableShutdownHooks();
  return app;
}

async function getServerlessHandler(): Promise<RequestHandler> {
  if (cachedServer) {
    return cachedServer;
  }
  if (!initPromise) {
    initPromise = (async () => {
      try {
        const app = await createConfiguredApp();
        await app.init();
        const expressInstance = app
          .getHttpAdapter()
          .getInstance() as RequestHandler;
        cachedServer = expressInstance;
        return expressInstance;
      } catch (error) {
        initPromise = null;
        throw error;
      }
    })();
  }
  return initPromise;
}

export default async function handler(req: unknown, res: unknown) {
  const server = await getServerlessHandler();
  return server(req, res);
}

async function bootstrap() {
  const app = await createConfiguredApp();
  await app.listen(process.env.PORT ?? 3000);
}

if (process.env.VERCEL !== '1') {
  await bootstrap();
}
