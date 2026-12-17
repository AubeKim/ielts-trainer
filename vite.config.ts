import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
 plugins:[react()],
 base:'./',
 build:{
  target:'es2022',
  assetsInlineLimit:2048,
  rolldownOptions:{output:{codeSplitting:{groups:[{name:'libraries',test:/node_modules/}]}}}
 },
 server:{fs:{strict:true}}
})
