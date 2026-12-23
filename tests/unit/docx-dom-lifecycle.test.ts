import JSZip from 'jszip';
import {it, expect, vi} from 'vitest';
vi.mock('../../engine/src/export/documentPrint', async (original) => ({
  ...(await original<typeof import('@marklflow/engine')>()),
  waitForLayout: vi.fn(async () => {}),
}));
import {waitForLayout} from '@marklflow/engine';
import {exportDocumentToDocx} from '@marklflow/engine/docx';

import {sharedDom} from '@/src/platform/web/sharedDom';
import {htmlArtifact} from './export-fixtures';
const flush = async () => {
  for (let i = 0; i < 60; i++) await Promise.resolve();
};
it('waits for the existing DOM step and releases the measurement host before returning DOCX bytes', async () => {
  let release = () => {};
  const blocker = sharedDom.step(
    'foreground',
    'engine',
    new AbortController().signal,
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  await flush();
  const pending = exportDocumentToDocx(htmlArtifact('<h1>HTML document</h1>'));
  await flush();
  expect(document.querySelector('.mf-docx-export-stage')).toBeNull();
  release();
  await blocker;
  expect((await pending).size).toBeGreaterThan(0);
  expect(document.querySelector('.mf-docx-export-stage')).toBeNull();
  expect(sharedDom.snapshot()).toMatchObject({active: undefined, waiting: [], blocked: false});
});
it('cleans failed measurement and allows the next explicit export', async () => {
  vi.mocked(waitForLayout).mockRejectedValueOnce(new Error('layout failed'));
  await expect(exportDocumentToDocx(htmlArtifact('<p>x</p>'))).rejects.toThrow('layout failed');
  expect(document.querySelector('.mf-docx-export-stage')).toBeNull();
  expect((await exportDocumentToDocx(htmlArtifact('<p>retry</p>'))).size).toBeGreaterThan(0);
});

async function xmlParts(html: string) {
  const blob = await exportDocumentToDocx(htmlArtifact(html), {allowSourceFallback: true});
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  return {
    document: await zip.file('word/document.xml')!.async('string'),
    numbering: await zip.file('word/numbering.xml')!.async('string'),
  };
}
it('preserves zero and negative ordered list starts from canonical HTML', async () => {
  const xml = await xmlParts(
    '<ol start="0"><li>zero</li></ol><ol start="-2"><li>negative</li></ol>',
  );
  expect(xml.numbering).toContain('<w:start w:val="0"');
  expect(xml.numbering).toContain('<w:start w:val="-2"');
});
it('emits actual destinations for container and linked inline HTML anchors', async () => {
  const xml = await xmlParts(
    '<section id="target"><p>Target</p></section><p><a id="linked" href="#target">Linked anchor</a><a href="#linked">Return</a></p>',
  );
  const root = document.createElement('div');
  root.innerHTML = xml.document;
  const names = [...root.getElementsByTagName('w:bookmarkStart')].map((node) =>
    node.getAttribute('w:name'),
  );
  const targets = [...root.getElementsByTagName('w:hyperlink')]
    .map((node) => node.getAttribute('w:anchor'))
    .filter(Boolean);
  expect(targets).toHaveLength(2);
  for (const target of targets) expect(names).toContain(target);
});

it('does not leave sibling image conversions running after a failed image releases the DOM host', async () => {
  let calls = 0,
    rejectSibling = () => {};
  vi.stubGlobal(
    'Image',
    vi.fn(function () {
      const image = document.createElement('img');
      image.decode = () => {
        calls++;
        return calls === 1
          ? Promise.reject(new Error('bad image'))
          : new Promise<void>((_resolve, reject) => {
              rejectSibling = () => reject(new Error('discard sibling'));
            });
      };
      return image;
    }),
  );
  try {
    await expect(
      exportDocumentToDocx(
        htmlArtifact(
          '<p><img src="data:image/png;base64,AAAA"><img src="data:image/png;base64,AAAA"></p>',
        ),
        {allowSourceFallback: true},
      ),
    ).rejects.toThrow('bad image');
    expect(document.querySelector('.mf-docx-export-stage')).toBeNull();
    expect(sharedDom.snapshot().active).toBeUndefined();
    expect(calls).toBe(1);
  } finally {
    rejectSibling();
    await flush();
    vi.unstubAllGlobals();
  }
});

it('prepends a #141923 card backdrop rect when exporting .mf-diagram-dark SVGs to DOCX', async () => {
  vi.stubGlobal(
    'Image',
    vi.fn(function () {
      const image = document.createElement('img');
      image.decode = () => Promise.resolve();
      return image;
    }),
  );
  const ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: () => {},
    getImageData: () => ({data: new Uint8ClampedArray([20, 25, 35, 255])}),
  } as unknown as CanvasRenderingContext2D);
  const dataUrlSpy = vi
    .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockReturnValue('data:image/png;base64,iVBORw0KGgo=');

  try {
    const blob = await exportDocumentToDocx(
      htmlArtifact(
        '<figure class="mf-diagram mf-diagram-dark"><svg viewBox="-8 -8 120 60"><path d="M0 0 L10 10" stroke="#e2e8f0"/></svg></figure>' +
          '<figure class="mf-diagram"><svg viewBox="0 0 100 50"><path d="M0 0 L10 10" stroke="#111827"/></svg></figure>',
      ),
      {allowSourceFallback: true},
    );
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const svgFiles = Object.keys(zip.files).filter((name) => name.endsWith('.svg'));
    expect(svgFiles).toHaveLength(2);
    const svgs = await Promise.all(svgFiles.map((name) => zip.file(name)!.async('string')));

    const darkSvg = svgs.find((content) => content.includes('stroke="#e2e8f0"'));
    const lightSvg = svgs.find((content) => content.includes('stroke="#111827"'));
    expect(darkSvg).toBeDefined();
    expect(lightSvg).toBeDefined();
    expect(darkSvg).toMatch(
      /<svg[^>]*><rect[^>]*x="-8"[^>]*y="-8"[^>]*width="120"[^>]*height="60"[^>]*rx="6"[^>]*fill="#141923"/,
    );
    expect(lightSvg).not.toContain('fill="#141923"');
  } finally {
    ctxSpy.mockRestore();
    dataUrlSpy.mockRestore();
    vi.unstubAllGlobals();
  }
});
