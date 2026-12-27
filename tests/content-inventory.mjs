import fs from 'node:fs';
import YAML from 'yaml';
import { compareContent } from '../src/utils/content-order.js';

// Use the author's current status, not a list of filenames that used to be drafts.
export function inventory(collection) {
  const dir = `src/content/${collection}`;
  return fs.readdirSync(dir).filter(name => name.endsWith('.md')).map(name => {
    const source = fs.readFileSync(`${dir}/${name}`, 'utf8');
    const data = YAML.parse(source.split(/^---\s*$/m)[1]);
    return {
      ...data, id: name.slice(0, -3), collection, order: data.order ?? 100,
      date: data.date ? new Date(data.date) : undefined,
    };
  });
}

export function feedEntries() {
  return [...inventory('blog'), ...inventory('artwork')]
    .filter(entry => entry.status === 'published').sort(compareContent);
}
