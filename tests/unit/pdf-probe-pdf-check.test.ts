// @vitest-environment node
import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {reportPdf,parseObjects,parseToUnicode,lookupCMap,tokenize,findMarkers} from '../../scripts/pdf-probe-pdf-check';

const fixture=new URL('../fixtures/pdf/webview2-probe-2026-11-03.pdf',import.meta.url);
const streamObject=(bytes:Buffer,filter='')=>`1 0 obj\n<</Length ${bytes.length} ${filter}>>stream\n${bytes.toString('latin1')}\nendstream\nendobj`;

it('regresses the archived native WebView2 output and marker pages',()=>{
 const bytes=readFileSync(fixture);
 expect(createHash('sha256').update(bytes).digest('hex')).toBe('38bbc878fe6341970ff13b9d2218b24d076b43fc3111b6fa3062798312b63489');
 const report=reportPdf(bytes);
 expect(report.pages).toBe(3);
 for(const page of report.pageReports){
  expect(page.width).toBeCloseTo(594.96,1);
  expect(page.height).toBeCloseTo(841.92,1);
  expect(page.text.trim().length).toBeGreaterThan(20);
 }
 expect(findMarkers(report,['MF-PROBE-HEAD-20261102-7f3dd5e','MF-PROBE-TAIL-20261102-7f3dd5e']).map(entry=>entry.pages)).toEqual([[1],[3]]);
 expect(report.fontsWithToUnicode).toBeGreaterThan(0);
});

it.each(['ObjStm','XRef'])('rejects unsupported %s objects',(type)=>{
 expect(()=>reportPdf(Buffer.from(`%PDF-1.7\n1 0 obj <</Type /${type}>> endobj`))).toThrow(/不支持/);
});
it('rejects encrypted and missing-page documents',()=>{
 expect(()=>reportPdf(Buffer.from('%PDF-1.7\ntrailer << /Encrypt 2 0 R >>'))).toThrow(/加密/);
 expect(()=>reportPdf(Buffer.from('%PDF-1.7\n%%EOF'))).toThrow(/页面树/);
});
it('uses declared byte length even when stream bytes contain end markers',()=>{
 const content=Buffer.from('endstream endobj 99 0 obj fake','latin1');
 const objects=parseObjects(streamObject(content)+'\n2 0 obj <</Test 1>> endobj');
 expect(objects.get(1)?.stream?.equals(content)).toBe(true);
 expect(objects.size).toBe(2);
});
it('rejects malformed or indirect stream lengths and invalid compressed bytes',()=>{
 expect(()=>parseObjects('1 0 obj <</Length 2 0 R>>stream\nxx\nendstream\nendobj')).toThrow(/间接/);
 expect(()=>parseObjects(streamObject(Buffer.from('bad'),'/Filter /FlateDecode'))).toThrow(/解压/);
 expect(()=>parseObjects('1 0 obj <</Length 999>>stream\nx\nendstream\nendobj')).toThrow(/越界/);
});
it('rejects expansion beyond the per-stream budget rather than returning raw bytes',()=>{
 const bomb=deflateSync(Buffer.alloc(16*1024*1024+1));
 expect(()=>parseObjects(streamObject(bomb,'/Filter /FlateDecode'))).toThrow(/上限/);
});
it('keeps scalar CMap ranges compact and bounds explicit mappings',()=>{
 const map=parseToUnicode('1 beginbfrange <0000> <FFFF> <0000> endbfrange');
 expect(map.chars.size).toBe(0);
 expect(map.ranges).toHaveLength(1);
 expect(lookupCMap(map,65)).toBe('A');
 const tooMany='1 beginbfrange <000000> <020000> ['+'<0041> '.repeat(65_537)+'] endbfrange';
 expect(()=>parseToUnicode(tooMany)).toThrow(/条目超限/);
});
it('rejects oversized content instead of extracting a truncated prefix',()=>{
 expect(()=>tokenize(' '.repeat(8*1024*1024+1))).toThrow(/上限/);
});
it('rejects cyclic page trees without recursive expansion',()=>{
 const pdf='%PDF-1.7\n1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj\n2 0 obj <</Type /Pages /Kids [2 0 R]>> endobj';
 expect(()=>reportPdf(Buffer.from(pdf))).toThrow(/循环/);
});
