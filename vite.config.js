import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { defineConfig } from 'vite';

const SECURE_PORT = 5174;
const file = (name) => new URL(`./.cert/${name}.pem`, import.meta.url);

/**
 * With `npm run dev -- --host`, also serves the game over https for phones and tablets,
 * which only share their motion sensor (tilt steering) with secure pages. The certificate
 * in .cert is home-made, so browsers show a warning the first time.
 */
const securePhoneAddress = {
  name: 'secure-phone-address',
  apply: 'serve',
  configureServer(server) {
    if (!server.config.server.host || !server.httpServer || !existsSync(file('key')) || !existsSync(file('cert'))) return;
    const secure = createServer({ key: readFileSync(file('key')), cert: readFileSync(file('cert')) }, server.middlewares);
    secure.on('upgrade', (...args) => server.httpServer.emit('upgrade', ...args));     // live reload
    secure.on('error', (e) => server.config.logger.warn(`No secure address for phones: ${e.message}`));
    server.httpServer.once('listening', () => secure.listen(SECURE_PORT, () => {
      const urls = (server.resolvedUrls?.network || []).map((u) => u.replace(/^http:/, 'https:').replace(/:\d+\//, `:${SECURE_PORT}/`));
      server.config.logger.info(`  Phone with tilt steering: ${urls.join('  ') || `https://<this computer's address>:${SECURE_PORT}/`}`);
    }));
    server.httpServer.once('close', () => secure.close());
  },
};

export default defineConfig({
  // Relative URLs, so the built game works from any folder on a web server.
  base: './',
  plugins: [securePhoneAddress],
  server: { port: 5173 },
  build: {
    target: 'es2022',
    // Three.js alone is larger than Vite's default 500 kB warning threshold.
    chunkSizeWarningLimit: 900,
  },
});
