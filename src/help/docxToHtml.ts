/**
 * docxToHtml — đọc file Word (.docx) ngay trên trình duyệt để xem trong cửa sổ "Hướng dẫn sử dụng".
 * Dùng XLSX.CFB (có sẵn trong dự án) để giải nén, rồi dựng HTML đơn giản từ word/document.xml:
 *  tiêu đề (Heading1–3, Title), đoạn văn (căn lề, đậm, nghiêng, gạch chân, màu, cỡ chữ), danh sách (numPr ⇒ "•"),
 *  bảng (nền ô), ảnh (word/media qua _rels), liên kết. Không cần thư viện mới.
 */
import * as XLSX from 'xlsx';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const kids = (el: Element, ns: string, name: string) => Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1 && (n as Element).namespaceURI === ns && (n as Element).localName === name);
const kid = (el: Element | null | undefined, ns: string, name: string) => (el ? kids(el, ns, name)[0] : undefined);
const wval = (el: Element | undefined) => el?.getAttributeNS(W, 'val') ?? el?.getAttribute('w:val') ?? null;
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' };

export interface DocxHtml {
  html: string;
  /** Các object URL của ảnh — gọi revoke khi đóng để giải phóng bộ nhớ. */
  urls: string[];
}

export const docxToHtml = (buf: ArrayBuffer): DocxHtml => {
  const cfb = XLSX.CFB.read(new Uint8Array(buf), { type: 'array' });
  const file = (p: string) => {
    const i = cfb.FullPaths.findIndex((x) => x.toLowerCase() === `root entry/${p}`.toLowerCase());
    return i < 0 ? null : (cfb.FileIndex[i].content as unknown as Uint8Array);
  };
  const text = (p: string) => {
    const c = file(p);
    return c ? new TextDecoder('utf-8').decode(c) : '';
  };
  const xml = text('word/document.xml');
  if (!xml) throw new Error('Không đọc được nội dung file Word.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  // Quan hệ rId → file ảnh / đường link
  const rels = new Map<string, { target: string; external: boolean }>();
  const relDoc = new DOMParser().parseFromString(text('word/_rels/document.xml.rels'), 'application/xml');
  Array.from(relDoc.getElementsByTagName('Relationship')).forEach((r) => rels.set(r.getAttribute('Id') || '', { target: r.getAttribute('Target') || '', external: r.getAttribute('TargetMode') === 'External' }));
  const urls: string[] = [];
  const imgUrl = new Map<string, string>();
  const imageOf = (rid: string) => {
    if (imgUrl.has(rid)) return imgUrl.get(rid)!;
    const rel = rels.get(rid);
    if (!rel) return '';
    const path = rel.target.startsWith('/') ? rel.target.slice(1) : `word/${rel.target}`;
    const c = file(path);
    if (!c) return '';
    const ext = path.split('.').pop()!.toLowerCase();
    const url = URL.createObjectURL(new Blob([c], { type: MIME[ext] || 'application/octet-stream' }));
    urls.push(url);
    imgUrl.set(rid, url);
    return url;
  };

  const run = (r: Element): string => {
    const pr = kid(r, W, 'rPr');
    let out = '';
    Array.from(r.childNodes).forEach((n) => {
      if (n.nodeType !== 1) return;
      const e = n as Element;
      if (e.namespaceURI === W && e.localName === 't') out += esc(e.textContent || '');
      else if (e.namespaceURI === W && e.localName === 'tab') out += '&emsp;';
      else if (e.namespaceURI === W && (e.localName === 'br' || e.localName === 'cr')) out += '<br/>';
      else if (e.namespaceURI === W && e.localName === 'drawing') {
        const blip = e.getElementsByTagNameNS(A, 'blip')[0];
        const rid = blip?.getAttributeNS(R, 'embed') || '';
        const ext = e.getElementsByTagNameNS(WP, 'extent')[0];
        const wpx = ext ? Math.round(Number(ext.getAttribute('cx')) / 9525) : 0;
        const url = rid ? imageOf(rid) : '';
        if (url) out += `<img src="${url}" alt="" style="max-width:100%;${wpx ? `width:${wpx}px;` : ''}height:auto"/>`;
      }
    });
    if (!out) return '';
    const st: string[] = [];
    const color = wval(kid(pr, W, 'color'));
    if (color && color !== 'auto') st.push(`color:#${color}`);
    const sz = wval(kid(pr, W, 'sz'));
    if (sz) st.push(`font-size:${Math.round((Number(sz) / 2) * 1.333)}px`);
    const shd = kid(pr, W, 'shd')?.getAttributeNS(W, 'fill');
    if (shd && shd !== 'auto') st.push(`background:#${shd}`);
    const on = (name: string) => {
      const e = kid(pr, W, name);
      return !!e && wval(e) !== '0' && wval(e) !== 'false';
    };
    if (on('b')) out = `<b>${out}</b>`;
    if (on('i')) out = `<i>${out}</i>`;
    if (kid(pr, W, 'u') && wval(kid(pr, W, 'u')) !== 'none') out = `<u>${out}</u>`;
    return st.length ? `<span style="${st.join(';')}">${out}</span>` : out;
  };

  const inline = (p: Element): string =>
    Array.from(p.childNodes)
      .map((n) => {
        if (n.nodeType !== 1) return '';
        const e = n as Element;
        if (e.namespaceURI !== W) return '';
        if (e.localName === 'r') return run(e);
        if (e.localName === 'hyperlink') {
          const rel = rels.get(e.getAttributeNS(R, 'id') || '');
          const inner = inline(e);
          return rel?.external ? `<a href="${esc(rel.target)}" target="_blank" rel="noopener">${inner}</a>` : inner;
        }
        if (e.localName === 'ins' || e.localName === 'smartTag' || e.localName === 'sdt' || e.localName === 'sdtContent' || e.localName === 'fldSimple') return inline(e);
        return '';
      })
      .join('');

  const para = (p: Element): string => {
    const pr = kid(p, W, 'pPr');
    const style = (wval(kid(pr, W, 'pStyle')) || '').toLowerCase();
    const jc = wval(kid(pr, W, 'jc'));
    const list = !!kid(pr, W, 'numPr') || style.includes('list');
    const body = inline(p);
    const align = jc === 'center' ? 'text-align:center;' : jc === 'right' ? 'text-align:right;' : jc === 'both' ? 'text-align:justify;' : '';
    const tag = /^(title|heading1|1)$/.test(style) ? 'h1' : /^(heading2|2|subtitle)$/.test(style) ? 'h2' : /^(heading3|3)$/.test(style) ? 'h3' : /^heading[4-9]$/.test(style) ? 'h4' : 'p';
    if (!body.trim()) return tag === 'p' ? '<p class="hd-empty">&nbsp;</p>' : '';
    if (list) return `<p class="hd-li" style="${align}"><span class="hd-bullet">•</span>${body}</p>`;
    return `<${tag} style="${align}">${body}</${tag}>`;
  };

  const table = (t: Element): string => {
    const rows = kids(t, W, 'tr')
      .map((tr) => {
        const cells = kids(tr, W, 'tc')
          .map((tc) => {
            const tcPr = kid(tc, W, 'tcPr');
            const fill = kid(tcPr, W, 'shd')?.getAttributeNS(W, 'fill');
            const span = Number(wval(kid(tcPr, W, 'gridSpan')) || 1);
            const vm = kid(tcPr, W, 'vMerge');
            if (vm && wval(vm) !== 'restart') return ''; // ô bị gộp dọc
            return `<td${span > 1 ? ` colspan="${span}"` : ''}${fill && fill !== 'auto' ? ` style="background:#${fill}"` : ''}>${block(tc)}</td>`;
          })
          .join('');
        return `<tr>${cells}</tr>`;
      })
      .join('');
    return `<div class="hd-table"><table>${rows}</table></div>`;
  };

  const block = (el: Element): string =>
    Array.from(el.childNodes)
      .map((n) => {
        if (n.nodeType !== 1) return '';
        const e = n as Element;
        if (e.namespaceURI !== W) return '';
        if (e.localName === 'p') return para(e);
        if (e.localName === 'tbl') return table(e);
        if (e.localName === 'sdt') return block(kid(e, W, 'sdtContent') || e);
        return '';
      })
      .join('');

  const body = doc.getElementsByTagNameNS(W, 'body')[0];
  return { html: body ? block(body) : '', urls };
};
