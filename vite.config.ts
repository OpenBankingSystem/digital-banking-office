import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'node:fs';
import https from 'node:https';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = {...loadEnv(mode, process.cwd(), ''), ...process.env};
  const devTls = '../obs-dev-stack/.local/tls';
  const certificate = path.resolve(env.DEV_TLS_CERTIFICATE || `${devTls}/gateway.crt`);
  const privateKey = path.resolve(env.DEV_TLS_PRIVATE_KEY || `${devTls}/gateway.key`);
  const caFile = path.resolve(env.API_TLS_CA || `${devTls}/ca.crt`);
  const target = env.VITE_API_TARGET || 'https://localhost:18443';
  const agent = fs.existsSync(caFile) ? new https.Agent({ca: fs.readFileSync(caFile)}) : undefined;
  const tls = fs.existsSync(certificate) && fs.existsSync(privateKey)
    ? {cert: fs.readFileSync(certificate), key: fs.readFileSync(privateKey)} : undefined;
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
        // The IIT signing library belongs to its vendor and is optional: see vendor/iit/README.md.
        ...(fs.existsSync(path.resolve(__dirname, 'node_modules/euscp')) ? {} : {euscp: path.resolve(__dirname, 'src/signing/iit/missingLibrary.ts')}),
      },
    },
    server: {
      https: tls,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: env.DISABLE_HMR === 'true' ? null : {},
      // Preserve same-origin Secure cookies; verify the gateway with its local CA.
      proxy: {
        '/api': {
          target,
          agent,
          changeOrigin: true,
        },
        '/ws': {
          target,
          agent,
          changeOrigin: true,
          ws: true,
        },
        // Forwards browser-initiated euscp (ІІТ) KSP/CA calls to the sign-proxy
        // service, sidestepping CORS to eu.iit.com.ua / acsk.privatbank.ua / etc.
        // eusignService defaults httpProxyServiceURL to /sign-proxy/proxy.
        '/sign-proxy': {
          target: env.VITE_SIGN_PROXY_TARGET || 'http://localhost:3001',
          changeOrigin: true,
          rewrite: (p) => p.replace(new RegExp('^/sign-proxy'), ''),
        },
      },
    },
  };
});
