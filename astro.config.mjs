import { defineConfig } from 'astro/config';
import { satteri } from '@astrojs/markdown-satteri';
const base=process.env.ASTRO_BASE||'/';
const prefixRootImages = (root) => ({
  name: 'base-aware-markdown-images',
  element: {
    filter: ['img'],
    visit(node, context) {
      const src = node.properties?.src;
      if (typeof src === 'string' && src.startsWith('/assets/')) {
        context.setProperty(node, 'src', `${root.replace(/\/$/, '')}${src}`);
      }
    },
  },
});
const baseAwareMarkdown = {
  name: 'base-aware-markdown-images',
  hooks: {
    'astro:config:setup'({ config, updateConfig }) {
      updateConfig({ markdown: { processor: satteri({ hastPlugins: [prefixRootImages(config.base)] }) } });
    },
  },
};
export default defineConfig({site:process.env.SITE_URL||undefined,base,integrations:[baseAwareMarkdown],devToolbar:{enabled:false},output:'static',build:{format:'directory'},security:{checkOrigin:false}});
