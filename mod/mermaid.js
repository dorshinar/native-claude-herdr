// Mermaid diagrams, drawn natively. (First version: the source as code; the drawing comes in
// mermaid-draw.js once its layout is tested.)
import { codeBlock } from './transcript.js';

export function mermaidBlock(v, id, text, open) {
  return codeBlock(v, id, text, 'mermaid', { open });
}
