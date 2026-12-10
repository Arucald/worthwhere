import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig(({command})=>({
 base:process.env.DEPLOY_BASE || '/',
 plugins:[react(),{name:'preview-csp',transformIndexHtml(){return command==='build'?[{tag:'meta',attrs:{'http-equiv':'Content-Security-Policy',content:"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://lite-api.jup.ag https://api.jup.ag https://api.hyperliquid.xyz; object-src 'none'; base-uri 'self'; form-action 'none'"},injectTo:'head' as const}]:[];}}],
 build:{target:'es2022'}
}));
