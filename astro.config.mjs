import { defineConfig } from 'astro/config';
import { satteri } from '@astrojs/markdown-satteri';
import { externalLinkAttributes } from './src/utils/external-link.js';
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
const externalLinks = (site) => ({
  name: 'external-markdown-links',
  element: {
    filter: ['a'],
    visit(node, context) {
      const href = node.properties?.href;
      if (typeof href !== 'string') return;
      for (const [name, value] of Object.entries(externalLinkAttributes(href, site))) {
        context.setProperty(node, name, value);
      }
    },
  },
});
const baseAwareMarkdown = {
  name: 'base-aware-markdown-images',
  hooks: {
    'astro:config:setup'({ config, updateConfig }) {
      updateConfig({ markdown: { processor: satteri({ hastPlugins: [prefixRootImages(config.base), externalLinks(config.site)] }) } });
    },
  },
};
export default defineConfig({site:process.env.SITE_URL||undefined,base,integrations:[baseAwareMarkdown],devToolbar:{enabled:false},output:'static',build:{format:'directory'},security:{checkOrigin:false}});
