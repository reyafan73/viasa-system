'use strict';

/**
 * ============================================================================
 * VIASA SYSTEM V1.5 - SCRIPT IDEMPOTENTE DE MEDIOS (WEBP + BARCODES + QR)
 * ============================================================================
 * Recorre los ~310 SKUs del catálogo maestro de víveres (data/viveres_nueva_viasa_seed.json):
 *  a) Si el archivo ya existe y es válido (< 35 KB WebP / SVG válido), lo omite (idempotente).
 *  b) Consulta Open Food Facts API pública por marca + nombre + presentación para descargar
 *     la fotografía real cuando existe coincidencia clara, comprimiéndola a WebP (< 35 KB,
 *     máx. 600x600px, sin EXIF) en /media/products/{sku}.webp (+ Data/media_bucket + nube opcional).
 *  c) Para productos locales o sin coincidencia pública exacta, genera tarjetas WebP
 *     corporativas limpias y diferenciadas en /media/products/{sku}.webp (0 errores 404).
 *  d) Genera Código de Barras Code 128B SVG en /media/barcodes/{sku}.svg.
 *  e) Genera Código QR ISO/IEC 18004 SVG en /media/qrcodes/{sku}.svg.
 *  f) Actualiza Data/media_bucket/media_manifest.json y data/viveres_media_report.json.
 *
 * Opciones CLI:
 *   --force       Regenerar todos los archivos existentes
 *   --offline     Omitir consultas Open Food Facts y generar tarjetas WebP directamente
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const dns = require('dns');
const https = require('https');
const http = require('http');
const crypto = require('crypto');
const { execFile } = require('child_process');
const mediaBackend = require('../media_storage_backend');

if (typeof dns.setDefaultResultOrder === 'function') {
    dns.setDefaultResultOrder('ipv4first');
}

const ROOT_DIR = path.resolve(__dirname, '..');
const SEED_PATH = path.join(ROOT_DIR, 'data', 'viveres_nueva_viasa_seed.json');
const REPORT_PATH = path.join(ROOT_DIR, 'data', 'viveres_media_report.json');
const OPTIMIZER_PY = path.join(ROOT_DIR, 'scripts', 'optimize_media.py');
const PYTHON_CMD = process.env.VIASA_PYTHON_BIN || 'python';

const ARGS = new Set(process.argv.slice(2));
const FORCE = ARGS.has('--force');
const OFFLINE_ONLY = ARGS.has('--offline');
const UPGRADE_FALLBACKS = ARGS.has('--upgrade-fallbacks');
const MAX_PRODUCT_BYTES = 35840; // 35 KB
const OFF_QUERY_CACHE = new Map();
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ============================================================================
// 1. GENERADOR CODE 128B SVG (ESTÁNDAR ESCANEABLE)
// ============================================================================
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

function generateCode128Svg(text, labelText) {
    const clean = String(text || '').replace(/[^\x20-\x7E]/g, '').trim() || 'VIV-000';
    const values = [104]; // Start Code B
    let checksum = 104;
    for (let i = 0; i < clean.length; i++) {
        const val = clean.charCodeAt(i) - 32;
        values.push(val);
        checksum += val * (i + 1);
    }
    values.push(checksum % 103);
    values.push(106); // Stop

    let bits = '';
    for (const val of values) {
        const pat = CODE128_PATTERNS[val] || '';
        for (let p = 0; p < pat.length; p++) {
            bits += (p % 2 === 0 ? '1' : '0').repeat(Number(pat[p]));
        }
    }

    const barW = 2;
    const quiet = 16;
    const barH = 56;
    const totalW = bits.length * barW + quiet * 2;
    const totalH = barH + 26;

    // Agrupar barras negras contiguas para SVG compacto
    const rects = [];
    let i = 0;
    while (i < bits.length) {
        if (bits[i] === '1') {
            const start = i;
            while (i < bits.length && bits[i] === '1') i++;
            const w = (i - start) * barW;
            const x = quiet + start * barW;
            rects.push(`<rect x="${x}" y="8" width="${w}" height="${barH}" fill="#111111"/>`);
        } else {
            i++;
        }
    }

    const caption = escapeXml(labelText || clean);
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}" role="img" aria-label="Código de barras ${caption}">
  <rect width="100%" height="100%" fill="#FFFFFF" rx="6"/>
  ${rects.join('')}
  <text x="${totalW / 2}" y="${barH + 22}" text-anchor="middle" font-family="Consolas, 'Courier New', monospace" font-size="12" font-weight="700" fill="#111111">${caption}</text>
</svg>`;
}

// ============================================================================
// 2. GENERADOR QR CODE ISO/IEC 18004 SVG (GF256 + ALIGNMENT + MASK 0)
// ============================================================================
const QR_EXP = new Uint8Array(512);
const QR_LOG = new Uint8Array(256);
(function initGf() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
        QR_EXP[i] = x;
        QR_EXP[i + 255] = x;
        QR_LOG[x] = i;
        x <<= 1;
        if (x & 256) x ^= 0x11d;
    }
})();

function qrGmul(a, b) {
    if (a === 0 || b === 0) return 0;
    return QR_EXP[QR_LOG[a] + QR_LOG[b]];
}

function qrEcc(dataBytes, numEc) {
    let poly = [1];
    for (let i = 0; i < numEc; i++) {
        const next = [1, QR_EXP[i]];
        const res = new Array(poly.length + 1).fill(0);
        for (let j = 0; j < poly.length; j++) {
            for (let k = 0; k < 2; k++) {
                res[j + k] ^= qrGmul(poly[j], next[k]);
            }
        }
        poly = res;
    }
    const msg = dataBytes.concat(new Array(numEc).fill(0));
    for (let i = 0; i < dataBytes.length; i++) {
        const coef = msg[i];
        if (coef !== 0) {
            for (let j = 0; j < poly.length; j++) {
                msg[i + j] ^= qrGmul(poly[j], coef);
            }
        }
    }
    return msg.slice(dataBytes.length);
}

// Especificación ECC Level M para versiones 1..4 (1 solo bloque en V1..V3, 2 bloques en V4)
const QR_VERSIONS_M = [
    { version: 1, cap: 14, dataCw: 16, ecCw: 10, blocks: 1, align: [] },
    { version: 2, cap: 26, dataCw: 28, ecCw: 16, blocks: 1, align: [6, 18] },
    { version: 3, cap: 42, dataCw: 44, ecCw: 26, blocks: 1, align: [6, 22] },
    { version: 4, cap: 62, dataCw: 64, ecCw: 18, blocks: 2, align: [6, 26] } // 2 bloques de 32 data + 18 ec
];

function buildQrMatrix(text) {
    const bytes = Array.from(Buffer.from(String(text), 'utf8'));
    const spec = QR_VERSIONS_M.find(v => bytes.length <= v.cap) || QR_VERSIONS_M[QR_VERSIONS_M.length - 1];
    const clipped = bytes.slice(0, spec.cap);
    const size = 17 + spec.version * 4;
    const matrix = Array.from({ length: size }, () => Array(size).fill(null));
    const reserved = Array.from({ length: size }, () => Array(size).fill(false));

    const setMod = (r, c, val, isFunc = true) => {
        if (r >= 0 && r < size && c >= 0 && c < size) {
            matrix[r][c] = val ? 1 : 0;
            if (isFunc) reserved[r][c] = true;
        }
    };

    const addFinder = (r0, c0) => {
        for (let i = -1; i <= 7; i++) {
            for (let j = -1; j <= 7; j++) {
                const r = r0 + i;
                const c = c0 + j;
                if (r < 0 || r >= size || c < 0 || c >= size) continue;
                const on = (i >= 0 && i <= 6 && j >= 0 && j <= 6) &&
                    (i === 0 || i === 6 || j === 0 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4));
                setMod(r, c, on ? 1 : 0, true);
            }
        }
    };
    addFinder(0, 0);
    addFinder(0, size - 7);
    addFinder(size - 7, 0);

    // Alignment patterns
    if (spec.align.length >= 2) {
        for (const rCenter of spec.align) {
            for (const cCenter of spec.align) {
                if (reserved[rCenter][cCenter]) continue;
                for (let di = -2; di <= 2; di++) {
                    for (let dj = -2; dj <= 2; dj++) {
                        const on = Math.abs(di) === 2 || Math.abs(dj) === 2 || (di === 0 && dj === 0);
                        setMod(rCenter + di, cCenter + dj, on ? 1 : 0, true);
                    }
                }
            }
        }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
        if (!reserved[6][i]) setMod(6, i, i % 2 === 0 ? 1 : 0, true);
        if (!reserved[i][6]) setMod(i, 6, i % 2 === 0 ? 1 : 0, true);
    }

    // Dark module + format reservation
    setMod(size - 8, 8, 1, true);
    for (let i = 0; i <= 8; i++) {
        if (i !== 6) {
            reserved[8][i] = true;
            reserved[i][8] = true;
        }
    }
    for (let i = 0; i < 8; i++) {
        reserved[8][size - 1 - i] = true;
        if (i < 7) reserved[size - 1 - i][8] = true;
    }

    // Empaquetado Byte Mode
    const bits = [];
    const pushBits = (val, n) => {
        for (let b = n - 1; b >= 0; b--) bits.push((val >> b) & 1);
    };
    pushBits(4, 4);
    pushBits(clipped.length, 8);
    for (const b of clipped) pushBits(b, 8);
    for (let i = 0; i < 4 && bits.length < spec.dataCw * 8; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCw = [];
    for (let i = 0; i < bits.length; i += 8) {
        let byteVal = 0;
        for (let j = 0; j < 8; j++) byteVal = (byteVal << 1) | bits[i + j];
        dataCw.push(byteVal);
    }
    const pad = [0xec, 0x11];
    let pi = 0;
    while (dataCw.length < spec.dataCw) {
        dataCw.push(pad[pi % 2]);
        pi++;
    }

    // Interleaving de bloques + ECC
    const blockLen = Math.floor(spec.dataCw / spec.blocks);
    const dataBlocks = [];
    const ecBlocks = [];
    for (let b = 0; b < spec.blocks; b++) {
        const blk = dataCw.slice(b * blockLen, (b + 1) * blockLen);
        dataBlocks.push(blk);
        ecBlocks.push(qrEcc(blk, spec.ecCw));
    }

    const codewords = [];
    for (let i = 0; i < blockLen; i++) {
        for (let b = 0; b < spec.blocks; b++) codewords.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < spec.ecCw; i++) {
        for (let b = 0; b < spec.blocks; b++) codewords.push(ecBlocks[b][i]);
    }

    const allBits = [];
    for (const cw of codewords) {
        for (let b = 7; b >= 0; b--) allBits.push((cw >> b) & 1);
    }

    // Zigzag placement con Mask 0 ((r + c) % 2 === 0)
    let bitIdx = 0;
    let up = true;
    for (let right = size - 1; right > 0; right -= 2) {
        if (right === 6) right--;
        for (let v = 0; v < size; v++) {
            const r = up ? size - 1 - v : v;
            for (let dc = 0; dc < 2; dc++) {
                const c = right - dc;
                if (!reserved[r][c]) {
                    let bit = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
                    if ((r + c) % 2 === 0) bit ^= 1;
                    matrix[r][c] = bit;
                }
            }
        }
        up = !up;
    }

    // Format info: ECC M (00) + Mask 0 (000) -> 101010000010010
    const fmt = [1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0];
    let fi = 0;
    for (let i = 0; i <= 8; i++) if (i !== 6) matrix[8][i] = fmt[fi++];
    for (let i = 7; i >= 0; i--) if (i !== 6) matrix[i][8] = fmt[fi++];
    for (let i = 0; i < 7; i++) matrix[size - 1 - i][8] = fmt[i];
    for (let i = 0; i < 8; i++) matrix[8][size - 8 + i] = fmt[7 + i];

    return { matrix, size };
}

function generateQrSvg(payload, skuLabel) {
    const { matrix, size } = buildQrMatrix(payload);
    const margin = 3;
    const mod = 6;
    const dim = (size + margin * 2) * mod;
    const rects = [];
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            if (matrix[r][c] === 1) {
                rects.push(`<rect x="${(c + margin) * mod}" y="${(r + margin) * mod}" width="${mod}" height="${mod}"/>`);
            }
        }
    }
    const safeSku = escapeXml(skuLabel || payload);
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${dim}" height="${dim}" shape-rendering="crispEdges" role="img" aria-label="Código QR ${safeSku}">
  <rect width="100%" height="100%" fill="#FFFFFF"/>
  <g fill="#111111">${rects.join('')}</g>
</svg>`;
}

// ============================================================================
// 3. CONSULTA OPEN FOOD FACTS + OPTIMIZACIÓN WEBP + TARJETAS DE RESPALDO
// ============================================================================
function normalizeTokens(str) {
    return String(str || '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter(t => t.length >= 3);
}

function isClearMatch(item, candidate) {
    if (!candidate) return false;
    const imgUrl = candidate.image_front_small_url || candidate.image_front_url || candidate.image_url || '';
    if (!imgUrl || !/^https?:\/\//i.test(imgUrl)) return false;

    const candText = `${candidate.brands || ''} ${candidate.product_name || ''}`
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

    const brandTokens = normalizeTokens(item.marca);
    const brandMatched = brandTokens.some(bt => candText.includes(bt));
    if (!brandMatched) return false;

    const ignoreWords = new Set(['para', 'con', 'sin', 'del', 'las', 'los', 'tipo', 'sobre', 'frasco', 'lata', 'botella', 'paquete', 'bolsa', 'bandeja', 'unidad', 'vidrio', 'plastico', 'doy', 'pack', 'familiar', 'clasico', 'original', 'tradicional', 'especial', 'grande', 'pequeno', 'mediana', 'litro', 'litros', 'gramos']);
    const nameTokens = normalizeTokens(item.search_query || item.nombre).filter(t => !ignoreWords.has(t) && !brandTokens.includes(t) && !/^\d/.test(t));
    if (nameTokens.length === 0) return true;
    // Coincidencia por palabra clave o coincidencia directa de marca conocida cuando el término de búsqueda ya la incluye
    return nameTokens.some(nt => candText.includes(nt)) || candText.includes(brandTokens[0] || '');
}

function httpsGetBufferIpv4(targetUrl, timeoutMs = 12000, accept = '*/*') {
    return new Promise((resolve) => {
        const mod = targetUrl.startsWith('https:') ? https : http;
        const req = mod.get(targetUrl, {
            family: 4,
            timeout: timeoutMs,
            headers: {
                'User-Agent': 'ViasaSystem/1.5 (admin@panaderianuevaviasa.com)',
                'Accept': accept
            }
        }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                const nextUrl = new URL(res.headers.location, targetUrl).toString();
                res.resume();
                httpsGetBufferIpv4(nextUrl, timeoutMs, accept).then(resolve);
                return;
            }
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => {
                resolve({
                    status: res.statusCode || 0,
                    contentType: String(res.headers['content-type'] || '').toLowerCase(),
                    body: Buffer.concat(chunks)
                });
            });
        });
        req.on('timeout', () => {
            req.destroy();
            resolve(null);
        });
        req.on('error', () => resolve(null));
    });
}

