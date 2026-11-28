// Train/test split by a hash of the product slug: stable across runs, about half each.
import { createHash } from 'node:crypto';

export const splitOf = (slug) => (createHash('sha1').update(slug).digest()[0] % 2 ? 'test' : 'train');
