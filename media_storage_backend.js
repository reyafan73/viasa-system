'use strict';

/**
 * ============================================================================
 * VIASA SYSTEM V1.5 - BACKEND CENTRALIZADO DE MEDIOS EN LA NUBE
 * ============================================================================
 * Estructura unificada en servidor (/media/) + espejo local + Bucket Cloud:
 *   - /media/products/{sku}.webp      (WebP, max 600x600px, q=75%, < 35 KB)
 *   - /media/staff/{employee_id}.webp (WebP, max 400x400px, q=75%, < 30 KB)
 *   - /media/suppliers/{id}.webp      (WebP/PNG optimizado, max 400x400px)
 *   - /media/clients/{id}.webp        (WebP/PNG optimizado, max 400x400px)
 *   - /media/barcodes/{sku}.svg       (SVG/WebP de código de barras)
 *   - /media/qrcodes/{sku}.svg        (SVG/WebP de código QR único)
 *   - /media/codes/{id}.png           (Alias de compatibilidad)
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');

const ROOT_DIR = __dirname;
const MEDIA_ROOT_DIR = path.join(ROOT_DIR, 'media');
const DATA_DIR = fs.existsSync(path.join(ROOT_DIR, 'data')) ? path.join(ROOT_DIR, 'data') : path.join(ROOT_DIR, 'Data');
const MEDIA_BUCKET_DIR = path.join(ROOT_DIR, 'Data', 'media_bucket');
const MANIFEST_FILE = path.join(MEDIA_BUCKET_DIR, 'media_manifest.json');
const VISION_INDEX_FILE = path.join(DATA_DIR, 'vision_index.json');
const VISION_INDEX_BUCKET_FILE = path.join(MEDIA_BUCKET_DIR, 'vision_index.json');
const OPTIMIZER_SCRIPT = path.join(ROOT_DIR, 'scripts', 'optimize_media.py');
const PYTHON_CMD = process.env.VIASA_PYTHON_BIN || 'python';

const MEDIA_FOLDERS = ['products', 'staff', 'suppliers', 'clients', 'barcodes', 'qrcodes', 'codes'];

const PROGRAMDATA_CACHE_ROOT = process.env.VIASA_PROGRAMDATA_CACHE_DIR
    || (process.platform === 'win32'
        ? path.join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'VIASA_System', 'cache', 'images')
        : path.join(DATA_DIR, 'local_image_cache'));

const MAX_PRODUCT_BYTES = 35840;   // < 35 KB estricto para productos (WebP)
const MAX_STAFF_BYTES = 30720;     // < 30 KB estricto para personal (WebP)
const MAX_ORG_BYTES = 40960;       // < 40 KB para logos proveedores / clientes
const MAX_CODE_BYTES = 131072;     // <= 128 KB para SVG/WebP/PNG de códigos

const CATEGORY_MAP = {
    products: { folder: 'products', defaultExt: '.webp', maxDim: 600, maxKb: 35, maxBytes: MAX_PRODUCT_BYTES },
    product: { folder: 'products', defaultExt: '.webp', maxDim: 600, maxKb: 35, maxBytes: MAX_PRODUCT_BYTES },
    imagenes_productos: { folder: 'products', defaultExt: '.webp', maxDim: 600, maxKb: 35, maxBytes: MAX_PRODUCT_BYTES },
    productos: { folder: 'products', defaultExt: '.webp', maxDim: 600, maxKb: 35, maxBytes: MAX_PRODUCT_BYTES },

    staff: { folder: 'staff', defaultExt: '.webp', maxDim: 400, maxKb: 30, maxBytes: MAX_STAFF_BYTES },
    personal: { folder: 'staff', defaultExt: '.webp', maxDim: 400, maxKb: 30, maxBytes: MAX_STAFF_BYTES },
    fotos_personal: { folder: 'staff', defaultExt: '.webp', maxDim: 400, maxKb: 30, maxBytes: MAX_STAFF_BYTES },
    carnets_personal: { folder: 'staff', defaultExt: '.webp', maxDim: 400, maxKb: 30, maxBytes: MAX_STAFF_BYTES },

    suppliers: { folder: 'suppliers', defaultExt: '.webp', maxDim: 400, maxKb: 40, maxBytes: MAX_ORG_BYTES },
    supplier: { folder: 'suppliers', defaultExt: '.webp', maxDim: 400, maxKb: 40, maxBytes: MAX_ORG_BYTES },
    proveedores: { folder: 'suppliers', defaultExt: '.webp', maxDim: 400, maxKb: 40, maxBytes: MAX_ORG_BYTES },

    clients: { folder: 'clients', defaultExt: '.webp', maxDim: 400, maxKb: 40, maxBytes: MAX_ORG_BYTES },
    client: { folder: 'clients', defaultExt: '.webp', maxDim: 400, maxKb: 40, maxBytes: MAX_ORG_BYTES },
    clientes: { folder: 'clients', defaultExt: '.webp', maxDim: 400, maxKb: 40, maxBytes: MAX_ORG_BYTES },

    barcodes: { folder: 'barcodes', defaultExt: '.svg', maxDim: 600, maxKb: 128, maxBytes: MAX_CODE_BYTES },
    barcode: { folder: 'barcodes', defaultExt: '.svg', maxDim: 600, maxKb: 128, maxBytes: MAX_CODE_BYTES },

    qrcodes: { folder: 'qrcodes', defaultExt: '.svg', maxDim: 400, maxKb: 128, maxBytes: MAX_CODE_BYTES },
    qrcode: { folder: 'qrcodes', defaultExt: '.svg', maxDim: 400, maxKb: 128, maxBytes: MAX_CODE_BYTES },
    qr: { folder: 'qrcodes', defaultExt: '.svg', maxDim: 400, maxKb: 128, maxBytes: MAX_CODE_BYTES },

    codes: { folder: 'codes', defaultExt: '.png', maxDim: 600, maxKb: 128, maxBytes: MAX_CODE_BYTES },
    codigos_qr_barras: { folder: 'codes', defaultExt: '.png', maxDim: 600, maxKb: 128, maxBytes: MAX_CODE_BYTES }
};

function sendJson(res, statusCode, payload) {
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-VIASA-Device-Id',
        'Cache-Control': 'no-store'
    });
    res.end(JSON.stringify(payload));
}

function readJsonBody(req, limitBytes = 6 * 1024 * 1024) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let total = 0;
        req.on('data', (chunk) => {
            total += chunk.length;
            if (total > limitBytes) {
                reject(new Error('Carga útil excede límite permitido (6 MB) del servidor de medios.'));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            try {
                const raw = Buffer.concat(chunks).toString('utf8');
                resolve(raw ? JSON.parse(raw) : {});
            } catch (_) {
                reject(new Error('JSON inválido en solicitud de medios.'));
            }
        });
        req.on('error', reject);
    });
}

function contieneRutaLocalProhibida(valor) {
    const s = String(valor || '').trim();
    if (!s) return false;
    return (
        /^[A-Za-z]:[\\/]/.test(s) ||
        /^file:\/\//i.test(s) ||
        /fakepath/i.test(s) ||
        /\\(Temp|AppData)\\/i.test(s) ||
        /\.\./.test(s)
    );
}

function sanitizarIdArchivo(rawId) {
    const clean = String(rawId || '')
        .trim()
        .replace(/[^A-Za-z0-9._-]/g, '_')
        .replace(/_{2,}/g, '_')
        .replace(/^\.+|\.+$/g, '');
    return clean || ('MEDIA-' + Date.now());
}

function resolverDirectorioMedia(folder) {
    const safeFolder = MEDIA_FOLDERS.includes(folder) ? folder : 'products';
    return path.join(MEDIA_ROOT_DIR, safeFolder);
}

function resolverDirectorioBucket(folder) {
    const safeFolder = MEDIA_FOLDERS.includes(folder) ? folder : 'products';
    return path.join(MEDIA_BUCKET_DIR, safeFolder);
}

function ensureMediaDirectories() {
    [DATA_DIR, MEDIA_ROOT_DIR, MEDIA_BUCKET_DIR].forEach((dir) => {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    });
    MEDIA_FOLDERS.forEach((sub) => {
        const mDir = path.join(MEDIA_ROOT_DIR, sub);
        const bDir = path.join(MEDIA_BUCKET_DIR, sub);
        if (!fs.existsSync(mDir)) fs.mkdirSync(mDir, { recursive: true });
        if (!fs.existsSync(bDir)) fs.mkdirSync(bDir, { recursive: true });
    });
    try {
        MEDIA_FOLDERS.forEach((sub) => {
            const p = path.join(PROGRAMDATA_CACHE_ROOT, sub);
            if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
        });
    } catch (_) {
        // Sin permisos de escritura en ProgramData: se opera desde /media y Data/media_bucket
    }
    if (!fs.existsSync(MANIFEST_FILE)) {
        fs.writeFileSync(MANIFEST_FILE, JSON.stringify({ updatedAt: new Date().toISOString(), entries: {} }, null, 2), 'utf8');
    }
}

function leerManifest() {
    ensureMediaDirectories();
    try {
        const parsed = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));
        if (parsed && typeof parsed.entries === 'object') return parsed;
    } catch (_) {}
    return { updatedAt: new Date().toISOString(), entries: {} };
}

function escribirManifest(manifest) {
    ensureMediaDirectories();
    manifest.updatedAt = new Date().toISOString();
    const tmp = `${MANIFEST_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2), 'utf8');
    fs.renameSync(tmp, MANIFEST_FILE);
}

function escribirAtomico(targetPath, buffer) {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, buffer);
    fs.renameSync(tmp, targetPath);
}

function espejarEnProgramData(folder, filename, buffer) {
    try {
        const target = path.join(PROGRAMDATA_CACHE_ROOT, folder, filename);
        escribirAtomico(target, buffer);
    } catch (_) {
        // Espejo opcional tolerante a permisos
    }
}

function detectarMimeBuffer(buf, fallbackMime = 'image/webp') {
    if (!buf || buf.length < 4) return fallbackMime;
    const headStr = buf.subarray(0, Math.min(256, buf.length)).toString('utf8').trimStart();
    if (headStr.startsWith('<svg') || (headStr.startsWith('<?xml') && headStr.includes('<svg'))) {
        return 'image/svg+xml';
    }
    if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
        return 'image/webp';
    }
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
        return 'image/png';
    }
    if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) {
        return 'image/jpeg';
    }
    return fallbackMime;
}

/**
 * Ejecuta scripts/optimize_media.py para remover EXIF, redimensionar y comprimir a WebP.
 */
