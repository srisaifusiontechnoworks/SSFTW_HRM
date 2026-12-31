import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const expressHandlerMock = vi.fn().mockReturnValue('handled');
const initMock = vi.fn();
const createMock = vi.fn();

vi.mock('@nestjs/core', () => ({
  NestFactory: {
    create: createMock,
  },
}));

vi.mock('@nestjs/swagger', () => {
  class MockDocumentBuilder {
    setTitle() {
      return this;
    }
    setDescription() {
      return this;
    }
    setVersion() {
      return this;
    }
    addBearerAuth() {
      return this;
    }
    build() {
      return {};
    }
  }
  return {
    DocumentBuilder: MockDocumentBuilder,
    SwaggerModule: {
      createDocument: vi.fn().mockReturnValue({}),
      setup: vi.fn(),
    },
  };
});

vi.mock('./app.module.js', () => ({
  AppModule: class MockAppModule {},
}));

describe('main.ts serverless handler', () => {
  const originalVercel = process.env.VERCEL;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.VERCEL = '1';
  });

  afterEach(() => {
    if (originalVercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = originalVercel;
    }
  });

  it('clears cached initPromise on initialization failure so subsequent requests can retry', async () => {
    initMock
      .mockRejectedValueOnce(new Error('Cold start DB failure'))
      .mockResolvedValueOnce(undefined);

    createMock.mockResolvedValue({
      useGlobalPipes: vi.fn(),
      enableCors: vi.fn(),
      enableShutdownHooks: vi.fn(),
      init: initMock,
      getHttpAdapter: () => ({
        getInstance: () => expressHandlerMock,
      }),
    });

    const { default: handler } = await import('./main.js');

    await expect(handler({}, {})).rejects.toThrow('Cold start DB failure');
    await expect(handler({}, {})).resolves.toBe('handled');
    await expect(handler({}, {})).resolves.toBe('handled');

    expect(createMock).toHaveBeenCalledTimes(2);
    expect(initMock).toHaveBeenCalledTimes(2);
    expect(expressHandlerMock).toHaveBeenCalledTimes(2);
  });
});
