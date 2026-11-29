// Furniture knowledge base: real assembly patterns per furniture type (some verified against official brand manuals, others
// learned from the benchmark's train half). KB_PATH lets the benchmark compare versions; KB_VERSION goes into cache keys.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const KB_TEXT = await readFile(process.env.KB_PATH || join(import.meta.dirname, 'furniture-kb.json'), 'utf8');
const KB = JSON.parse(KB_TEXT);
export const KB_VERSION = createHash('sha1').update(KB_TEXT).digest('hex').slice(0, 8);

// One line per type, for prompts that must pick the closest type themselves.
export const kbBrief = KB.types.map(describeType).join('\n');

function describeType(t) {
  const pieces = t.pieces.length ? `pieces ${t.pieces.join(', ')}; ` : '';
  const steps = t.typicalSteps ? `; real manuals use about ${t.typicalSteps} steps` : '';
  return `- ${t.type} (like ${t.examples[0]}): ${pieces}hardware ${listHardware(t.hardware)}; tools ${t.tools.join(', ')}; notes ${t.notes.join(', ')}${steps}`;
}
export function listHardware(hardware) {
  return hardware.map((h) => `${h.count}x ${h.type}`).join(', ');
}

// Tolerant lookup: "Bookcase (like BILLY)" and "bookcase with doors" both find "bookcase".
export function kbEntry(category, types = KB.types) {
  const wanted = String(category || '').toLowerCase().replace(/\s*\(.*$/, '').trim();
  if (!wanted) return undefined;
  const name = (t) => t.type.toLowerCase();
  return types.find((t) => name(t) === wanted) || types.find((t) => wanted.startsWith(name(t)) || name(t).startsWith(wanted));
}
