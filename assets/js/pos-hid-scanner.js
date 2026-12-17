(function () {
    'use strict';

    /**
     * ============================================================================
     * VIASA SYSTEM V1.5 - MOTOR GLOBAL DE PISTOLA LÁSER HID + BANNER VINCULADOR
     * ============================================================================
     * - Escucha global sin abrir modales (>= 6 caracteres, ráfaga < 50 ms + Enter)
     * - Cero interferencia cuando el operador escribe manualmente en formularios
     * - Soporte EAN-13, EAN-8, UPC-A <-> EAN-13 (0 inicial), alternativos, QR y SKU
     * - Banner inmediato para vincular códigos desconocidos a SKUs PENDIENTE_FISICO
     */

    const HID_MAX_AVG_INTERVAL_MS = 50;
    const HID_BURST_BREAK_MS = 120;
    const HID_MIN_LENGTH = 6;
    const TOAST_TTL_MS = 3800;

    let initialized = false;
    let buffer = '';
    let burstStartTs = 0;
    let lastKeyTs = 0;
    let lastProcessedCode = '';
    let lastProcessedTs = 0;
    let toastTimer = null;

    function normalizarCodigo(rawQuery) {
        if (!rawQuery) return '';
        let query = String(rawQuery).trim();
        if (!query) return '';

        if (query.startsWith('{') && query.endsWith('}')) {
            try {
                const parsed = JSON.parse(query);
                query = parsed.ean || parsed.codigo_barras || parsed.codigoBarras || parsed.barcode || parsed.sku || parsed.sku_interno || parsed.id || query;
            } catch (_) {}
        } else if (/^https?:\/\//i.test(query)) {
            try {
                const u = new URL(query);
                const paramCode = u.searchParams.get('ean') || u.searchParams.get('code') || u.searchParams.get('sku');
                if (paramCode) query = paramCode;
            } catch (_) {}
        } else if (query.includes('|')) {
            const parts = query.split('|').map((s) => s.trim());
            const skuTagged = parts.find((p) => /^SKU:/i.test(p));
            const eanPart = parts.find((p) => /^\d{8,14}$/.test(p));
            const skuPart = parts.find((p) => /^(VIV|PNV|PRD)-[A-Z0-9-]+$/i.test(p) || /^NV-\d+$/i.test(p));
            if (skuTagged) query = skuTagged.replace(/^SKU:/i, '').trim();
            else if (eanPart) query = eanPart;
            else if (skuPart) query = skuPart;
            else if (parts[1]) query = parts[1];
            else if (parts[0]) query = parts[0];
        }

        return String(query).trim();
    }

    function coincideCodigoExactoProducto(p, rawCode) {
        if (!p || !rawCode) return false;
        const clean = normalizarCodigo(rawCode);
        const qCompact = clean.replace(/[\s-]+/g, '');
        const qLow = clean.toLowerCase();
        if (!qCompact) return false;

        const isNum = /^\d+$/.test(qCompact);
        const qNoLeadingZero = isNum ? qCompact.replace(/^0+/, '') : '';

        const pool = [
            p.codigoBarras,
            p.codigo_barras,
            p.barcode,
            p.codigo_qr,
            p.sku,
            p.sku_interno,
            p.codigoSKU
        ];
        if (Array.isArray(p.codigos_barras_alternativos)) {
            pool.push(...p.codigos_barras_alternativos);
        }

        for (const item of pool) {
            if (!item) continue;
            const c = normalizarCodigo(item).replace(/[\s-]+/g, '');
            if (!c) continue;
            if (c === qCompact || c.toLowerCase() === qLow) return true;
            if (isNum && /^\d+$/.test(c) && (c.length === 12 || c.length === 13) && (qCompact.length === 12 || qCompact.length === 13)) {
                if (c.replace(/^0+/, '') === qNoLeadingZero) return true;
            }
        }
        return false;
    }

    function buscarProducto(rawCode) {
        const productos = Array.isArray(window.ViasaApp?.productos) ? window.ViasaApp.productos : [];
        if (productos.length === 0) return null;
        return productos.find((p) => coincideCodigoExactoProducto(p, rawCode)) || null;
    }

    function playBeep(ok = true) {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            if (ok) {
                osc.frequency.setValueAtTime(1880, ctx.currentTime);
                gain.gain.setValueAtTime(0.08, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start();
                osc.stop(ctx.currentTime + 0.1);
            } else {
                osc.frequency.setValueAtTime(520, ctx.currentTime);
                osc.frequency.setValueAtTime(370, ctx.currentTime + 0.08);
                gain.gain.setValueAtTime(0.07, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start();
                osc.stop(ctx.currentTime + 0.18);
            }
        } catch (_) {}
    }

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

    function mostrarToastProducto(prod, rawCode, sourceLabel) {
        const old = document.getElementById('viasa-hid-toast');
        if (old) old.remove();
        if (toastTimer) clearTimeout(toastTimer);

        const tasa = Number(window.ViasaApp?.tasaBCV) || 1;
        const usd = obtenerPrecioUsd(prod);
        const bs = usd * tasa;
        const imgUrl = obtenerFotoProducto(prod);
        const sku = prod.sku_interno || prod.sku || prod.codigoSKU || '';
        const origen = sourceLabel === 'mobile-scanner' ? '📱 Celular Escáner' : '🔫 Pistola HID';

        const el = document.createElement('div');
        el.id = 'viasa-hid-toast';
        el.className = 'viasa-hid-toast';
        el.innerHTML = `
            <img src="${escHtml(imgUrl)}" alt="" class="viasa-hid-toast-img" onerror="this.style.display='none'" />
            <div class="viasa-hid-toast-info">
                <div class="viasa-hid-toast-badge">${escHtml(origen)} • +1 al Mostrador</div>
                <div class="viasa-hid-toast-title">${escHtml(prod.nombre || 'Producto')}</div>
                <div class="viasa-hid-toast-meta">
                    <span class="usd">$${formatoVe(usd)}</span>
                    <span class="bs">Bs. ${formatoVe(bs)}</span>
                    <span class="code">${escHtml(rawCode || sku)}</span>
                </div>
            </div>
        `;
        document.body.appendChild(el);
        toastTimer = setTimeout(() => {
            if (el && el.parentNode) el.remove();
        }, TOAST_TTL_MS);
    }

    function cerrarPanelDesconocido() {
        const panel = document.getElementById('viasa-hid-unknown-panel');
        if (panel) panel.remove();
    }

    async function persistirVinculacionSku(prod, cleanCode, mode) {
        const app = window.ViasaApp;
        if (!prod || !cleanCode) return;

        if (mode === 'alt') {
            const alts = Array.isArray(prod.codigos_barras_alternativos) ? prod.codigos_barras_alternativos.slice() : [];
            if (!alts.includes(cleanCode) && prod.codigo_barras !== cleanCode && prod.codigoBarras !== cleanCode) {
                alts.push(cleanCode);
            }
            prod.codigos_barras_alternativos = alts;
            if (!prod.codigo_barras && !prod.codigoBarras) {
                prod.codigo_barras = cleanCode;
                prod.codigoBarras = cleanCode;
                prod.barcode = cleanCode;
            }
        } else {
            prod.codigo_barras = cleanCode;
            prod.codigoBarras = cleanCode;
            prod.barcode = cleanCode;
        }

        if (/^\d{8}$/.test(cleanCode)) prod.barcode_formato = 'EAN8';
        else if (/^\d{12}$/.test(cleanCode)) prod.barcode_formato = 'UPCA';
        else if (/^\d{13}$/.test(cleanCode)) prod.barcode_formato = 'EAN13';
        prod.barcode_estado = 'VERIFICADO_FABRICA';

        if (window.ViasaStorage && typeof window.ViasaStorage.guardarRegistro === 'function') {
            try { await window.ViasaStorage.guardarRegistro('productos', prod); } catch (_) {}
        }
        if (window.ViasaCloudSync && typeof window.ViasaCloudSync.encolarCambio === 'function') {
            try {
                window.ViasaCloudSync.encolarCambio('productos', 'UPSERT', prod);
                window.ViasaCloudSync.pushInmediato && window.ViasaCloudSync.pushInmediato();
            } catch (_) {}
        }

        if (app) {
            if (typeof app.agregarAlCarrito === 'function') app.agregarAlCarrito(prod.id);
            if (typeof app.renderPOSProducts === 'function') app.renderPOSProducts();
        }
        playBeep(true);
        cerrarPanelDesconocido();
        mostrarToastProducto(prod, cleanCode, 'hid-gun');
    }

    function mostrarPanelCodigoDesconocido(cleanCode, sourceLabel) {
        cerrarPanelDesconocido();
        const app = window.ViasaApp;
        const productos = Array.isArray(app?.productos) ? app.productos : [];

        const panel = document.createElement('div');
        panel.id = 'viasa-hid-unknown-panel';
        panel.className = 'viasa-hid-unknown-panel';

        const renderLista = (q) => {
            const term = String(q || '').trim().toLowerCase();
            const sorted = productos.slice().sort((a, b) => {
                const aPend = a?.barcode_estado === 'PENDIENTE_FISICO' ? 0 : 1;
                const bPend = b?.barcode_estado === 'PENDIENTE_FISICO' ? 0 : 1;
                if (aPend !== bPend) return aPend - bPend;
                return String(a?.nombre || '').localeCompare(String(b?.nombre || ''), 'es');
            });
            const matches = term
                ? sorted.filter((p) =>
                    String(p?.nombre || '').toLowerCase().includes(term) ||
                    String(p?.marca || '').toLowerCase().includes(term) ||
                    String(p?.sku_interno || p?.sku || '').toLowerCase().includes(term)
                ).slice(0, 18)
                : sorted.slice(0, 14);

            const listEl = panel.querySelector('#viasa-hid-unknown-list');
            if (!listEl) return;
            if (matches.length === 0) {
                listEl.innerHTML = `<div class="viasa-hid-unknown-empty">Sin SKUs coincidentes para "${escHtml(q)}".</div>`;
                return;
            }
            listEl.innerHTML = matches.map((p) => {
                const sku = p.sku_interno || p.sku || p.codigoSKU || p.id;
                const pendingTag = p.barcode_estado === 'PENDIENTE_FISICO'
                    ? '<span class="tag-pend">Pendiente</span>'
                    : (p.codigo_barras ? `<span class="tag-has">${escHtml(p.codigo_barras)}</span>` : '');
                return `
                    <div class="viasa-hid-unknown-row">
                        <img src="${escHtml(obtenerFotoProducto(p))}" alt="" onerror="this.style.display='none'" />
                        <div class="info">
                            <div class="name">${escHtml(p.nombre || '')}</div>
                            <div class="sub">${escHtml(sku)} ${pendingTag}</div>
                        </div>
                        <div class="actions">
                            <button type="button" class="btn-link-main" data-id="${escHtml(p.id)}">Principal</button>
                            <button type="button" class="btn-link-alt" data-id="${escHtml(p.id)}">+ Alt</button>
                        </div>
                    </div>
                `;
            }).join('');

            listEl.querySelectorAll('.btn-link-main').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const target = productos.find((item) => String(item.id) === String(btn.dataset.id));
                    if (target) persistirVinculacionSku(target, cleanCode, 'primary');
                });
            });
            listEl.querySelectorAll('.btn-link-alt').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const target = productos.find((item) => String(item.id) === String(btn.dataset.id));
                    if (target) persistirVinculacionSku(target, cleanCode, 'alt');
                });
            });
        };

        const origen = sourceLabel === 'mobile-scanner' ? 'Celular Escáner' : 'Pistola HID';
        panel.innerHTML = `
            <div class="viasa-hid-unknown-head">
                <div>
                    <div class="title">⚠️ Código no vinculado (${escHtml(origen)})</div>
                    <div class="code-line">Leído: <strong id="viasa-hid-unknown-code">${escHtml(cleanCode)}</strong></div>
                </div>
                <button type="button" class="btn-close" id="viasa-hid-unknown-close" aria-label="Cerrar">✕</button>
            </div>
            <div class="viasa-hid-unknown-controls">
                <input type="text" id="viasa-hid-unknown-search" placeholder="Buscar producto PENDIENTE_FISICO o SKU..." />
                <button type="button" id="viasa-hid-unknown-create" class="btn-create">+ Crear nuevo</button>
            </div>
            <div class="viasa-hid-unknown-list" id="viasa-hid-unknown-list"></div>
        `;
        document.body.appendChild(panel);

        panel.querySelector('#viasa-hid-unknown-close').addEventListener('click', cerrarPanelDesconocido);
        panel.querySelector('#viasa-hid-unknown-search').addEventListener('input', (ev) => renderLista(ev.target.value));
        panel.querySelector('#viasa-hid-unknown-create').addEventListener('click', () => {
            cerrarPanelDesconocido();
            if (app && typeof app.abrirModalPOSAgregarProductoRubro === 'function') {
                app.abrirModalPOSAgregarProductoRubro('producto', null, cleanCode);
            }
        });
        renderLista('');
    }

    function estaVistaPosActiva() {
        const viewPos = document.getElementById('view-pos');
        if (viewPos && viewPos.classList.contains('active')) return true;
        const grid = document.getElementById('pos-products-grid') || document.getElementById('pos-grid');
        if (grid && grid.offsetParent !== null) return true;
        return false;
    }

    function handleScannedCode(rawCode, source = 'hid-gun') {
        const cleanCode = normalizarCodigo(rawCode);
        if (!cleanCode) return { matched: false, code: '' };

        const now = Date.now();
        if (cleanCode === lastProcessedCode && (now - lastProcessedTs) < 450) {
            return { matched: false, duplicate: true, code: cleanCode };
        }
        lastProcessedCode = cleanCode;
        lastProcessedTs = now;

        const modalAdd = document.getElementById('modal-pos-agregar-producto-rubro');
        if (modalAdd && modalAdd.classList.contains('active')) {
            const inputBarcode = document.getElementById('pos-prod-barcode');
            if (inputBarcode) {
                inputBarcode.value = cleanCode;
                inputBarcode.dispatchEvent(new Event('input', { bubbles: true }));
                playBeep(true);
                return { matched: true, linkedToInput: true, code: cleanCode };
            }
        }

        const prod = buscarProducto(cleanCode);
        if (prod) {
            playBeep(true);
            if (window.ViasaApp && typeof window.ViasaApp.agregarAlCarrito === 'function') {
                window.ViasaApp.agregarAlCarrito(prod.id);
            }
            mostrarToastProducto(prod, cleanCode, source);
            cerrarPanelDesconocido();
            return { matched: true, product: prod, code: cleanCode };
        }

        playBeep(false);
        mostrarPanelCodigoDesconocido(cleanCode, source);
        return { matched: false, product: null, code: cleanCode };
    }

    function init() {
        if (initialized) return;
        initialized = true;

        window.addEventListener('keydown', (e) => {
            const modalAddOpen = Boolean(document.getElementById('modal-pos-agregar-producto-rubro')?.classList.contains('active'));
            const visionOpen = Boolean(document.getElementById('pos-vision-modal'));
            if (!estaVistaPosActiva() && !modalAddOpen && !visionOpen) return;

            const activeEl = document.activeElement;
            const activeTag = activeEl ? activeEl.tagName.toUpperCase() : '';
            const activeId = activeEl ? activeEl.id : '';
            const isEditableField = (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT' || activeEl?.isContentEditable);
            const isScannerFriendlyInput = activeId === 'pos-search' || activeId === 'pos-prod-barcode' || activeId === 'pos-quick-barcode' || activeId === 'pos-vision-manual-input';
            const now = Date.now();

            if (e.key === 'Enter') {
                const charCount = buffer.length;
                const avgGap = charCount > 1 ? ((lastKeyTs - burstStartTs) / (charCount - 1)) : 999;
                const finalGap = now - lastKeyTs;
                if (charCount >= HID_MIN_LENGTH && avgGap < HID_MAX_AVG_INTERVAL_MS && finalGap < 200) {
                    const scanned = buffer;
                    buffer = '';
                    burstStartTs = 0;
                    lastKeyTs = 0;

                    if (!isEditableField || isScannerFriendlyInput) {
                        e.preventDefault();
                        e.stopPropagation();
                        if (activeId === 'pos-search' && activeEl) {
                            activeEl.value = '';
                            if (window.ViasaApp && typeof window.ViasaApp.filtrarProductosPOS === 'function') {
                                window.ViasaApp.filtrarProductosPOS('');
                            }
                        }
                        handleScannedCode(scanned, 'hid-gun');
                        return;
                    }
                }
                buffer = '';
                burstStartTs = 0;
                lastKeyTs = 0;
                return;
            }

            if (e.key && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
                const isAllowedChar = /^[a-zA-Z0-9\-_.|:/]$/.test(e.key);
                if (!isAllowedChar) {
                    buffer = '';
                    burstStartTs = 0;
                    lastKeyTs = 0;
                    return;
                }

                // Si escribe normalmente en un input de edición que NO sea de escaneo, no interceptar
                if (isEditableField && !isScannerFriendlyInput) {
                    buffer = '';
                    burstStartTs = 0;
                    lastKeyTs = 0;
                    return;
                }

                const diff = lastKeyTs > 0 ? (now - lastKeyTs) : 0;
                if (lastKeyTs === 0 || diff >= HID_BURST_BREAK_MS) {
                    // Inicio de una posible ráfaga HID nueva
                    buffer = e.key;
                    burstStartTs = now;
                } else {
                    buffer += e.key;
                }
                lastKeyTs = now;
            }
        }, true);
    }

    window.ViasaPosHidScanner = {
        init,
        normalizarCodigo,
        coincideCodigoExactoProducto,
        buscarProducto,
        handleScannedCode,
        persistirVinculacionSku,
        cerrarPanelDesconocido,
        mostrarToastProducto,
        mostrarPanelCodigoDesconocido,
        estaVistaPosActiva
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => init());
    } else {
        setTimeout(() => init(), 100);
    }
})();
