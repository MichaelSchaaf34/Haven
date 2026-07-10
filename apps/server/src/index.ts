import { buildApp } from './app';
import { config } from './config';

const app = await buildApp();

try {
  await app.listen({ port: config.port, host: '127.0.0.1' });
  app.log.info(`haven server ready on http://localhost:${config.port}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
