(function () {
    'use strict';

    /**
     * ============================================================================
     * VIASA SYSTEM V1.5 - MOTOR PROFESIONAL DE ESCANEO POS (SIN FALSOS POSITIVOS)
     * ============================================================================
     * - 3 Pestañas principales:
     *   1) [🔫 Pistola USB / Código] (enlace al listener HID global + entrada manual)
     *   2) [📱 Celular Escáner] (QR de sesión LAN/Cloud + entrega en vivo por WebSocket)
     *   3) [📷 Cámara Local (QR)] (ZXing-WASM 100% offline, cero "Top 3 Visual" por color)
     * - Pestaña opcional [👁️ IA Visión]: oculta salvo que exista GEMINI_API_KEY en .env,
     *   y solo analiza bajo demanda explícita vía POST /api/v1/vision/identify.
     */

    const MODAL_ID = 'pos-vision-modal';
    const SCAN_INTERVAL_MS = 180;
    const DEBOUNCE_SAME_CODE_MS = 1800;

    function escHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function formatoVe(num) {
        const n = Number(num) || 0;
        const fixed = n.toFixed(2).split('.');
        return `${fixed[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${fixed[1]}`;
    }

    function obtenerPrecioUsd(prod) {
        return Number(
            prod?.precio_sugerido_usd ??
            prod?.precio_usd ??
            prod?.pvp_usd ??
            prod?.price_usd ??
            prod?.precioUSD ??
            prod?.price ??
            0
        ) || 0;
    }

    function obtenerFotoProducto(prod) {
        const raw = String(prod?.imagen_url || prod?.foto || prod?.imagen || '').trim();
        if (raw) return raw;
        const sku = String(prod?.sku_interno || prod?.sku || prod?.id || '').trim();
        if (sku) return `/media/products/${encodeURIComponent(sku)}.webp`;
        return '/media/products/default.webp';
    }

    function validarGS1(codeRaw) {
        const code = String(codeRaw || '').trim();
        if (!/^(?:\d{8}|\d{12}|\d{13})$/.test(code)) return false;
        const digits = code.split('').map(Number);
        const check = digits.pop();
        let sum = 0;
        if (digits.length === 12) {
            for (let i = 0; i < 12; i++) sum += digits[i] * (i % 2 === 0 ? 1 : 3);
        } else if (digits.length === 11 || digits.length === 7) {
            for (let i = 0; i < digits.length; i++) sum += digits[i] * (i % 2 === 0 ? 3 : 1);
        }
        return ((10 - (sum % 10)) % 10) === check;
    }

    function detectarFormatoCodigo(codeRaw) {
        const c = String(codeRaw || '').trim();
        if (/^\d{13}$/.test(c)) return 'EAN13';
        if (/^\d{8}$/.test(c)) return 'EAN8';
        if (/^\d{12}$/.test(c)) return 'UPCA';
        if (/^[A-Za-z0-9\-_.|:/]{4,}$/.test(c)) return 'CODE128';
        return 'QR_INTERNO';
    }

    const ViasaPosVisionEngine = {
        _activeTab: 'camera',
        _visionAvailable: false,
        _visionProvider: 'disabled',
        _stream: null,
        _selectedDeviceId: '',
        _scanTimer: null,
        _framesProcessed: 0,
        _continuousScan: true,
        _lastDetectedCode: '',
        _lastDetectedAt: 0,
        _zxingReady: false,
        _zxingPromise: null,
        _mobileSessionId: '',
        _mobileSessionData: null,
        _mobileConnected: false,
        _mobilePollTimer: null,
        _lastRemoteEventTs: 0,
        _handledEventIds: new Set(),

        async init() {
            await this.verificarDisponibilidadVision();
            try {
                const savedSid = sessionStorage.getItem('viasa_remote_scanner_sid') || '';
                if (savedSid) this._mobileSessionId = savedSid;
            } catch (_) {}
        },

        async verificarDisponibilidadVision() {
            try {
                const res = await fetch('/api/v1/vision/analyze-cloud', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{}'
                });
                if (res.ok) {
                    const data = await res.json();
                    this._visionAvailable = Boolean(data && data.available);
                    this._visionProvider = data?.provider || 'disabled';
                } else {
                    this._visionAvailable = false;
                }
            } catch (_) {
                this._visionAvailable = false;
            }

            const btn = document.getElementById('btn-pos-vision');
            if (btn) {
                btn.hidden = !this._visionAvailable;
                btn.style.display = this._visionAvailable ? '' : 'none';
            }
            const tabVision = document.getElementById('viasa-sv-tab-vision');
            if (tabVision) {
                tabVision.hidden = !this._visionAvailable;
                tabVision.style.display = this._visionAvailable ? '' : 'none';
            }
            return this._visionAvailable;
        },

        validarGS1,
        detectarFormatoCodigo,

        normalizarCodigo(raw) {
            if (window.ViasaPosHidScanner && typeof window.ViasaPosHidScanner.normalizarCodigo === 'function') {
                return window.ViasaPosHidScanner.normalizarCodigo(raw);
            }
            return String(raw || '').trim();
        },

        coincideCodigoProducto(p, rawCode) {
            if (window.ViasaPosHidScanner && typeof window.ViasaPosHidScanner.coincideCodigoExactoProducto === 'function') {
                return window.ViasaPosHidScanner.coincideCodigoExactoProducto(p, rawCode);
            }
            if (!p || !rawCode) return false;
            const q = String(rawCode).trim();
            return [p.codigoBarras, p.codigo_barras, p.barcode, p.sku, p.sku_interno, p.codigoSKU, p.codigo_qr]
                .some((v) => String(v || '').trim() === q);
        },

        buscarProductoPorCodigo(rawCode) {
            if (window.ViasaPosHidScanner && typeof window.ViasaPosHidScanner.buscarProducto === 'function') {
                return window.ViasaPosHidScanner.buscarProducto(rawCode);
            }
            const prods = Array.isArray(window.ViasaApp?.productos) ? window.ViasaApp.productos : [];
            return prods.find((p) => this.coincideCodigoProducto(p, rawCode)) || null;
        },

        aplicarActualizacionRemota() {
            // Obsoleto: eliminado comparador local por histogramas.
        },

        async reindexarProductoEnServidor() {
            // Obsoleto: eliminado comparador local por histogramas.
            return { ok: true };
        },

        async asegurarMotorZXing() {
            if (this._zxingReady) return true;
            if (this._zxingPromise) return this._zxingPromise;

            this._zxingPromise = (async () => {
                if (window.ZXingWASM && typeof window.ZXingWASM.prepareZXingModule === 'function') {
                    await window.ZXingWASM.prepareZXingModule({
                        overrides: {
                            locateFile: (file) => file.endsWith('.wasm') ? '/assets/vendor/zxing/zxing_reader.wasm' : file
                        }
                    });
                    this._zxingReady = true;
                    return true;
                }
                if (window.ZXing || window.jsQR) {
                    this._zxingReady = true;
                    return true;
                }
                return false;
            })();

            try {
                return await this._zxingPromise;
            } catch (_) {
                this._zxingReady = false;
                this._zxingPromise = null;
                return false;
            }
        },

        abrir(tab = 'camera') {
            let requested = String(tab || 'camera').toLowerCase();
            if (requested === 'scanner') requested = 'camera';
            if (requested === 'vision' && !this._visionAvailable) requested = 'camera';

            this._activeTab = ['hid', 'mobile', 'camera', 'vision'].includes(requested) ? requested : 'camera';
            this._renderModal();
            this.cambiarTab(this._activeTab);
        },

        cerrar() {
            this.detenerCamara();
            const modal = document.getElementById(MODAL_ID);
            if (modal) modal.remove();
        },

        _renderModal() {
            const old = document.getElementById(MODAL_ID);
            if (old) old.remove();

            const overlay = document.createElement('div');
            overlay.id = MODAL_ID;
            overlay.className = 'viasa-light-modal-backdrop';
            overlay.innerHTML = `
                <div class="viasa-light-modal viasa-sv-modal" role="dialog" aria-modal="true" aria-label="Lector CB/QR y Celular Escáner">
                    <div class="viasa-light-modal-header">
                        <div class="viasa-sv-title-wrap">
                            <strong>Lector CB/QR • Celular Escáner VIASA</strong>
                            <span class="viasa-sv-subtitle">Lectura real sin falsos positivos • Pistola USB HID activa en todo el POS</span>
                        </div>
                        <button type="button" class="viasa-light-close" id="viasa-sv-close-btn" title="Cerrar">&times;</button>
                    </div>

                    <div class="viasa-sv-tabs" role="tablist">
                        <button type="button" class="viasa-sv-tab" id="viasa-sv-tab-hid" data-tab="hid">
                            <span>🔫 Pistola USB / Código</span>
                        </button>
                        <button type="button" class="viasa-sv-tab" id="viasa-sv-tab-mobile" data-tab="mobile">
                            <span>📱 Celular Escáner</span>
                        </button>
                        <button type="button" class="viasa-sv-tab" id="viasa-sv-tab-camera" data-tab="camera">
                            <span>📷 Cámara Local (QR)</span>
                        </button>
                        <button type="button" class="viasa-sv-tab" id="viasa-sv-tab-vision" data-tab="vision" ${this._visionAvailable ? '' : 'hidden'}>
                            <span>👁️ IA Visión</span>
                        </button>
                    </div>

                    <div class="viasa-sv-body">
                        <div class="viasa-sv-left">
                            <!-- TAB HID -->
                            <div class="viasa-sv-pane" id="viasa-sv-pane-hid" hidden>
                                <div class="viasa-sv-info-box">
                                    <strong>🔫 Pistola Láser USB / Bluetooth Activa</strong>
                                    <p>No necesitas abrir esta ventana para usar la pistola: escanea cualquier código en el POS y se agregará automáticamente al Mostrador.</p>
                                </div>
                                <div class="viasa-sv-manual-row">
                                    <input type="text" id="viasa-sv-hid-input" class="viasa-light-input" placeholder="Escanear código con pistola o escribir código / últimos 4-6 dígitos..." autocomplete="off" />
                                    <button type="button" class="viasa-light-btn-pri" id="viasa-sv-hid-submit">Buscar / Agregar</button>
                                </div>
                                <label class="viasa-sv-check-row">
                                    <input type="checkbox" id="viasa-sv-chk-continuous-hid" checked />
                                    <span>Modo continuo (+1 automático al encontrar coincidencia exacta)</span>
                                </label>
                            </div>

                            <!-- TAB CELULAR ESCÁNER -->
                            <div class="viasa-sv-pane" id="viasa-sv-pane-mobile" hidden>
                                <div class="viasa-sv-mobile-card">
                                    <div class="viasa-sv-mobile-qr-box">
                                        <img id="viasa-sv-mobile-qr-img" src="" alt="QR Celular Escáner" width="210" height="210" />
                                    </div>
                                    <div class="viasa-sv-mobile-meta">
                                        <div class="viasa-sv-mobile-status" id="viasa-sv-mobile-status">
                                            ⏳ Esperando conexión del celular...
                                        </div>
                                        <p class="viasa-sv-mobile-desc">
                                            Escanea este QR con tu teléfono conectado al mismo Wi-Fi de Nueva Viasa para usar su cámara macro trasera como escáner inalámbrico en tiempo real.
                                        </p>
                                        <div class="viasa-sv-mobile-url-row">
                                            <input type="text" id="viasa-sv-mobile-url" class="viasa-light-input" readonly value="" />
                                            <button type="button" class="viasa-light-btn-sec" id="viasa-sv-mobile-copy">Copiar</button>
                                            <button type="button" class="viasa-light-btn-sec" id="viasa-sv-mobile-refresh">Nueva sesión</button>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <!-- TAB CÁMARA LOCAL (QR) -->
                            <div class="viasa-sv-pane" id="viasa-sv-pane-camera" hidden>
                                <div class="viasa-sv-honest-note">
                                    <strong>Nota de enfoque:</strong> La cámara integrada de laptop es ideal para Códigos QR. Para códigos de barras pequeños (EAN-13), usa <strong>Pistola USB</strong> o la pestaña <strong>Celular Escáner</strong>.
                                </div>

                                <div class="viasa-sv-camera-stage">
                                    <video id="viasa-sv-video" playsinline muted autoplay></video>
                                    <div class="viasa-sv-reticle" id="viasa-sv-reticle"></div>
                                    <div class="viasa-sv-camera-error" id="viasa-sv-camera-error" hidden>
                                        <span id="viasa-sv-camera-error-msg">Iniciando cámara...</span>
                                        <button type="button" class="viasa-light-btn-pri" id="viasa-sv-retry-cam">Reintentar cámara</button>
                                    </div>
                                </div>

                                <div class="viasa-sv-camera-controls">
                                    <select id="viasa-sv-camera-select" class="viasa-light-select"></select>
                                    <button type="button" class="viasa-light-btn-pri" id="viasa-sv-capture-now">📸 Capturar y Leer Ahora</button>
                                    <label class="viasa-light-btn-sec" for="viasa-sv-file-input" style="cursor:pointer;">
                                        📁 Subir foto de código
                                        <input type="file" id="viasa-sv-file-input" accept="image/*" hidden />
                                    </label>
                                </div>

                                <div class="viasa-sv-telemetry">
                                    <span id="viasa-sv-engine-label">Motor: ZXing-WASM Offline</span>
                                    <span id="viasa-sv-res-label">Cámara: —</span>
                                    <span id="viasa-sv-frames-label">Fotogramas: 0</span>
                                </div>
                            </div>

                            <!-- TAB IA VISIÓN (SOLO CON GEMINI_API_KEY) -->
                            <div class="viasa-sv-pane" id="viasa-sv-pane-vision" hidden>
                                <div class="viasa-sv-honest-note">
                                    <strong>IA Visión Real (Bajo Demanda):</strong> Identifica envases usando la API configurada únicamente cuando presionas el botón de analizar. No inventa similitudes por color.
                                </div>
                                <div class="viasa-sv-camera-controls">
                                    <button type="button" class="viasa-light-btn-pri" id="viasa-sv-vision-analyze">📸 Capturar y Analizar con IA</button>
                                    <label class="viasa-light-btn-sec" for="viasa-sv-vision-file" style="cursor:pointer;">
                                        📁 Subir foto para IA
                                        <input type="file" id="viasa-sv-vision-file" accept="image/*" hidden />
                                    </label>
                                </div>
                            </div>
                        </div>

                        <div class="viasa-sv-right">
                            <div class="viasa-sv-right-header">Resultado en Tiempo Real</div>
                            <div id="viasa-sv-result-panel" class="viasa-sv-result-panel">
                                <div class="viasa-sv-empty-state">
                                    Esperando código de barras (EAN-13 / EAN-8 / UPC-A / Code-128) o QR real.<br/>
                                    No se mostrarán sugerencias visuales inventadas.
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            document.body.appendChild(overlay);

            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) this.cerrar();
            });
            overlay.querySelector('#viasa-sv-close-btn').addEventListener('click', () => this.cerrar());

            overlay.querySelectorAll('.viasa-sv-tab').forEach((btn) => {
                btn.addEventListener('click', () => this.cambiarTab(btn.dataset.tab));
            });

            const hidInput = overlay.querySelector('#viasa-sv-hid-input');
            const hidBtn = overlay.querySelector('#viasa-sv-hid-submit');
            const submitManual = () => {
                const val = String(hidInput.value || '').trim();
                if (!val) return;
                hidInput.value = '';
                this.procesarCodigoDetectado(val, 'MANUAL_POS', 'hid-modal');
            };
            hidBtn.addEventListener('click', submitManual);
            hidInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    submitManual();
                }
            });

            overlay.querySelector('#viasa-sv-chk-continuous-hid').addEventListener('change', (e) => {
                this._continuousScan = Boolean(e.target.checked);
            });

            overlay.querySelector('#viasa-sv-mobile-copy').addEventListener('click', () => {
                const inp = overlay.querySelector('#viasa-sv-mobile-url');
                if (!inp || !inp.value) return;
                navigator.clipboard?.writeText(inp.value).catch(() => {});
            });
            overlay.querySelector('#viasa-sv-mobile-refresh').addEventListener('click', () => {
                this._mobileSessionId = '';
                this._mobileConnected = false;
                this.iniciarSesionCelularRemoto(true);
            });

            overlay.querySelector('#viasa-sv-retry-cam').addEventListener('click', () => this.iniciarCamara());
            overlay.querySelector('#viasa-sv-camera-select').addEventListener('change', (e) => {
                this._selectedDeviceId = e.target.value;
                this.iniciarCamara();
            });
            overlay.querySelector('#viasa-sv-capture-now').addEventListener('click', () => this.capturarYLeerCodigoAhora());
            overlay.querySelector('#viasa-sv-file-input').addEventListener('change', (e) => {
                const file = e.target.files && e.target.files[0];
                e.target.value = '';
                if (file) this.procesarArchivoDeCodigo(file);
            });

            const btnVisionAnalyze = overlay.querySelector('#viasa-sv-vision-analyze');
            if (btnVisionAnalyze) {
                btnVisionAnalyze.addEventListener('click', () => this.analizarFrameConGemini());
            }
            const fileVision = overlay.querySelector('#viasa-sv-vision-file');
            if (fileVision) {
                fileVision.addEventListener('change', (e) => {
                    const file = e.target.files && e.target.files[0];
                    e.target.value = '';
                    if (file) this.analizarArchivoConGemini(file);
                });
            }
        },

        cambiarTab(tab) {
            if (tab === 'vision' && !this._visionAvailable) tab = 'camera';
            this._activeTab = tab;

            const modal = document.getElementById(MODAL_ID);
            if (!modal) return;

            modal.querySelectorAll('.viasa-sv-tab').forEach((btn) => {
                btn.classList.toggle('active', btn.dataset.tab === tab);
            });
            modal.querySelectorAll('.viasa-sv-pane').forEach((pane) => {
                pane.hidden = pane.id !== `viasa-sv-pane-${tab}`;
            });

            if (tab === 'camera') {
                this.iniciarCamara();
            } else {
                this.detenerCamara();
            }

            if (tab === 'mobile') {
                this.iniciarSesionCelularRemoto(false);
            }
            if (tab === 'hid') {
                setTimeout(() => document.getElementById('viasa-sv-hid-input')?.focus(), 50);
            }
        },

        async iniciarCamara() {
            const video = document.getElementById('viasa-sv-video');
            const errBox = document.getElementById('viasa-sv-camera-error');
            const errMsg = document.getElementById('viasa-sv-camera-error-msg');
            const resLabel = document.getElementById('viasa-sv-res-label');
            if (!video) return;

            this.detenerCamara();
            await this.asegurarMotorZXing();

            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                if (errBox) errBox.hidden = false;
                if (errMsg) errMsg.textContent = 'Sin acceso a getUserMedia en este contexto. Usa Pistola USB, Celular Escáner o Subir foto.';
                return;
            }

            const constraintsList = this._selectedDeviceId
                ? [{ video: { deviceId: { exact: this._selectedDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }, { video: true, audio: false }]
                : [
                    { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
                    { video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
                    { video: true, audio: false }
                ];

            let stream = null;
            let lastErr = null;
            for (const c of constraintsList) {
                try {
                    stream = await navigator.mediaDevices.getUserMedia(c);
                    break;
                } catch (err) {
                    lastErr = err;
                }
            }

            if (!stream) {
                if (errBox) errBox.hidden = false;
                if (errMsg) errMsg.textContent = `Cámara no disponible (${lastErr?.name || 'Error'}). Usa Pistola USB, Celular Escáner o Subir foto.`;
                return;
            }

            if (errBox) errBox.hidden = true;
            this._stream = stream;
            video.srcObject = stream;

            try {
                const track = stream.getVideoTracks()[0];
                if (track && track.applyConstraints && track.getCapabilities) {
                    const caps = track.getCapabilities();
                    if (caps && Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
                        track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
                    }
                }
                await video.play();
            } catch (_) {}

            if (resLabel && video.videoWidth) {
                resLabel.textContent = `Cámara: ${video.videoWidth}×${video.videoHeight}`;
            }

            this._poblarSelectorCamaras();
            this._framesProcessed = 0;

            let busy = false;
            this._scanTimer = setInterval(async () => {
                if (busy || !this._stream || video.readyState < 2 || !video.videoWidth) return;
                busy = true;
                try {
                    this._framesProcessed++;
                    const fl = document.getElementById('viasa-sv-frames-label');
                    if (fl) fl.textContent = `Fotogramas: ${this._framesProcessed}`;
                    if (resLabel && video.videoWidth) resLabel.textContent = `Cámara: ${video.videoWidth}×${video.videoHeight}`;

                    const hit = await this.decodificarFuenteVideo(video, video.videoWidth, video.videoHeight, false);
                    if (hit && hit.code) {
                        this.procesarCodigoDetectado(hit.code, hit.format, 'camera-qr');
                    }
                } finally {
                    busy = false;
                }
            }, SCAN_INTERVAL_MS);
        },

        async _poblarSelectorCamaras() {
            const sel = document.getElementById('viasa-sv-camera-select');
            if (!sel || !navigator.mediaDevices?.enumerateDevices) return;
            try {
                const devices = await navigator.mediaDevices.enumerateDevices();
                const cams = devices.filter((d) => d.kind === 'videoinput');
                sel.innerHTML = cams.map((c, idx) =>
                    `<option value="${escHtml(c.deviceId)}" ${c.deviceId === this._selectedDeviceId ? 'selected' : ''}>${escHtml(c.label || `Cámara ${idx + 1}`)}</option>`
                ).join('');
            } catch (_) {}
        },

        detenerCamara() {
            if (this._scanTimer) {
                clearInterval(this._scanTimer);
                this._scanTimer = null;
            }
            if (this._stream) {
                this._stream.getTracks().forEach((t) => t.stop());
                this._stream = null;
            }
        },

        async decodificarCanvasActual(canvas, ctx) {
            if (window.ZXingWASM && typeof window.ZXingWASM.readBarcodes === 'function') {
                try {
                    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                    const res = await window.ZXingWASM.readBarcodes(imgData, {
                        tryHarder: true,
                        formats: ['EAN-13', 'EAN-8', 'UPC-A', 'UPC-E', 'Code128', 'Code39', 'ITF', 'QRCode'],
                        maxNumberOfSymbols: 2
                    });
                    if (Array.isArray(res) && res.length > 0 && res[0].text) {
                        return { code: String(res[0].text).trim(), format: String(res[0].format || 'BARCODE') };
                    }
                } catch (_) {}
            }
            if (window.jsQR) {
                try {
                    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                    const qr = window.jsQR(imgData.data, canvas.width, canvas.height);
                    if (qr && qr.data) return { code: String(qr.data).trim(), format: 'QR_CODE' };
                } catch (_) {}
            }
            if (window.ZXing && window.ZXing.BrowserMultiFormatReader) {
                try {
                    const reader = new window.ZXing.BrowserMultiFormatReader();
                    const res = await reader.decodeFromImageUrl(canvas.toDataURL('image/png'));
                    if (res && res.getText) return { code: String(res.getText()).trim(), format: 'BARCODE' };
                } catch (_) {}
            }
            return null;
        },

        async decodificarFuenteVideo(source, sw, sh, intensive = false) {
            await this.asegurarMotorZXing();
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d', { willReadFrequently: true });

            const runPass = async (sx, sy, cw, ch, outW, outH, filterCss = 'none', mirrorX = false) => {
                canvas.width = Math.max(120, Math.round(outW));
                canvas.height = Math.max(80, Math.round(outH));
                ctx.save();
                ctx.filter = filterCss;
                if (mirrorX) {
                    ctx.translate(canvas.width, 0);
                    ctx.scale(-1, 1);
                }
                ctx.drawImage(source, sx, sy, cw, ch, 0, 0, canvas.width, canvas.height);
                ctx.restore();
                return await this.decodificarCanvasActual(canvas, ctx);
            };

            // Pasada A: Franja ROI central sin espejar
            let hit = await runPass(sw * 0.125, sh * 0.25, sw * 0.75, sh * 0.5, Math.min(1100, sw * 0.75), Math.min(540, sh * 0.5), 'grayscale(1) contrast(175%)');
            if (hit) return hit;

            // Pasada B: Fotograma completo sin recortar ni espejar
            hit = await runPass(0, 0, sw, sh, Math.min(1280, sw), Math.min(720, sh), 'none');
            if (hit) return hit;

            if (!intensive) return null;

            // Pasadas extra bajo demanda: alto contraste + inversión horizontal
            hit = await runPass(0, 0, sw, sh, Math.min(1280, sw), Math.min(720, sh), 'grayscale(1) contrast(210%)');
            if (hit) return hit;

            return await runPass(0, 0, sw, sh, Math.min(1280, sw), Math.min(720, sh), 'grayscale(1) contrast(185%)', true);
        },

        async capturarYLeerCodigoAhora() {
            const video = document.getElementById('viasa-sv-video');
            if (!video || video.readyState < 2 || !video.videoWidth) return null;
            const hit = await this.decodificarFuenteVideo(video, video.videoWidth, video.videoHeight, true);
            if (hit && hit.code) {
                this.procesarCodigoDetectado(hit.code, hit.format, 'camera-capture');
                return hit;
            }
            this._mostrarSinCodigoDetectadoEnCaptura();
            return null;
        },

        async procesarArchivoDeCodigo(file) {
            await this.asegurarMotorZXing();
            const bitmap = await createImageBitmap(file);
            try {
                const hit = await this.decodificarFuenteVideo(bitmap, bitmap.width, bitmap.height, true);
                if (hit && hit.code) {
                    this.procesarCodigoDetectado(hit.code, hit.format, 'file-upload');
                    return hit;
                }
                this._mostrarSinCodigoDetectadoEnCaptura();
                return null;
            } finally {
                if (typeof bitmap.close === 'function') bitmap.close();
            }
        },

        _mostrarSinCodigoDetectadoEnCaptura() {
            const panel = document.getElementById('viasa-sv-result-panel');
            if (!panel) return;
            panel.innerHTML = `
                <div class="viasa-sv-empty-state">
                    No se detectó ningún código de barras o QR legible en esta imagen.<br/>
                    Sugerencia: para códigos pequeños (EAN-13) usa <strong>Pistola USB</strong> o <strong>Celular Escáner</strong>.
                </div>
            `;
        },

        procesarCodigoDetectado(rawCode, format = 'BARCODE', source = 'scanner') {
            const clean = this.normalizarCodigo(rawCode);
            if (!clean) return { matched: false, code: '' };

            const now = Date.now();
            if (source === 'camera-qr' && clean === this._lastDetectedCode && (now - this._lastDetectedAt) < DEBOUNCE_SAME_CODE_MS) {
                return { matched: false, debounced: true, code: clean };
            }
            this._lastDetectedCode = clean;
            this._lastDetectedAt = now;

            const prod = this.buscarProductoPorCodigo(clean);
            const panel = document.getElementById('viasa-sv-result-panel');

            if (prod) {
                if (this._continuousScan && window.ViasaApp && typeof window.ViasaApp.agregarAlCarrito === 'function') {
                    window.ViasaApp.agregarAlCarrito(prod.id);
                }
                if (window.ViasaPosHidScanner && typeof window.ViasaPosHidScanner.mostrarToastProducto === 'function') {
                    window.ViasaPosHidScanner.mostrarToastProducto(prod, clean, source);
                }
                if (panel) {
                    const usd = obtenerPrecioUsd(prod);
                    const bs = usd * (Number(window.ViasaApp?.tasaBCV) || 1);
                    const sku = prod.sku_interno || prod.sku || prod.codigoSKU || prod.id;
                    panel.innerHTML = `
                        <div class="viasa-sv-match-card">
                            <div class="viasa-sv-match-badge">✓ ${escHtml(format)} • Agregado al Mostrador (+1)</div>
                            <img src="${escHtml(obtenerFotoProducto(prod))}" alt="" class="viasa-sv-match-img" onerror="this.style.display='none'" />
                            <div class="viasa-sv-match-name">${escHtml(prod.nombre || '')}</div>
                            <div class="viasa-sv-match-sku">Código: <strong>${escHtml(clean)}</strong> • SKU: ${escHtml(sku)}</div>
                            <div class="viasa-sv-match-prices">
                                <span class="usd">$${formatoVe(usd)}</span>
                                <span class="bs">Bs. ${formatoVe(bs)}</span>
                            </div>
                        </div>
                    `;
                }
                return { matched: true, product: prod, code: clean, format };
            }

            if (panel) {
                this._renderPanelVincularDesconocido(panel, clean, format);
            }
            return { matched: false, product: null, code: clean, format };
        },

        _renderPanelVincularDesconocido(panel, cleanCode, format) {
            panel.innerHTML = `
                <div class="viasa-sv-unknown-box">
                    <div class="viasa-sv-unknown-title">Código ${escHtml(format)} detectado sin SKU vinculado</div>
                    <div class="viasa-sv-unknown-code">${escHtml(cleanCode)}</div>
                    <div class="viasa-sv-unknown-actions">
                        <input type="text" id="viasa-sv-link-search" class="viasa-light-input" placeholder="Buscar producto PENDIENTE_FISICO..." />
                        <button type="button" class="viasa-light-btn-sec" id="viasa-sv-btn-create-sku">+ Crear nuevo</button>
                    </div>
                    <div class="viasa-sv-link-list" id="viasa-sv-link-list"></div>
                </div>
            `;

            const renderRows = (q) => {
                const prods = Array.isArray(window.ViasaApp?.productos) ? window.ViasaApp.productos : [];
                const term = String(q || '').trim().toLowerCase();
                const sorted = prods.slice().sort((a, b) => {
                    const ap = a?.barcode_estado === 'PENDIENTE_FISICO' ? 0 : 1;
                    const bp = b?.barcode_estado === 'PENDIENTE_FISICO' ? 0 : 1;
                    if (ap !== bp) return ap - bp;
                    return String(a?.nombre || '').localeCompare(String(b?.nombre || ''), 'es');
                });
                const filtered = term
                    ? sorted.filter((p) =>
                        String(p?.nombre || '').toLowerCase().includes(term) ||
                        String(p?.marca || '').toLowerCase().includes(term) ||
                        String(p?.sku_interno || p?.sku || '').toLowerCase().includes(term)
                    ).slice(0, 14)
                    : sorted.slice(0, 12);

                const box = panel.querySelector('#viasa-sv-link-list');
                box.innerHTML = filtered.map((p) => {
                    const sku = p.sku_interno || p.sku || p.codigoSKU || p.id;
                    const badge = p.barcode_estado === 'PENDIENTE_FISICO'
                        ? '<span class="viasa-tag-pend">Pendiente físico</span>'
                        : '';
                    return `
                        <div class="viasa-sv-link-row">
                            <div class="info">
                                <strong>${escHtml(p.nombre || '')}</strong>
                                <small>${escHtml(sku)} ${badge}</small>
                            </div>
                            <div class="btns">
                                <button type="button" class="viasa-light-btn-pri" data-mode="primary" data-id="${escHtml(p.id)}">Principal</button>
                                <button type="button" class="viasa-light-btn-sec" data-mode="alt" data-id="${escHtml(p.id)}">+ Alt</button>
                            </div>
                        </div>
                    `;
                }).join('');

                box.querySelectorAll('button[data-id]').forEach((btn) => {
                    btn.addEventListener('click', async () => {
                        const target = prods.find((p) => String(p.id) === String(btn.dataset.id));
                        if (target && window.ViasaPosHidScanner) {
                            await window.ViasaPosHidScanner.persistirVinculacionSku(target, cleanCode, btn.dataset.mode);
                            this.procesarCodigoDetectado(cleanCode, format, 'linked');
                        }
                    });
                });
            };

            panel.querySelector('#viasa-sv-link-search').addEventListener('input', (ev) => renderRows(ev.target.value));
            panel.querySelector('#viasa-sv-btn-create-sku').addEventListener('click', () => {
                this.cerrar();
                if (window.ViasaApp && typeof window.ViasaApp.abrirModalPOSAgregarProductoRubro === 'function') {
                    window.ViasaApp.abrirModalPOSAgregarProductoRubro('producto', null, cleanCode);
                }
            });
            renderRows('');
        },

        // ====================================================================
        // CELULAR ESCÁNER REMOTO (SESIÓN + QR + POLLING + WEBSOCKET EN VIVO)
        // ====================================================================
        async iniciarSesionCelularRemoto(forceNew = false) {
            try {
                const payload = forceNew ? {} : { sessionId: this._mobileSessionId || undefined };
                const res = await fetch('/api/v1/scanner/session', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const data = await res.json();
                if (!res.ok || !data.ok) return null;

                this._mobileSessionId = data.sessionId;
                this._mobileSessionData = data;
                this._mobileConnected = Boolean(data.connected);
                try { sessionStorage.setItem('viasa_remote_scanner_sid', data.sessionId); } catch (_) {}

                const qrImg = document.getElementById('viasa-sv-mobile-qr-img');
                const urlInp = document.getElementById('viasa-sv-mobile-url');
                if (qrImg) qrImg.src = data.qrSvgUrl;
                if (urlInp) urlInp.value = data.mobileUrl;
                this._actualizarEstadoCelularUI();
                this._iniciarPollingCelularRespaldo();
                return data;
            } catch (_) {
                return null;
            }
        },

        _actualizarEstadoCelularUI() {
            const st = document.getElementById('viasa-sv-mobile-status');
            if (!st) return;
            if (this._mobileConnected) {
                st.className = 'viasa-sv-mobile-status connected';
                st.textContent = '✓ Celular conectado en vivo';
            } else {
                st.className = 'viasa-sv-mobile-status waiting';
                st.textContent = '⏳ Esperando conexión del celular...';
            }
        },

        _iniciarPollingCelularRespaldo() {
            if (this._mobilePollTimer) clearInterval(this._mobilePollTimer);
            this._mobilePollTimer = setInterval(async () => {
                if (!this._mobileSessionId) return;
                try {
                    const res = await fetch(`/api/v1/scanner/session/${encodeURIComponent(this._mobileSessionId)}?since=${this._lastRemoteEventTs}`);
                    if (!res.ok) return;
                    const data = await res.json();
                    if (data.connected && !this._mobileConnected) {
                        this._mobileConnected = true;
                        this._actualizarEstadoCelularUI();
                    }
                    if (Array.isArray(data.events)) {
                        for (const ev of data.events) {
                            this.recibirEventoCelularRemoto({
                                type: 'REMOTE_SCANNER_CODE',
                                sessionId: data.sessionId,
                                eventId: ev.eventId,
                                code: ev.code,
                                format: ev.format,
                                source: 'mobile-scanner',
                                ts: ev.ts
                            });
                        }
                    }
                } catch (_) {}
            }, 3000);
        },

        recibirEventoCelularRemoto(msg) {
            if (!msg || !msg.type) return;
            if (this._mobileSessionId && msg.sessionId && msg.sessionId !== this._mobileSessionId) return;

            if (msg.type === 'REMOTE_SCANNER_CONNECTED') {
                this._mobileConnected = true;
                this._actualizarEstadoCelularUI();
                return;
            }

            if (msg.type === 'REMOTE_SCANNER_CODE') {
                if (msg.eventId && this._handledEventIds.has(msg.eventId)) return;
                if (msg.eventId) {
                    this._handledEventIds.add(msg.eventId);
                    if (this._handledEventIds.size > 200) this._handledEventIds.clear();
                }
                if (msg.ts && Number(msg.ts) > this._lastRemoteEventTs) {
                    this._lastRemoteEventTs = Number(msg.ts);
                }
                this._mobileConnected = true;
                this._actualizarEstadoCelularUI();

                const cleanCode = String(msg.code || '').trim();
                if (!cleanCode) return;

                const modalOpen = Boolean(document.getElementById(MODAL_ID));
                if (modalOpen) {
                    this.procesarCodigoDetectado(cleanCode, msg.format || 'MOBILE', 'mobile-scanner');
                } else if (window.ViasaPosHidScanner && typeof window.ViasaPosHidScanner.handleScannedCode === 'function') {
                    window.ViasaPosHidScanner.handleScannedCode(cleanCode, 'mobile-scanner');
                }
            }
        },

        // ====================================================================
        // IA VISIÓN REAL (GEMINI BAJO DEMANDA — SOLO CON CLAVE CONFIGURADA)
        // ====================================================================
        async analizarArchivoConGemini(file) {
            const reader = new FileReader();
            reader.onload = async () => {
                await this._ejecutarGeminiVision(String(reader.result || ''));
            };
            reader.readAsDataURL(file);
        },

        async analizarFrameConGemini() {
            const video = document.getElementById('viasa-sv-video');
            if (!video || video.readyState < 2 || !video.videoWidth) return;
            const canvas = document.createElement('canvas');
            canvas.width = Math.min(960, video.videoWidth);
            canvas.height = Math.min(720, video.videoHeight);
            canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
            await this._ejecutarGeminiVision(canvas.toDataURL('image/jpeg', 0.85));
        },

        async _ejecutarGeminiVision(imageBase64) {
            const panel = document.getElementById('viasa-sv-result-panel');
            if (!panel) return;
            panel.innerHTML = `<div class="viasa-sv-empty-state">Consultando IA Visión real bajo demanda...</div>`;
            const prods = Array.isArray(window.ViasaApp?.productos) ? window.ViasaApp.productos : [];
            const catalog = prods.slice(0, 350).map((p) => ({
                sku: p.sku_interno || p.sku || p.codigoSKU || p.id,
                nombre: p.nombre || '',
                marca: p.marca || ''
            }));

            try {
                const res = await fetch('/api/v1/vision/identify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ imageBase64, catalog })
                });
                const data = await res.json();
                if (!data.ok || !Array.isArray(data.matches) || data.matches.length === 0) {
                    panel.innerHTML = `<div class="viasa-sv-empty-state">${escHtml(data.error || 'Sin coincidencia confirmada en el catálogo.')}</div>`;
                    return;
                }
                const matchedProds = data.matches
                    .map((sku) => prods.find((p) => (p.sku_interno || p.sku || p.codigoSKU || p.id) === sku))
                    .filter(Boolean);

                if (matchedProds.length === 0) {
                    panel.innerHTML = `<div class="viasa-sv-empty-state">Producto detectado (${escHtml(data.detectedName || '—')}), sin SKU exacto en inventario.</div>`;
                    return;
                }

                panel.innerHTML = matchedProds.map((p) => {
                    const usd = obtenerPrecioUsd(p);
                    return `
                        <div class="viasa-sv-match-card">
                            <div class="viasa-sv-match-badge">✓ Identificado vía IA Real</div>
                            <img src="${escHtml(obtenerFotoProducto(p))}" alt="" class="viasa-sv-match-img" onerror="this.style.display='none'" />
                            <div class="viasa-sv-match-name">${escHtml(p.nombre || '')}</div>
                            <div class="viasa-sv-match-prices"><span class="usd">$${formatoVe(usd)}</span></div>
                            <button type="button" class="viasa-light-btn-pri" onclick="ViasaApp.agregarAlCarrito('${escHtml(p.id)}')">+ Agregar al Mostrador</button>
                        </div>
                    `;
                }).join('');
            } catch (err) {
                panel.innerHTML = `<div class="viasa-sv-empty-state">Error consultando IA Visión: ${escHtml(err.message)}</div>`;
            }
        }
    };

    window.ViasaPosVisionEngine = ViasaPosVisionEngine;
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => ViasaPosVisionEngine.init());
    } else {
        setTimeout(() => ViasaPosVisionEngine.init(), 150);
    }
})();