async function fetchJsonTimeout(url, timeoutMs = 12000) {
    for (let attempt = 0; attempt < 2; attempt++) {
        const res = await httpsGetBufferIpv4(url, timeoutMs, 'application/json');
        if (!res) {
            if (attempt === 0) { await sleep(600); continue; }
            return null;
        }
        if (res.status === 502 || res.status === 503 || res.status === 429 || !res.contentType.includes('application/json')) {
            if (attempt === 0) { await sleep(900); continue; }
            return null;
        }
        if (res.status !== 200) return null;
        try {
            return JSON.parse(res.body.toString('utf8'));
        } catch (_) {
            return null;
        }
    }
    return null;
}

const OFF_IMG_CACHE = new Map();
async function downloadBufferTimeout(url, timeoutMs = 10000) {
    if (OFF_IMG_CACHE.has(url)) return OFF_IMG_CACHE.get(url);
    const p = (async () => {
        const res = await httpsGetBufferIpv4(url, timeoutMs, 'image/*,*/*');
        if (!res || res.status !== 200 || !res.body || res.body.length < 512) return null;
        return res.body;
    })();
    OFF_IMG_CACHE.set(url, p);
    return p;
}

function optimizeImageBufferPython(rawBuf, outPath) {
    return new Promise((resolve, reject) => {
        const stamp = `${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const tmpIn = path.join(os.tmpdir(), `viasa_off_${stamp}.img`);
        fs.writeFileSync(tmpIn, rawBuf);
        execFile(
            PYTHON_CMD,
            [OPTIMIZER_PY, 'optimize', tmpIn, outPath, '600', '34', '75'],
            { timeout: 15000 },
            (err) => {
                try { if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn); } catch (_) {}
                if (err || !fs.existsSync(outPath)) return reject(err || new Error('Optimize failed'));
                const buf = fs.readFileSync(outPath);
                resolve(buf);
            }
        );
    });
}

function generateFallbackBatchPython(itemsBatch) {
    return new Promise((resolve, reject) => {
        const child = execFile(
            PYTHON_CMD,
            [OPTIMIZER_PY, 'fallback-card', '-'],
            { timeout: 60000, maxBuffer: 10 * 1024 * 1024 },
            (err, stdout, stderr) => {
                if (err) return reject(new Error(stderr || err.message));
                try {
                    resolve(JSON.parse(stdout));
                } catch (parseErr) {
                    reject(parseErr);
                }
            }
        );
        child.stdin.write(JSON.stringify(itemsBatch));
        child.stdin.end();
    });
}

function isValidWebpFile(filePath) {
    try {
        if (!fs.existsSync(filePath)) return false;
        const stat = fs.statSync(filePath);
        if (stat.size < 300 || stat.size > MAX_PRODUCT_BYTES) return false;
        const fd = fs.openSync(filePath, 'r');
        const head = Buffer.alloc(12);
        fs.readSync(fd, head, 0, 12, 0);
        fs.closeSync(fd);
        return head.subarray(0, 4).toString('ascii') === 'RIFF' && head.subarray(8, 12).toString('ascii') === 'WEBP';
    } catch (_) {
        return false;
    }
}

function isValidSvgFile(filePath) {
    try {
        if (!fs.existsSync(filePath)) return false;
        const stat = fs.statSync(filePath);
        if (stat.size < 120) return false;
        const txt = fs.readFileSync(filePath, 'utf8');
        return txt.includes('<svg') && txt.includes('</svg>');
    } catch (_) {
        return false;
    }
}

function normalizeOffQueryKey(item) {
    const base = String(item.search_query || `${item.marca} ${item.nombre}`)
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\b\d+(\.\d+)?\s*(g|gr|kg|ml|l|lt|lts|oz|und|pack)\b/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    return base || String(item.marca || item.nombre).toLowerCase();
}

async function queryOffCached(queryText) {
    if (OFF_QUERY_CACHE.has(queryText)) {
        return OFF_QUERY_CACHE.get(queryText);
    }
    const p = (async () => {
        await sleep(250);
        const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(queryText)}&search_simple=1&action=process&json=1&page_size=6&fields=product_name,brands,image_front_small_url,image_front_url,image_url,code`;
        const data = await fetchJsonTimeout(url, 12000);
        return (data && Array.isArray(data.products)) ? data.products : [];
    })();
    OFF_QUERY_CACHE.set(queryText, p);
    return p;
}

