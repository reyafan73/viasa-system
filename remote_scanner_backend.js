'use strict';

/**
 * ============================================================================
 * VIASA SYSTEM V1.5 - BACKEND DE CELULAR ESCÁNER REMOTO + QR OFFLINE SVG
 * ============================================================================
 * - Sesiones efímeras de emparejamiento (/api/v1/scanner/session)
 * - Detección automática de IP LAN real (192.168.x.x / 10.x.x.x) o VIASA_PUBLIC_URL
 * - Generador QR SVG 100% offline (ISO/IEC 18004, Versiones 1..6, ECC-L, hasta 134 bytes)
 * - Entrega en vivo al POS vía /ws/sync (REMOTE_SCANNER_CONNECTED / REMOTE_SCANNER_CODE)
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const ROOT_DIR = __dirname;
const SESSION_TTL_MS = 30 * 60 * 1000;
const sessions = new Map();

function sendJson(res, statusCode, payload) {
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-VIASA-Device-Id',
        'Cache-Control': 'no-store'
    });
    res.end(JSON.stringify(payload));
}

function readJsonBody(req, limitBytes = 512 * 1024) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let total = 0;
        req.on('data', (chunk) => {
            total += chunk.length;
            if (total > limitBytes) {
                reject(new Error('Payload demasiado grande'));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8').trim();
            if (!raw) return resolve({});
            try {
                resolve(JSON.parse(raw));
            } catch (_) {
                reject(new Error('JSON inválido'));
            }
        });
        req.on('error', reject);
    });
}

function limpiarSesionesExpiradas() {
    const ahora = Date.now();
    for (const [id, sesion] of sessions.entries()) {
        if (!sesion || ahora > sesion.expiresAt) {
            sessions.delete(id);
        }
    }
}

function esIpLanPrivada(ip) {
    if (!ip) return false;
    if (/^192\.168\.\d+\.\d+$/.test(ip)) return true;
    if (/^10\.\d+\.\d+\.\d+$/.test(ip)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(ip)) return true;
    return false;
}

function obtenerIpLanLocal() {
    const interfaces = os.networkInterfaces();
    const candidatas = [];
    for (const [nombre, lista] of Object.entries(interfaces || {})) {
        if (!Array.isArray(lista)) continue;
        const esAdaptadorVirtual = /vethernet|hyper-v|wsl|virtualbox|vmware|docker|loopback|tailscale|zerotier/i.test(nombre);
        const esWifiOEthernet = /wi-?fi|wlan|ethernet|en\d+|eth\d+|local area/i.test(nombre);
        for (const iface of lista) {
            if (!iface || iface.family !== 'IPv4' || iface.internal) continue;
            const ip = iface.address;
            if (!ip || ip.startsWith('169.254.')) continue; // APIPA
            let score = 0;
            if (!esAdaptadorVirtual) score += 50;
            if (esWifiOEthernet) score += 30;
            if (ip.startsWith('192.168.')) score += 25;
            else if (esIpLanPrivada(ip)) score += 15;
            candidatas.push({ ip, score });
        }
    }
    candidatas.sort((a, b) => b.score - a.score);
    return candidatas.length > 0 ? candidatas[0].ip : '127.0.0.1';
}

function construirBaseUrlPublica(req) {
    const envPublic = String(process.env.VIASA_PUBLIC_URL || '').trim().replace(/\/+$/, '');
    if (envPublic) {
        return { baseUrl: envPublic, lanIp: obtenerIpLanLocal(), source: 'env' };
    }
    const lanIp = obtenerIpLanLocal();
    const reqHostHeader = String(req?.headers?.host || '').trim();
    const forwardedProto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
    const proto = forwardedProto || 'http';
    const portDefault = String(process.env.VIASA_PORT || 3005);

    if (reqHostHeader && !/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(reqHostHeader)) {
        return { baseUrl: `${proto}://${reqHostHeader}`, lanIp, source: 'host-header' };
    }

    const matchPort = reqHostHeader.match(/:(\d+)$/);
    const port = matchPort ? matchPort[1] : portDefault;
    const hostPort = (port === '80' && proto === 'http') || (port === '443' && proto === 'https')
        ? lanIp
        : `${lanIp}:${port}`;
    return { baseUrl: `${proto}://${hostPort}`, lanIp, source: 'lan-ipv4' };
}

// ============================================================================
// GENERADOR QR SVG 100% OFFLINE (ISO/IEC 18004, BYTE MODE, ECC-L, V1..V6)
// ============================================================================
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
    let x = 1;
    for (let i = 0; i < 255; i++) {
        GF_EXP[i] = x;
        GF_LOG[x] = i;
        x <<= 1;
        if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function qrRsGeneratorPoly(ecCount) {
    let poly = [1];
    for (let i = 0; i < ecCount; i++) {
        const factor = [1, GF_EXP[i]];
        const next = new Array(poly.length + 1).fill(0);
        for (let j = 0; j < poly.length; j++) {
            next[j] ^= gfMul(poly[j], factor[0]);
            next[j + 1] ^= gfMul(poly[j], factor[1]);
        }
        poly = next;
    }
    return poly;
}

function qrRsEncode(dataBytes, ecCount) {
    const gen = qrRsGeneratorPoly(ecCount);
    const work = new Uint8Array(dataBytes.length + ecCount);
    work.set(dataBytes, 0);
    for (let i = 0; i < dataBytes.length; i++) {
        const coef = work[i];
        if (coef !== 0) {
            for (let j = 0; j < gen.length; j++) {
                work[i + j] ^= gfMul(gen[j], coef);
            }
        }
    }
    return Array.from(work.slice(dataBytes.length));
}

// Especificación oficial ISO/IEC 18004 Nivel L (V1..V6)
const QR_SPECS_L = [
    { version: 1, size: 21, maxBytes: 17, blocks: 1, dataPerBlock: 19, ecPerBlock: 7, remBits: 0, align: [] },
    { version: 2, size: 25, maxBytes: 32, blocks: 1, dataPerBlock: 34, ecPerBlock: 10, remBits: 7, align: [6, 18] },
    { version: 3, size: 29, maxBytes: 53, blocks: 1, dataPerBlock: 55, ecPerBlock: 15, remBits: 7, align: [6, 22] },
    { version: 4, size: 33, maxBytes: 78, blocks: 1, dataPerBlock: 80, ecPerBlock: 20, remBits: 7, align: [6, 26] },
    { version: 5, size: 37, maxBytes: 106, blocks: 1, dataPerBlock: 108, ecPerBlock: 26, remBits: 7, align: [6, 30] },
    { version: 6, size: 41, maxBytes: 134, blocks: 2, dataPerBlock: 68, ecPerBlock: 18, remBits: 7, align: [6, 34] }
];

function calcularBchFormato(eccBits2, maskPattern3) {
    const data = ((eccBits2 & 0x3) << 3) | (maskPattern3 & 0x7);
    let d = data << 10;
    const g = 0x537;
    for (let bit = 14; bit >= 10; bit--) {
        if ((d >> bit) & 1) {
            d ^= (g << (bit - 10));
        }
    }
    return (((data << 10) | d) ^ 0x5412) & 0x7fff;
}

function crearMatrizQrOffline(texto) {
    const utf8 = Array.from(Buffer.from(String(texto || ''), 'utf8'));
    let spec = QR_SPECS_L.find((s) => utf8.length <= s.maxBytes);
    let bytes = utf8;
    if (!spec) {
        spec = QR_SPECS_L[QR_SPECS_L.length - 1];
        bytes = utf8.slice(0, spec.maxBytes);
    }

    const totalDataCodewords = spec.blocks * spec.dataPerBlock;
    const bits = [];
    const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };

    // Modo Byte (0100) + longitud 8 bits (V1-V9)
    pushBits(0b0100, 4);
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);

    // Terminador hasta 4 bits
    const maxDataBits = totalDataCodewords * 8;
    const termLen = Math.min(4, maxDataBits - bits.length);
    for (let i = 0; i < termLen; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCodewords = [];
    for (let i = 0; i < bits.length; i += 8) {
        let val = 0;
        for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
        dataCodewords.push(val);
    }
    const padBytes = [0xec, 0x11];
    let padIdx = 0;
    while (dataCodewords.length < totalDataCodewords) {
        dataCodewords.push(padBytes[padIdx % 2]);
        padIdx++;
    }

    // División en bloques e interleaving (V6 tiene 2 bloques iguales)
    const dataBlocks = [];
    const ecBlocks = [];
    for (let b = 0; b < spec.blocks; b++) {
        const slice = dataCodewords.slice(b * spec.dataPerBlock, (b + 1) * spec.dataPerBlock);
        dataBlocks.push(slice);
        ecBlocks.push(qrRsEncode(slice, spec.ecPerBlock));
    }

    const allBits = [];
    for (let i = 0; i < spec.dataPerBlock; i++) {
        for (let b = 0; b < spec.blocks; b++) {
            for (let bit = 7; bit >= 0; bit--) allBits.push((dataBlocks[b][i] >> bit) & 1);
        }
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
        for (let b = 0; b < spec.blocks; b++) {
            for (let bit = 7; bit >= 0; bit--) allBits.push((ecBlocks[b][i] >> bit) & 1);
        }
    }
    for (let i = 0; i < spec.remBits; i++) allBits.push(0);

    const size = spec.size;
    const baseModules = Array.from({ length: size }, () => new Array(size).fill(false));
    const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));

    const setFunc = (r, c, dark) => {
        if (r < 0 || r >= size || c < 0 || c >= size) return;
        baseModules[r][c] = Boolean(dark);
        isFunction[r][c] = true;
    };

    const drawFinder = (top, left) => {
        for (let dr = -1; dr <= 7; dr++) {
            for (let dc = -1; dc <= 7; dc++) {
                const r = top + dr;
                const c = left + dc;
                if (r < 0 || r >= size || c < 0 || c >= size) continue;
                const inOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
                const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
                const inSquare = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
                setFunc(r, c, inSquare && (inOuter || inInner));
            }
        }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Patrones de sincronización (timing patterns)
    for (let i = 8; i < size - 8; i++) {
        const dark = i % 2 === 0;
        if (!isFunction[6][i]) setFunc(6, i, dark);
        if (!isFunction[i][6]) setFunc(i, 6, dark);
    }

    // Patrones de alineación
    if (spec.align.length > 0) {
        for (const cr of spec.align) {
            for (const cc of spec.align) {
                if (isFunction[cr][cc]) continue;
                for (let dr = -2; dr <= 2; dr++) {
                    for (let dc = -2; dc <= 2; dc++) {
                        const dist = Math.max(Math.abs(dr), Math.abs(dc));
                        setFunc(cr + dr, cc + dc, dist === 2 || dist === 0);
                    }
                }
            }
        }
    }

    // Reservar zonas de información de formato + dark module
    for (let i = 0; i < 9; i++) {
        if (i !== 6) {
            isFunction[8][i] = true;
            isFunction[i][8] = true;
        }
    }
    for (let i = size - 8; i < size; i++) {
        isFunction[8][i] = true;
        isFunction[i][8] = true;
    }
    setFunc(size - 8, 8, true); // Dark module

    // Colocar bits en zigzag
    let bitIdx = 0;
    let upward = true;
    for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
        if (rightCol === 6) rightCol = 5;
        for (let step = 0; step < size; step++) {
            const r = upward ? (size - 1 - step) : step;
            for (let offset = 0; offset < 2; offset++) {
                const c = rightCol - offset;
                if (!isFunction[r][c]) {
                    const bit = bitIdx < allBits.length ? allBits[bitIdx] : 0;
                    bitIdx++;
                    baseModules[r][c] = bit === 1;
                }
            }
        }
        upward = !upward;
    }

    const maskPredicates = [
        (r, c) => (r + c) % 2 === 0,
        (r) => r % 2 === 0,
        (_, c) => c % 3 === 0,
        (r, c) => (r + c) % 3 === 0,
        (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
        (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
        (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
        (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
    ];

    let bestMatrix = null;
    let bestScore = Infinity;

    for (let mask = 0; mask < 8; mask++) {
        const m = baseModules.map((row, r) =>
            row.map((val, c) => (isFunction[r][c] ? val : (maskPredicates[mask](r, c) ? !val : val)))
        );

        // Escribir formato (ECC-L = 01): bit 14 (MSB) -> bit 0 (LSB) según ISO/IEC 18004
        const fmt = calcularBchFormato(0b01, mask);
        const copy1 = [
            [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
            [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
        ];
        const copy2 = [
            [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8],
            [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]
        ];
        for (let idx = 0; idx < 15; idx++) {
            const dark = ((fmt >> (14 - idx)) & 1) === 1;
            const [r1, c1] = copy1[idx];
            const [r2, c2] = copy2[idx];
            m[r1][c1] = dark;
            m[r2][c2] = dark;
        }

        // Penalización básica (runs horizontales/verticales + bloques 2x2 + balance dark/light)
        let score = 0;
        let darkCount = 0;
        for (let r = 0; r < size; r++) {
            let runH = 1;
            let runV = 1;
            for (let c = 0; c < size; c++) {
                if (m[r][c]) darkCount++;
                if (c > 0) {
                    if (m[r][c] === m[r][c - 1]) runH++;
                    else {
                        if (runH >= 5) score += 3 + (runH - 5);
                        runH = 1;
                    }
                    if (m[c][r] === m[c - 1][r]) runV++;
                    else {
                        if (runV >= 5) score += 3 + (runV - 5);
                        runV = 1;
                    }
                }
                if (r < size - 1 && c < size - 1) {
                    const b = m[r][c];
                    if (m[r][c + 1] === b && m[r + 1][c] === b && m[r + 1][c + 1] === b) score += 3;
                }
            }
            if (runH >= 5) score += 3 + (runH - 5);
            if (runV >= 5) score += 3 + (runV - 5);
        }
        const percentDark = (darkCount * 100) / (size * size);
        score += Math.floor(Math.abs(percentDark - 50) / 5) * 10;

        if (score < bestScore) {
            bestScore = score;
            bestMatrix = m;
        }
    }

    return bestMatrix;
}

function generarQrSvg(texto, pixelSize = 260) {
    const matrix = crearMatrizQrOffline(texto);
    const n = matrix.length;
    const quiet = 4;
    const viewSize = n + quiet * 2;
    let dPath = '';
    for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
            if (matrix[r][c]) {
                dPath += `M${c + quiet},${r + quiet}h1v1h-1z`;
            }
        }
    }
    return `<?xml version="1.0" encoding="UTF-8"?>\n`
        + `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges">\n`
        + `  <rect width="${viewSize}" height="${viewSize}" fill="#FFFFFF"/>\n`
        + `  <path d="${dPath}" fill="#111111"/>\n`
        + `</svg>`;
}

// ============================================================================
// ROUTER HTTP /API/V1/SCANNER/* Y /MOBILE-SCANNER
// ============================================================================
async function handleRemoteScannerRequest(req, res, cleanUrl, cloudSyncHub) {
    limpiarSesionesExpiradas();

    if (req.method === 'OPTIONS' && cleanUrl.startsWith('/api/v1/scanner/')) {
        res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, X-VIASA-Device-Id'
        });
        res.end();
        return true;
    }

    // 1. Página móvil liviana /mobile-scanner
    if (cleanUrl === '/mobile-scanner' || cleanUrl === '/mobile_scanner.html') {
        const htmlPath = path.join(ROOT_DIR, 'mobile_scanner.html');
        if (!fs.existsSync(htmlPath)) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('mobile_scanner.html no encontrado');
            return true;
        }
        const html = fs.readFileSync(htmlPath, 'utf8');
        res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*'
        });
        res.end(html);
        return true;
    }

    // 2. Generador QR SVG offline para emparejar el celular
    if (cleanUrl === '/api/v1/scanner/qr' && req.method === 'GET') {
        const rawUrl = new URL(req.url, 'http://localhost');
        const text = String(rawUrl.searchParams.get('text') || '').trim();
        if (!text) {
            sendJson(res, 400, { ok: false, error: 'Parámetro text requerido' });
            return true;
        }
        const svg = generarQrSvg(text, 280);
        res.writeHead(200, {
            'Content-Type': 'image/svg+xml; charset=utf-8',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*'
        });
        res.end(svg);
        return true;
    }

    // 3. Crear o recuperar sesión de emparejamiento
    if (cleanUrl === '/api/v1/scanner/session' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const requestedId = String(body.sessionId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
            let sesion = requestedId ? sessions.get(requestedId) : null;
            if (!sesion) {
                const sessionId = requestedId || crypto.randomBytes(4).toString('hex');
                sesion = {
                    sessionId,
                    createdAt: Date.now(),
                    expiresAt: Date.now() + SESSION_TTL_MS,
                    mobileConnected: false,
                    deviceInfo: null,
                    lastConnectedAt: 0,
                    lastEventAt: 0,
                    lastCode: null,
                    events: []
                };
                sessions.set(sessionId, sesion);
            } else {
                sesion.expiresAt = Date.now() + SESSION_TTL_MS;
            }

            const { baseUrl, lanIp, source } = construirBaseUrlPublica(req);
            const mobileUrl = `${baseUrl}/mobile-scanner?session=${encodeURIComponent(sesion.sessionId)}`;
            const qrSvgUrl = `/api/v1/scanner/qr?text=${encodeURIComponent(mobileUrl)}`;

            sendJson(res, 200, {
                ok: true,
                sessionId: sesion.sessionId,
                mobileUrl,
                qrSvgUrl,
                lanIp,
                urlSource: source,
                connected: sesion.mobileConnected,
                deviceInfo: sesion.deviceInfo,
                expiresAt: sesion.expiresAt
            });
        } catch (err) {
            sendJson(res, 400, { ok: false, error: err.message });
        }
        return true;
    }

    // 4. Consultar estado / polling de eventos de sesión
    if (cleanUrl.startsWith('/api/v1/scanner/session/') && req.method === 'GET') {
        const sessionId = cleanUrl.slice('/api/v1/scanner/session/'.length).replace(/[^a-zA-Z0-9_-]/g, '');
        const sesion = sessions.get(sessionId);
        if (!sesion) {
            sendJson(res, 404, { ok: false, error: 'Sesión expirada o inexistente' });
            return true;
        }
        const rawUrl = new URL(req.url, 'http://localhost');
        const sinceTs = Number(rawUrl.searchParams.get('since') || 0);
        const events = sinceTs > 0
            ? sesion.events.filter((ev) => ev.ts > sinceTs)
            : sesion.events.slice(-10);

        sendJson(res, 200, {
            ok: true,
            sessionId: sesion.sessionId,
            connected: sesion.mobileConnected,
            deviceInfo: sesion.deviceInfo,
            lastConnectedAt: sesion.lastConnectedAt,
            lastEventAt: sesion.lastEventAt,
            lastCode: sesion.lastCode,
            events
        });
        return true;
    }

    // 5. Handshake / heartbeat del celular conectado
    if (cleanUrl === '/api/v1/scanner/connect' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const sessionId = String(body.sessionId || '').replace(/[^a-zA-Z0-9_-]/g, '');
            if (!sessionId) {
                sendJson(res, 400, { ok: false, error: 'sessionId requerido' });
                return true;
            }
            let sesion = sessions.get(sessionId);
            if (!sesion) {
                sesion = {
                    sessionId,
                    createdAt: Date.now(),
                    expiresAt: Date.now() + SESSION_TTL_MS,
                    mobileConnected: true,
                    deviceInfo: null,
                    lastConnectedAt: Date.now(),
                    lastEventAt: 0,
                    lastCode: null,
                    events: []
                };
                sessions.set(sessionId, sesion);
            }
            sesion.mobileConnected = true;
            sesion.lastConnectedAt = Date.now();
            sesion.expiresAt = Date.now() + SESSION_TTL_MS;
            sesion.deviceInfo = {
                userAgent: String(body.userAgent || '').slice(0, 120),
                mode: String(body.mode || 'unknown'),
                secureContext: Boolean(body.secureContext)
            };

            const payload = {
                type: 'REMOTE_SCANNER_CONNECTED',
                sessionId,
                connectedAt: sesion.lastConnectedAt,
                deviceInfo: sesion.deviceInfo
            };
            if (cloudSyncHub) {
                if (typeof cloudSyncHub.broadcastWs === 'function') cloudSyncHub.broadcastWs(payload);
                if (typeof cloudSyncHub.broadcast === 'function') cloudSyncHub.broadcast(payload);
            }

            sendJson(res, 200, { ok: true, sessionId, connected: true, connectedAt: sesion.lastConnectedAt });
        } catch (err) {
            sendJson(res, 400, { ok: false, error: err.message });
        }
        return true;
    }

    // 6. Push de código leído desde el celular -> Laptop POS en vivo
    if (cleanUrl === '/api/v1/scanner/push' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const sessionId = String(body.sessionId || '').replace(/[^a-zA-Z0-9_-]/g, '');
            const code = String(body.code || '').trim();
            const format = String(body.format || 'BARCODE').trim();
            const source = String(body.source || 'mobile-scanner').trim();
            if (!sessionId || !code) {
                sendJson(res, 400, { ok: false, error: 'sessionId y code son requeridos' });
                return true;
            }
            let sesion = sessions.get(sessionId);
            if (!sesion) {
                sesion = {
                    sessionId,
                    createdAt: Date.now(),
                    expiresAt: Date.now() + SESSION_TTL_MS,
                    mobileConnected: true,
                    deviceInfo: null,
                    lastConnectedAt: Date.now(),
                    lastEventAt: 0,
                    lastCode: null,
                    events: []
                };
                sessions.set(sessionId, sesion);
            }
            const ts = Date.now();
            const eventId = `${ts}_${crypto.randomBytes(3).toString('hex')}`;
            const eventObj = { eventId, code, format, source, ts };

            sesion.mobileConnected = true;
            sesion.lastConnectedAt = ts;
            sesion.lastEventAt = ts;
            sesion.lastCode = code;
            sesion.expiresAt = ts + SESSION_TTL_MS;
            sesion.events.push(eventObj);
            if (sesion.events.length > 50) sesion.events.shift();

            const wsPayload = {
                type: 'REMOTE_SCANNER_CODE',
                sessionId,
                eventId,
                code,
                format,
                source,
                ts
            };
            if (cloudSyncHub) {
                if (typeof cloudSyncHub.broadcastWs === 'function') cloudSyncHub.broadcastWs(wsPayload);
                if (typeof cloudSyncHub.broadcast === 'function') cloudSyncHub.broadcast(wsPayload);
            }

            sendJson(res, 200, { ok: true, delivered: true, sessionId, eventId, code, format, ts });
        } catch (err) {
            sendJson(res, 400, { ok: false, error: err.message });
        }
        return true;
    }

    return false;
}

module.exports = {
    handleRemoteScannerRequest,
    obtenerIpLanLocal,
    generarQrSvg,
    construirBaseUrlPublica
};
