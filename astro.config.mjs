import { defineConfig } from 'astro/config';
const base=process.env.ASTRO_BASE||'/';
export default defineConfig({site:process.env.SITE_URL||undefined,base,output:'static',build:{format:'directory'},security:{checkOrigin:false}});