async function tryDownloadOpenFoodFacts(item, outPath) {
    if (OFFLINE_ONLY) return null;
    const rawQuery = String(item.search_query || `${item.marca} ${item.nombre}`).trim();
    const dedupKey = normalizeOffQueryKey(item);
    let products = await queryOffCached(rawQuery);
    let match = products.find(cand => isClearMatch(item, cand));

    if (!match && dedupKey && dedupKey !== rawQuery.toLowerCase()) {
        products = await queryOffCached(dedupKey);
        match = products.find(cand => isClearMatch(item, cand));
    }
    if (!match) return null;

    const imgUrl = match.image_front_small_url || match.image_front_url || match.image_url;
    const rawBuf = await downloadBufferTimeout(imgUrl, 10000);
    if (!rawBuf || rawBuf.length < 512) return null;

    try {
        const webpBuf = await optimizeImageBufferPython(rawBuf, outPath);
        if (webpBuf && webpBuf.length <= MAX_PRODUCT_BYTES) {
            return { bytes: webpBuf.length, source: 'openfoodfacts', matchedCode: match.code || null };
        }
    } catch (_) {}
    return null;
}

async function runPool(items, concurrency, worker) {
    let idx = 0;
    const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (idx < items.length) {
            const cur = idx++;
            await worker(items[cur], cur);
        }
    });
    await Promise.all(runners);
}

