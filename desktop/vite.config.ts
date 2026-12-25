import { defineConfig } from 'vite';
export default defineConfig({base:'./',css:{postcss:{plugins:[]}},resolve:{dedupe:['react','react-dom']},build:{outDir:'dist'}});