function optimizarBufferConPython(rawBuffer, catCfg) {
    return new Promise((resolve, reject) => {
        if (!fs.existsSync(OPTIMIZER_SCRIPT)) {
            return reject(new Error('No se encontró scripts/optimize_media.py'));
        }
        const stamp = `${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const inPath = path.join(os.tmpdir(), `viasa_in_${stamp}.bin`);
        const outPath = path.join(os.tmpdir(), `viasa_out_${stamp}.webp`);
        fs.writeFileSync(inPath, rawBuffer);

        const cleanup = () => {
            try { if (fs.existsSync(inPath)) fs.unlinkSync(inPath); } catch (_) {}
            try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch (_) {}
        };

        execFile(
            PYTHON_CMD,
            [OPTIMIZER_SCRIPT, 'optimize', inPath, outPath, String(catCfg.maxDim || 600), String(catCfg.maxKb || 35), '75'],
            { timeout: 15000 },
            (err) => {
                if (err || !fs.existsSync(outPath)) {
                    cleanup();
                    return reject(err || new Error('Falló la optimización WebP en Python.'));
                }
                try {
                    const optimized = fs.readFileSync(outPath);
                    cleanup();
                    resolve({ buffer: optimized, mime: 'image/webp' });
                } catch (readErr) {
                    cleanup();
                    reject(readErr);
                }
            }
        );
    });
}

/**
 * Sincroniza un archivo de medio con el Bucket Cloud de Supabase si está configurado en entorno.
 */
async function sincronizarConBucketNube(folder, filename, buffer, mimeType) {
    const supaUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
    const supaKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
    const bucket = (process.env.VIASA_MEDIA_BUCKET || 'viasa-media').trim();
    if (!supaUrl || !supaKey || supaUrl.includes('tu-proyecto-id')) {
        return { synced: false, cloudUrl: null };
    }
    try {
        const objectPath = `${folder}/${filename}`;
        const endpoint = `${supaUrl}/storage/v1/object/${bucket}/${objectPath}`;
        const resp = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'apikey': supaKey,
                'Authorization': `Bearer ${supaKey}`,
                'Content-Type': mimeType || 'application/octet-stream',
                'x-upsert': 'true',
                'Cache-Control': 'public, max-age=31536000'
            },
            body: buffer
        });
        if (!resp.ok) {
            return { synced: false, cloudUrl: null, status: resp.status };
        }
        return {
            synced: true,
            cloudUrl: `${supaUrl}/storage/v1/object/public/${bucket}/${objectPath}`
        };
    } catch (_) {
        return { synced: false, cloudUrl: null };
    }
}

function emitirEventoMediaSync(payload) {
    try {
        const cloudSyncHub = require('./cloud_sync_hub');
        if (typeof cloudSyncHub.broadcastWs === 'function') {
            cloudSyncHub.broadcastWs(payload, null);
        }
        if (typeof cloudSyncHub.broadcast === 'function') {
            cloudSyncHub.broadcast(payload);
        }
    } catch (_) {}
}

function leerVisionIndex() {
    for (const candidate of [VISION_INDEX_FILE, VISION_INDEX_BUCKET_FILE]) {
        try {
            if (fs.existsSync(candidate)) {
                const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
                if (parsed && typeof parsed.entries === 'object') return parsed;
            }
        } catch (_) {}
    }
    return { version: 1, updatedAt: new Date().toISOString(), count: 0, entries: {} };
}

function escribirVisionIndex(indexObj) {
    const out = {
        version: 1,
        updatedAt: new Date().toISOString(),
        count: Object.keys(indexObj.entries || {}).length,
        entries: indexObj.entries || {}
    };
    const raw = JSON.stringify(out);
    for (const target of (fs.existsSync(MEDIA_BUCKET_DIR) ? [VISION_INDEX_FILE, VISION_INDEX_BUCKET_FILE] : [VISION_INDEX_FILE])) {
        try {
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.writeFileSync(`${target}.tmp`, raw, 'utf8');
            fs.renameSync(`${target}.tmp`, target);
        } catch (_) {}
    }
    return out;
}

function calcularFirmaVisualPython(imgPath) {
    return new Promise((resolve, reject) => {
        if (!fs.existsSync(OPTIMIZER_SCRIPT) || !fs.existsSync(imgPath)) {
            return resolve(null);
        }
        execFile(PYTHON_CMD, [OPTIMIZER_SCRIPT, 'vision-sig', imgPath], { timeout: 12000 }, (err, stdout) => {
            if (err) return reject(err);
            try {
                const parsed = JSON.parse(String(stdout || '').trim());
                resolve(parsed && parsed.sig ? parsed.sig : null);
            } catch (e) {
                reject(e);
            }
        });
    });
}

function reindexarTodoVisionPython() {
    return new Promise((resolve, reject) => {
        const productsDir = path.join(MEDIA_ROOT_DIR, 'products');
        if (!fs.existsSync(OPTIMIZER_SCRIPT)) return reject(new Error('No existe optimize_media.py'));
        execFile(PYTHON_CMD, [OPTIMIZER_SCRIPT, 'vision-index-dir', productsDir, VISION_INDEX_FILE], { timeout: 30000 }, (err) => {
            if (err) return reject(err);
            const idx = leerVisionIndex();
            escribirVisionIndex(idx);
            resolve(idx);
        });
    });
}

/**
 * Genera una imagen WebP lossless (VP8L) auténtica y liviana (< 2 KB)
 * en puro Node.js sin dependencias nativas para pre-sembrar productos base
 */
function generarWebpVP8LSintetico(width, height, primaryRgba, secondaryRgba) {
    let bitBuf = 0;
    let bitLen = 0;
    const out = [];

    function writeBits(val, count) {
        bitBuf |= (val << bitLen);
        bitLen += count;
        while (bitLen >= 8) {
            out.push(bitBuf & 0xFF);
            bitBuf >>= 8;
            bitLen -= 8;
        }
    }

    function writeSimple2Code(s0, s1) {
        writeBits(1, 1);
        if (s0 === s1) {
            writeBits(0, 1);
            writeBits(1, 1);
            writeBits(s0 & 0xFF, 8);
        } else {
            writeBits(1, 1);
            writeBits(1, 1);
            writeBits(s0 & 0xFF, 8);
            writeBits(s1 & 0xFF, 8);
        }
    }

    out.push(0x2F);
    writeBits(width - 1, 14);
    writeBits(height - 1, 14);
    writeBits(1, 1);
    writeBits(0, 3);
    writeBits(0, 1);
    writeBits(0, 1);
    writeBits(0, 1);

    writeSimple2Code(primaryRgba[1], secondaryRgba[1]);
    writeSimple2Code(primaryRgba[0], secondaryRgba[0]);
    writeSimple2Code(primaryRgba[2], secondaryRgba[2]);
    writeSimple2Code(primaryRgba[3], secondaryRgba[3]);
    writeSimple2Code(0, 0);

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const band = ((x + y) >> 4) & 1;
            const border = x < 4 || y < 4 || x >= width - 4 || y >= height - 4 ? 1 : band;
            if (primaryRgba[1] !== secondaryRgba[1]) writeBits(border, 1);
            if (primaryRgba[0] !== secondaryRgba[0]) writeBits(border, 1);
            if (primaryRgba[2] !== secondaryRgba[2]) writeBits(border, 1);
            if (primaryRgba[3] !== secondaryRgba[3]) writeBits(border, 1);
        }
    }

    if (bitLen > 0) out.push(bitBuf & 0xFF);
    const rawChunkSize = out.length;
    if (out.length % 2 === 1) out.push(0);

    const vp8lPayload = Buffer.from(out);
    const riffPayloadSize = 4 + 8 + vp8lPayload.length;
    const riff = Buffer.alloc(8 + riffPayloadSize);
    riff.write('RIFF', 0, 'ascii');
    riff.writeUInt32LE(riffPayloadSize, 4);
    riff.write('WEBP', 8, 'ascii');
    riff.write('VP8L', 12, 'ascii');
    riff.writeUInt32LE(rawChunkSize, 16);
    vp8lPayload.copy(riff, 20);
    return riff;
}

const DEFAULT_PRODUCT_PALETTES = {
    'PRD-001': [[224, 172, 105, 255], [148, 92, 38, 255]],
    'PRD-002': [[208, 152, 82, 255], [126, 74, 28, 255]],
    'PRD-003': [[235, 190, 122, 255], [164, 108, 48, 255]],
    'PRD-004': [[178, 58, 46, 255], [116, 32, 24, 255]],
    'PRD-005': [[198, 126, 52, 255], [118, 62, 22, 255]],
    'PRD-006': [[242, 194, 118, 255], [176, 120, 52, 255]],
    'PRD-007': [[186, 86, 72, 255], [114, 44, 34, 255]],
    'PRD-008': [[246, 226, 196, 255], [184, 134, 86, 255]],
    'PRD-009': [[232, 176, 114, 255], [146, 82, 46, 255]],
    'PRD-010': [[152, 102, 68, 255], [88, 52, 32, 255]],
    'PRD-011': [[112, 66, 40, 255], [58, 30, 18, 255]],
    'PRD-012': [[98, 54, 42, 255], [182, 112, 42, 255]],
    'PRD-013': [[216, 160, 88, 255], [142, 92, 42, 255]],
    'PRD-014': [[230, 184, 118, 255], [156, 104, 48, 255]],
    'PRD-015': [[238, 204, 146, 255], [174, 132, 74, 255]],
    'PRD-016': [[204, 142, 78, 255], [128, 76, 34, 255]],
    'PNV-AUT-001': [[217, 155, 67, 255], [146, 86, 26, 255]],
    'PNV-PIL-002': [[245, 198, 120, 255], [161, 98, 39, 255]],
    'PNV-AUT-003': [[194, 130, 62, 255], [120, 68, 28, 255]],
    'PNV-PAS-004': [[228, 178, 108, 255], [154, 102, 48, 255]],
    'PNV-PIL-005': [[178, 118, 60, 255], [96, 56, 24, 255]],
    'PNV-BOC-006': [[124, 72, 42, 255], [74, 40, 22, 255]],
    'PNV-PIL-007': [[236, 196, 132, 255], [178, 128, 66, 255]],
    'PNV-TEM-008': [[210, 146, 78, 255], [136, 78, 32, 255]],
    'PNV-EXC-001': [[217, 155, 67, 255], [146, 86, 26, 255]],
    'PNV-EXC-002': [[245, 198, 120, 255], [161, 98, 39, 255]],
    'PNV-EXC-003': [[194, 130, 62, 255], [120, 68, 28, 255]],
    'PNV-EXC-004': [[228, 178, 108, 255], [154, 102, 48, 255]],
    'PNV-EXC-005': [[178, 118, 60, 255], [96, 56, 24, 255]],
    'PNV-EXC-006': [[124, 72, 42, 255], [74, 40, 22, 255]],
    'PNV-EXC-007': [[236, 196, 132, 255], [178, 128, 66, 255]],
    'PNV-EXC-008': [[210, 146, 78, 255], [136, 78, 32, 255]]
};

function seedDefaultProductMedia() {
    ensureMediaDirectories();
    const manifest = leerManifest();
    let changed = false;

    for (const [sku, palette] of Object.entries(DEFAULT_PRODUCT_PALETTES)) {
        const filename = `${sku}.webp`;
        const mediaPath = path.join(resolverDirectorioMedia('products'), filename);
        const bucketPath = path.join(resolverDirectorioBucket('products'), filename);
        const relUrl = `/media/products/${filename}`;

        let webpBuf = null;
        if (fs.existsSync(mediaPath)) {
            if (!fs.existsSync(bucketPath)) {
                webpBuf = fs.readFileSync(mediaPath);
                escribirAtomico(bucketPath, webpBuf);
            }
        } else if (fs.existsSync(bucketPath)) {
            webpBuf = fs.readFileSync(bucketPath);
            escribirAtomico(mediaPath, webpBuf);
        } else {
            webpBuf = generarWebpVP8LSintetico(160, 120, palette[0], palette[1]);
            escribirAtomico(mediaPath, webpBuf);
            escribirAtomico(bucketPath, webpBuf);
            espejarEnProgramData('products', filename, webpBuf);
        }

        if (webpBuf && !manifest.entries[relUrl]) {
            manifest.entries[relUrl] = {
                url: relUrl,
                category: 'products',
                entityId: sku,
                filename,
                mimeType: 'image/webp',
                bytes: webpBuf.length,
                sha256: crypto.createHash('sha256').update(webpBuf).digest('hex'),
                seeded: true,
                updatedAt: new Date().toISOString()
            };
            changed = true;
        }
    }

    if (changed) {
        escribirManifest(manifest);
    }
}

function decodificarDataUrlOBase64(dataUrlOrB64, explicitMime) {
    const raw = String(dataUrlOrB64 || '').trim();
    if (!raw) throw new Error('Payload de imagen vacío.');
    if (contieneRutaLocalProhibida(raw)) {
        throw new Error('Ruta local de Windows prohibida; envíe binario WebP/DataURL optimizado.');
    }

    if (raw.startsWith('<svg') || raw.startsWith('<?xml')) {
        const buffer = Buffer.from(raw, 'utf8');
        return { buffer, mime: 'image/svg+xml' };
    }

    let mime = explicitMime || 'image/webp';
    let b64 = raw;
    const match = raw.match(/^data:([^;]+);base64,(.+)$/i);
    if (match) {
        mime = match[1].toLowerCase();
        b64 = match[2];
    } else {
        const utfMatch = raw.match(/^data:image\/svg\+xml[^,]*,(.+)$/i);
        if (utfMatch) {
            const buffer = Buffer.from(decodeURIComponent(utfMatch[1]), 'utf8');
            return { buffer, mime: 'image/svg+xml' };
        }
    }

    const buffer = Buffer.from(b64, 'base64');
    if (!buffer || buffer.length === 0) {
        throw new Error('Imagen Base64 inválida o corrupta.');
    }
    mime = detectarMimeBuffer(buffer, mime);
    return { buffer, mime };
}

async function handleMediaRequest(req, res, cleanUrl) {
    // 0. Preflight CORS
    if (req.method === 'OPTIONS' && (cleanUrl.startsWith('/api/v1/media') || cleanUrl.startsWith('/media/'))) {
        res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, X-VIASA-Device-Id'
        });
        res.end();
        return true;
    }

    // 1. Subida centralizada: POST /api/v1/media/upload
    if (cleanUrl === '/api/v1/media/upload' && req.method === 'POST') {
        try {
            ensureMediaDirectories();
            const body = await readJsonBody(req, 6 * 1024 * 1024);
            const rawCategory = String(body.category || body.categoria || 'products').toLowerCase();
            const catCfg = CATEGORY_MAP[rawCategory] || CATEGORY_MAP.products;

            const rawEntityId = body.sku || body.entityId || body.employeeId || body.id || body.nombre;
            if (!rawEntityId || contieneRutaLocalProhibida(rawEntityId)) {
                sendJson(res, 400, {
                    ok: false,
                    success: false,
                    error: 'Identificador SKU / ID inválido o contiene ruta local prohibida.'
                });
                return true;
            }

            const payload = body.dataUrl || body.base64 || body.data || body.svg;
            let { buffer, mime } = decodificarDataUrlOBase64(payload, body.mimeType);

            const isVectorCode = (catCfg.folder === 'barcodes' || catCfg.folder === 'qrcodes' || catCfg.folder === 'codes') && mime === 'image/svg+xml';
            const isRasterCategory = ['products', 'staff', 'suppliers', 'clients'].includes(catCfg.folder);

            // Optimización automática en servidor: remueve EXIF, redimensiona y convierte a WebP
            if (isRasterCategory && (mime !== 'image/webp' || buffer.length > catCfg.maxBytes || body.optimized !== true)) {
                try {
                    const opt = await optimizarBufferConPython(buffer, catCfg);
                    buffer = opt.buffer;
                    mime = opt.mime;
                } catch (pyErr) {
                    if (buffer.length > catCfg.maxBytes) {
                        sendJson(res, 413, {
                            ok: false,
                            success: false,
                            error: `La imagen supera el límite (${Math.round(buffer.length / 1024)} KB > ${catCfg.maxKb} KB): ${pyErr.message}`
                        });
                        return true;
                    }
                }
            }

            if (buffer.length > catCfg.maxBytes) {
                sendJson(res, 413, {
                    ok: false,
                    success: false,
                    error: `El archivo optimizado supera el límite permitido (${Math.round(buffer.length / 1024)} KB > ${catCfg.maxKb} KB).`
                });
                return true;
            }

            let ext = '.webp';
            if (isVectorCode) ext = '.svg';
            else if (catCfg.folder === 'codes') ext = mime === 'image/webp' ? '.webp' : '.png';
            else if (catCfg.folder === 'barcodes' || catCfg.folder === 'qrcodes') ext = mime === 'image/svg+xml' ? '.svg' : (mime === 'image/webp' ? '.webp' : '.png');

            const safeId = sanitizarIdArchivo(rawEntityId);
            const filename = `${safeId}${ext}`;
            const mediaPath = path.join(resolverDirectorioMedia(catCfg.folder), filename);
            const bucketPath = path.join(resolverDirectorioBucket(catCfg.folder), filename);

            escribirAtomico(mediaPath, buffer);
            escribirAtomico(bucketPath, buffer);
            espejarEnProgramData(catCfg.folder, filename, buffer);

            const relUrl = `/media/${catCfg.folder}/${filename}`;
            const hostHeader = req.headers.host ? `http://${req.headers.host}` : '';
            const fullUrl = hostHeader ? `${hostHeader}${relUrl}` : relUrl;
            const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
            const updatedAt = new Date().toISOString();

            const cloudSync = await sincronizarConBucketNube(catCfg.folder, filename, buffer, mime);

            const manifest = leerManifest();
            manifest.entries[relUrl] = {
                url: relUrl,
                cloudUrl: cloudSync.cloudUrl || null,
                category: catCfg.folder,
                entityId: safeId,
                filename,
                mimeType: mime,
                bytes: buffer.length,
                width: Number(body.width) || null,
                height: Number(body.height) || null,
                sha256,
                seeded: false,
                exifStripped: isRasterCategory,
                cloudSynced: cloudSync.synced,
                deviceId: String(body.deviceId || req.headers['x-viasa-device-id'] || 'WEB-NODE'),
                updatedAt
            };
            escribirManifest(manifest);

            emitirEventoMediaSync({
                type: 'MEDIA_UPDATE',
                url: relUrl,
                cloudUrl: cloudSync.cloudUrl || null,
                category: catCfg.folder,
                entityId: safeId,
                bytes: buffer.length,
                updatedAt
            });

            let visionSignature = null;
            if (catCfg.folder === 'products') {
                try {
                    visionSignature = await calcularFirmaVisualPython(mediaPath);
                    if (visionSignature) {
                        const vIdx = leerVisionIndex();
                        vIdx.entries[safeId] = {
                            sku: safeId,
                            url: relUrl,
                            bytes: buffer.length,
                            updatedAt,
                            sig: visionSignature
                        };
                        escribirVisionIndex(vIdx);
                        emitirEventoMediaSync({
                            type: 'VISUAL_INDEX_UPDATE',
                            sku: safeId,
                            url: relUrl,
                            signature: visionSignature,
                            updatedAt
                        });
                    }
                } catch (_) {}
            }

            sendJson(res, 200, {
                ok: true,
                success: true,
                url: relUrl,
                fullUrl,
                cloudUrl: cloudSync.cloudUrl || null,
                cloudSynced: cloudSync.synced,
                category: catCfg.folder,
                entityId: safeId,
                filename,
                mimeType: mime,
                bytes: buffer.length,
                sha256,
                updatedAt,
                visionSignature,
                storageLabel: 'Imagen en Servidor Cloud • PANADERÍA NUEVA VIASA, C.A.'
            });
        } catch (err) {
            sendJson(res, 400, { ok: false, success: false, error: err.message });
        }
        return true;
    }

    // 1b. Índice Visual Sincronizado (IA Visión): GET /api/v1/vision/index
    if (cleanUrl === '/api/v1/vision/index' && req.method === 'GET') {
        try {
            let vIdx = leerVisionIndex();
            if (!vIdx.entries || Object.keys(vIdx.entries).length === 0) {
                vIdx = await reindexarTodoVisionPython().catch(() => vIdx);
            }
            sendJson(res, 200, {
                ok: true,
                version: vIdx.version || 1,
                updatedAt: vIdx.updatedAt,
                count: Object.keys(vIdx.entries || {}).length,
                entries: vIdx.entries || {}
            });
        } catch (err) {
            sendJson(res, 500, { ok: false, error: err.message });
        }
        return true;
    }

    // 1c. Reindexación puntual o global de firmas visuales: POST /api/v1/vision/reindex
    if (cleanUrl === '/api/v1/vision/reindex' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req, 1024 * 1024);
            const sku = body && (body.sku || body.entityId) ? String(body.sku || body.entityId).replace(/[^A-Za-z0-9._-]/g, '_') : '';
            if (sku) {
                const imgPath = path.join(resolverDirectorioMedia('products'), `${sku}.webp`);
                if (!fs.existsSync(imgPath)) {
                    sendJson(res, 404, { ok: false, error: `No existe /media/products/${sku}.webp` });
                    return true;
                }
                const sig = await calcularFirmaVisualPython(imgPath);
                const updatedAt = new Date().toISOString();
                const relUrl = `/media/products/${sku}.webp`;
                const vIdx = leerVisionIndex();
                vIdx.entries[sku] = {
                    sku,
                    url: relUrl,
                    bytes: fs.statSync(imgPath).size,
                    updatedAt,
                    sig
                };
                escribirVisionIndex(vIdx);
                emitirEventoMediaSync({ type: 'VISUAL_INDEX_UPDATE', sku, url: relUrl, signature: sig, updatedAt });
                sendJson(res, 200, { ok: true, sku, url: relUrl, signature: sig, updatedAt });
                return true;
            }
            const fullIdx = await reindexarTodoVisionPython();
            emitirEventoMediaSync({ type: 'VISUAL_INDEX_UPDATE', full: true, count: fullIdx.count, updatedAt: fullIdx.updatedAt });
            sendJson(res, 200, { ok: true, count: fullIdx.count, updatedAt: fullIdx.updatedAt });
        } catch (err) {
            sendJson(res, 500, { ok: false, error: err.message });
        }
        return true;
    }

    // 1d. Estado de disponibilidad real de IA Visión (requiere GEMINI_API_KEY en .env o entorno)
    function leerEnvLocalGeminiKey() {
        const direct = String(process.env.GEMINI_API_KEY || '').trim();
        if (direct) return direct;
        const envFiles = [path.join(ROOT_DIR, '.env.local'), path.join(ROOT_DIR, '.env'), path.join(ROOT_DIR, '..', '.env.local'), path.join(ROOT_DIR, '..', '.env')];
        for (const f of envFiles) {
            try {
                if (!fs.existsSync(f)) continue;
                const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
                for (const line of lines) {
                    const m = line.match(/^\s*(?:export\s+)?GEMINI_API_KEY\s*=\s*(.+)\s*$/);
                    if (m && m[1]) {
                        const val = m[1].trim().replace(/^['"]|['"]$/g, '');
                        if (val) return val;
                    }
                }
            } catch (_) {}
        }
        return '';
    }

    if (cleanUrl === '/api/v1/vision/analyze-cloud' && req.method === 'POST') {
        const geminiKey = leerEnvLocalGeminiKey();
        if (!geminiKey) {
            sendJson(res, 200, { ok: true, available: false, provider: 'disabled', reason: 'NO_API_KEY' });
            return true;
        }
        sendJson(res, 200, { ok: true, available: true, provider: 'gemini' });
        return true;
    }

    // 1e. Identificación real bajo demanda vía Gemini Vision (cero heurísticas falsas)
    if (cleanUrl === '/api/v1/vision/identify' && req.method === 'POST') {
        const geminiKey = leerEnvLocalGeminiKey();
        if (!geminiKey) {
            sendJson(res, 200, { ok: false, available: false, reason: 'NO_API_KEY', matches: [] });
            return true;
        }
        try {
            const body = await readJsonBody(req, 8 * 1024 * 1024);
            const rawImage = String(body.imageBase64 || '').trim();
            const catalogo = Array.isArray(body.catalog) ? body.catalog.slice(0, 400) : [];
            const matchB64 = rawImage.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
            const mimeType = matchB64 ? matchB64[1] : 'image/jpeg';
            const b64Data = matchB64 ? matchB64[2] : rawImage;
            if (!b64Data) {
                sendJson(res, 400, { ok: false, available: true, error: 'Imagen requerida en base64', matches: [] });
                return true;
            }
            const listaTexto = catalogo.map((p) => `${p.sku || ''}|${p.nombre || ''}|${p.marca || ''}`).join('\n');
            const prompt = `Identifica el producto comercial mostrado en esta foto para el punto de venta de Panadería Nueva Viasa. Devuelve EXCLUSIVAMENTE JSON válido con esta forma: {"detectedName": "...", "brand": "...", "presentation": "...", "matchedSkus": ["SKU1", "SKU2"]}. Elige únicamente SKUs del catálogo adjunto que coincidan realmente con el envase visible; si no hay coincidencia real, devuelve matchedSkus: [].\nCatálogo:\n${listaTexto}`;

            const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
            const apiRes = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{
                        parts: [
                            { text: prompt },
                            { inlineData: { mimeType, data: b64Data } }
                        ]
                    }],
                    generationConfig: { responseMimeType: 'application/json', temperature: 0.1 }
                })
            });
            if (!apiRes.ok) {
                const errText = await apiRes.text().catch(() => '');
                sendJson(res, 502, { ok: false, available: true, error: `Gemini API ${apiRes.status}: ${errText.slice(0, 180)}`, matches: [] });
                return true;
            }
            const payload = await apiRes.json();
            const textResp = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
            let parsed = {};
            try { parsed = JSON.parse(textResp); } catch (_) { parsed = {}; }
            const skus = Array.isArray(parsed.matchedSkus) ? parsed.matchedSkus.map((s) => String(s).trim()).filter(Boolean) : [];
            sendJson(res, 200, {
                ok: true,
                available: true,
                provider: 'gemini',
                detectedName: parsed.detectedName || '',
                brand: parsed.brand || '',
                presentation: parsed.presentation || '',
                matches: skus
            });
        } catch (err) {
            sendJson(res, 500, { ok: false, available: true, error: err.message, matches: [] });
        }
        return true;
    }

    // 2. Listado de medios registrados: GET /api/v1/media/list
    if (cleanUrl === '/api/v1/media/list' && req.method === 'GET') {
        const manifest = leerManifest();
        sendJson(res, 200, {
            ok: true,
            updatedAt: manifest.updatedAt,
            count: Object.keys(manifest.entries).length,
            entries: manifest.entries
        });
        return true;
    }

    // 3. Servir archivos estáticos persistentes: GET|HEAD /media/(products|staff|suppliers|clients|barcodes|qrcodes|codes)/:file
    const mediaMatch = cleanUrl.match(/^\/media\/(products|staff|suppliers|clients|barcodes|qrcodes|codes)\/([^/?#]+)$/i);
    if (mediaMatch && (req.method === 'GET' || req.method === 'HEAD')) {
        const folder = mediaMatch[1].toLowerCase();
        const filename = path.basename(decodeURIComponent(mediaMatch[2]));
        if (!filename || contieneRutaLocalProhibida(filename)) {
            res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Ruta de medios no permitida');
            return true;
        }

        const mediaPath = path.join(resolverDirectorioMedia(folder), filename);
        const bucketPath = path.join(resolverDirectorioBucket(folder), filename);
        const cachePath = path.join(PROGRAMDATA_CACHE_ROOT, folder, filename);

        let resolvedPath = null;
        if (fs.existsSync(mediaPath)) {
            resolvedPath = mediaPath;
        } else if (fs.existsSync(bucketPath)) {
            resolvedPath = bucketPath;
            try {
                escribirAtomico(mediaPath, fs.readFileSync(bucketPath));
            } catch (_) {}
        } else if (fs.existsSync(cachePath)) {
            try {
                const cached = fs.readFileSync(cachePath);
                escribirAtomico(mediaPath, cached);
                escribirAtomico(bucketPath, cached);
                resolvedPath = mediaPath;
            } catch (_) {
                resolvedPath = cachePath;
            }
        }

        if (!resolvedPath && folder === 'products') {
            const prefixMatch = String(filename || '').match(/^((?:VIV|PNV|PRD)-[A-Z0-9-]+?)_[^/]+\.(?:webp|png|jpg|jpeg)$/i);
            if (prefixMatch) {
                const baseFilename = `${prefixMatch[1]}.webp`;
                const baseMediaPath = path.join(resolverDirectorioMedia('products'), baseFilename);
                const baseBucketPath = path.join(resolverDirectorioBucket('products'), baseFilename);
                if (fs.existsSync(baseMediaPath)) {
                    resolvedPath = baseMediaPath;
                } else if (fs.existsSync(baseBucketPath)) {
                    resolvedPath = baseBucketPath;
                }
            }
        }

        if (!resolvedPath) {
            res.writeHead(404, {
                'Content-Type': 'application/json; charset=utf-8',
                'Access-Control-Allow-Origin': '*'
            });
            res.end(JSON.stringify({ ok: false, error: 'Recurso multimedia no encontrado en el servidor de medios' }));
            return true;
        }

        const buf = fs.readFileSync(resolvedPath);
        const ext = path.extname(filename).toLowerCase();
        const mime = ext === '.svg'
            ? 'image/svg+xml; charset=utf-8'
            : (ext === '.png'
                ? 'image/png'
                : (ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : detectarMimeBuffer(buf, 'image/webp')));
        const etag = `"${crypto.createHash('sha1').update(buf).digest('hex')}"`;

        res.writeHead(200, {
            'Content-Type': mime,
            'Content-Length': buf.length,
            'Cache-Control': 'public, max-age=86400',
            'ETag': etag,
            'X-VIASA-Media-Origin': 'server-cloud',
            'Access-Control-Allow-Origin': '*'
        });
        if (req.method === 'HEAD') {
            res.end();
        } else {
            res.end(buf);
        }
        return true;
    }

    return false;
}

module.exports = {
    handleMediaRequest,
    ensureMediaDirectories,
    seedDefaultProductMedia,
    generarWebpVP8LSintetico,
    MEDIA_ROOT_DIR,
    MEDIA_BUCKET_DIR,
    PROGRAMDATA_CACHE_ROOT,
    leerManifest,
    escribirManifest,
    escribirAtomico
};