async function main() {
    mediaBackend.ensureMediaDirectories();
    const seed = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
    const productos = seed.productos || [];
    const manifest = mediaBackend.leerManifest();

    const productsDir = path.join(mediaBackend.MEDIA_ROOT_DIR, 'products');
    const barcodesDir = path.join(mediaBackend.MEDIA_ROOT_DIR, 'barcodes');
    const qrcodesDir = path.join(mediaBackend.MEDIA_ROOT_DIR, 'qrcodes');

    const bucketProductsDir = path.join(mediaBackend.MEDIA_BUCKET_DIR, 'products');
    const bucketBarcodesDir = path.join(mediaBackend.MEDIA_BUCKET_DIR, 'barcodes');
    const bucketQrcodesDir = path.join(mediaBackend.MEDIA_BUCKET_DIR, 'qrcodes');

    let skippedExistingImages = 0;
    let realWebpDownloaded = 0;
    let fallbackWebpGenerated = 0;
    let barcodesGenerated = 0;
    let qrcodesGenerated = 0;
    let maxProductBytes = 0;

    // 1. Generar códigos de barras y códigos QR SVG (idempotente)
    for (const item of productos) {
        const sku = item.sku_interno;

        const bcFile = `${sku}.svg`;
        const bcPath = path.join(barcodesDir, bcFile);
        const bcBucketPath = path.join(bucketBarcodesDir, bcFile);
        if (FORCE || !isValidSvgFile(bcPath)) {
            const bcValue = (item.codigo_barras && item.codigo_barras.trim()) ? item.codigo_barras.trim() : sku;
            const bcSvg = generateCode128Svg(bcValue, sku);
            const bcBuf = Buffer.from(bcSvg, 'utf8');
            mediaBackend.escribirAtomico(bcPath, bcBuf);
            mediaBackend.escribirAtomico(bcBucketPath, bcBuf);
            manifest.entries[`/media/barcodes/${bcFile}`] = {
                url: `/media/barcodes/${bcFile}`,
                category: 'barcodes',
                entityId: sku,
                filename: bcFile,
                mimeType: 'image/svg+xml',
                bytes: bcBuf.length,
                sha256: crypto.createHash('sha256').update(bcBuf).digest('hex'),
                seeded: true,
                updatedAt: new Date().toISOString()
            };
            barcodesGenerated++;
        } else if (!fs.existsSync(bcBucketPath)) {
            mediaBackend.escribirAtomico(bcBucketPath, fs.readFileSync(bcPath));
        }

        const qrFile = `${sku}.svg`;
        const qrPath = path.join(qrcodesDir, qrFile);
        const qrBucketPath = path.join(bucketQrcodesDir, qrFile);
        if (FORCE || !isValidSvgFile(qrPath)) {
            const qrPayload = `VIASA|SKU:${sku}|USD:${Number(item.precio_sugerido_usd || 0).toFixed(2)}`;
            const qrSvg = generateQrSvg(qrPayload, sku);
            const qrBuf = Buffer.from(qrSvg, 'utf8');
            mediaBackend.escribirAtomico(qrPath, qrBuf);
            mediaBackend.escribirAtomico(qrBucketPath, qrBuf);
            manifest.entries[`/media/qrcodes/${qrFile}`] = {
                url: `/media/qrcodes/${qrFile}`,
                category: 'qrcodes',
                entityId: sku,
                filename: qrFile,
                mimeType: 'image/svg+xml',
                bytes: qrBuf.length,
                sha256: crypto.createHash('sha256').update(qrBuf).digest('hex'),
                seeded: true,
                updatedAt: new Date().toISOString()
            };
            qrcodesGenerated++;
        } else if (!fs.existsSync(qrBucketPath)) {
            mediaBackend.escribirAtomico(qrBucketPath, fs.readFileSync(qrPath));
        }
    }

    // 2. Identificar productos que necesitan imagen WebP (o actualización desde fallback)
    const pendingImages = [];
    const upgradeTargets = new Set();
    for (const item of productos) {
        const sku = item.sku_interno;
        const imgFile = `${sku}.webp`;
        const imgPath = path.join(productsDir, imgFile);
        const imgBucketPath = path.join(bucketProductsDir, imgFile);
        const relUrl = `/media/products/${imgFile}`;
        const prevEntry = manifest.entries[relUrl];
        const validExisting = isValidWebpFile(imgPath);

        if (!FORCE && validExisting && (!UPGRADE_FALLBACKS || (prevEntry && prevEntry.source === 'openfoodfacts'))) {
            const buf = fs.readFileSync(imgPath);
            if (!fs.existsSync(imgBucketPath)) mediaBackend.escribirAtomico(imgBucketPath, buf);
            maxProductBytes = Math.max(maxProductBytes, buf.length);
            if (prevEntry && prevEntry.source === 'openfoodfacts') {
                realWebpDownloaded++;
            } else {
                fallbackWebpGenerated++;
            }
            skippedExistingImages++;
        } else {
            if (validExisting && UPGRADE_FALLBACKS) upgradeTargets.add(sku);
            pendingImages.push(item);
        }
    }

    console.log(`[Media Engine] Total SKUs: ${productos.length} | Existentes válidos: ${skippedExistingImages} | Por procesar: ${pendingImages.length}`);

    // 3. Descarga paralela controlada desde Open Food Facts (concurrency=3)
    const needFallback = [];
    if (pendingImages.length > 0) {
        await runPool(pendingImages, 3, async (item, idx) => {
            const sku = item.sku_interno;
            const imgFile = `${sku}.webp`;
            const imgPath = path.join(productsDir, imgFile);
            const imgBucketPath = path.join(bucketProductsDir, imgFile);
            const relUrl = `/media/products/${imgFile}`;

            const offRes = await tryDownloadOpenFoodFacts(item, imgPath);
            if (offRes) {
                const buf = fs.readFileSync(imgPath);
                mediaBackend.escribirAtomico(imgBucketPath, buf);
                maxProductBytes = Math.max(maxProductBytes, buf.length);
                manifest.entries[relUrl] = {
                    url: relUrl,
                    category: 'products',
                    entityId: sku,
                    filename: imgFile,
                    mimeType: 'image/webp',
                    bytes: buf.length,
                    source: 'openfoodfacts',
                    matchedCode: offRes.matchedCode,
                    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
                    seeded: true,
                    updatedAt: new Date().toISOString()
                };
                realWebpDownloaded++;
            } else if (upgradeTargets.has(sku) && isValidWebpFile(imgPath)) {
                // Conservar tarjeta WebP existente si no hubo coincidencia en Open Food Facts
                const buf = fs.readFileSync(imgPath);
                maxProductBytes = Math.max(maxProductBytes, buf.length);
                fallbackWebpGenerated++;
                skippedExistingImages++;
            } else {
                needFallback.push(item);
            }
            if ((idx + 1) % 30 === 0) {
                console.log(`  ...progreso descarga OFF ${idx + 1}/${pendingImages.length} (reales: ${realWebpDownloaded})`);
            }
        });
    }

    // 4. Generar tarjetas WebP profesionales en lotes para los que no tuvieron foto pública
    if (needFallback.length > 0) {
        const chunkSize = 60;
        for (let i = 0; i < needFallback.length; i += chunkSize) {
            const chunk = needFallback.slice(i, i + chunkSize).map(item => ({
                sku: item.sku_interno,
                marca: item.marca,
                nombre: item.nombre,
                presentacion: item.presentacion,
                familia: item.familia,
                familia_id: item.familia_id,
                out_path: path.join(productsDir, `${item.sku_interno}.webp`)
            }));
            await generateFallbackBatchPython(chunk);
            for (const cItem of chunk) {
                const imgFile = `${cItem.sku}.webp`;
                const imgPath = cItem.out_path;
                const imgBucketPath = path.join(bucketProductsDir, imgFile);
                const relUrl = `/media/products/${imgFile}`;
                const buf = fs.readFileSync(imgPath);
                mediaBackend.escribirAtomico(imgBucketPath, buf);
                maxProductBytes = Math.max(maxProductBytes, buf.length);
                manifest.entries[relUrl] = {
                    url: relUrl,
                    category: 'products',
                    entityId: cItem.sku,
                    filename: imgFile,
                    mimeType: 'image/webp',
                    bytes: buf.length,
                    source: 'viasa_card_webp',
                    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
                    seeded: true,
                    updatedAt: new Date().toISOString()
                };
                fallbackWebpGenerated++;
            }
        }
    }

    mediaBackend.escribirManifest(manifest);

    // 5. Auditoría final de integridad (0 archivos rotos / 0 faltantes)
    let brokenCount = 0;
    for (const item of productos) {
        const sku = item.sku_interno;
        if (!isValidWebpFile(path.join(productsDir, `${sku}.webp`)) ||
            !isValidSvgFile(path.join(barcodesDir, `${sku}.svg`)) ||
            !isValidSvgFile(path.join(qrcodesDir, `${sku}.svg`))) {
            brokenCount++;
        }
    }

    const report = {
        generatedAt: new Date().toISOString(),
        totalSkus: productos.length,
        realWebpDownloaded,
        fallbackWebpGenerated,
        skippedExistingImages,
        barcodesTotal: productos.length,
        barcodesGenerated,
        qrcodesTotal: productos.length,
        qrcodesGenerated,
        maxProductKb: Number((maxProductBytes / 1024).toFixed(2)),
        brokenCount
    };
    fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');

    console.log('=== REPORTE FINAL DE MEDIOS VÍVERES VIASA ===');
    console.log(JSON.stringify(report, null, 2));
    if (brokenCount > 0) {
        process.exitCode = 1;
    }
}

main().catch((err) => {
    console.error('[Media Engine] Error fatal:', err);
    process.exit(1);
});
