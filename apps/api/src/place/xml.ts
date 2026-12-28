/**
 * Minimal order-preserving XML tree for Roblox .rbxlx / .rbxmx documents.
 * Preserves text, CDATA, attribute order and child order so that untouched
 * properties round-trip byte-faithfully.
 */

export type XmlNode = XmlElement | XmlText | XmlCData | XmlComment | XmlProcessingInstruction;

export interface XmlElement {
  kind: 'element';
  name: string;
  attributes: Array<{ name: string; value: string }>;
  children: XmlNode[];
}

export interface XmlText {
  kind: 'text';
  value: string;
}

export interface XmlCData {
  kind: 'cdata';
  value: string;
}

export interface XmlComment {
  kind: 'comment';
  value: string;
}

export interface XmlProcessingInstruction {
  kind: 'pi';
  value: string;
}

export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (full, entity: string) => {
    if (entity === 'amp') return '&';
    if (entity === 'lt') return '<';
    if (entity === 'gt') return '>';
    if (entity === 'quot') return '"';
    if (entity === 'apos') return "'";
    if (entity.startsWith('#x')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    return full;
  });
}

export function encodeEntities(input: string): string {
  return input.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function encodeAttribute(input: string): string {
  return encodeEntities(input).replace(/"/g, '&quot;').replace(/\r/g, '&#13;').replace(/\n/g, '&#10;').replace(/\t/g, '&#9;');
}

export function attr(el: XmlElement, name: string): string | undefined {
  return el.attributes.find((a) => a.name === name)?.value;
}

export function elementChildren(el: XmlElement): XmlElement[] {
  return el.children.filter((c): c is XmlElement => c.kind === 'element');
}

export function textContent(el: XmlElement): string {
  let out = '';
  for (const child of el.children) {
    if (child.kind === 'text' || child.kind === 'cdata') out += child.value;
  }
  return out;
}

export function parseXml(input: string): XmlElement {
  const root: XmlElement = {
    kind: 'element',
    name: '#document',
    attributes: [],
    children: [],
  };
  const stack: XmlElement[] = [root];
  let i = 0;
  const n = input.length;

  while (i < n) {
    const current = stack[stack.length - 1];
    if (input[i] !== '<') {
      const next = input.indexOf('<', i);
      const end = next === -1 ? n : next;
      const raw = input.slice(i, end);
      if (raw.length > 0) current.children.push({ kind: 'text', value: decodeEntities(raw) });
      i = end;
      continue;
    }

    if (input.startsWith('<![CDATA[', i)) {
      const end = input.indexOf(']]>', i + 9);
      if (end === -1) throw new Error('Malformed XML: unterminated CDATA section');
      current.children.push({ kind: 'cdata', value: input.slice(i + 9, end) });
      i = end + 3;
      continue;
    }
    if (input.startsWith('<!--', i)) {
      const end = input.indexOf('-->', i + 4);
      if (end === -1) throw new Error('Malformed XML: unterminated comment');
      current.children.push({ kind: 'comment', value: input.slice(i + 4, end) });
      i = end + 3;
      continue;
    }
    if (input.startsWith('<?', i)) {
      const end = input.indexOf('?>', i + 2);
      if (end === -1) throw new Error('Malformed XML: unterminated processing instruction');
      current.children.push({ kind: 'pi', value: input.slice(i + 2, end) });
      i = end + 2;
      continue;
    }
    if (input.startsWith('<!', i)) {
      const end = input.indexOf('>', i + 2);
      if (end === -1) throw new Error('Malformed XML: unterminated declaration');
      current.children.push({ kind: 'pi', value: input.slice(i + 2, end) });
      i = end + 1;
      continue;
    }
    if (input.startsWith('</', i)) {
      const end = input.indexOf('>', i + 2);
      if (end === -1) throw new Error('Malformed XML: unterminated closing tag');
      const tagName = input.slice(i + 2, end).trim();
      if (stack.length < 2 || stack[stack.length - 1].name !== tagName) {
        throw new Error(`Malformed XML: unexpected closing tag </${tagName}>, expected </${stack[stack.length - 1].name}>`);
      }
      stack.pop();
      i = end + 1;
      continue;
    }

    // Open tag
    let j = i + 1;
    while (j < n && !/[\s/>]/.test(input[j])) j++;
    const name = input.slice(i + 1, j);
    if (!name) throw new Error(`Malformed XML: empty tag at offset ${i}`);
    const attributes: Array<{ name: string; value: string }> = [];
    let selfClosing = false;
    while (j < n) {
      while (j < n && /\s/.test(input[j])) j++;
      if (input[j] === '>') { j++; break; }
      if (input.startsWith('/>', j)) { selfClosing = true; j += 2; break; }
      let aStart = j;
      while (j < n && !/[\s=/>]/.test(input[j])) j++;
      const aName = input.slice(aStart, j);
      if (!aName) { j++; continue; }
      while (j < n && /\s/.test(input[j])) j++;
      if (input[j] !== '=') {
        attributes.push({ name: aName, value: '' });
        continue;
      }
      j++;
      while (j < n && /\s/.test(input[j])) j++;
      const quote = input[j];
      if (quote !== '"' && quote !== "'") throw new Error(`Malformed XML: attribute ${aName} is not quoted`);
      j++;
      const valueStart = j;
      const valueEnd = input.indexOf(quote, j);
      if (valueEnd === -1) throw new Error(`Malformed XML: unterminated attribute ${aName}`);
      attributes.push({ name: aName, value: decodeEntities(input.slice(valueStart, valueEnd)) });
      j = valueEnd + 1;
    }
    const el: XmlElement = { kind: 'element', name, attributes, children: [] };
    current.children.push(el);
    if (!selfClosing) stack.push(el);
    i = j;
  }

  if (stack.length !== 1) throw new Error(`Malformed XML: unclosed tag <${stack[stack.length - 1].name}>`);
  const doctype = root.children.find((c) => c.kind === 'element');
  if (!doctype || doctype.name !== 'roblox') {
    throw new Error('Malformed Roblox place file: missing <roblox> root element');
  }
  return doctype;
}

export function serializeXml(root: XmlElement, indent = '  ', newline = '\n'): string {
  const lines: string[] = [];
  const rootAttrs = root.attributes.length > 0
    ? root.attributes.map((a) => ` ${a.name}="${encodeAttribute(a.value)}"`).join('')
    : ' xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4"';
  lines.push(`<roblox${rootAttrs}>`);
  const write = (el: XmlElement, depth: number, isRoot: boolean) => {
    const pad = indent.repeat(depth);
    const attributes = el.attributes.map((a) => ` ${a.name}="${encodeAttribute(a.value)}"`).join('');
    if (isRoot) {
      // Root attributes are written in the header above; emit children directly.
      for (const child of el.children) writeNode(child, depth + 1);
      return;
    }
    const hasText = el.children.some((c) => c.kind === 'text' || c.kind === 'cdata');
    const hasElements = el.children.some((c) => c.kind === 'element');
    if (!hasText && !hasElements) {
      lines.push(`${pad}<${el.name}${attributes}></${el.name}>`);
      return;
    }
    if (hasText && !hasElements) {
      const inner = el.children.map((c) => {
        if (c.kind === 'text') return encodeEntities(c.value);
        if (c.kind === 'cdata') return `<![CDATA[${c.value.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
        return '';
      }).join('');
      lines.push(`${pad}<${el.name}${attributes}>${inner}</${el.name}>`);
      return;
    }
    lines.push(`${pad}<${el.name}${attributes}>`);
    for (const child of el.children) writeNode(child, depth + 1);
    lines.push(`${pad}</${el.name}>`);
  };
  const writeNode = (node: XmlNode, depth: number) => {
    if (node.kind === 'element') {
      write(node, depth, node.name === 'roblox' && depth === 1);
    } else if (node.kind === 'text') {
      if (node.value.trim().length > 0) lines.push(indent.repeat(depth) + encodeEntities(node.value));
    } else if (node.kind === 'cdata') {
      lines.push(indent.repeat(depth) + `<![CDATA[${node.value.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`);
    } else if (node.kind === 'comment') {
      lines.push(`${indent.repeat(depth)}<!--${node.value}-->`);
    }
  };
  for (const node of root.children) writeNode(node, 1);
  lines.push('</roblox>');
  return lines.join(newline) + newline;
}
