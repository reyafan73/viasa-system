/**
 * ==============================================================================
 * VIASA SYSTEM V1.5 - MOTOR UNIFICADO Y SINCRONIZADO: LECTOR CB/QR + IA VISIÓN
 * Panadería y Pastelería Nueva Viasa, C.A. - RIF: J-31163165-8
 * ==============================================================================
 * - Decodificador real 1D/2D 100% offline: BarcodeDetector + jsQR + Scanline Code128/EAN13
 * - Cámara WebRTC getUserMedia compartida sin cortes entre Lector CB/QR e IA Visión
 * - Índice Visual Sincronizado (vision_sig_v1): histograma HSV/RGB por cuadrantes 2x2 + dHash H/V
 * - Reindexación automática vía /api/v1/media/upload y /ws/sync (VISUAL_INDEX_UPDATE)
 */
(function (window) {
    'use strict';

    const INDEX_LS_KEY = 'viasa_visual_index_v1';
    const PREFERRED_CAM_LS_KEY = 'viasa_pos_preferred_cam_id';
    const LOCAL_WASM_REL_PATH = 'assets/vendor/zxing/zxing_reader.wasm';
    const ZXING_WASM_FORMATS = ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code128', 'Code39', 'ITF', 'QRCode'];

    // Patrones Code128 (107 códigos: 0..106, suma de anchos = 11 módulos en 6 barras/espacios)
    const CODE128_WIDTHS = [
        '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
        '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
        '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
        '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
        '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
        '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
        '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
        '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
        '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
        '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
        '114131','311141','411131','211412','211214','211232','2331112'
    ];
    const CODE128_MAP = new Map();
    CODE128_WIDTHS.forEach((p, idx) => CODE128_MAP.set(p, idx));

    const EAN_L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
    const EAN_G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
    const EAN_R = ['1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100'];
    const EAN13_FIRST = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];

    function escHtml(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmtVE(val) {
        const num = Number(val) || 0;
        const fixed = Math.abs(num).toFixed(2);
        const [i, d] = fixed.split('.');
        return `${num < 0 ? '-' : ''}${i.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${d}`;
    }

    function resolvePrecioUSD(p) {
        if (window.ViasaApp && typeof window.ViasaApp._resolverPrecioUSDPOS === 'function') {
            return window.ViasaApp._resolverPrecioUSDPOS(p);
        }
        return Number(p?.precio_sugerido_usd ?? p?.precioUSD ?? p?.precio_usd ?? 0) || 0;
    }

    function resolveProductImg(p) {
        if (!p) return '';
        const raw = p.imagen_url || p.imagen || p.fotoUrl || p.foto || '';
        if (window.ViasaImageResolver) {
            const r = window.ViasaImageResolver.resolve(raw || p.sku_interno || p.sku);
            if (r && !String(r).startsWith('viasa-media://')) return r;
        }
        const sku = String(p.sku_interno || p.sku || '').trim();
        return raw && !String(raw).startsWith('viasa-media://') ? raw : (sku ? `/media/products/${sku}.webp` : '');
    }

    // =========================================================================
    // MOTOR DE FIRMAS VISUALES (ESPEJO EXACTO DE scripts/optimize_media.py)
    // =========================================================================
    function computeVisionSignatureFromCanvas(srcCanvas, centralCrop = false) {
        const sw = srcCanvas.width || 1;
        const sh = srcCanvas.height || 1;
        const sx = centralCrop ? Math.round(sw * 0.14) : 0;
        const sy = centralCrop ? Math.round(sh * 0.14) : 0;
        const cw = centralCrop ? Math.max(16, Math.round(sw * 0.72)) : sw;
        const ch = centralCrop ? Math.max(16, Math.round(sh * 0.72)) : sh;

        const c64 = document.createElement('canvas');
        c64.width = 64;
        c64.height = 64;
        const ctx = c64.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, 64, 64);
        ctx.drawImage(srcCanvas, sx, sy, cw, ch, 0, 0, 64, 64);
        const data = ctx.getImageData(0, 0, 64, 64).data;

        const qBins = [
            new Float64Array(19),
            new Float64Array(19),
            new Float64Array(19),
            new Float64Array(19)
        ];
        const gHue = new Float64Array(12);
        const gRgb = [0, 0, 0];
        const gRgbSq = [0, 0, 0];
        const qPx = 1024;
        const totalPx = 4096;

        for (let idx = 0; idx < 4096; idx++) {
            const pOff = idx * 4;
            const y = idx >> 6;
            const x = idx & 63;
            const q = (y < 32 ? 0 : 2) + (x < 32 ? 0 : 1);

            const r = data[pOff] / 255;
            const g = data[pOff + 1] / 255;
            const b = data[pOff + 2] / 255;

            const mx = Math.max(r, g, b);
            const mn = Math.min(r, g, b);
            const df = mx - mn;
            const sat = mx === 0 ? 0 : (df / mx);
            const val = mx;
            let hue = 0;
            if (df !== 0) {
                if (mx === r) hue = ((((g - b) / df) % 6 + 6) % 6) / 6;
                else if (mx === g) hue = (((b - r) / df) + 2) / 6;
                else hue = (((r - g) / df) + 4) / 6;
            }

            const hb = Math.min(7, Math.max(0, Math.floor(hue * 8)));
            const sb = Math.min(3, Math.max(0, Math.floor(sat * 4)));
            const vb = Math.min(3, Math.max(0, Math.floor(val * 4)));
            const qb = qBins[q];
            qb[hb] += 1;
            qb[8 + sb] += 1;
            qb[12 + vb] += 1;
            qb[16] += r;
            qb[17] += g;
            qb[18] += b;

            const ghb = Math.min(11, Math.max(0, Math.floor(hue * 12)));
            gHue[ghb] += 1;
            gRgb[0] += r; gRgb[1] += g; gRgb[2] += b;
            gRgbSq[0] += r * r; gRgbSq[1] += g * g; gRgbSq[2] += b * b;
        }

        const quads = [];
        for (let q = 0; q < 4; q++) {
            for (let k = 0; k < 19; k++) {
                quads.push(Math.round((qBins[q][k] / qPx) * 10000) / 10000);
            }
        }
        const globalVec = [];
        for (let k = 0; k < 12; k++) {
            globalVec.push(Math.round((gHue[k] / totalPx) * 10000) / 10000);
        }
        for (let c = 0; c < 3; c++) {
            const meanC = gRgb[c] / totalPx;
            const varC = Math.max(0, (gRgbSq[c] / totalPx) - (meanC * meanC));
            globalVec.push(Math.round(meanC * 10000) / 10000);
            globalVec.push(Math.round(Math.sqrt(varC) * 10000) / 10000);
        }

        // Luminancia exacta sobre c64 para box-dHash 100% determinista (idéntico a Python)
        const luma64 = new Float64Array(4096);
        for (let idx = 0; idx < 4096; idx++) {
            const pOff = idx * 4;
            luma64[idx] = data[pOff] * 0.299 + data[pOff + 1] * 0.587 + data[pOff + 2] * 0.114;
        }
        const boxMeanLuma = (x0, y0, x1, y1) => {
            let s = 0, cnt = 0;
            for (let yy = y0; yy < y1; yy++) {
                const row = yy * 64;
                for (let xx = x0; xx < x1; xx++) {
                    s += luma64[row + xx];
                    cnt++;
                }
            }
            return cnt ? (s / cnt) : 0;
        };
        const toHexGridH = (g) => {
            let hex = '', nib = 0, pos = 0;
            for (let yy = 0; yy < 8; yy++) {
                for (let xx = 0; xx < 8; xx++) {
                    nib = (nib << 1) | (g[yy][xx] > g[yy][xx + 1] ? 1 : 0);
                    if (++pos === 4) { hex += nib.toString(16); nib = 0; pos = 0; }
                }
            }
            return hex;
        };

        const gridH = Array.from({ length: 8 }, (_, yy) =>
            Array.from({ length: 9 }, (_, xx) => boxMeanLuma(Math.floor((xx * 64) / 9), yy * 8, Math.floor(((xx + 1) * 64) / 9), (yy + 1) * 8))
        );
        const hexH = toHexGridH(gridH);

        const gridV = Array.from({ length: 9 }, (_, yy) =>
            Array.from({ length: 8 }, (_, xx) => boxMeanLuma(xx * 8, Math.floor((yy * 64) / 9), (xx + 1) * 8, Math.floor(((yy + 1) * 64) / 9)))
        );
        let hexV = '', nibV = 0, posV = 0;
        for (let yy = 0; yy < 8; yy++) {
            for (let xx = 0; xx < 8; xx++) {
                nibV = (nibV << 1) | (gridV[yy][xx] > gridV[yy + 1][xx] ? 1 : 0);
                if (++posV === 4) { hexV += nibV.toString(16); nibV = 0; posV = 0; }
            }
        }

        const gridC = Array.from({ length: 8 }, (_, yy) =>
            Array.from({ length: 9 }, (_, xx) => boxMeanLuma(12 + Math.floor((xx * 40) / 9), 12 + yy * 5, 12 + Math.floor(((xx + 1) * 40) / 9), 12 + (yy + 1) * 5))
        );
        const hexC = toHexGridH(gridC);

        const centerRgb = [];
        for (let cy = 0; cy < 3; cy++) {
            const y0 = 10 + Math.floor((cy * 44) / 3);
            const y1 = 10 + Math.floor(((cy + 1) * 44) / 3);
            for (let cx = 0; cx < 3; cx++) {
                const x0 = 10 + Math.floor((cx * 44) / 3);
                const x1 = 10 + Math.floor(((cx + 1) * 44) / 3);
                let sr = 0, sg = 0, sb = 0, cnt = 0;
                for (let yy = y0; yy < y1; yy++) {
                    const row = yy * 64;
                    for (let xx = x0; xx < x1; xx++) {
                        const o = (row + xx) * 4;
                        sr += data[o] / 255;
                        sg += data[o + 1] / 255;
                        sb += data[o + 2] / 255;
                        cnt++;
                    }
                }
                centerRgb.push(
                    Math.round((sr / cnt) * 10000) / 10000,
                    Math.round((sg / cnt) * 10000) / 10000,
                    Math.round((sb / cnt) * 10000) / 10000
                );
            }
        }

        return { v: 2, quads, global: globalVec, centerRgb, dhashH: hexH, dhashV: hexV, dhashC: hexC };
    }

    function hammingSimilarityHex(hexA, hexB) {
        if (!hexA || !hexB || hexA.length !== hexB.length) return 0;
        let dist = 0;
        for (let i = 0; i < hexA.length; i++) {
            let x = parseInt(hexA[i], 16) ^ parseInt(hexB[i], 16);
            while (x) {
                dist += (x & 1);
                x >>= 1;
            }
        }
        return Math.max(0, 1 - dist / (hexA.length * 4));
    }

    function cosineAndL1Sim(arrA, arrB) {
        if (!Array.isArray(arrA) || !Array.isArray(arrB) || arrA.length !== arrB.length) return 0;
        let l1 = 0;
        let dot = 0;
        let nA = 0;
        let nB = 0;
        for (let i = 0; i < arrA.length; i++) {
            const a = Number(arrA[i]) || 0;
            const b = Number(arrB[i]) || 0;
            l1 += Math.abs(a - b);
            dot += a * b;
            nA += a * a;
            nB += b * b;
        }
        const cos = (nA > 0 && nB > 0) ? (dot / (Math.sqrt(nA) * Math.sqrt(nB))) : 0;
        const l1Sim = Math.max(0, 1 - (l1 / Math.max(1, arrA.length * 0.45)));
        return 0.65 * cos + 0.35 * l1Sim;
    }

    function compareVisionSignatures(sigA, sigB) {
        if (!sigA || !sigB) return 0;
        const sQuad = cosineAndL1Sim(sigA.quads, sigB.quads);
        const sGlob = cosineAndL1Sim(sigA.global, sigB.global);
        const sHashH = hammingSimilarityHex(sigA.dhashH, sigB.dhashH);
        const sHashV = hammingSimilarityHex(sigA.dhashV, sigB.dhashV);
        const sHashHV = 0.5 * (sHashH + sHashV);
        if (sigA.dhashC && sigB.dhashC) {
            const sHashC = hammingSimilarityHex(sigA.dhashC, sigB.dhashC);
            const sCenter = (sigA.centerRgb && sigB.centerRgb) ? cosineAndL1Sim(sigA.centerRgb, sigB.centerRgb) : sQuad;
            return Math.min(0.999, Math.max(0, (0.25 * sQuad) + (0.10 * sGlob) + (0.20 * sCenter) + (0.20 * sHashHV) + (0.25 * sHashC)));
        }
        return Math.min(0.999, Math.max(0, (0.50 * sQuad) + (0.15 * sGlob) + (0.35 * sHashHV)));
    }

    // =========================================================================
    // DECODIFICADOR DE LÍNEA 1D OFFLINE (CODE 128B & EAN-13)
    // =========================================================================
    function decodeCode128FromRuns(runs, darkFirst) {
        // runs: array of pixel widths alternating dark/light
        if (runs.length < 22) return null;
        for (let s = darkFirst ? 0 : 1; s + 20 < runs.length; s += 2) {
            const startSum = runs[s] + runs[s + 1] + runs[s + 2] + runs[s + 3] + runs[s + 4] + runs[s + 5];
            if (startSum < 6) continue;
            const mod = startSum / 11;
            const startPat = [];
            for (let k = 0; k < 6; k++) startPat.push(Math.round(runs[s + k] / mod));
            const startKey = startPat.join('');
            if (startKey !== '211214' && startKey !== '211412' && startKey !== '211232') continue;

            const startCode = CODE128_MAP.get(startKey);
            let mode = startCode === 103 ? 'A' : (startCode === 105 ? 'C' : 'B');
            const values = [];
            let pos = s + 6;
            let stopFound = false;

            while (pos + 5 < runs.length) {
                const symSum = runs[pos] + runs[pos + 1] + runs[pos + 2] + runs[pos + 3] + runs[pos + 4] + runs[pos + 5];
                const u = symSum / 11;
                if (u <= 0) break;

                // Stop bar tiene 7 elementos (13 módulos)
                if (pos + 6 < runs.length) {
                    const stopSum = symSum + runs[pos + 6];
                    const uStop = stopSum / 13;
                    const stopPat = [];
                    for (let k = 0; k < 7; k++) stopPat.push(Math.round(runs[pos + k] / uStop));
                    if (stopPat.join('') === '2331112') {
                        stopFound = true;
                        break;
                    }
                }

                const pat = [];
                for (let k = 0; k < 6; k++) pat.push(Math.round(runs[pos + k] / u));
                const codeVal = CODE128_MAP.get(pat.join(''));
                if (codeVal === undefined) break;
                values.push(codeVal);
                pos += 6;
            }

            if (!stopFound || values.length < 2) continue;
            const checksum = values.pop();
            let sum = startCode;
            for (let i = 0; i < values.length; i++) sum += values[i] * (i + 1);
            if ((sum % 103) !== checksum) continue;

            let out = '';
            for (const v of values) {
                if (v === 99) { mode = 'C'; continue; }
                if (v === 100) { mode = 'B'; continue; }
                if (v === 101) { mode = 'A'; continue; }
                if (v >= 102) continue;
                if (mode === 'C') out += String(v).padStart(2, '0');
                else if (mode === 'B') out += String.fromCharCode(v + 32);
                else out += String.fromCharCode(v < 64 ? v + 32 : v - 64);
            }
            if (out.trim().length >= 3) return out.trim();
        }
        return null;
    }

    function decodeEan13FromBits(bits) {
        // Guard start 101 -> 42 bits left -> 01010 -> 42 bits right -> 101
        if (bits.length < 95) return null;
        for (let i = 0; i <= bits.length - 95; i++) {
            if (bits[i] !== 1 || bits[i + 1] !== 0 || bits[i + 2] !== 1) continue;
            const mid = bits.slice(i + 45, i + 50).join('');
            const end = bits.slice(i + 92, i + 95).join('');
            if (mid !== '01010' || end !== '101') continue;

            let lgPat = '';
            const digits = [];
            let valid = true;
            for (let d = 0; d < 6; d++) {
                const chunk = bits.slice(i + 3 + d * 7, i + 10 + d * 7).join('');
                const idxL = EAN_L.indexOf(chunk);
                const idxG = EAN_G.indexOf(chunk);
                if (idxL >= 0) { digits.push(idxL); lgPat += 'L'; }
                else if (idxG >= 0) { digits.push(idxG); lgPat += 'G'; }
                else { valid = false; break; }
            }
            if (!valid) continue;
            const firstDigit = EAN13_FIRST.indexOf(lgPat);
            if (firstDigit < 0) continue;
            for (let d = 0; d < 6; d++) {
                const chunk = bits.slice(i + 50 + d * 7, i + 57 + d * 7).join('');
                const idxR = EAN_R.indexOf(chunk);
                if (idxR < 0) { valid = false; break; }
                digits.push(idxR);
            }
            if (!valid) continue;
            const full = [firstDigit, ...digits];
            let sum = 0;
            for (let p = 0; p < 12; p++) sum += full[p] * (p % 2 === 0 ? 1 : 3);
            const chk = (10 - (sum % 10)) % 10;
            if (chk === full[12]) return full.join('');
        }
        return null;
    }

    function decode1DFromCanvas(canvas) {
        const w = canvas.width;
        const h = canvas.height;
        if (w < 40 || h < 10) return null;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const rows = [0.5, 0.35, 0.65, 0.25, 0.75];

        for (const frac of rows) {
            const y = Math.min(h - 1, Math.max(0, Math.floor(h * frac)));
            const row = ctx.getImageData(0, y, w, 1).data;
            let minL = 255, maxL = 0;
            const lum = new Float32Array(w);
            for (let x = 0; x < w; x++) {
                const o = x * 4;
                const l = row[o] * 0.299 + row[o + 1] * 0.587 + row[o + 2] * 0.114;
                lum[x] = l;
                if (l < minL) minL = l;
                if (l > maxL) maxL = l;
            }
            if (maxL - minL < 30) continue;
            const thresh = (minL + maxL) * 0.5;
            const runs = [];
            let curDark = lum[0] < thresh;
            let curLen = 1;
            const darkFirst = curDark;
            for (let x = 1; x < w; x++) {
                const d = lum[x] < thresh;
                if (d === curDark) curLen++;
                else { runs.push(curLen); curDark = d; curLen = 1; }
            }
            runs.push(curLen);

            const c128 = decodeCode128FromRuns(runs, darkFirst);
            if (c128) return { format: 'code_128', rawValue: c128 };

            // Resample binary run for EAN-13 (95 modules)
            const startIdx = darkFirst ? 0 : 1;
            if (runs.length - startIdx >= 59) {
                let firstQuiet = runs[startIdx];
                for (let k = startIdx; k + 58 < runs.length; k += 2) {
                    const m = (runs[k] + runs[k + 1] + runs[k + 2]) / 3;
                    if (m < 0.7 || Math.abs(runs[k] - m) > m * 0.6) continue;
                    const bits = [];
                    let dark = true;
                    for (let j = k; j < k + 59; j++) {
                        const modCnt = Math.max(1, Math.min(4, Math.round(runs[j] / m)));
                        for (let z = 0; z < modCnt; z++) bits.push(dark ? 1 : 0);
                        dark = !dark;
                    }
                    if (bits.length === 95) {
                        const ean = decodeEan13FromBits(bits);
                        if (ean) return { format: 'ean_13', rawValue: ean };
                    }
                    void firstQuiet;
                }
            }
        }
        return null;
    }

    // =========================================================================
    // MOTOR PRINCIPAL EXPORTADO
    // =========================================================================
    const ViasaPosVisionEngine = {
        _mode: 'scanner', // 'scanner' | 'vision'
        _stream: null,
        _devices: [],
        _deviceId: '',
        _rafTimer: null,
        _lastDetected: '',
        _lastDetectedAt: 0,
        _continuousScan: true,
        _lastCapturedDataUrl: '',
        _index: { version: 1, updatedAt: '', count: 0, entries: {} },
        _indexLoaded: false,
        _cloudVisionAvailable: false,
        _barcodeDetector: null,
        _nativeDetectorChecked: false,
        _zxingWasmReady: false,
        _zxingWasmPromise: null,
        _zxingJsReader: null,
        _activeDecoderLabel: 'Inicializando...',
        _decoderError: '',
        _videoResLabel: '',
        _scanBusy: false,
        _scanFrames: 0,
        _scanTick: 0,
        _audioCtx: null,
        _cameraLevelUsed: '',
        _lastCameraError: null,
        _cameraStarting: false,
        _unloadBound: false,

        init() {
            this.cargarIndice().catch(() => {});
            this._checkCloudVision();
            this._initDecoders().catch(() => {});
            if (!this._unloadBound) {
                this._unloadBound = true;
                const stopOnExit = () => { try { this._detenerStreamSeguro(); } catch (_) {} };
                window.addEventListener('beforeunload', stopOnExit);
                window.addEventListener('pagehide', stopOnExit);
            }
        },

        _normalizarFormato(fmt) {
            const raw = String(fmt || 'CB/QR').trim();
            const key = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
            const MAP = {
                EAN13: 'EAN-13',
                EAN8: 'EAN-8',
                UPCA: 'UPC-A',
                UPCE: 'UPC-E',
                CODE128: 'CODE-128',
                CODE39: 'CODE-39',
                ITF: 'ITF',
                QRCODE: 'QR-CODE'
            };
            return MAP[key] || raw.toUpperCase();
        },

        _actualizarTelemetria(extraText = '') {
            const bar = document.getElementById('viasa-sv-telemetry-bar');
            if (!bar) return;
            const motor = this._activeDecoderLabel || 'Offline';
            const resPart = this._videoResLabel ? ` &bull; ${escHtml(this._videoResLabel)}` : '';
            const scanPart = this._stream && this._mode === 'scanner'
                ? ` &bull; Escaneando... (${this._scanFrames} fotogramas)`
                : (this._stream ? ' &bull; Vista activa' : ' &bull; Modo archivo / pistola');
            const errPart = this._decoderError ? ` &bull; <span style="color:#B45309;">${escHtml(this._decoderError)}</span>` : '';
            const tail = extraText ? ` &bull; ${escHtml(extraText)}` : '';
            bar.innerHTML = `<span class="viasa-sv-pulse-dot ${this._stream ? 'live' : ''}" aria-hidden="true"></span><span>Motor: <strong>${escHtml(motor)}</strong>${resPart}${scanPart}${tail}${errPart}</span>`;
        },

        async _initDecoders() {
            if (this._zxingWasmPromise) return this._zxingWasmPromise;

            this._zxingWasmPromise = (async () => {
                this._decoderError = '';

                // 1. Respaldo JS puro offline (@zxing/library UMD)
                if (!this._zxingJsReader && window.ZXing && window.ZXing.MultiFormatReader) {
                    try {
                        const Z = window.ZXing;
                        const hints = new Map();
                        hints.set(Z.DecodeHintType.TRY_HARDER, true);
                        if (Z.BarcodeFormat) {
                            hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [
                                Z.BarcodeFormat.EAN_13,
                                Z.BarcodeFormat.EAN_8,
                                Z.BarcodeFormat.UPC_A,
                                Z.BarcodeFormat.UPC_E,
                                Z.BarcodeFormat.CODE_128,
                                Z.BarcodeFormat.CODE_39,
                                Z.BarcodeFormat.ITF,
                                Z.BarcodeFormat.QR_CODE
                            ].filter(Boolean));
                        }
                        const reader = new Z.MultiFormatReader();
                        reader.setHints(hints);
                        this._zxingJsReader = reader;
                    } catch (eJs) {
                        console.warn('[ViasaPosVision] Aviso inicializando ZXing-JS:', eJs?.message || eJs);
                    }
                }

                // 2. Motor prioritario industrial 100% offline: ZXing-WASM local
                if (window.ZXingWASM && typeof window.ZXingWASM.prepareZXingModule === 'function') {
                    try {
                        const localWasmUrl = new URL(LOCAL_WASM_REL_PATH, window.location.href).href;
                        let wasmBinary = null;
                        try {
                            const wasmRes = await fetch(localWasmUrl, { cache: 'force-cache', credentials: 'same-origin' });
                            if (!wasmRes.ok) throw new Error(`HTTP ${wasmRes.status} cargando ${LOCAL_WASM_REL_PATH}`);
                            wasmBinary = await wasmRes.arrayBuffer();
                        } catch (fetchErr) {
                            this._decoderError = `WASM local no disponible (${fetchErr?.message || 'fetch'})`;
                        }

                        const overrides = {
                            locateFile: (file) => (String(file || '').endsWith('.wasm') ? localWasmUrl : file)
                        };
                        if (wasmBinary && wasmBinary.byteLength > 0) {
                            overrides.wasmBinary = wasmBinary;
                        }

                        await window.ZXingWASM.prepareZXingModule({
                            overrides,
                            equalityFn: Object.is,
                            fireImmediately: true
                        });
                        this._zxingWasmReady = true;
                        this._activeDecoderLabel = 'ZXing-WASM Offline';
                        this._actualizarTelemetria();
                        return true;
                    } catch (eWasm) {
                        this._zxingWasmReady = false;
                        this._decoderError = `ZXing-WASM fallback (${eWasm?.message || 'error WASM'})`;
                        console.warn('[ViasaPosVision] Fallback desde ZXing-WASM:', eWasm);
                    }
                }

                // 3. Validar BarcodeDetector nativo solo si soporta EAN-13 y QR reales
                if (!this._nativeDetectorChecked) {
                    this._nativeDetectorChecked = true;
                    if (typeof window.BarcodeDetector === 'function' && typeof window.BarcodeDetector.getSupportedFormats === 'function') {
                        try {
                            const fmts = await window.BarcodeDetector.getSupportedFormats();
                            if (Array.isArray(fmts) && fmts.includes('ean_13') && fmts.includes('qr_code')) {
                                this._barcodeDetector = new window.BarcodeDetector({
                                    formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code']
                                });
                            }
                        } catch (_) {}
                    }
                    if (!this._barcodeDetector) this._barcodeDetector = false;
                }

                if (this._zxingJsReader) {
                    this._activeDecoderLabel = 'ZXing-JS Offline';
                } else if (this._barcodeDetector) {
                    this._activeDecoderLabel = 'BarcodeDetector Nativo';
                } else {
                    this._activeDecoderLabel = 'jsQR + Scanline 1D';
                }
                this._actualizarTelemetria();
                return Boolean(this._zxingWasmReady || this._zxingJsReader || this._barcodeDetector);
            })();

            return this._zxingWasmPromise;
        },

        async _checkCloudVision() {
            try {
                const res = await fetch('/api/v1/vision/analyze-cloud', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{}'
                });
                if (res.ok) {
                    const j = await res.json();
                    this._cloudVisionAvailable = Boolean(j && j.available);
                }
            } catch (_) {}
        },

        async cargarIndice(force = false) {
            if (this._indexLoaded && !force && Object.keys(this._index.entries || {}).length > 0) {
                return this._index;
            }
            // 1. Caché local rápida
            try {
                const cached = localStorage.getItem(INDEX_LS_KEY);
                if (cached) {
                    const parsed = JSON.parse(cached);
                    if (parsed && parsed.entries) {
                        this._index = parsed;
                    }
                }
            } catch (_) {}

            // 2. Servidor local /api/v1/vision/index -> fallback estático data/vision_index.json
            for (const endpoint of ['/api/v1/vision/index', 'data/vision_index.json']) {
                try {
                    const res = await fetch(endpoint, { cache: 'no-store' });
                    if (res.ok) {
                        const json = await res.json();
                        if (json && json.entries && Object.keys(json.entries).length > 0) {
                            this._index = json;
                            this._indexLoaded = true;
                            try { localStorage.setItem(INDEX_LS_KEY, JSON.stringify(json)); } catch (_) {}
                            return this._index;
                        }
                    }
                } catch (_) {}
            }
            this._indexLoaded = true;
            return this._index;
        },

        obtenerIndice() {
            return this._index;
        },

        aplicarActualizacionRemota(msg) {
            if (!msg || typeof msg !== 'object') return;
            if (msg.full) {
                this.cargarIndice(true).catch(() => {});
                return;
            }
            const sku = String(msg.sku || msg.entityId || '').trim();
            if (!sku || !msg.signature) return;
            if (!this._index || typeof this._index.entries !== 'object') {
                this._index = { version: 1, updatedAt: '', count: 0, entries: {} };
            }
            this._index.entries[sku] = {
                sku,
                url: msg.url || `/media/products/${sku}.webp`,
                updatedAt: msg.updatedAt || new Date().toISOString(),
                sig: msg.signature
            };
            this._index.count = Object.keys(this._index.entries).length;
            this._index.updatedAt = new Date().toISOString();
            try { localStorage.setItem(INDEX_LS_KEY, JSON.stringify(this._index)); } catch (_) {}
        },

        async reindexarProductoEnServidor(sku, imageUrl) {
            const cleanSku = String(sku || '').trim();
            if (!cleanSku) return null;
            try {
                const res = await fetch('/api/v1/vision/reindex', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sku: cleanSku, url: imageUrl || '' })
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data && data.signature) {
                        this.aplicarActualizacionRemota(data);
                        return data;
                    }
                }
            } catch (_) {}
            // Fallback offline: indexar localmente desde la URL en canvas
            if (imageUrl) {
                try {
                    const canvas = await this._loadSourceToCanvas(imageUrl);
                    const sig = computeVisionSignatureFromCanvas(canvas, false);
                    const upd = { sku: cleanSku, url: imageUrl, signature: sig, updatedAt: new Date().toISOString() };
                    this.aplicarActualizacionRemota(upd);
                    return upd;
                } catch (_) {}
            }
            return null;
        },

        _ensureModalDom() {
            let modal = document.getElementById('modal-pos-scanner-vision');
            if (modal) return modal;

            modal = document.createElement('div');
            modal.id = 'modal-pos-scanner-vision';
            modal.className = 'viasa-sv-overlay';
            modal.innerHTML = `
                <div class="viasa-sv-card" role="dialog" aria-modal="true" aria-labelledby="viasa-sv-title">
                    <div class="viasa-sv-header">
                        <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
                            <div class="viasa-sv-tabs" role="tablist">
                                <button type="button" class="viasa-sv-tab" id="viasa-sv-tab-scanner" onclick="ViasaPosVisionEngine.cambiarModo('scanner')">
                                    <i class="fa-solid fa-barcode"></i> Lector CB/QR
                                </button>
                                <button type="button" class="viasa-sv-tab" id="viasa-sv-tab-vision" onclick="ViasaPosVisionEngine.cambiarModo('vision')">
                                    <i class="fa-solid fa-eye"></i> IA Visión
                                </button>
                            </div>
                            <span id="viasa-sv-title" style="font-size: 12px; font-weight: 700; color: #0F2537;">
                                Motor Dual Concatenado &bull; /media/products/
                            </span>
                        </div>
                        <button type="button" class="viasa-light-close" onclick="ViasaPosVisionEngine.cerrar()" title="Cerrar">&times;</button>
                    </div>

                    <div class="viasa-sv-body">
                        <!-- Columna Izquierda: Cámara WebRTC / HID / Archivo -->
                        <div class="viasa-sv-camera-panel">
                            <div class="viasa-sv-viewport">
                                <video id="viasa-sv-video" playsinline autoplay muted></video>
                                <div class="viasa-sv-reticle"></div>
                                <div class="viasa-sv-laser" id="viasa-sv-laser"></div>
                                <div class="viasa-sv-flash" id="viasa-sv-flash"></div>
                            </div>

                            <div class="viasa-sv-status-badge" id="viasa-sv-cam-status">
                                <i class="fa-solid fa-circle-notch fa-spin"></i> Iniciando lector...
                            </div>

                            <div class="viasa-sv-telemetry-bar" id="viasa-sv-telemetry-bar">
                                <span class="viasa-sv-pulse-dot" aria-hidden="true"></span>
                                <span>Motor: <strong>Inicializando...</strong></span>
                            </div>

                            <div id="viasa-sv-cam-retry-wrap" class="viasa-sv-cam-retry-box" style="display: none;">
                                <div id="viasa-sv-cam-hint" style="font-size: 11.5px; color: #2C180E; line-height: 1.4;"></div>
                                <div style="display: flex; gap: 8px; justify-content: center; flex-wrap: wrap;">
                                    <button type="button" class="viasa-light-btn-pri" id="btn-sv-retry-camera" onclick="ViasaPosVisionEngine.reintentarCamara()">
                                        <i class="fa-solid fa-video"></i> Activar / Reintentar Cámara
                                    </button>
                                </div>
                            </div>

                            <div id="viasa-sv-camera-select-wrap" style="display: none; gap: 6px; align-items: center;">
                                <label style="font-size: 11.5px; font-weight: 800; color: #2C180E;">Cámara:</label>
                                <select id="viasa-sv-camera-select" class="viasa-light-select" style="flex: 1; height: 34px; font-size: 12px;" onchange="ViasaPosVisionEngine._cambiarCamara(this.value)"></select>
                                <button type="button" class="viasa-light-btn-sec" title="Recargar cámara" onclick="ViasaPosVisionEngine.reintentarCamara()" style="height: 34px; padding: 0 10px;">
                                    <i class="fa-solid fa-rotate"></i>
                                </button>
                            </div>

                            <!-- Input Pistola Láser HID / Código Manual -->
                            <div id="viasa-sv-scanner-controls" style="display: flex; flex-direction: column; gap: 8px;">
                                <div style="display: flex; gap: 6px;">
                                    <input type="text" id="viasa-sv-hid-input" class="viasa-light-input" placeholder="Escanear con pistola USB/Bluetooth o escribir código..." style="flex: 1; height: 38px; font-family: monospace;" onkeydown="if(event.key==='Enter'){event.preventDefault(); ViasaPosVisionEngine.procesarCodigoDetectado(this.value); this.value='';}">
                                    <button type="button" class="viasa-light-btn-pri" onclick="const i=document.getElementById('viasa-sv-hid-input'); ViasaPosVisionEngine.procesarCodigoDetectado(i.value); i.value='';">
                                        Buscar
                                    </button>
                                </div>
                                <div class="viasa-sv-cam-controls">
                                    <button type="button" class="viasa-light-btn-pri" id="btn-sv-capture-barcode" onclick="ViasaPosVisionEngine.capturarYLeerCodigoAhora()" style="font-size: 12px;">
                                        <i class="fa-solid fa-camera"></i> Capturar y Leer Ahora
                                    </button>
                                    <label class="viasa-light-btn-sec" style="cursor: pointer; font-size: 12px;">
                                        <i class="fa-solid fa-upload"></i> Subir foto de código
                                        <input type="file" id="viasa-sv-barcode-file" accept="image/*" hidden onchange="ViasaPosVisionEngine._onFileScannerChange(this)">
                                    </label>
                                    <label style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: #2C180E; cursor: pointer;">
                                        <input type="checkbox" id="viasa-sv-chk-continuous" checked onchange="ViasaPosVisionEngine._continuousScan = this.checked">
                                        Modo continuo
                                    </label>
                                </div>
                            </div>

                            <!-- Controles IA Visión -->
                            <div id="viasa-sv-vision-controls" style="display: none; flex-direction: column; gap: 8px;">
                                <div class="viasa-sv-cam-controls">
                                    <button type="button" class="viasa-light-btn-pri" id="btn-sv-capture-vision" onclick="ViasaPosVisionEngine.capturarFrameYAnalizar()">
                                        <i class="fa-solid fa-camera"></i> Capturar y Analizar
                                    </button>
                                    <label class="viasa-light-btn-sec" style="cursor: pointer; font-size: 12px;">
                                        <i class="fa-solid fa-folder-open"></i> Analizar desde Foto / Archivo
                                        <input type="file" id="viasa-sv-vision-file" accept="image/*" hidden onchange="ViasaPosVisionEngine._onFileVisionChange(this)">
                                    </label>
                                </div>
                                <div id="viasa-sv-index-badge" style="font-size: 11px; color: #0F2537; text-align: center; font-weight: 600;"></div>
                            </div>
                        </div>

                        <!-- Columna Derecha: Resultados y Acciones en Caja -->
                        <div class="viasa-sv-results-panel">
                            <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #EFEAE0; padding-bottom: 6px;">
                                <strong style="font-size: 13px; color: #2C180E;">Resultado en Tiempo Real</strong>
                                <span id="viasa-sv-engine-pill" style="font-size: 10.5px; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: #F5F2EB; color: #0F2537;">Listo</span>
                            </div>
                            <div id="viasa-sv-results-body" style="display: flex; flex-direction: column; gap: 10px; flex: 1; overflow-y: auto;">
                                <div style="padding: 28px 14px; text-align: center; color: #5C4D44; font-size: 12.5px;">
                                    Apunta la cámara al código o producto, utiliza la pistola láser USB o carga una fotografía para identificar al instante.
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
            modal.addEventListener('click', (e) => { if (e.target === modal) this.cerrar(); });
            document.body.appendChild(modal);
            return modal;
        },

        abrir(mode = 'scanner') {
            this._ensureModalDom();
            this.cargarIndice().catch(() => {});
            const modal = document.getElementById('modal-pos-scanner-vision');
            modal.classList.add('active');
            this.cambiarModo(mode);
            this._iniciarCamara().catch(() => {});
            const btnMain = document.getElementById('btn-pos-scanner');
            if (btnMain) btnMain.classList.add('is-scanning');
        },

        cerrar() {
            this._detenerLoop();
            this._detenerStreamSeguro();
            this._videoResLabel = '';
            this._scanFrames = 0;
            this._actualizarTelemetria();
            const modal = document.getElementById('modal-pos-scanner-vision');
            if (modal) modal.classList.remove('active');
            const btnMain = document.getElementById('btn-pos-scanner');
            if (btnMain) btnMain.classList.remove('is-scanning');
        },

        _detenerStreamSeguro() {
            const hadStream = Boolean(this._stream);
            if (this._stream) {
                try {
                    this._stream.getTracks().forEach(t => {
                        try { t.stop(); } catch (_) {}
                    });
                } catch (_) {}
                this._stream = null;
            }
            const video = document.getElementById('viasa-sv-video');
            if (video) {
                try { video.pause(); } catch (_) {}
                video.srcObject = null;
            }
            return hadStream;
        },

        reintentarCamara() {
            const errName = this._lastCameraError ? String(this._lastCameraError.name || '') : '';
            if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError' || errName === 'OverconstrainedError') {
                this._deviceId = '';
                try { localStorage.removeItem(PREFERRED_CAM_LS_KEY); } catch (_) {}
                return this._iniciarCamara('__RESET__');
            }
            return this._iniciarCamara(this._deviceId || '');
        },

        async _solicitarStreamProgresivo(preferredDeviceId = '') {
            const attempts = [];
            if (preferredDeviceId) {
                attempts.push({
                    label: 'Dispositivo seleccionado (HD)',
                    constraints: { video: { deviceId: { exact: preferredDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }
                });
                attempts.push({
                    label: 'Dispositivo seleccionado (Estándar)',
                    constraints: { video: { deviceId: { ideal: preferredDeviceId } }, audio: false }
                });
            }
            // Nivel 1: Trasera / HD ideal sin restricciones estrictas
            attempts.push({
                label: 'Nivel 1 (HD Ideal)',
                constraints: { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }
            });
            // Nivel 2: Laptop / Webcam frontal integrada
            attempts.push({
                label: 'Nivel 2 (Laptop / Frontal)',
                constraints: { video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false }
            });
            // Nivel 3: Universal sin restricciones
            attempts.push({
                label: 'Nivel 3 (Universal)',
                constraints: { video: true, audio: false }
            });

            let lastErr = null;
            let blockedByPermission = false;

            for (const attempt of attempts) {
                try {
                    const stream = await navigator.mediaDevices.getUserMedia(attempt.constraints);
                    if (stream) {
                        return { stream, level: attempt.label };
                    }
                } catch (err) {
                    lastErr = err;
                    const errName = String(err?.name || '');
                    console.warn(`[ViasaPosVision] Fallo ${attempt.label}:`, errName, err?.message || '');
                    if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
                        blockedByPermission = true;
                        break;
                    }
                }
            }

            // Nivel 4: Fallback por enumeración explícita de dispositivos videoinput
            if (!blockedByPermission && typeof navigator.mediaDevices.enumerateDevices === 'function') {
                const devs = await navigator.mediaDevices.enumerateDevices().catch(() => []);
                const videoInputs = devs.filter(d => d.kind === 'videoinput' && d.deviceId);
                for (let idx = 0; idx < videoInputs.length; idx++) {
                    const cam = videoInputs[idx];
                    if (cam.deviceId === preferredDeviceId) continue;
                    try {
                        const stream = await navigator.mediaDevices.getUserMedia({
                            video: { deviceId: { ideal: cam.deviceId } },
                            audio: false
                        });
                        if (stream) {
                            return { stream, level: `Nivel 4 (Cámara #${idx + 1})` };
                        }
                    } catch (err) {
                        lastErr = err;
                        const errName = String(err?.name || '');
                        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
                            break;
                        }
                    }
                }
            }

            throw lastErr || new Error('No se pudo inicializar ninguna cámara web');
        },

        _mostrarDiagnosticoCamara(tituloHtml, hintHtml = '') {
            const statusEl = document.getElementById('viasa-sv-cam-status');
            const retryWrap = document.getElementById('viasa-sv-cam-retry-wrap');
            const hintEl = document.getElementById('viasa-sv-cam-hint');
            if (statusEl) statusEl.innerHTML = tituloHtml;
            if (hintEl) hintEl.innerHTML = hintHtml || '';
            if (retryWrap) retryWrap.style.display = 'flex';
        },

        cambiarModo(mode) {
            this._mode = mode === 'vision' ? 'vision' : 'scanner';
            const tScan = document.getElementById('viasa-sv-tab-scanner');
            const tVis = document.getElementById('viasa-sv-tab-vision');
            const cScan = document.getElementById('viasa-sv-scanner-controls');
            const cVis = document.getElementById('viasa-sv-vision-controls');
            const laser = document.getElementById('viasa-sv-laser');
            const idxBadge = document.getElementById('viasa-sv-index-badge');

            if (tScan) tScan.classList.toggle('active', this._mode === 'scanner');
            if (tVis) tVis.classList.toggle('active', this._mode === 'vision');
            if (cScan) cScan.style.display = this._mode === 'scanner' ? 'flex' : 'none';
            if (cVis) cVis.style.display = this._mode === 'vision' ? 'flex' : 'none';
            if (laser) laser.style.display = this._mode === 'scanner' ? 'block' : 'none';

            if (idxBadge) {
                const cnt = Object.keys(this._index?.entries || {}).length;
                idxBadge.textContent = `Índice Visual Offline + Cloud activo (${cnt} SKUs indexados)${this._cloudVisionAvailable ? ' • Enriquecimiento Cloud disponible' : ''}`;
            }

            if (this._mode === 'scanner') {
                setTimeout(() => { document.getElementById('viasa-sv-hid-input')?.focus(); }, 80);
                this._iniciarLoopScanner();
            } else {
                this._detenerLoop();
            }
        },

        async _iniciarCamara(deviceId = '') {
            if (this._cameraStarting) return;
            this._cameraStarting = true;

            const statusEl = document.getElementById('viasa-sv-cam-status');
            const retryWrap = document.getElementById('viasa-sv-cam-retry-wrap');
            const videoEl = document.getElementById('viasa-sv-video');
            if (!videoEl) {
                this._cameraStarting = false;
                return;
            }

            try {
                if (retryWrap) retryWrap.style.display = 'none';
                if (statusEl) {
                    statusEl.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Conectando con cámara de la laptop...';
                }

                const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(String(window.location.hostname || '').toLowerCase());
                if (!window.isSecureContext && !isLoopback) {
                    this._lastCameraError = { name: 'SecurityError', message: 'Contexto no seguro' };
                    this._mostrarDiagnosticoCamara(
                        '<i class="fa-solid fa-lock" style="color:#B45309;"></i> Contexto no seguro: la cámara requiere <strong>http://localhost:3005</strong> o <strong>HTTPS</strong>.',
                        'No abras el sistema como archivo local (<code>file://</code>) ni IP sin HTTPS. Inicia con el lanzador oficial o usa <strong>Subir foto</strong>.'
                    );
                    return;
                }

                if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                    this._lastCameraError = { name: 'NotSupportedError', message: 'WebRTC mediaDevices no disponible' };
                    this._mostrarDiagnosticoCamara(
                        '<i class="fa-solid fa-triangle-exclamation" style="color:#B45309;"></i> Navegador sin soporte WebRTC para cámara.',
                        'Utiliza Google Chrome o Microsoft Edge actualizado, pistola láser USB o sube una fotografía.'
                    );
                    return;
                }

                let permState = 'unknown';
                try {
                    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
                        const permStatus = await navigator.permissions.query({ name: 'camera' });
                        permState = permStatus?.state || 'unknown';
                    }
                } catch (_) {}

                const hadStream = this._detenerStreamSeguro();
                if (hadStream) {
                    await new Promise(r => setTimeout(r, 80));
                }

                let targetDeviceId = '';
                if (deviceId === '__RESET__') {
                    targetDeviceId = '';
                } else if (deviceId) {
                    targetDeviceId = deviceId;
                } else {
                    targetDeviceId = this._deviceId || '';
                    if (!targetDeviceId) {
                        try { targetDeviceId = localStorage.getItem(PREFERRED_CAM_LS_KEY) || ''; } catch (_) {}
                    }
                }

                const { stream, level } = await this._solicitarStreamProgresivo(targetDeviceId);
                this._stream = stream;
                this._cameraLevelUsed = level;
                this._lastCameraError = null;

                videoEl.muted = true;
                videoEl.playsInline = true;
                videoEl.autoplay = true;
                videoEl.setAttribute('playsinline', '');
                videoEl.setAttribute('muted', '');
                videoEl.srcObject = stream;

                await new Promise((resolve) => {
                    if (videoEl.readyState >= 1) return resolve();
                    let settled = false;
                    const finish = () => {
                        if (settled) return;
                        settled = true;
                        resolve();
                    };
                    videoEl.addEventListener('loadedmetadata', finish, { once: true });
                    setTimeout(finish, 1500);
                });
                await videoEl.play().catch(() => {});

                const devs = await navigator.mediaDevices.enumerateDevices().catch(() => []);
                this._devices = devs.filter(d => d.kind === 'videoinput');
                const activeTrack = stream.getVideoTracks()[0];
                // Solicitar autofocus continuo si la webcam de la laptop lo soporta
                try {
                    const caps = activeTrack && typeof activeTrack.getCapabilities === 'function' ? activeTrack.getCapabilities() : null;
                    if (caps && Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
                        await activeTrack.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
                    }
                } catch (_) {}

                const trackSettings = activeTrack && typeof activeTrack.getSettings === 'function' ? activeTrack.getSettings() : {};
                const activeTrackId = trackSettings.deviceId || targetDeviceId || '';
                if (activeTrackId) {
                    this._deviceId = activeTrackId;
                    try { localStorage.setItem(PREFERRED_CAM_LS_KEY, activeTrackId); } catch (_) {}
                }

                const wrap = document.getElementById('viasa-sv-camera-select-wrap');
                const sel = document.getElementById('viasa-sv-camera-select');
                if (wrap && sel && this._devices.length >= 1) {
                    sel.innerHTML = this._devices.map((d, idx) =>
                        `<option value="${escHtml(d.deviceId)}" ${d.deviceId === activeTrackId ? 'selected' : ''}>${escHtml(d.label || `Cámara ${idx + 1}`)}</option>`
                    ).join('');
                    wrap.style.display = 'flex';
                }

                const resW = videoEl.videoWidth || trackSettings.width || 0;
                const resH = videoEl.videoHeight || trackSettings.height || 0;
                this._videoResLabel = (resW > 0 && resH > 0) ? `${resW}×${resH}` : 'Estándar';
                this._scanFrames = 0;
                const resLabel = (resW > 0 && resH > 0) ? ` (${resW}&times;${resH})` : '';
                const camLabel = activeTrack?.label ? ` &bull; ${escHtml(activeTrack.label)}` : '';

                if (statusEl) {
                    statusEl.innerHTML = `<i class="fa-solid fa-circle" style="color:#10B981;"></i> Cámara activa en vivo${resLabel}${camLabel} &bull; Listo para escanear`;
                }
                if (retryWrap) retryWrap.style.display = 'none';
                await this._initDecoders().catch(() => {});
                this._actualizarTelemetria();
                if (this._mode === 'scanner') this._iniciarLoopScanner();
            } catch (err) {
                this._lastCameraError = err || { name: 'UnknownError' };
                this._videoResLabel = '';
                this._actualizarTelemetria();
                const errName = String(err?.name || 'Error');
                if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
                    this._mostrarDiagnosticoCamara(
                        '<i class="fa-solid fa-ban" style="color:#B91C1C;"></i> Permiso de cámara bloqueado por Chrome/Edge o Windows.',
                        'En Chrome/Edge pulsa <strong>⋮ &rarr; Información / Configuración del sitio &rarr; Cámara: Permitir</strong> y verifica en Windows 10 (<em>Configuración &rarr; Privacidad &rarr; Cámara &rarr; Permitir acceso a aplicaciones</em>).'
                    );
                } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
                    this._mostrarDiagnosticoCamara(
                        '<i class="fa-solid fa-video-slash" style="color:#B45309;"></i> Cámara ocupada por otra aplicación en Windows.',
                        'Cierra Cámara de Windows, Zoom, Meet, Teams u otra pestaña que esté usando la webcam y pulsa <strong>Activar / Reintentar Cámara</strong>.'
                    );
                } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
                    this._mostrarDiagnosticoCamara(
                        '<i class="fa-solid fa-camera-slash" style="color:#B45309;"></i> No se detectó cámara física disponible en este equipo.',
                        'Verifica si la laptop tiene interruptor físico o tecla <strong>Fn + Cámara</strong> desactivada, o utiliza <strong>Subir foto</strong> / pistola USB.'
                    );
                } else if (errName === 'SecurityError') {
                    this._mostrarDiagnosticoCamara(
                        '<i class="fa-solid fa-lock" style="color:#B45309;"></i> Origen sin permiso seguro para cámara.',
                        'Abre VIASA System desde <code>http://localhost:3005</code> o <code>https://</code> y vuelve a intentar.'
                    );
                } else {
                    this._mostrarDiagnosticoCamara(
                        `<i class="fa-solid fa-camera-slash" style="color:#B45309;"></i> No se pudo iniciar la cámara (${escHtml(errName)}).`,
                        'Pulsa <strong>Activar / Reintentar Cámara</strong> o utiliza <strong>Subir foto</strong> / pistola láser USB.'
                    );
                }
            } finally {
                this._cameraStarting = false;
            }
        },

        _cambiarCamara(deviceId) {
            this._deviceId = deviceId;
            this._iniciarCamara(deviceId).catch(() => {});
        },

        _detenerLoop() {
            if (this._rafTimer) {
                clearInterval(this._rafTimer);
                this._rafTimer = null;
            }
            this._scanBusy = false;
        },

        _playBeepConfirmacion() {
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                if (!this._audioCtx) this._audioCtx = new AudioCtx();
                if (this._audioCtx.state === 'suspended') {
                    this._audioCtx.resume().catch(() => {});
                }
                const now = this._audioCtx.currentTime;
                const osc = this._audioCtx.createOscillator();
                const gain = this._audioCtx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(1280, now);
                osc.frequency.exponentialRampToValueAtTime(1720, now + 0.08);
                gain.gain.setValueAtTime(0.08, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
                osc.connect(gain);
                gain.connect(this._audioCtx.destination);
                osc.start(now);
                osc.stop(now + 0.10);
            } catch (_) {}
        },

        _aplicarRealceGrises(canvas) {
            const w = canvas.width;
            const h = canvas.height;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            const img = ctx.getImageData(0, 0, w, h);
            const data = img.data;
            const n = w * h;
            const lum = new Uint8Array(n);
            const hist = new Uint32Array(256);

            for (let i = 0; i < n; i++) {
                const p = i << 2;
                const y = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
                lum[i] = y;
                if ((i & 3) === 0) hist[y]++;
            }

            const sampleTotal = Math.max(1, Math.floor((n + 3) / 4));
            const lowTarget = Math.floor(sampleTotal * 0.02);
            const highTarget = Math.floor(sampleTotal * 0.98);
            let acc = 0, pMin = 0, pMax = 255;
            for (let v = 0; v < 256; v++) {
                acc += hist[v];
                if (acc >= lowTarget) { pMin = v; break; }
            }
            acc = 0;
            for (let v = 255; v >= 0; v--) {
                acc += hist[v];
                if (acc >= sampleTotal - highTarget) { pMax = v; break; }
            }
            const span = Math.max(16, pMax - pMin);
            const stretched = new Uint8Array(n);
            for (let i = 0; i < n; i++) {
                const v = Math.round(((lum[i] - pMin) * 255) / span);
                stretched[i] = v < 0 ? 0 : (v > 255 ? 255 : v);
            }

            // Nitidez 3x3 ligera (unsharp mask) para barras finas de EAN-13
            for (let y = 0; y < h; y++) {
                const ym = y > 0 ? y - 1 : 0;
                const yp = y + 1 < h ? y + 1 : h - 1;
                for (let x = 0; x < w; x++) {
                    const xm = x > 0 ? x - 1 : 0;
                    const xp = x + 1 < w ? x + 1 : w - 1;
                    const idx = y * w + x;
                    const c = stretched[idx];
                    const nAvg = (
                        stretched[ym * w + x] +
                        stretched[yp * w + x] +
                        stretched[y * w + xm] +
                        stretched[y * w + xp]
                    ) >> 2;
                    const sharp = Math.round(c * 1.55 - nAvg * 0.55);
                    const g = sharp < 0 ? 0 : (sharp > 255 ? 255 : sharp);
                    const p = idx << 2;
                    data[p] = g;
                    data[p + 1] = g;
                    data[p + 2] = g;
                    data[p + 3] = 255;
                }
            }
            ctx.putImageData(img, 0, 0);
            return canvas;
        },

        _crearCanvasROI(srcCanvas, enhance = true) {
            const w = srcCanvas.width;
            const h = srcCanvas.height;
            const sx = Math.floor(w * 0.125);
            const sy = Math.floor(h * 0.25);
            const sw = Math.max(24, Math.floor(w * 0.75));
            const sh = Math.max(24, Math.floor(h * 0.50));
            const out = document.createElement('canvas');
            out.width = sw;
            out.height = sh;
            out.getContext('2d', { willReadFrequently: true }).drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
            return enhance ? this._aplicarRealceGrises(out) : out;
        },

        _crearCanvasRealzadoCompleto(srcCanvas) {
            const out = document.createElement('canvas');
            out.width = srcCanvas.width;
            out.height = srcCanvas.height;
            out.getContext('2d', { willReadFrequently: true }).drawImage(srcCanvas, 0, 0);
            return this._aplicarRealceGrises(out);
        },

        _crearCanvasEspejo(srcCanvas) {
            const out = document.createElement('canvas');
            out.width = srcCanvas.width;
            out.height = srcCanvas.height;
            const ctx = out.getContext('2d', { willReadFrequently: true });
            ctx.translate(out.width, 0);
            ctx.scale(-1, 1);
            ctx.drawImage(srcCanvas, 0, 0);
            return out;
        },

        _crearCanvasRotado(srcCanvas, deg = 90) {
            const out = document.createElement('canvas');
            const w = srcCanvas.width;
            const h = srcCanvas.height;
            const ctx = out.getContext('2d', { willReadFrequently: true });
            if (deg === 90) {
                out.width = h;
                out.height = w;
                ctx.translate(h, 0);
                ctx.rotate(Math.PI / 2);
            } else {
                out.width = w;
                out.height = h;
            }
            ctx.drawImage(srcCanvas, 0, 0);
            return out;
        },

        _crearCanvasBinarizado(srcCanvas) {
            const w = srcCanvas.width;
            const h = srcCanvas.height;
            const out = document.createElement('canvas');
            out.width = w;
            out.height = h;
            const ctx = out.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(srcCanvas, 0, 0);
            const img = ctx.getImageData(0, 0, w, h);
            const data = img.data;
            const stride = w + 1;
            const integral = new Float64Array(stride * (h + 1));

            for (let y = 0; y < h; y++) {
                let rowSum = 0;
                for (let x = 0; x < w; x++) {
                    const p = (y * w + x) << 2;
                    const lum = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
                    rowSum += lum;
                    integral[(y + 1) * stride + (x + 1)] = integral[y * stride + (x + 1)] + rowSum;
                }
            }

            const r = 7;
            for (let y = 0; y < h; y++) {
                const y0 = Math.max(0, y - r);
                const y1 = Math.min(h - 1, y + r);
                for (let x = 0; x < w; x++) {
                    const x0 = Math.max(0, x - r);
                    const x1 = Math.min(w - 1, x + r);
                    const cnt = (x1 - x0 + 1) * (y1 - y0 + 1);
                    const sum = integral[(y1 + 1) * stride + (x1 + 1)]
                              - integral[y0 * stride + (x1 + 1)]
                              - integral[(y1 + 1) * stride + x0]
                              + integral[y0 * stride + x0];
                    const mean = sum / cnt;
                    const p = (y * w + x) << 2;
                    const lum = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
                    const bin = lum < (mean * 0.92 - 4) ? 0 : 255;
                    data[p] = bin;
                    data[p + 1] = bin;
                    data[p + 2] = bin;
                    data[p + 3] = 255;
                }
            }
            ctx.putImageData(img, 0, 0);
            return out;
        },

        async _decodeWithZXingWasm(canvas, opts = {}) {
            if (!this._zxingWasmReady || !window.ZXingWASM || typeof window.ZXingWASM.readBarcodes !== 'function') {
                return null;
            }
            try {
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const results = await window.ZXingWASM.readBarcodes(imageData, {
                    tryHarder: true,
                    tryRotate: opts.tryRotate !== undefined ? Boolean(opts.tryRotate) : true,
                    tryInvert: true,
                    tryDownscale: true,
                    tryDenoise: Boolean(opts.intensive),
                    binarizer: opts.binarizer || 'LocalAverage',
                    formats: ZXING_WASM_FORMATS,
                    maxNumberOfSymbols: 3
                });
                if (Array.isArray(results) && results.length > 0) {
                    const hit = results.find(r => r && r.text && r.isValid !== false) || results.find(r => r && r.text);
                    if (hit && hit.text) {
                        return {
                            format: this._normalizarFormato(hit.format || hit.symbology || 'CB/QR'),
                            rawValue: String(hit.text).trim(),
                            engine: 'ZXing-WASM'
                        };
                    }
                }
            } catch (err) {
                this._decoderError = `Error WASM: ${err?.message || err}`;
            }
            return null;
        },

        _decodeWithZXingJs(canvas) {
            if (!this._zxingJsReader || !window.ZXing) return null;
            const Z = window.ZXing;
            if (!Z.HTMLCanvasElementLuminanceSource || !Z.BinaryBitmap) return null;
            try {
                const source = new Z.HTMLCanvasElementLuminanceSource(canvas);
                const binarizers = [Z.HybridBinarizer, Z.GlobalHistogramBinarizer].filter(Boolean);
                for (const BinarizerCtor of binarizers) {
                    try {
                        const bitmap = new Z.BinaryBitmap(new BinarizerCtor(source));
                        const res = this._zxingJsReader.decodeWithState
                            ? this._zxingJsReader.decodeWithState(bitmap)
                            : this._zxingJsReader.decode(bitmap);
                        if (res && typeof res.getText === 'function' && res.getText()) {
                            let fmtName = 'CB/QR';
                            try {
                                const bf = res.getBarcodeFormat?.();
                                if (bf !== undefined && Z.BarcodeFormat && Z.BarcodeFormat[bf]) {
                                    fmtName = Z.BarcodeFormat[bf];
                                }
                            } catch (_) {}
                            return {
                                format: this._normalizarFormato(fmtName),
                                rawValue: String(res.getText()).trim(),
                                engine: 'ZXing-JS'
                            };
                        }
                    } catch (_) {
                        // NotFoundException normal cuando no hay código en el fotograma
                    }
                }
            } catch (err) {
                this._decoderError = `Error ZXing-JS: ${err?.message || err}`;
            }
            return null;
        },

        _iniciarLoopScanner() {
            this._detenerLoop();
            const video = document.getElementById('viasa-sv-video');
            const workCanvas = document.createElement('canvas');

            this._rafTimer = setInterval(async () => {
                const modal = document.getElementById('modal-pos-scanner-vision');
                if (this._scanBusy || !modal || !modal.classList.contains('active')) return;
                if (this._mode !== 'scanner' || !this._stream || !video || video.readyState < 2 || video.videoWidth <= 0) return;

                this._scanBusy = true;
                try {
                    await this._initDecoders();
                    const vw = video.videoWidth;
                    const vh = video.videoHeight;
                    if (!this._videoResLabel) this._videoResLabel = `${vw}×${vh}`;

                    workCanvas.width = vw;
                    workCanvas.height = vh;
                    const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
                    // Dibujo directo SIN espejo para preservar paridad exacta de barras EAN/UPC
                    ctx.drawImage(video, 0, 0, vw, vh);

                    this._scanFrames += 1;
                    this._actualizarTelemetria();

                    const passIdx = this._scanTick++ % 3;
                    let detected = null;

                    if (passIdx === 0) {
                        // Pasada A: franja central ROI (75% x 50%) con escala de grises y contraste/nitidez
                        const roiEnhanced = this._crearCanvasROI(workCanvas, true);
                        detected = await this.decodificarCanvas(roiEnhanced);
                    } else if (passIdx === 1) {
                        // Pasada B: fotograma completo sin recortar (ideal QR o envase alejado)
                        detected = await this.decodificarCanvas(workCanvas);
                    } else {
                        // Pasada A sin filtro -> Pasada C espejo horizontal por si el driver de webcam espeja
                        const roiRaw = this._crearCanvasROI(workCanvas, false);
                        detected = await this.decodificarCanvas(roiRaw);
                        if (!detected) {
                            const roiMirrored = this._crearCanvasEspejo(roiRaw);
                            detected = await this.decodificarCanvas(roiMirrored);
                        }
                    }

                    if (detected && detected.rawValue) {
                        const now = Date.now();
                        if (detected.rawValue === this._lastDetected && (now - this._lastDetectedAt) < 2200) {
                            return;
                        }
                        this._lastDetected = detected.rawValue;
                        this._lastDetectedAt = now;
                        this._flashVerde();
                        this._playBeepConfirmacion();
                        this.procesarCodigoDetectado(detected.rawValue, detected.format);
                    }
                } catch (loopErr) {
                    this._decoderError = loopErr?.message || 'Error en escaneo';
                    this._actualizarTelemetria();
                } finally {
                    this._scanBusy = false;
                }
            }, 210);
        },

        _flashVerde() {
            const fl = document.getElementById('viasa-sv-flash');
            if (!fl) return;
            fl.classList.add('on');
            setTimeout(() => fl.classList.remove('on'), 260);
        },

        async decodificarCanvas(canvas, opts = {}) {
            if (!canvas || canvas.width < 10 || canvas.height < 10) return null;
            await this._initDecoders().catch(() => {});

            // Motor 1: ZXing-WASM Offline (C++ WebAssembly de nivel industrial)
            const wasmHit = await this._decodeWithZXingWasm(canvas, opts);
            if (wasmHit && wasmHit.rawValue) return wasmHit;

            // Motor 2: @zxing/library JS puro Offline
            const jsHit = this._decodeWithZXingJs(canvas);
            if (jsHit && jsHit.rawValue) return jsHit;

            // Motor 3: BarcodeDetector nativo solo si validó formatos reales
            if (this._barcodeDetector) {
                try {
                    const hits = await this._barcodeDetector.detect(canvas);
                    if (hits && hits.length > 0 && hits[0].rawValue) {
                        return {
                            format: this._normalizarFormato(hits[0].format || 'barcode'),
                            rawValue: String(hits[0].rawValue).trim(),
                            engine: 'BarcodeDetector'
                        };
                    }
                } catch (_) {
                    this._barcodeDetector = false;
                }
            }

            // Motor 4: jsQR offline 2D
            if (typeof window.jsQR === 'function') {
                try {
                    const ctx = canvas.getContext('2d', { willReadFrequently: true });
                    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                    const qr = window.jsQR(imgData.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
                    if (qr && qr.data) {
                        return { format: 'QR-CODE', rawValue: String(qr.data).trim(), engine: 'jsQR' };
                    }
                } catch (_) {}
            }

            // Motor 5: Scanline 1D ligero
            const res1D = decode1DFromCanvas(canvas);
            if (res1D && res1D.rawValue) {
                return { format: this._normalizarFormato(res1D.format), rawValue: res1D.rawValue, engine: 'Scanline1D' };
            }

            return null;
        },

        async decodificarCanvasIntensivo(canvas) {
            if (!canvas || canvas.width < 10 || canvas.height < 10) return null;
            await this._initDecoders().catch(() => {});

            // 1. Fotograma completo sin filtro con denoise + tryRotate
            let hit = await this.decodificarCanvas(canvas, { intensive: true, tryRotate: true });
            if (hit) return hit;

            // 2. Franja central ROI realzada (escala de grises + p2..p98 + nitidez)
            const roiEnhanced = this._crearCanvasROI(canvas, true);
            hit = await this.decodificarCanvas(roiEnhanced, { intensive: true, tryRotate: true });
            if (hit) return hit;

            // 3. Fotograma completo realzado
            const fullEnhanced = this._crearCanvasRealzadoCompleto(canvas);
            hit = await this.decodificarCanvas(fullEnhanced, { intensive: true, tryRotate: true });
            if (hit) return hit;

            // 4. Binarización adaptativa local sobre ROI (reflejos / poca luz)
            const roiRaw = this._crearCanvasROI(canvas, false);
            const roiBinarized = this._crearCanvasBinarizado(roiRaw);
            hit = await this.decodificarCanvas(roiBinarized, { intensive: true, tryRotate: true });
            if (hit) return hit;

            // 5. Espejo horizontal (ROI y completo)
            hit = await this.decodificarCanvas(this._crearCanvasEspejo(roiEnhanced), { intensive: true });
            if (hit) return hit;
            hit = await this.decodificarCanvas(this._crearCanvasEspejo(canvas), { intensive: true });
            if (hit) return hit;

            // 6. Rotación 90° completo
            hit = await this.decodificarCanvas(this._crearCanvasRotado(canvas, 90), { intensive: true });
            return hit;
        },

        async capturarYLeerCodigoAhora() {
            const video = document.getElementById('viasa-sv-video');
            if (!video || !this._stream || video.readyState < 2 || video.videoWidth <= 0) {
                document.getElementById('viasa-sv-barcode-file')?.click();
                return null;
            }
            const canvas = document.createElement('canvas');
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            canvas.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, canvas.width, canvas.height);

            const pill = document.getElementById('viasa-sv-engine-pill');
            if (pill) {
                pill.textContent = 'Analizando...';
                pill.style.background = '#E0F2FE';
                pill.style.color = '#0369A1';
            }

            const res = await this.decodificarCanvasIntensivo(canvas);
            if (res && res.rawValue) {
                this._flashVerde();
                this._playBeepConfirmacion();
                const match = this.procesarCodigoDetectado(res.rawValue, res.format);
                return { ok: true, ...res, product: match?.product || null };
            }

            const body = document.getElementById('viasa-sv-results-body');
            if (pill) {
                pill.textContent = 'Sin lectura';
                pill.style.background = '#FEF3C7';
                pill.style.color = '#B45309';
            }
            if (body) {
                body.innerHTML = `<div class="viasa-sv-status-badge" style="background:#FEF3C7; color:#92400E;">No se pudo leer un código en este fotograma (${canvas.width}&times;${canvas.height}). Acerca el empaque a 12-18 cm del lente con buena iluminación o prueba en <strong>IA Visión</strong>.</div>`;
            }
            return { ok: false, rawValue: null };
        },

        _loadSourceToCanvas(srcOrFile) {
            return new Promise((resolve, reject) => {
                const img = new Image();
                img.crossOrigin = 'anonymous';
                img.onload = () => {
                    const nw = img.naturalWidth || img.width || 480;
                    const nh = img.naturalHeight || img.height || 480;
                    const minDim = Math.min(nw, nh);
                    const scale = minDim > 0 && minDim < 240 ? (240 / minDim) : 1;
                    const w = Math.max(1, Math.round(nw * scale));
                    const h = Math.max(1, Math.round(nh * scale));
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d', { willReadFrequently: true });
                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillRect(0, 0, w, h);
                    ctx.drawImage(img, 0, 0, w, h);
                    resolve(canvas);
                };
                img.onerror = () => reject(new Error('No se pudo decodificar la imagen suministrada'));

                if (typeof File !== 'undefined' && srcOrFile instanceof File) {
                    const reader = new FileReader();
                    reader.onload = (ev) => { img.src = ev.target.result; };
                    reader.onerror = () => reject(new Error('Error leyendo archivo local'));
                    reader.readAsDataURL(srcOrFile);
                } else {
                    img.src = String(srcOrFile || '');
                }
            });
        },

        async decodificarImagenUrl(srcOrFile) {
            const canvas = await this._loadSourceToCanvas(srcOrFile);
            const res = await this.decodificarCanvasIntensivo(canvas);
            if (res && res.rawValue) {
                this._flashVerde();
                this._playBeepConfirmacion();
                const match = this.procesarCodigoDetectado(res.rawValue, res.format);
                return { ok: true, ...res, product: match?.product || null };
            }
            const body = document.getElementById('viasa-sv-results-body');
            if (body && this._mode === 'scanner') {
                body.innerHTML = `<div class="viasa-sv-status-badge" style="background:#FEF3C7; color:#92400E;">No se detectó ningún código de barras o QR legible en esa imagen. Prueba en IA Visión.</div>`;
            }
            return { ok: false, rawValue: null };
        },

        _onFileScannerChange(input) {
            const f = input?.files?.[0];
            if (!f) return;
            this.decodificarImagenUrl(f).catch(() => {});
            input.value = '';
        },

        _normalizarCodigo(raw) {
            if (window.ViasaApp && typeof window.ViasaApp.normalizarCodigoEscaneado === 'function') {
                return window.ViasaApp.normalizarCodigoEscaneado(raw);
            }
            return String(raw || '').trim();
        },

        buscarProductoPorCodigo(rawCode) {
            const app = window.ViasaApp;
            const prods = Array.isArray(app?.productos) ? app.productos : [];
            const rawTrim = String(rawCode || '').trim();
            const q = this._normalizarCodigo(rawTrim);
            if (!q && !rawTrim) return null;

            return prods.find(p => this.coincideCodigoProducto(p, q) || (rawTrim !== q && this.coincideCodigoProducto(p, rawTrim))) || null;
        },

        validarGS1(code) {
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
        },

        detectarFormatoCodigo(code) {
            const s = String(code || '').trim();
            if (/^\d{13}$/.test(s)) return 'EAN13';
            if (/^\d{12}$/.test(s)) return 'UPCA';
            if (/^\d{8}$/.test(s)) return 'EAN8';
            return 'CODE128';
        },

        coincideCodigoProducto(p, rawCode) {
            if (!p || typeof p !== 'object') return false;
            const raw = String(rawCode || '').trim();
            if (!raw) return false;

            const qCompact = raw.replace(/[\s-]+/g, '');
            const qLow = raw.toLowerCase();
            const isNumeric = /^\d+$/.test(qCompact);
            const upcVariant = (isNumeric && qCompact.length === 12) ? `0${qCompact}` : '';
            const eanToUpc = (isNumeric && qCompact.length === 13 && qCompact.startsWith('0')) ? qCompact.slice(1) : '';
            const cleanDigits = isNumeric ? qCompact.replace(/^0+/, '') : '';

            const s1 = String(p.sku || '').trim().toLowerCase();
            const s2 = String(p.sku_interno || '').trim().toLowerCase();
            const qr = String(p.codigo_qr || '').trim().toLowerCase();
            const pid = String(p.id || '').trim().toLowerCase();
            if (s1 === qLow || s2 === qLow || qr === qLow || pid === qLow) return true;

            const codePool = [p.codigo_barras, p.codigoBarras, p.barcode];
            if (Array.isArray(p.codigos_barras_alternativos)) {
                codePool.push(...p.codigos_barras_alternativos);
            }

            for (const cand of codePool) {
                const c = String(cand || '').trim().replace(/[\s-]+/g, '');
                if (!c) continue;
                if (c === qCompact || c.toLowerCase() === qLow) return true;
                if (upcVariant && c === upcVariant) return true;
                if (eanToUpc && c === eanToUpc) return true;
                if (isNumeric && /^\d+$/.test(c) && (c.length === 12 || c.length === 13) && (qCompact.length === 12 || qCompact.length === 13)) {
                    if (c.replace(/^0+/, '') === cleanDigits) return true;
                }
            }
            return false;
        },

        procesarCodigoDetectado(rawCode, formatLabel = 'CB/QR') {
            const code = String(rawCode || '').trim();
            if (!code) return { matched: false, product: null };

            const fmt = this._normalizarFormato(formatLabel);
            const app = window.ViasaApp;
            const found = this.buscarProductoPorCodigo(code);
            const pill = document.getElementById('viasa-sv-engine-pill');
            const body = document.getElementById('viasa-sv-results-body');

            if (found && app) {
                app.agregarAlCarrito(found.id, 1);
                app.resaltarTarjetaProductoEscaneado?.(found.id);

                const tasa = Number(app.tasaBCV) || 36.85;
                const pUsd = resolvePrecioUSD(found);
                const pBs = pUsd * tasa;
                const img = resolveProductImg(found);
                const stock = Number(found.stock) || 0;
                const cartItem = app.cart.find(c => c.id === found.id);
                const enCarrito = cartItem ? cartItem.cantidad : 1;

                if (pill) {
                    pill.textContent = `✓ ${fmt}`;
                    pill.style.background = '#DCFCE7';
                    pill.style.color = '#15803D';
                }
                if (body) {
                    body.innerHTML = `
                        <div class="viasa-sv-match-card is-top">
                            <img src="${escHtml(img)}" alt="${escHtml(found.nombre)}" class="viasa-sv-match-img" onerror="this.style.visibility='hidden'">
                            <div>
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                                    <span style="font-size:10.5px; font-weight:800; color:#15803D; background:#DCFCE7; padding:2px 8px; border-radius:999px;">
                                        ✓ +1 Agregado al Mostrador (Total: &times;${enCarrito})
                                    </span>
                                    <span style="font-size:11px; color:#5C4D44; font-weight:700;">Stock: ${stock}</span>
                                </div>
                                <div style="font-size:14px; font-weight:800; color:#14110F; margin-top:4px;">${escHtml(found.nombre)}</div>
                                <div style="font-size:11.5px; color:#0F2537; font-family:monospace; font-weight:700;">${escHtml(fmt)}: ${escHtml(code)}</div>
                                <div style="display:flex; gap:12px; align-items:baseline; margin-top:4px;">
                                    <strong style="color:#2E8B57; font-size:15px;">$${fmtVE(pUsd)}</strong>
                                    <strong style="color:#111111; font-size:15px;">Bs. ${fmtVE(pBs)}</strong>
                                </div>
                            </div>
                        </div>
                    `;
                }
                if (!this._continuousScan && !document.getElementById('viasa-sv-chk-continuous')?.checked) {
                    setTimeout(() => this.cerrar(), 650);
                }
                return { matched: true, product: found };
            }

            // Código leído SIEMPRE visible aunque no coincida con ningún SKU todavía
            if (window.ViasaAudio) window.ViasaAudio.playDualAlert?.() || window.ViasaAudio.playError?.();
            if (pill) {
                pill.textContent = `${fmt} Leído`;
                pill.style.background = '#FEF3C7';
                pill.style.color = '#B45309';
            }
            if (body) {
                body.innerHTML = `
                    <div style="background:#FFFBEB; border:1.5px solid #D4A037; border-radius:10px; padding:12px; display:flex; flex-direction:column; gap:10px;">
                        <div style="font-size:12.5px; font-weight:800; color:#92400E;">
                            <i class="fa-solid fa-barcode"></i> Código leído (sin asignar en catálogo):
                        </div>
                        <div style="font-family:monospace; font-size:15px; font-weight:900; color:#0F2537; background:#FFFFFF; padding:8px 10px; border-radius:6px; border:1px solid #E2D9C8; word-break:break-all;">
                            ${escHtml(fmt)}: ${escHtml(code)}
                        </div>
                        <div style="display:flex; flex-direction:column; gap:6px;">
                            <label style="font-size:11.5px; font-weight:800; color:#2C180E;">
                                <i class="fa-solid fa-link"></i> Vincular a un SKU existente:
                            </label>
                            <input type="text" id="viasa-sv-link-search" class="viasa-light-input" placeholder="Buscar SKU o producto para vincular..." style="height:34px; font-size:12px;" oninput="ViasaPosVisionEngine._filtrarListaVincular(this.value, '${escHtml(code)}')">
                            <div id="viasa-sv-link-list" style="max-height:135px; overflow-y:auto; display:flex; flex-direction:column; gap:4px;"></div>
                        </div>
                        <button type="button" class="viasa-light-btn-pri" onclick="ViasaPosVisionEngine.cerrar(); ViasaApp.abrirModalPOSAgregarProductoRubro('producto', null, '${escHtml(code)}')">
                            + Crear nuevo producto con este código
                        </button>
                    </div>
                `;
                this._filtrarListaVincular('', code);
            }
            return { matched: false, product: null, unknownCode: code };
        },

        _filtrarListaVincular(query, code) {
            const listEl = document.getElementById('viasa-sv-link-list');
            if (!listEl || !window.ViasaApp) return;
            const q = String(query || '').trim().toLowerCase();
            const allProds = Array.isArray(window.ViasaApp.productos) ? window.ViasaApp.productos : [];
            const filtered = allProds.filter(p =>
                !q ||
                String(p.nombre || '').toLowerCase().includes(q) ||
                String(p.sku_interno || p.sku || '').toLowerCase().includes(q) ||
                String(p.marca || '').toLowerCase().includes(q)
            );
            // Priorizar SKUs marcados como PENDIENTE_FISICO o sin código de barras asignado
            filtered.sort((a, b) => {
                const rank = (p) => {
                    if (p.barcode_estado === 'PENDIENTE_FISICO') return 0;
                    const hasMain = Boolean(String(p.codigo_barras || p.codigoBarras || p.barcode || '').trim());
                    if (!hasMain && p.barcode_estado !== 'INTERNO_POS') return 1;
                    if (p.barcode_estado === 'INTERNO_POS') return 3;
                    return 2;
                };
                return rank(a) - rank(b);
            });
            const matches = filtered.slice(0, 15);

            listEl.innerHTML = matches.map(p => {
                const isPending = p.barcode_estado === 'PENDIENTE_FISICO' || (!String(p.codigo_barras || p.codigoBarras || p.barcode || '').trim() && p.barcode_estado !== 'INTERNO_POS');
                const badgeHtml = isPending
                    ? `<span style="font-size:9.5px; font-weight:800; padding:1px 6px; border-radius:999px; background:#FEF3C7; color:#92400E;">Pendiente</span>`
                    : (p.barcode_estado === 'INTERNO_POS'
                        ? `<span style="font-size:9.5px; font-weight:800; padding:1px 6px; border-radius:999px; background:#F5F2EB; color:#5C4D44;">Interno</span>`
                        : `<span style="font-size:9.5px; font-weight:800; padding:1px 6px; border-radius:999px; background:#DCFCE7; color:#15803D;">Verificado</span>`);
                return `
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; padding:6px 8px; background:#FFFFFF; border:1px solid #E5DFD3; border-radius:7px;">
                        <div style="min-width:0; flex:1;">
                            <div style="font-size:12px; font-weight:700; color:#111111; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escHtml(p.nombre)}</div>
                            <div style="font-size:10.5px; color:#5C4D44; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                <span>${escHtml(p.sku_interno || p.sku || p.id)}</span>
                                ${badgeHtml}
                            </div>
                        </div>
                        <div style="display:flex; gap:4px; flex-shrink:0;">
                            <button type="button" class="viasa-light-btn-pri" style="padding:4px 8px; font-size:10.5px;" onclick="ViasaPosVisionEngine.vincularCodigoASku('${escHtml(p.id)}', '${escHtml(code)}', 'principal')" title="Vincular como código principal">
                                <i class="fa-solid fa-link"></i> Principal
                            </button>
                            <button type="button" class="viasa-light-btn-sec" style="padding:4px 8px; font-size:10.5px;" onclick="ViasaPosVisionEngine.vincularCodigoASku('${escHtml(p.id)}', '${escHtml(code)}', 'alternativo')" title="Agregar como código alternativo">
                                + Alternativo
                            </button>
                        </div>
                    </div>
                `;
            }).join('');
        },

        async vincularCodigoASku(prodId, code, mode = 'principal') {
            const app = window.ViasaApp;
            const p = (app?.productos || []).find(x => x.id === prodId || x.sku_interno === prodId);
            if (!p) return false;
            const cleanCode = String(code || '').trim().replace(/[\s-]+/g, '');
            if (!cleanCode) return false;

            const currentMain = String(p.codigo_barras || p.codigoBarras || p.barcode || '').trim();
            const alts = Array.isArray(p.codigos_barras_alternativos) ? p.codigos_barras_alternativos.slice() : [];

            if (mode === 'alternativo' && currentMain) {
                if (cleanCode !== currentMain && !alts.includes(cleanCode)) {
                    alts.push(cleanCode);
                }
                p.codigos_barras_alternativos = alts;
                p.barcode_estado = this.validarGS1(currentMain) ? 'VERIFICADO_FABRICA' : (p.barcode_estado || 'INTERNO_POS');
            } else {
                if (currentMain && currentMain !== cleanCode && !alts.includes(currentMain)) {
                    alts.push(currentMain);
                }
                p.codigo_barras = cleanCode;
                p.codigoBarras = cleanCode;
                p.barcode = cleanCode;
                p.codigos_barras_alternativos = alts.filter(c => c !== cleanCode);
                p.barcode_formato = this.detectarFormatoCodigo(cleanCode);
                p.barcode_estado = this.validarGS1(cleanCode) ? 'VERIFICADO_FABRICA' : 'INTERNO_POS';
            }

            if (window.ViasaStorage) await window.ViasaStorage.guardarRegistro('productos', p).catch(() => {});
            if (window.ViasaViveresEngine) await window.ViasaViveresEngine.persistirProductosGlobal({ syncCloud: true }).catch(() => {});
            const msgAccion = mode === 'alternativo' && currentMain ? 'agregado como alternativo a' : 'vinculado como principal a';
            app.mostrarNotificacionToast?.(`🔗 Código "${cleanCode}" ${msgAccion} ${p.nombre}`, 'success');
            this.procesarCodigoDetectado(cleanCode, p.barcode_formato || 'VINCULADO');
            app.renderPOSProducts?.();
            return true;
        },

        // =====================================================================
        // IA VISIÓN CONCATENADA CON CB/QR Y EL ÍNDICE DE /media/products/
        // =====================================================================
        async capturarFrameYAnalizar() {
            const video = document.getElementById('viasa-sv-video');
            if (!video || !this._stream || video.readyState < 2) {
                document.getElementById('viasa-sv-vision-file')?.click();
                return null;
            }
            const canvas = document.createElement('canvas');
            canvas.width = video.videoWidth || 640;
            canvas.height = video.videoHeight || 480;
            canvas.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, canvas.width, canvas.height);
            this._lastCapturedDataUrl = canvas.toDataURL('image/webp', 0.85);
            return this._analizarCanvasConcatenado(canvas, true);
        },

        _onFileVisionChange(input) {
            const f = input?.files?.[0];
            if (!f) return;
            this.analizarImagenUrl(f).catch(() => {});
            input.value = '';
        },

        async analizarImagenUrl(srcOrFile, opts = {}) {
            await this.cargarIndice();
            const canvas = await this._loadSourceToCanvas(srcOrFile);
            this._lastCapturedDataUrl = canvas.toDataURL('image/webp', 0.85);
            return this._analizarCanvasConcatenado(canvas, Boolean(opts.centralCrop));
        },

        async _analizarCanvasConcatenado(canvas, centralCrop = false) {
            await this.cargarIndice();
            const pill = document.getElementById('viasa-sv-engine-pill');
            const body = document.getElementById('viasa-sv-results-body');

            // Paso 1: Concatenación CB/QR primero
            const detected = await this.decodificarCanvas(canvas);
            if (detected && detected.rawValue) {
                const match = this.buscarProductoPorCodigo(detected.rawValue);
                if (match) {
                    this._flashVerde();
                    const res = this.procesarCodigoDetectado(detected.rawValue, `${detected.format} (IA Visión)`);
                    return { ok: true, mode: 'barcode', code: detected.rawValue, topMatches: [{ sku: match.sku_interno || match.sku, score: 1, product: match }], added: Boolean(res?.matched) };
                }
            }

            // Paso 2: Extracción de firma visual y ranking Top 3 contra /media/products/
            const querySig = computeVisionSignatureFromCanvas(canvas, centralCrop);
            const entries = Object.values(this._index?.entries || {});
            const prods = Array.isArray(window.ViasaApp?.productos) ? window.ViasaApp.productos : [];
            const prodBySku = new Map();
            prods.forEach(p => {
                if (!p) return;
                if (p.sku_interno) prodBySku.set(String(p.sku_interno).toUpperCase(), p);
                if (p.sku) prodBySku.set(String(p.sku).toUpperCase(), p);
                if (p.id) prodBySku.set(String(p.id).toUpperCase(), p);
            });

            const scored = entries.map(ent => {
                const sim = compareVisionSignatures(querySig, ent.sig);
                const prod = prodBySku.get(String(ent.sku || '').toUpperCase()) || null;
                return { sku: ent.sku, url: ent.url, score: sim, product: prod };
            }).filter(it => it.product).sort((a, b) => b.score - a.score);

            const top3 = scored.slice(0, 3);
            if (pill) {
                pill.textContent = top3.length > 0 ? `Top ${top3.length} Visual` : 'Sin coincidencias';
                pill.style.background = top3.length > 0 ? '#E0F2FE' : '#FEF3C7';
                pill.style.color = top3.length > 0 ? '#0369A1' : '#B45309';
            }

            if (body) {
                if (top3.length === 0) {
                    body.innerHTML = `<div class="viasa-sv-status-badge">No se encontraron productos indexados para comparar.</div>`;
                } else {
                    const tasa = Number(window.ViasaApp?.tasaBCV) || 36.85;
                    body.innerHTML = top3.map((cand, idx) => {
                        const p = cand.product;
                        const pUsd = resolvePrecioUSD(p);
                        const pBs = pUsd * tasa;
                        const pct = Math.min(99.9, Math.max(1, cand.score * 100)).toFixed(1);
                        const img = cand.url || resolveProductImg(p);
                        return `
                            <div class="viasa-sv-match-card ${idx === 0 ? 'is-top' : ''}">
                                <img src="${escHtml(img)}" alt="${escHtml(p.nombre)}" class="viasa-sv-match-img" onerror="this.style.visibility='hidden'">
                                <div style="min-width:0;">
                                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                                        <span style="font-size:10.5px; font-weight:800; color:${idx === 0 ? '#15803D' : '#0F2537'}; background:${idx === 0 ? '#DCFCE7' : '#F5F2EB'}; padding:2px 7px; border-radius:999px;">
                                            #${idx + 1} Similitud ${pct}%
                                        </span>
                                        <span style="font-size:10.5px; color:#5C4D44; font-family:monospace;">${escHtml(cand.sku)}</span>
                                    </div>
                                    <div style="font-size:13px; font-weight:800; color:#14110F; margin-top:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escHtml(p.nombre)}</div>
                                    <div style="display:flex; gap:10px; align-items:baseline; margin-top:2px;">
                                        <strong style="color:#2E8B57; font-size:13.5px;">$${fmtVE(pUsd)}</strong>
                                        <strong style="color:#111111; font-size:13.5px;">Bs. ${fmtVE(pBs)}</strong>
                                    </div>
                                    <div class="viasa-sv-cand-actions">
                                        <button type="button" class="viasa-light-btn-pri" style="padding:4px 10px; font-size:11.5px;" onclick="ViasaApp.agregarAlCarrito('${escHtml(p.id)}', 1); ViasaApp.resaltarTarjetaProductoEscaneado?.('${escHtml(p.id)}');">
                                            + Agregar al Mostrador
                                        </button>
                                        <button type="button" class="viasa-light-btn-sec" style="padding:4px 9px; font-size:11px;" onclick="ViasaPosVisionEngine.usarCapturaComoFotoOficial('${escHtml(p.id)}')">
                                            💾 Usar como foto oficial
                                        </button>
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('');
                }
            }

            return { ok: top3.length > 0, mode: 'vision', topMatches: top3 };
        },

        async usarCapturaComoFotoOficial(prodId) {
            if (!this._lastCapturedDataUrl) {
                window.ViasaApp?.mostrarNotificacionToast?.('Primero captura o carga una foto para asignarla al SKU.', 'warning');
                return false;
            }
            const app = window.ViasaApp;
            const p = (app?.productos || []).find(x => x.id === prodId || x.sku_interno === prodId);
            if (!p) return false;
            const sku = p.sku_interno || p.sku || p.id;
            if (!window.ViasaMediaStorage?.subirImagenServidor) return false;

            try {
                const up = await window.ViasaMediaStorage.subirImagenServidor({
                    input: this._lastCapturedDataUrl,
                    category: 'products',
                    entityId: sku,
                    sku,
                    nombre: p.nombre || sku
                });
                if (up && (up.url || up.serverUrl || up.cloudUrl)) {
                    const url = up.url || up.serverUrl;
                    p.imagen_url = url;
                    p.imagen = url;
                    p.fotoUrl = url;
                    if (window.ViasaStorage) await window.ViasaStorage.guardarRegistro('productos', p).catch(() => {});
                    if (window.ViasaViveresEngine) await window.ViasaViveresEngine.persistirProductosGlobal({ syncCloud: true }).catch(() => {});
                    await this.reindexarProductoEnServidor(sku, url);
                    app.renderPOSProducts?.();
                    app.mostrarNotificacionToast?.(`💾 Foto oficial de ${p.nombre} guardada en /media/products/ y reindexada para IA Visión`, 'success');
                    return true;
                }
            } catch (_) {}
            return false;
        }
    };

    window.ViasaPosVisionEngine = ViasaPosVisionEngine;
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => ViasaPosVisionEngine.init());
    } else {
        setTimeout(() => ViasaPosVisionEngine.init(), 300);
    }
})(window);
