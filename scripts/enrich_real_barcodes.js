'use strict';

/**
 * ============================================================================
 * VIASA SYSTEM V1.5 - ENRIQUECIMIENTO DE CÓDIGOS DE BARRAS REALES (GS1)
 * ============================================================================
 * 4 Capas en estricto orden de prioridad (Regla Cero Invenciones):
 *   CAPA 1: Diccionario de códigos reales pre-verificados en Venezuela
 *   CAPA 3: Productos artesanales / por peso / producción propia -> INTERNO_POS
 *   CAPA 2: APIs abiertas (Open Food / Products / Beauty / Petfood Facts)
 *           con validación matemática GS1, filtro estricto marca+variante+tamaño
 *           y caché persistente en data/barcode_lookup_cache.json
 *   CAPA 4: Sin coincidencia exacta -> PENDIENTE_FISICO (codigo_barras = "")
 *
 * Además:
 *   - Regenera gráficos SVG reales en /media/barcodes/{sku}.svg (EAN-13, EAN-8,
 *     UPC-A o CODE-128 según formato), copiándolos a VIASA_System_V1.5 + media_bucket.
 *   - Purga códigos ficticios/RIF heredados en stores/productos.json.
 *   - Escribe data/viveres_nueva_viasa_seed.json + .js y el reporte auditado.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const dns = require('dns');

if (typeof dns.setDefaultResultOrder === 'function') {
    dns.setDefaultResultOrder('ipv4first');
}

const ROOT_DIR = path.resolve(__dirname, '..');
const V15_DIR = path.join(ROOT_DIR, 'VIASA_System_V1.5');
const HAVE_V15 = fs.existsSync(V15_DIR) && fs.existsSync(path.join(V15_DIR, 'server_local_v1_5.js'));

const SEED_JSON_PATH = path.join(ROOT_DIR, 'data', 'viveres_nueva_viasa_seed.json');
const SEED_JS_PATH = path.join(ROOT_DIR, 'data', 'viveres_nueva_viasa_seed.js');
const CACHE_PATH = path.join(ROOT_DIR, 'data', 'barcode_lookup_cache.json');
const REPORT_PATH = path.join(ROOT_DIR, 'data', 'barcode_enrichment_report.json');

const ARGS = new Set(process.argv.slice(2));
const OFFLINE_CACHE_ONLY = ARGS.has('--offline-cache');

// ============================================================================
// 1. VALIDACIÓN MATEMÁTICA GS1 + DETECCIÓN DE CÓDIGOS FICTICIOS
// ============================================================================
function validarGS1(code) {
    const s = String(code || '').trim();
    if (!/^(?:\d{8}|\d{12}|\d{13})$/.test(s)) return false;
    const digits = s.split('').map(Number);
    const check = digits.pop();
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
        const posFromRight = digits.length - i;
        sum += digits[i] * (posFromRight % 2 === 1 ? 3 : 1);
    }
    return ((10 - (sum % 10)) % 10) === check;
}

function detectarFormatoGS1(code) {
    const s = String(code || '').trim();
    if (/^\d{13}$/.test(s)) return 'EAN13';
    if (/^\d{12}$/.test(s)) return 'UPCA';
    if (/^\d{8}$/.test(s)) return 'EAN8';
    return 'CODE128';
}

function esCodigoFicticio(code) {
    const s = String(code || '').trim();
    if (!s) return false;
    if (/^759311631/i.test(s)) return true;    // Códigos ficticios generados con el RIF
    if (/^759123400/i.test(s)) return true;    // Secuenciales PNV falsos
    if (/^7598000/i.test(s)) return true;      // Secuenciales almacén falsos
    if (/^75910010020/i.test(s)) return true;  // Relleno secuencial
    if (/^759\d{4}$/.test(s)) return true;     // Códigos de 7 dígitos falsos (PRD-001..011)
    if (!validarGS1(s)) return true;
    return false;
}

function canonicalBarcodeKey(code) {
    const digits = String(code || '').replace(/\D+/g, '');
    if (!digits) return '';
    return digits.replace(/^0+/, '') || digits;
}

function normalizeText(str) {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^\w\s./-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// ============================================================================
// 2. GENERADORES SVG REALES: EAN-13, UPC-A, EAN-8 Y CODE-128B
// ============================================================================
const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const EAN_G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const EAN_R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const EAN13_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

const CODE128_PATTERNS = [
    '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
    '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
    '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
    '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
    '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
    '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
    '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
    '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
    '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
    '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
    '114131', '311141', '411131', '211412', '211214', '211232', '2331112'
];

function escapeXml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function renderLinearBitsSvg(bits, guardMask, caption, modW = 3, baseBarH = 66) {
    const quiet = 11 * modW;
    const totalW = bits.length * modW + quiet * 2;
    const guardExtra = 6;
    const totalH = baseBarH + guardExtra + 28;
    const rects = [];

    let i = 0;
    while (i < bits.length) {
        if (bits[i] === '1') {
            const isGuard = guardMask[i] === '1';
            const start = i;
            while (i < bits.length && bits[i] === '1' && (guardMask[i] === '1') === isGuard) i++;
            const x = quiet + start * modW;
            const w = (i - start) * modW;
            const h = isGuard ? (baseBarH + guardExtra) : baseBarH;
            rects.push(`<rect x="${x}" y="10" width="${w}" height="${h}" fill="#111111"/>`);
        } else {
            i++;
        }
    }

    const safeCap = escapeXml(caption);
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}" role="img" aria-label="Código ${safeCap}">
  <rect width="100%" height="100%" fill="#FFFFFF"/>
  ${rects.join('')}
  <text x="${totalW / 2}" y="${baseBarH + guardExtra + 24}" text-anchor="middle" font-family="Consolas, 'Courier New', monospace" font-size="14" font-weight="700" fill="#111111">${safeCap}</text>
</svg>`;
}

function generateEAN13Svg(code13, labelOverride) {
    const d = String(code13).split('').map(Number);
    const par = EAN13_PARITY[d[0]];
    let bits = '101';
    let guard = '111';
    for (let i = 0; i < 6; i++) {
        const digit = d[i + 1];
        bits += par[i] === 'L' ? EAN_L[digit] : EAN_G[digit];
        guard += '0000000';
    }
    bits += '01010';
    guard += '11111';
    for (let i = 0; i < 6; i++) {
        bits += EAN_R[d[i + 7]];
        guard += '0000000';
    }
    bits += '101';
    guard += '111';
    return renderLinearBitsSvg(bits, guard, labelOverride || code13, 3, 66);
}

function generateUPCASvg(code12) {
    // UPC-A es matemáticamente EAN-13 con dígito inicial '0'
    return generateEAN13Svg(`0${code12}`, code12);
}

function generateEAN8Svg(code8) {
    const d = String(code8).split('').map(Number);
    let bits = '101';
    let guard = '111';
    for (let i = 0; i < 4; i++) {
        bits += EAN_L[d[i]];
        guard += '0000000';
    }
    bits += '01010';
    guard += '11111';
    for (let i = 0; i < 4; i++) {
        bits += EAN_R[d[i + 4]];
        guard += '0000000';
    }
    bits += '101';
    guard += '111';
    return renderLinearBitsSvg(bits, guard, code8, 3, 62);
}

function generateCode128Svg(text, captionText) {
    const clean = String(text || '').replace(/[^\x20-\x7E]/g, '').trim() || 'VIV-000';
    const values = [104];
    let checksum = 104;
    for (let i = 0; i < clean.length; i++) {
        const val = clean.charCodeAt(i) - 32;
        values.push(val);
        checksum += val * (i + 1);
    }
    values.push(checksum % 103);
    values.push(106);

    let bits = '';
    for (const val of values) {
        const pat = CODE128_PATTERNS[val] || '';
        for (let p = 0; p < pat.length; p++) {
            bits += (p % 2 === 0 ? '1' : '0').repeat(Number(pat[p]));
        }
    }
    const guard = '0'.repeat(bits.length);
    return renderLinearBitsSvg(bits, guard, captionText || clean, 2, 56);
}

function generateBarcodeSvgForSku(skuItem) {
    const code = String(skuItem.codigo_barras || '').trim();
    const fmt = String(skuItem.barcode_formato || '').toUpperCase();
    if (code && validarGS1(code)) {
        if (fmt === 'EAN8' && /^\d{8}$/.test(code)) return generateEAN8Svg(code);
        if (fmt === 'UPCA' && /^\d{12}$/.test(code)) return generateUPCASvg(code);
        if (/^\d{13}$/.test(code)) return generateEAN13Svg(code);
        if (/^\d{12}$/.test(code)) return generateUPCASvg(code);
        if (/^\d{8}$/.test(code)) return generateEAN8Svg(code);
    }
    const internalId = String(skuItem.sku_interno || skuItem.sku || skuItem.id || 'SKU').trim();
    return generateCode128Svg(internalId, internalId);
}

// ============================================================================
// 3. CAPA 1 — DICCIONARIO PRE-VERIFICADO DE VENEZUELA
// ============================================================================
const DICCIONARIO_VE = [
    {
        match: (p) => p.sku_interno === 'VIV-F03-001' || (normalizeText(p.nombre).includes('harina') && normalizeText(p.nombre).includes('p.a.n') && normalizeText(p.nombre).includes('blanca') && normalizeText(p.presentacion).includes('1 kg')),
        codigo: '7591002200145',
        alternativos: [],
        nota: 'Harina P.A.N. Blanca 1 Kg'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F03-007' || (normalizeText(p.marca) === 'robin hood' && normalizeText(p.nombre).includes('todo uso') && normalizeText(p.presentacion).includes('1 kg')),
        codigo: '7591104243101',
        alternativos: [],
        nota: 'Harina de Trigo Robin Hood 1 Kg'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F01-001' || (normalizeText(p.marca) === 'mavesa' && normalizeText(p.nombre).includes('margarina') && normalizeText(p.presentacion).includes('250g')),
        codigo: '75930868',
        alternativos: [],
        nota: 'Margarina Mavesa 250g (EAN-8)'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F01-008' || (normalizeText(p.marca) === 'mavesa' && normalizeText(p.nombre).includes('mayonesa') && normalizeText(p.nombre).includes('vidrio') && normalizeText(p.presentacion).includes('175g')),
        codigo: '75971403',
        alternativos: [],
        nota: 'Mayonesa Mavesa Vidrio 175g (EAN-8)'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F01-010' || (normalizeText(p.marca) === 'mavesa' && normalizeText(p.nombre).includes('mayonesa') && normalizeText(p.nombre).includes('vidrio') && normalizeText(p.presentacion).includes('445g')),
        codigo: '0719503030123',
        alternativos: ['719503030123'],
        nota: 'Mayonesa Mavesa 445g (EAN-13 / UPC-A)'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F01-012' || (normalizeText(p.marca) === 'mavesa' && normalizeText(p.nombre).includes('mayonesa') && normalizeText(p.presentacion).includes('910g')),
        codigo: '0719503030185',
        alternativos: ['719503030185'],
        nota: 'Mayonesa Mavesa 910g (EAN-13 / UPC-A)'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F01-032' || (normalizeText(p.marca) === 'pampero' && normalizeText(p.presentacion).includes('198g')),
        codigo: '75919184',
        alternativos: [],
        nota: 'Salsa de Tomate Pampero 198g (EAN-8)'
    },
    {
        match: (p) => normalizeText(p.marca) === 'fritz' && normalizeText(p.nombre).includes('soya'),
        codigo: '7591902001125',
        alternativos: [],
        nota: 'Salsa de Soya Fritz'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F02-004' || (normalizeText(p.marca) === 'la campina' && normalizeText(p.presentacion).includes('900g')),
        codigo: '7591014011661',
        alternativos: [],
        nota: 'Leche en Polvo La Campiña 900g'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F02-016' || (normalizeText(p.marca) === 'natulac' && normalizeText(p.nombre).includes('condensada')),
        codigo: '7592396004562',
        alternativos: [],
        nota: 'Leche Condensada Natulac'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F02-025' || (normalizeText(p.marca) === 'flips' && normalizeText(p.nombre).includes('chocolate')),
        codigo: '7591039996271',
        alternativos: [],
        nota: 'Flips Chocolate 220g'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F03-044' || (normalizeText(p.marca) === 'rikesa' && normalizeText(p.presentacion).includes('300g')),
        codigo: '7590006200595',
        alternativos: [],
        nota: 'Rikesa Cheddar 300g'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F03-041' || (normalizeText(p.marca) === 'underwood' && normalizeText(p.presentacion).includes('54g')),
        codigo: '7591072000027',
        alternativos: ['7591072005855'],
        nota: 'Diablitos Underwood 54g'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F03-042' || (normalizeText(p.marca) === 'underwood' && (normalizeText(p.presentacion).includes('110g') || normalizeText(p.presentacion).includes('100g'))),
        codigo: '7591072004346',
        alternativos: [],
        nota: 'Diablitos Underwood 100g/110g'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F04-003' || (normalizeText(p.marca) === 'minalba' && normalizeText(p.presentacion).includes('1.5')),
        codigo: '7591031001959',
        alternativos: [],
        nota: 'Agua Mineral Minalba 1.5 L'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F04-030' || (normalizeText(p.marca) === 'el chichero' && normalizeText(p.presentacion).includes('250ml')),
        codigo: '7591014037951',
        alternativos: [],
        nota: 'Chicha El Chichero Personal'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F05-001' || (normalizeText(p.marca) === 'savoy' && normalizeText(p.nombre).includes('galak')),
        codigo: '7591016854976',
        alternativos: [],
        nota: 'Savoy Galak'
    },
    {
        match: (p) => p.sku_interno === 'VIV-F05-007' || (normalizeText(p.marca) === 'savoy' && normalizeText(p.nombre).includes('toronto')),
        codigo: '7591016161128',
        alternativos: [],
        nota: 'Savoy Toronto Unidad'
    }
];

// ============================================================================
// 4. CAPA 3 — CLASIFICADOR DE ARTESANALES / PRODUCCIÓN PROPIA / POR PESO
// ============================================================================
function esProductoInternoPos(p) {
    const origen = normalizeText(p.origen);
    const nombre = normalizeText(p.nombre);
    const marca = normalizeText(p.marca);
    const unidad = String(p.unidad || '').trim().toUpperCase();

    // Malta Polar 355ml en Cafetería es producto envasado de marca, no artesanal
    if (p.id === 'PRD-012' || nombre.includes('malta polar')) return false;
    if (['panaderia', 'pasteleria', 'cafetin'].includes(origen)) return true;
    if (unidad === 'KG') return true; // Charcutería / quesos / jamones vendidos por peso
    if (marca === 'nueva viasa' || marca === 'la granja' || marca === 'el canaveral') return true;
    if (/^(huevos|catalinas|bandeja tequenos|bandeja pastelitos|hielo en bolsa|barquilla|conos? |paleta artesanal)/i.test(nombre)) return true;
    if (/^jugo pasteurizado (naranja|manzana|papelon|galon)/i.test(nombre)) return true;
    if (/^(queso blanco|queso semiduro|queso de mano|queso guayanes|crema \/ natilla|suero)/.test(nombre)) return true;
    if (marca === 'helados local' && /tina |vasito /i.test(nombre)) return true;
    return false;
}

// ============================================================================
// 5. CAPA 2 — CONSULTA APIs ABIERTAS CON FILTRO ESTRICTO DE PRECISIÓN
// ============================================================================
function extractSizes(text) {
    const s = normalizeText(text).replace(/,/g, '.');
    const results = [];
    const rx = /(\d+(?:\.\d+)?)\s*(kg|kilo|kilos|gr|g|ml|cc|cl|litros?|lts?|l|oz|unds?|unidades?|uds?|rollos?)\b/gi;
    let m;
    while ((m = rx.exec(s)) !== null) {
        const val = parseFloat(m[1]);
        const u = m[2].toLowerCase();
        if (!Number.isFinite(val) || val <= 0) continue;
        if (u === 'kg' || u === 'kilo' || u === 'kilos') results.push({ dim: 'mass', val: val * 1000 });
        else if (u === 'g' || u === 'gr') results.push({ dim: 'mass', val });
        else if (u === 'oz') results.push({ dim: 'mass', val: val * 28.3495 });
        else if (u === 'l' || u === 'lt' || u === 'lts' || u.startsWith('litro')) results.push({ dim: 'vol', val: val * 1000 });
        else if (u === 'cl') results.push({ dim: 'vol', val: val * 10 });
        else if (u === 'ml' || u === 'cc') results.push({ dim: 'vol', val });
        else results.push({ dim: 'count', val });
    }
    return results;
}

function brandMatches(skuBrandRaw, candBrandsRaw, candNameRaw) {
    const bNorm = normalizeText(skuBrandRaw)
        .replace(/p\.?\s*a\.?\s*n\.?/g, 'pan')
        .replace(/&/g, ' ')
        .trim();
    if (!bNorm || bNorm === 'varios' || bNorm === 'generico') return true;

    // Ignorar prefijos muy genéricos como "cafe", "flor de"
    const stopTokens = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'cafe', 'san', 'dona']);
    let tokens = bNorm.split(/\s+/).filter(t => t.length >= 2 && !stopTokens.has(t));
    if (tokens.length === 0) tokens = bNorm.split(/\s+/).filter(Boolean);

    const hay = normalizeText(`${candBrandsRaw || ''} ${candNameRaw || ''}`)
        .replace(/p\.?\s*a\.?\s*n\.?/g, 'pan')
        .replace(/-/g, ' ');

    // Alias comunes
    const hayCompact = hay.replace(/\s+/g, '');
    const bCompact = bNorm.replace(/\s+/g, '');
    if (bCompact.length >= 4 && hayCompact.includes(bCompact)) return true;
    if (bNorm.includes('branca') || bNorm.includes('torre del oro')) {
        return hay.includes('torre del oro');
    }
    if (bNorm.includes('7up') && (hay.includes('7 up') || hay.includes('seven up') || hay.includes('7up'))) return true;
    if (bNorm.includes('coca cola') && hay.includes('coca cola')) return true;
    if (bNorm.includes('maltin polar') && (hay.includes('maltin') || hay.includes('polar'))) return true;
    if (bNorm.includes('fama de america') && hay.includes('fama de america')) return true;
    if (bNorm.includes('head shoulders') && hay.includes('head') && hay.includes('shoulders')) return true;
    if (bNorm.includes('lady speed stick') && hay.includes('speed stick')) return true;
    if (bNorm.includes('maggi iberia') && (hay.includes('maggi') || hay.includes('iberia'))) return true;
    if (bNorm.includes('maizoritos') && hay.includes('maizoritos')) return true;

    return tokens.every(tok => hay.includes(tok));
}

const CONFLICTS = [
    ['light', 'zero', 'sin azucar', 'diet', 'integral', 'deslactosada', 'descremada'],
    ['amarilla', 'blanca'],
    ['leudante', 'todo uso'],
    ['espagueti', 'pluma', 'tornillo', 'vermicelli', 'codito'],
    ['tomate', 'aceite', 'agua'],
    ['fresa', 'chocolate', 'vainilla', 'durazno', 'pera', 'manzana', 'naranja', 'uva', 'pina', 'limon', 'mantecado'],
    ['menta', 'cereza', 'negro', 'yerbabuena'],
    ['tartara', 'rosada', 'maiz', 'cheddar', 'ajo', 'bbq', 'inglesa', 'soya'],
    ['azul', 'blanco'],
    ['sobre', 'frasco'],
    ['lata', 'vidrio', 'doy-pack', 'botella']
];

const PRODUCT_TYPES = [
    'margarina', 'mayonesa', 'ketchup', 'mostaza', 'salsa', 'vinagre', 'cubitos', 'adobo', 'sal',
    'leche', 'toddy', 'nesquik', 'chocolisto', 'ovomaltina', 'cereal', 'flips', 'avena', 'cafe', 'nescafe', 'azucar', 'nevazucar',
    'harina', 'arroz', 'pasta', 'espagueti', 'pluma', 'tornillo', 'vermicelli', 'codito',
    'caraotas', 'lentejas', 'arvejas', 'aceite', 'sardina', 'atun', 'diablitos', 'jamon endiablado', 'rikesa', 'maiz', 'guisantes',
    'agua', 'malta', 'maltin', 'refresco', 'coca', 'pepsi', 'frescolita', 'chinotto', '7up', 'golden', 'glup', 'chicha', 'jugo', 'nectar', 'nestea', 'gatorade', 'powerade', 'red bull', 'monster',
    'chocolate', 'galak', 'cri cri', 'carre', 'samba', 'toronto', 'susy', 'cocosette', 'dandy', 'doritos',
    'galleta', 'oreo', 'club social', 'maria', 'soda', 'halls', 'trident', 'clorets', 'bubbaloo',
    'salchicha', 'yogurt', 'helado', 'tina', 'barra',
    'detergente', 'suavizante', 'jabon', 'lavaplatos', 'cloro', 'desinfectante', 'papel higienico', 'servilleta', 'toallin', 'ambientador', 'insecticida',
    'crema dental', 'desodorante', 'champu', 'shampoo', 'crema', 'toallas sanitarias', 'alimento', 'gatos'
];

function variantAndTypeCompatible(sku, candName, candCats) {
    const skuNorm = normalizeText(`${sku.nombre} ${sku.presentacion}`);
    const candNorm = normalizeText(`${candName} ${candCats || ''}`);
    if (!candNorm) return false;

    // 1. Verificar tipo de producto compatible
    const skuTypes = PRODUCT_TYPES.filter(t => skuNorm.includes(t));
    if (skuTypes.length > 0) {
        const hasAnyType = skuTypes.some(t => candNorm.includes(t) ||
            (t === 'ketchup' && candNorm.includes('salsa de tomate')) ||
            (t === 'champu' && candNorm.includes('shampoo')) ||
            (t === 'diablitos' && candNorm.includes('jamon')) ||
            (t === 'refresco' && (candNorm.includes('soda') || candNorm.includes('bebida') || candNorm.includes('gaseosa') || candNorm.includes('cola'))) ||
            (t === 'galleta' && (candNorm.includes('galleta') || candNorm.includes('cookie') || candNorm.includes('biscuit'))) ||
            (t === 'pasta' && (candNorm.includes('spaghetti') || candNorm.includes('espagueti') || candNorm.includes('penne') || candNorm.includes('fusilli') || candNorm.includes('pasta'))) ||
            (t === 'espagueti' && candNorm.includes('spaghetti')) ||
            (t === 'papel higienico' && (candNorm.includes('papel') || candNorm.includes('toilet'))) ||
            (t === 'crema dental' && (candNorm.includes('crema dental') || candNorm.includes('toothpaste') || candNorm.includes('pasta dental'))) ||
            (t === 'detergente' && (candNorm.includes('detergente') || candNorm.includes('polvo') || candNorm.includes('detergent') || candNorm.includes('liquido')))
        );
        if (!hasAnyType) return false;
    }

    // 2. Evitar mezclar variantes opuestas dentro de un mismo grupo de conflicto
    for (const group of CONFLICTS) {
        const inSku = group.filter(k => skuNorm.includes(k));
        const inCand = group.filter(k => candNorm.includes(k));
        if (inSku.length > 0 && inCand.length > 0) {
            const overlap = inSku.some(k => inCand.includes(k));
            if (!overlap) return false;
        }
        // Si uno especifica zero/light/integral y el otro NO, no mezclar
        if (group === CONFLICTS[0]) {
            const dietSku = inSku.length > 0;
            const dietCand = inCand.length > 0;
            if (dietSku !== dietCand) return false;
        }
    }
    return true;
}

function sizeCompatible(sku, candName, candQty) {
    const skuSizes = extractSizes(`${sku.presentacion} ${sku.nombre}`);
    const candSizes = extractSizes(`${candQty || ''} ${candName || ''}`);
    if (skuSizes.length === 0) return true; // Ej. unidad sin gramaje fijo
    if (candSizes.length === 0) return false;

    for (const ss of skuSizes) {
        for (const cs of candSizes) {
            if (ss.dim === cs.dim) {
                const maxV = Math.max(ss.val, cs.val);
                const diff = Math.abs(ss.val - cs.val) / maxV;
                if (diff <= 0.12) return true;
            }
        }
    }
    return false;
}

function candidateScore(sku, cand) {
    const code = String(cand.code || '').replace(/\D+/g, '');
    let score = 0;
    const countries = Array.isArray(cand.countries_tags) ? cand.countries_tags.join(',').toLowerCase() : '';
    if (countries.includes('venezuela')) score += 50;
    if (code.startsWith('759')) score += 45;
    else if (code.startsWith('770') || code.startsWith('071') || code.startsWith('750')) score += 20;
    if (/^\d{13}$/.test(code)) score += 10;
    if (cand.image_front_url) score += 5;
    return score;
}

function fetchJson(url) {
    return new Promise((resolve) => {
        const req = https.get(url, {
            headers: {
                'User-Agent': 'ViasaSystemPOS/1.5 (contacto@nuevaviasa.com)',
                'Accept': 'application/json'
            },
            timeout: 7000
        }, (res) => {
            if (res.statusCode !== 200) {
                res.resume();
                return resolve({ ok: false, status: res.statusCode, products: [] });
            }
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                    resolve({ ok: true, products: Array.isArray(parsed.products) ? parsed.products : [] });
                } catch (_) {
                    resolve({ ok: false, products: [] });
                }
            });
        });
        req.on('timeout', () => { req.destroy(); resolve({ ok: false, products: [] }); });
        req.on('error', () => resolve({ ok: false, products: [] }));
    });
}

function getEndpointHostsForSku(sku) {
    if (sku.familia_id === 'fam_limpieza_hogar') {
        return ['https://world.openproductsfacts.org'];
    }
    if (sku.familia_id === 'fam_higiene_personal') {
        return ['https://world.openbeautyfacts.org'];
    }
    if (sku.familia_id === 'fam_mascotas') {
        return ['https://world.openpetfoodfacts.org'];
    }
    return ['https://ve.openfoodfacts.org', 'https://world.openfoodfacts.org'];
}

function buildSearchTerm(sku) {
    const raw = String(sku.search_query || `${sku.marca} ${sku.nombre} ${sku.presentacion}`).trim();
    return raw.replace(/\([^)]*\)/g, ' ').replace(/–/g, ' ').replace(/\s+/g, ' ').trim();
}

async function lookupOpenFactsForSku(sku, cache) {
    const hosts = getEndpointHostsForSku(sku);
    const terms = buildSearchTerm(sku);
    const fallbackTerms = `${sku.marca} ${sku.presentacion}`.trim();
    const collected = [];

    for (const host of hosts) {
        for (const q of [terms, fallbackTerms]) {
            const cacheKey = `${host}::${normalizeText(q)}`;
            let entry = cache[cacheKey];
            if (!entry && !OFFLINE_CACHE_ONLY) {
                const url = `${host}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=12&fields=code,product_name,brands,quantity,countries_tags,categories,image_front_url`;
                const res = await fetchJson(url);
                entry = { products: res.products || [], fetchedAt: new Date().toISOString() };
                if (res.ok) cache[cacheKey] = entry;
                await new Promise(r => setTimeout(r, 220));
            }
            if (entry && Array.isArray(entry.products)) {
                collected.push(...entry.products);
            }
            if (collected.length >= 6) break;
        }
        if (collected.length >= 6) break;
    }

    // Aplicar filtro estricto GS1 + Marca + Variante + Tamaño
    const valid = [];
    for (const cand of collected) {
        const rawCode = String(cand?.code || '').trim();
        if (!/^(?:\d{8}|\d{12}|\d{13})$/.test(rawCode)) continue;
        if (esCodigoFicticio(rawCode)) continue;
        if (!brandMatches(sku.marca, cand.brands, cand.product_name)) continue;
        if (!variantAndTypeCompatible(sku, cand.product_name, cand.categories)) continue;
        if (!sizeCompatible(sku, cand.product_name, cand.quantity)) continue;
        valid.push({ ...cand, _score: candidateScore(sku, cand) });
    }

    valid.sort((a, b) => b._score - a._score);
    return valid;
}

// ============================================================================
// 6. ESCRITURA EN DIRECTORIOS DE MEDIOS + SEED + STORES LOCALES
// ============================================================================
function writeBarcodeSvgAllTargets(skuCode, svgContent, manifestEntries) {
    const fileName = `${skuCode}.svg`;
    const targets = [
        path.join(ROOT_DIR, 'media', 'barcodes', fileName)
    ];
    if (HAVE_V15) {
        targets.push(path.join(V15_DIR, 'media', 'barcodes', fileName));
        targets.push(path.join(V15_DIR, 'Data', 'media_bucket', 'barcodes', fileName));
    }
    for (const fp of targets) {
        fs.mkdirSync(path.dirname(fp), { recursive: true });
        fs.writeFileSync(fp, svgContent, 'utf8');
    }
    if (manifestEntries) {
        manifestEntries[`/media/barcodes/${fileName}`] = {
            category: 'barcodes',
            filename: fileName,
            url: `/media/barcodes/${fileName}`,
            bytes: Buffer.byteLength(svgContent, 'utf8'),
            updatedAt: new Date().toISOString()
        };
    }
}

function buildSeedUmdJs(payload) {
    return `/**
 * ==============================================================================
 * VIASA SYSTEM V1.5 - CATÁLOGO MAESTRO REAL DE VÍVERES PANADERÍA NUEVA VIASA
 * ==============================================================================
 * Total SKUs individuales: ${payload.totalSkus} | ${payload.familias.length} Familias Comerciales
 * Cero duplicados, GS1 verificados (EAN-13 / EAN-8 / UPC-A) y soporte multi-código.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        const res = factory();
        root.VIASA_VIVERES_FAMILIAS = res.familias;
        root.VIASA_VIVERES_SEED = res.productos;
        root.VIASA_VIVERES_META = { version: res.version, totalSkus: res.totalSkus };
    }
}(typeof self !== 'undefined' ? self : this, function () {
    return ${JSON.stringify(payload, null, 2)};
}));
`;
}

function sanitizeJsonStoreFile(storePath, seedBySku) {
    if (!fs.existsSync(storePath)) return { purged: 0, updated: 0 };
    const raw = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    const list = Array.isArray(raw) ? raw : (raw.records || raw.items || raw.rows || []);
    let purged = 0;
    let updated = 0;

    for (const r of list) {
        if (!r || typeof r !== 'object') continue;
        const skuKey = String(r.sku_interno || r.sku || '').trim().toUpperCase();
        const seedItem = seedBySku.get(skuKey);

        // Purgar cualquier código ficticio o que no pase GS1
        for (const f of ['codigo_barras', 'codigoBarras', 'barcode']) {
            const val = String(r[f] || '').trim();
            if (val && esCodigoFicticio(val)) {
                r[f] = '';
                purged++;
            }
        }
        if (Array.isArray(r.codigos_barras_alternativos)) {
            r.codigos_barras_alternativos = r.codigos_barras_alternativos.filter(c => c && !esCodigoFicticio(c));
        }

        if (seedItem) {
            r.codigo_barras = seedItem.codigo_barras;
            r.codigoBarras = seedItem.codigo_barras;
            r.barcode = seedItem.codigo_barras;
            r.codigos_barras_alternativos = seedItem.codigos_barras_alternativos.slice();
            r.barcode_formato = seedItem.barcode_formato;
            r.barcode_estado = seedItem.barcode_estado;
            r.barcode_url = `/media/barcodes/${seedItem.sku_interno}.svg`;
            updated++;
        } else {
            // Productos base / artesanales (PRD-* / PNV-*)
            const isMalt = r.id === 'PRD-012' || /malta polar/i.test(String(r.nombre || ''));
            if (isMalt) {
                r.barcode_formato = r.codigo_barras ? detectarFormatoGS1(r.codigo_barras) : 'CODE128';
                r.barcode_estado = r.codigo_barras && validarGS1(r.codigo_barras) ? 'VERIFICADO_FABRICA' : 'PENDIENTE_FISICO';
            } else {
                r.codigo_barras = '';
                r.codigoBarras = '';
                r.barcode = '';
                r.codigos_barras_alternativos = [];
                r.barcode_formato = 'QR_INTERNO';
                r.barcode_estado = 'INTERNO_POS';
            }
            const skuForFile = r.sku_interno || r.sku || r.id;
            if (skuForFile) r.barcode_url = `/media/barcodes/${skuForFile}.svg`;
            updated++;
        }
    }

    fs.writeFileSync(storePath, JSON.stringify(raw, null, 2), 'utf8');
    return { purged, updated };
}

async function runPool(items, workerFn, concurrency = 4) {
    let idx = 0;
    const workers = Array.from({ length: concurrency }, async () => {
        while (idx < items.length) {
            const myIdx = idx++;
            await workerFn(items[myIdx], myIdx);
        }
    });
    await Promise.all(workers);
}

async function main() {
    const payload = JSON.parse(fs.readFileSync(SEED_JSON_PATH, 'utf8'));
    const productos = Array.isArray(payload.productos) ? payload.productos : [];
    const cache = fs.existsSync(CACHE_PATH) ? JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8')) : {};

    const usedCanonical = new Set();
    const stats = {
        totalSeedSkus: productos.length,
        verificadoFabricaDiccionario: 0,
        verificadoFabricaApi: 0,
        verificadoFabricaTotal: 0,
        internoPos: 0,
        pendienteFisico: 0,
        codigosAlternativosTotal: 0,
        svgsRegenerados: 0,
        ficticiosPurgadosStores: 0,
        gs1InvalidsPostAudit: 0,
        duplicadosPostAudit: 0
    };

    const apiQueue = [];

    // FASE 1: Capa 1 (Diccionario VE) + Capa 3 (Artesanales/Por peso)
    for (const sku of productos) {
        sku.codigo_barras = '';
        sku.codigoBarras = '';
        sku.barcode = '';
        sku.codigos_barras_alternativos = [];

        const dictHit = DICCIONARIO_VE.find(d => d.match(sku));
        if (dictHit && validarGS1(dictHit.codigo)) {
            const key = canonicalBarcodeKey(dictHit.codigo);
            if (!usedCanonical.has(key)) {
                usedCanonical.add(key);
                const alts = (dictHit.alternativos || []).filter(c => c && !esCodigoFicticio(c));
                sku.codigo_barras = dictHit.codigo;
                sku.codigoBarras = dictHit.codigo;
                sku.barcode = dictHit.codigo;
                sku.codigos_barras_alternativos = alts;
                sku.barcode_formato = detectarFormatoGS1(dictHit.codigo);
                sku.barcode_estado = 'VERIFICADO_FABRICA';
                sku._enrichSource = 'DICCIONARIO_VE';
                stats.verificadoFabricaDiccionario++;
                stats.verificadoFabricaTotal++;
                stats.codigosAlternativosTotal += alts.length;
                continue;
            }
        }

        if (esProductoInternoPos(sku)) {
            sku.barcode_formato = 'QR_INTERNO';
            sku.barcode_estado = 'INTERNO_POS';
            sku._enrichSource = 'INTERNO_POS';
            stats.internoPos++;
            continue;
        }

        apiQueue.push(sku);
    }

    console.log(`[Enrich] Capa 1 (Diccionario VE): ${stats.verificadoFabricaDiccionario} | Capa 3 (INTERNO_POS): ${stats.internoPos} | Cola API Open Facts: ${apiQueue.length}`);

    // FASE 2: Capa 2 (APIs abiertas con concurrencia respetuosa y caché)
    let processedApi = 0;
    const apiCandidatesBySku = new Map();
    await runPool(apiQueue, async (sku) => {
        const candidates = await lookupOpenFactsForSku(sku, cache);
        apiCandidatesBySku.set(sku.sku_interno, candidates);
        processedApi++;
        if (processedApi % 40 === 0 || processedApi === apiQueue.length) {
            console.log(`[Enrich] Consultas Open Facts: ${processedApi}/${apiQueue.length}`);
        }
    }, 4);

    // Guardar caché actualizada
    fs.writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2), 'utf8');

    // Asignación determinística sin duplicados entre SKUs
    for (const sku of apiQueue) {
        const candidates = apiCandidatesBySku.get(sku.sku_interno) || [];
        let primary = '';
        const alts = [];
        for (const c of candidates) {
            const code = String(c.code || '').trim();
            const key = canonicalBarcodeKey(code);
            if (!key || !validarGS1(code)) continue;
            if (!primary) {
                if (!usedCanonical.has(key)) {
                    primary = code;
                    usedCanonical.add(key);
                }
            } else if (!usedCanonical.has(key) && alts.length < 3) {
                alts.push(code);
                usedCanonical.add(key);
            }
        }

        if (primary) {
            sku.codigo_barras = primary;
            sku.codigoBarras = primary;
            sku.barcode = primary;
            sku.codigos_barras_alternativos = alts;
            sku.barcode_formato = detectarFormatoGS1(primary);
            sku.barcode_estado = 'VERIFICADO_FABRICA';
            sku._enrichSource = 'OPEN_FACTS_API';
            stats.verificadoFabricaApi++;
            stats.verificadoFabricaTotal++;
            stats.codigosAlternativosTotal += alts.length;
        } else {
            // Capa 4: Producto de marca sin coincidencia exacta verificada -> PENDIENTE_FISICO
            sku.codigo_barras = '';
            sku.codigoBarras = '';
            sku.barcode = '';
            sku.codigos_barras_alternativos = [];
            sku.barcode_formato = 'CODE128';
            sku.barcode_estado = 'PENDIENTE_FISICO';
            sku._enrichSource = 'PENDIENTE_FISICO';
            stats.pendienteFisico++;
        }
    }

    // Auditoría estricta GS1 y unicidad sobre todo el catálogo
    const seenPrimaryKeys = new Set();
    for (const sku of productos) {
        const cleanSource = sku._enrichSource;
        delete sku._enrichSource;
        sku._tempSource = cleanSource;
        if (sku.barcode_estado === 'VERIFICADO_FABRICA') {
            if (!validarGS1(sku.codigo_barras) || esCodigoFicticio(sku.codigo_barras)) {
                stats.gs1InvalidsPostAudit++;
                throw new Error(`GS1 inválido detectado en ${sku.sku_interno}: ${sku.codigo_barras}`);
            }
            const k = canonicalBarcodeKey(sku.codigo_barras);
            if (seenPrimaryKeys.has(k)) {
                stats.duplicadosPostAudit++;
                throw new Error(`Código duplicado detectado en ${sku.sku_interno}: ${sku.codigo_barras}`);
            }
            seenPrimaryKeys.add(k);
        }
    }

    // Eliminar campo temporal de reporte antes de guardar seed
    const apiMatchesReport = [];
    for (const sku of productos) {
        if (sku._tempSource === 'OPEN_FACTS_API') {
            apiMatchesReport.push({
                sku: sku.sku_interno,
                nombre: sku.nombre,
                marca: sku.marca,
                presentacion: sku.presentacion,
                codigo: sku.codigo_barras,
                formato: sku.barcode_formato,
                alternativos: sku.codigos_barras_alternativos
            });
        }
        delete sku._tempSource;
    }

    // Regenerar SVG de /media/barcodes/{sku}.svg con la simbología real
    const manifestPath = path.join(V15_DIR, 'Data', 'media_bucket', 'media_manifest.json');
    const manifest = fs.existsSync(manifestPath)
        ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
        : { version: 1, updatedAt: '', entries: {} };
    manifest.entries = manifest.entries || {};

    for (const sku of productos) {
        const svg = generateBarcodeSvgForSku(sku);
        writeBarcodeSvgAllTargets(sku.sku_interno, svg, manifest.entries);
        stats.svgsRegenerados++;
    }

    // Regenerar también SVG CODE-128 para productos base PRD-001..PRD-016 y PNV-*
    const baseSkus = [
        ...Array.from({ length: 16 }, (_, i) => `PRD-${String(i + 1).padStart(3, '0')}`),
        'PNV-001', 'PNV-002', 'PNV-003', 'PNV-004', 'PNV-005', 'PNV-006',
        'PNV-EXC-002', 'PNV-EXC-003', 'PNV-EXC-004'
    ];
    for (const bSku of baseSkus) {
        const svg = generateCode128Svg(bSku, bSku);
        writeBarcodeSvgAllTargets(bSku, svg, manifest.entries);
        stats.svgsRegenerados++;
    }

    manifest.updatedAt = new Date().toISOString();
    if (HAVE_V15) {
        fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
    }

    // Guardar Seed JSON + UMD JS en Raíz y V1.5
    payload.generadoEn = new Date().toISOString();
    const umdContent = buildSeedUmdJs(payload);
    fs.writeFileSync(SEED_JSON_PATH, JSON.stringify(payload, null, 2), 'utf8');
    fs.writeFileSync(SEED_JS_PATH, umdContent, 'utf8');

    if (HAVE_V15) {
        fs.mkdirSync(path.join(V15_DIR, 'data'), { recursive: true });
        fs.writeFileSync(path.join(V15_DIR, 'data', 'viveres_nueva_viasa_seed.json'), JSON.stringify(payload, null, 2), 'utf8');
        fs.writeFileSync(path.join(V15_DIR, 'data', 'viveres_nueva_viasa_seed.js'), umdContent, 'utf8');
    }

    // Sanitizar Stores locales en V1.5 Data/
    const seedBySku = new Map(productos.map(p => [p.sku_interno.toUpperCase(), p]));
    if (HAVE_V15) {
        for (const relStore of ['Data/v1_sync/stores/productos.json', 'Data/cloud_store_mirror/productos.json']) {
            const full = path.join(V15_DIR, relStore);
            const sRes = sanitizeJsonStoreFile(full, seedBySku);
            stats.ficticiosPurgadosStores += sRes.purged;
        }
    }

    const finalReport = {
        generadoEn: new Date().toISOString(),
        stats,
        muestrasApiOpenFacts: apiMatchesReport
    };
    fs.writeFileSync(REPORT_PATH, JSON.stringify(finalReport, null, 2), 'utf8');
    if (HAVE_V15) {
        fs.writeFileSync(path.join(V15_DIR, 'data', 'barcode_enrichment_report.json'), JSON.stringify(finalReport, null, 2), 'utf8');
        fs.writeFileSync(path.join(V15_DIR, 'data', 'barcode_lookup_cache.json'), JSON.stringify(cache, null, 2), 'utf8');
    }

    console.log('\n=== REPORTE DE ENRIQUECIMIENTO DE CÓDIGOS DE BARRAS REALES GS1 ===');
    console.log(JSON.stringify(stats, null, 2));
}

if (require.main === module) {
    main().catch((err) => {
        console.error('❌ Error en enrich_real_barcodes.js:', err);
        process.exit(1);
    });
}

module.exports = {
    validarGS1,
    detectarFormatoGS1,
    esCodigoFicticio,
    canonicalBarcodeKey,
    generateEAN13Svg,
    generateUPCASvg,
    generateEAN8Svg,
    generateCode128Svg
};
