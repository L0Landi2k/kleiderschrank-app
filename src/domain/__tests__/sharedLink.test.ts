import { describe, expect, test } from '@jest/globals';

import { extractUrl, isInsideDir, parseSharedPage } from '../sharedLink';

describe('extractUrl', () => {
  test('findet die Adresse im geteilten Text', () => {
    expect(extractUrl('Schau mal: https://www.zalando.de/kleid-abc.html via Zalando-App')).toBe('https://www.zalando.de/kleid-abc.html');
  });
  test('schneidet Satzzeichen am Ende ab', () => {
    expect(extractUrl('Das hier (https://www2.hm.com/de_de/productpage.123.html).')).toBe('https://www2.hm.com/de_de/productpage.123.html');
    expect(extractUrl('https://shop.de/a?x=1!')).toBe('https://shop.de/a?x=1');
  });
  test('lässt Klammern in der Adresse stehen', () => {
    expect(extractUrl('https://de.wikipedia.org/wiki/Hose_(Kleidung)')).toBe('https://de.wikipedia.org/wiki/Hose_(Kleidung)');
  });
  test('kein Link oder Unsinn', () => {
    expect(extractUrl('Nur Text ohne Link')).toBeUndefined();
    expect(extractUrl('')).toBeUndefined();
    expect(extractUrl(undefined)).toBeUndefined();
    expect(extractUrl('javascript:alert(1)')).toBeUndefined();
    expect(extractUrl('http://localhost')).toBeUndefined();
  });
});

const ZALANDO_LIKE = `<!doctype html><html><head>
<title>Kleid – schwarz | ZALANDO</title>
<meta property="og:title" content="Anna Field Jerseykleid - black | ZALANDO">
<meta property="og:image" content="https://img01.ztat.net/article/spp-media-p1/abc.jpg?imwidth=1800&amp;filter=packshot">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Jerseykleid","brand":{"@type":"Brand","name":"Anna Field"},
"color":"black","offers":[{"@type":"Offer","price":"29.95","priceCurrency":"EUR"}],"description":"Figurbetont geschnitten. Das Model ist 178 cm groß und trägt Größe S."}</script>
</head><body></body></html>`;

const HM_LIKE = `<html><head>
<meta name="description" content="Weiter Schnitt">
<meta property="og:title" content='Oversized Hemd aus Leinen' />
<meta property="og:image" content="//image.hm.com/assets/hm/12/34/hemd.jpg" />
<meta property="product:price:amount" content="34,99">
<meta property="product:price:currency" content="EUR">
<script type="application/ld+json">{"@graph":[{"@type":"BreadcrumbList"},{"@type":"ProductGroup","name":"Oversized Hemd","brand":"H&amp;M"}]}</script>
</head></html>`;

describe('parseSharedPage', () => {
  test('Zalando-ähnlich: JSON-LD mit Marke, Preis, Passform', () => {
    const page = parseSharedPage(ZALANDO_LIKE, 'https://www.zalando.de/kleid-abc.html');
    expect(page.imageUrl).toBe('https://img01.ztat.net/article/spp-media-p1/abc.jpg?imwidth=1800&filter=packshot');
    expect(page.product.name).toBe('Jerseykleid');
    expect(page.product.brand).toBe('Anna Field');
    expect(page.product.price).toBe(29.95);
    expect(page.product.currency).toBe('EUR');
    expect(page.product.colors).toEqual(['black']);
    expect(page.product.url).toBe('https://www.zalando.de/kleid-abc.html');
    expect(page.product.fit?.cut).toBe('slim');
    expect(page.product.fit?.modelHeightCm).toBe(178);
  });

  test('H&M-ähnlich: product:price, ProductGroup im @graph, Bild ohne Schema', () => {
    const page = parseSharedPage(HM_LIKE, 'https://www2.hm.com/de_de/productpage.123.html');
    expect(page.imageUrl).toBe('https://image.hm.com/assets/hm/12/34/hemd.jpg');
    expect(page.product.name).toBe('Oversized Hemd');
    expect(page.product.brand).toBe('H&M');
    expect(page.product.price).toBe(34.99);
    expect(page.product.fit?.cut).toBe('oversized');
  });

  test('ohne og:image: kein Bild, Titel aus <title>', () => {
    const page = parseSharedPage('<html><head><title> Schöne Jacke &ndash; Shop </title></head></html>', 'https://shop.de/jacke');
    expect(page.imageUrl).toBeUndefined();
    expect(page.product.name).toBe('Schöne Jacke – Shop');
    expect(page.product.price).toBeUndefined();
  });

  test('relatives Bild wird absolut, fremde Protokolle fallen weg', () => {
    expect(parseSharedPage('<meta property="og:image" content="/media/rock.png">', 'https://shop.de/p/rock?id=1').imageUrl).toBe(
      'https://shop.de/media/rock.png',
    );
    expect(parseSharedPage('<meta property="og:image" content="javascript:alert(1)">', 'https://shop.de/').imageUrl).toBeUndefined();
  });

  test('JSON-LD-Bild als Ersatz für og:image', () => {
    const html = '<script type="application/ld+json">{"@type":"Product","name":"Rock","image":[{"url":"https://cdn.shop.de/r.jpg"}]}</script>';
    expect(parseSharedPage(html, 'https://shop.de/').imageUrl).toBe('https://cdn.shop.de/r.jpg');
  });
});

describe('isInsideDir', () => {
  const dir = 'file:///data/user/0/app/cache/share-in/';
  test('nur Dateien direkt im Ablageordner', () => {
    expect(isInsideDir(`${dir}in_abc.jpg`, dir)).toBe(true);
    expect(isInsideDir(`${dir}../secrets.db`, dir)).toBe(false);
    expect(isInsideDir(`${dir}sub/x.jpg`, dir)).toBe(false);
    expect(isInsideDir(`${dir}..%2Fx.jpg`, dir)).toBe(false);
    expect(isInsideDir('https://evil.example/x.jpg', dir)).toBe(false);
    expect(isInsideDir('content://media/external/images/1', dir)).toBe(false);
    expect(isInsideDir(dir, dir)).toBe(false);
    expect(isInsideDir(`${dir}x.jpg`, '')).toBe(false);
  });
});
