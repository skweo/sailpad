import { defineConfig } from 'vite'
import {cpSync} from 'node:fs'
import react from '@vitejs/plugin-react'
import {createRequire} from 'node:module'
const {localAPI}=createRequire(import.meta.url)('./server/local.cjs')
export default defineConfig({
  plugins:[react(),{
    name:'scope-pdf-viewer',enforce:'pre',
    transform(css,id){
      // The viewer ships app-level rules (including .sidebar and :root).
      if(id.split('?')[0].endsWith('/pdfjs-dist/web/pdf_viewer.css'))
        return '@scope (.pdf-scroll) {\n'+css.replaceAll(':root',':scope')+'\n}'
    }
  },{name:'pdf-offline-assets',writeBundle({dir}){
    for(const name of ['cmaps','standard_fonts','wasm','iccs'])
      cpSync('node_modules/pdfjs-dist/'+name,(dir||'dist')+'/pdf-assets/'+name,{recursive:true})
    cpSync('node_modules/pdfjs-dist/LICENSE',(dir||'dist')+'/pdf-assets/LICENSE')
  }},{name:'note-one-local',configureServer(server){server.middlewares.use(localAPI())}}],
})
