/**
 * ==============================================================================
 * VIASA SYSTEM V1.5 - MOTOR DE VÍVERES, FAMILIAS, AJUSTE RÁPIDO Y EXCEL/CSV
 * Panadería y Pastelería Nueva Viasa, C.A. - RIF: J-31163165-8
 * ==============================================================================
 */
(function (window) {
    'use strict';

    function r2(n) {
        const v = Number(n);
        return Number.isFinite(v) ? Math.round((v + Number.EPSILON) * 100) / 100 : 0;
    }

    function escHtml(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    const ORIGIN_LABELS = {
        todos: 'Todos',
        panv: 'PANV — Productos Autóctonos Nueva Viasa',
        panaderia: 'Panadería',
        cafetin: 'Cafetín',
        viveres: 'Víveres',
        charcuteria: 'Charcutería',
        pasteleria: 'Pastelería',
        heladeria: 'Heladería'
    };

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
        if (/^759311631/i.test(s) || /^759123400/i.test(s) || /^7598000/i.test(s) || /^75910010020/i.test(s) || /^759\d{4}$/.test(s)) {
            return true;
        }
        return !validarGS1(s);
    }

    function resolverOrigenProducto(p) {
        if (!p) return 'panaderia';
        const o = String(p.origen || '').toLowerCase().trim();
        const cat = String(p.categoria || '').toLowerCase().trim();
        const sku = String(p.sku_interno || p.sku || '').toUpperCase();
        const id = String(p.id || '').toUpperCase();
        const fam = String(p.familia_id || '').toLowerCase();
        const nom = String(p.nombre || '').toLowerCase();

        // Normalizar alias históricos de "Víveres" / "Víveres y Abarrotes"
        if (o === 'víveres' || o === 'viveres y abarrotes' || o === 'víveres y abarrotes') {
            return 'viveres';
        }

        // Respetar selección manual explícita del usuario en cualquiera de las 7 secciones comerciales
        if (p.origen_manual === true && ['panv', 'panaderia', 'cafetin', 'viveres', 'charcuteria', 'pasteleria', 'heladeria'].includes(o)) {
            return o;
        }

        // 0. PANV (Productos Autóctonos Nueva Viasa)
        if (o === 'panv' || o === 'productos nueva viasa' || id.startsWith('PNV-') || sku.startsWith('PNV-') || p.envasadoViasa === true) {
            return 'panv';
        }

        // 1. Charcutería (Quesos, jamones, embutidos, huevos, masas refrigeradas, yogurt)
        if (o === 'charcuteria' || cat === 'cat_charcuteria' || fam === 'fam_charcuteria_refrigerados' || sku.startsWith('VIV-F06-')) {
            return 'charcuteria';
        }

        // 2. Heladería (Paletas, barras, conos, vasitos, tinas, hielo)
        if (o === 'heladeria' || cat === 'cat_heladeria' || fam === 'fam_heladeria_congelados' || sku.startsWith('VIV-F07-')) {
            return 'heladeria';
        }

        // 3. Pastelería (Tortas, postres, galletería propia, catalinas)
        if (
            o === 'pasteleria' ||
            cat === 'cat_pasteleria' ||
            cat === 'pastelería exclusiva' ||
            cat === 'pasteleria exclusiva' ||
            id === 'PRD-008' || id === 'PRD-009' || id === 'PRD-015' || id === 'PRD-016' ||
            /^catalinas\b/i.test(nom)
        ) {
            return 'pasteleria';
        }

        // 4. Cafetín
        if (
            o === 'cafetin' ||
            String(p.destino || '').toLowerCase() === 'cafetin' ||
            cat === 'cat_cafeteria' ||
            cat === 'bocados y cafetín' ||
            cat === 'bocados y cafetin'
        ) {
            return 'cafetin';
        }

        // 5. Víveres y Abarrotes
        if (sku.startsWith('VIV-') || id.startsWith('VIV-') || Boolean(p.familia_id) || o === 'viveres') {
            return 'viveres';
        }
        if (cat === 'cat_viveres' && id !== 'PRD-013' && !p.produccionPropia) {
            return 'viveres';
        }

        // 6. Panadería / Producción Propia
        return 'panaderia';
    }

    const ViasaViveresEngine = {
        _syncDone: false,
        _bulkDraft: new Map(),
        _bulkFamilia: 'todas',
        _bulkQuery: '',
        _bulkPage: 1,

        getFamilias() {
            return Array.isArray(window.VIASA_VIVERES_FAMILIAS) ? window.VIASA_VIVERES_FAMILIAS : [];
        },

        getSeedProductos() {
            return Array.isArray(window.VIASA_VIVERES_SEED) ? window.VIASA_VIVERES_SEED : [];
        },

        resolverOrigen(p) {
            return resolverOrigenProducto(p);
        },

        /**
         * Carga idempotente del Catálogo Maestro Real (~309 SKUs) por sku_interno
         */
        async sincronizarCatalogoBase({ forceReset = false, silent = true } = {}) {
            const seedList = this.getSeedProductos();
            if (!seedList.length || !window.ViasaApp) return { added: 0, updated: 0, total: 0 };

            if (!Array.isArray(window.ViasaApp.productos)) {
                window.ViasaApp.productos = [];
            }

            // Asegurar categorías base activas
            if (Array.isArray(window.ViasaApp.categorias)) {
                const ensureCats = [
                    { id: 'cat_viveres', nombre: 'Víveres y Despensa', icono: 'fa-basket-shopping', color: '#10b981', activo: true },
                    { id: 'cat_charcuteria', nombre: 'Charcutería y Lácteos', icono: 'fa-cheese', color: '#b45309', activo: true },
                    { id: 'cat_heladeria', nombre: 'Heladería y Congelados', icono: 'fa-ice-cream', color: '#0284c7', activo: true }
                ];
                ensureCats.forEach(ec => {
                    if (!window.ViasaApp.categorias.some(c => c.id === ec.id)) {
                        window.ViasaApp.categorias.push(ec);
                    }
                });
            }

            // Normalizar origen en productos existentes y sanear precios en 0 contaminados por PNV
            const seedBySkuCheck = new Map(seedList.map(s => [String(s.sku_interno || '').trim().toUpperCase(), s]));
            const seedByIdCheck = new Map(seedList.map(s => [String(s.id || '').trim().toUpperCase(), s]));
            let healedExisting = 0;

            window.ViasaApp.productos.forEach((p) => {
                if (!p) return;
                const sMatch = seedBySkuCheck.get(String(p.sku_interno || p.sku || '').trim().toUpperCase())
                    || seedByIdCheck.get(String(p.id || '').trim().toUpperCase());
                if (sMatch) {
                    const pCur = Number(p.precio_sugerido_usd ?? p.precioUSD ?? p.precio_usd ?? p.pvp_usd ?? p.price_usd ?? p.price ?? 0) || 0;
                    if (pCur <= 0 && sMatch.precio_sugerido_usd > 0) {
                        p.precio_sugerido_usd = sMatch.precio_sugerido_usd;
                        p.precioUSD = sMatch.precioUSD;
                        p.precioBs = r2(sMatch.precio_sugerido_usd * (Number(window.ViasaApp.tasaBCV) || 36.85));
                        healedExisting++;
                    }
                    const cCur = Number(p.costo_usd ?? p.costoUSD ?? 0) || 0;
                    if (cCur <= 0 && sMatch.costo_usd > 0) {
                        p.costo_usd = sMatch.costo_usd;
                        p.costoUSD = sMatch.costoUSD;
                    }
                    if (p.produccionPropia && p.origen === 'Productos Nueva Viasa') {
                        delete p.produccionPropia;
                        delete p.envasadoViasa;
                        if ((Number(p.stock) || 0) <= 0 && sMatch.stock_actual > 0) {
                            p.stock = sMatch.stock_actual;
                            p.stock_actual = sMatch.stock_actual;
                        }
                        p.categoria = sMatch.categoria;
                        p.origen = sMatch.origen;
                        healedExisting++;
                    }
                }
                p.origen = resolverOrigenProducto(p);
                if (!p.sku_interno && p.sku) p.sku_interno = p.sku;
                if (p.imagen && String(p.imagen).startsWith('data:image/')) {
                    if (p.imagen_url) p.imagen = p.imagen_url;
                }
                // Purgar códigos ficticios / RIF / 7 dígitos en memoria e IndexedDB
                const rawBc = String(p.codigo_barras || p.codigoBarras || p.barcode || '').trim();
                if (rawBc && esCodigoFicticio(rawBc)) {
                    p.codigo_barras = '';
                    p.codigoBarras = '';
                    p.barcode = '';
                    healedExisting++;
                }
                if (Array.isArray(p.codigos_barras_alternativos)) {
                    p.codigos_barras_alternativos = p.codigos_barras_alternativos.filter(c => c && !esCodigoFicticio(c));
                } else {
                    p.codigos_barras_alternativos = [];
                }
                const cleanBcNow = String(p.codigo_barras || p.codigoBarras || p.barcode || '').trim();
                if (!cleanBcNow && !p.barcode_estado) {
                    p.barcode_estado = (['panaderia', 'pasteleria', 'cafetin'].includes(p.origen) && p.id !== 'PRD-012') ? 'INTERNO_POS' : 'PENDIENTE_FISICO';
                    p.barcode_formato = p.barcode_estado === 'INTERNO_POS' ? 'QR_INTERNO' : 'CODE128';
                }
            });

            const bySku = new Map();
            const byId = new Map();
            window.ViasaApp.productos.forEach((p, idx) => {
                if (!p) return;
                const s = String(p.sku_interno || p.sku || '').trim().toUpperCase();
                if (s) bySku.set(s, idx);
                if (p.id) byId.set(String(p.id).trim().toUpperCase(), idx);
            });

            const tasa = Number(window.ViasaApp.tasaBCV) || 36.85;
            let added = 0;
            let updated = 0;

            for (const sItem of seedList) {
                const keySku = String(sItem.sku_interno).trim().toUpperCase();
                const keyId = String(sItem.id).trim().toUpperCase();
                const existingIdx = bySku.has(keySku) ? bySku.get(keySku) : (byId.has(keyId) ? byId.get(keyId) : -1);

                if (existingIdx === -1) {
                    const nuevo = Object.assign({}, sItem, {
                        precioBs: r2(sItem.precioUSD * tasa),
                        actualizadoEn: new Date().toISOString(),
                        sucursalId: 'SEDE-PRINCIPAL',
                        syncStatus: 'synced'
                    });
                    window.ViasaApp.productos.push(nuevo);
                    bySku.set(keySku, window.ViasaApp.productos.length - 1);
                    added++;
                } else if (forceReset) {
                    const cur = window.ViasaApp.productos[existingIdx];
                    window.ViasaApp.productos[existingIdx] = Object.assign({}, cur, sItem, {
                        precioBs: r2(sItem.precioUSD * tasa),
                        actualizadoEn: new Date().toISOString()
                    });
                    updated++;
                } else {
                    // Enriquecimiento no destructivo: preserva precio, stock, barcode e imagen editados
                    const cur = window.ViasaApp.productos[existingIdx];
                    let mod = false;
                    const resolvedSeedPrice = Number(sItem.precio_sugerido_usd ?? sItem.precioUSD) || 0;
                    const curPrice = Number(cur.precio_sugerido_usd ?? cur.precioUSD ?? cur.precio_usd ?? 0) || 0;
                    if (curPrice <= 0 && resolvedSeedPrice > 0) {
                        cur.precio_sugerido_usd = resolvedSeedPrice;
                        cur.precioUSD = resolvedSeedPrice;
                        cur.precioBs = r2(resolvedSeedPrice * tasa);
                        cur.costo_usd = Number(cur.costo_usd || sItem.costo_usd) || 0;
                        cur.costoUSD = cur.costo_usd;
                        mod = true;
                    }
                    const patchFields = {
                        sku_interno: sItem.sku_interno,
                        codigo_qr: cur.codigo_qr || sItem.codigo_qr,
                        marca: cur.marca || sItem.marca,
                        presentacion: cur.presentacion || sItem.presentacion,
                        familia_id: cur.familia_id || sItem.familia_id,
                        familia: cur.familia || sItem.familia,
                        familia_icono: cur.familia_icono || sItem.familia_icono,
                        origen: cur.origen_manual ? cur.origen : sItem.origen,
                        categoria: cur.origen_manual ? cur.categoria : sItem.categoria,
                        condicion_iva: cur.condicion_iva || sItem.condicion_iva,
                        barcode_url: cur.barcode_url || sItem.barcode_url,
                        qr_url: cur.qr_url || sItem.qr_url,
                        media_storage: 'cloud'
                    };
                    if (!cur.imagen_url && !cur.imagen && !cur.fotoUrl) {
                        patchFields.imagen_url = sItem.imagen_url;
                        patchFields.imagen = sItem.imagen;
                        patchFields.fotoUrl = sItem.fotoUrl;
                    } else if (!cur.imagen_url && cur.imagen && String(cur.imagen).startsWith('/media/')) {
                        patchFields.imagen_url = cur.imagen;
                    }
                    Object.keys(patchFields).forEach((k) => {
                        if (cur[k] !== patchFields[k] && (cur[k] === undefined || cur[k] === null || cur[k] === '')) {
                            cur[k] = patchFields[k];
                            mod = true;
                        }
                    });
                    if (!cur.origen_manual && cur.origen !== sItem.origen) { cur.origen = sItem.origen; cur.categoria = sItem.categoria; mod = true; }
                    // Sincronizar códigos de barras reales GS1 verificados (sin sobreescribir un código válido escaneado manualmente)
                    const curMainBc = String(cur.codigo_barras || cur.codigoBarras || cur.barcode || '').trim();
                    const seedMainBc = String(sItem.codigo_barras || '').trim();
                    if (!curMainBc && seedMainBc && validarGS1(seedMainBc)) {
                        cur.codigo_barras = seedMainBc;
                        cur.codigoBarras = seedMainBc;
                        cur.barcode = seedMainBc;
                        cur.barcode_formato = sItem.barcode_formato || detectarFormatoGS1(seedMainBc);
                        cur.barcode_estado = 'VERIFICADO_FABRICA';
                        mod = true;
                    }
                    const seedAlts = Array.isArray(sItem.codigos_barras_alternativos) ? sItem.codigos_barras_alternativos : [];
                    if (seedAlts.length > 0) {
                        const existingAlts = new Set(Array.isArray(cur.codigos_barras_alternativos) ? cur.codigos_barras_alternativos : []);
                        let altAdded = false;
                        for (const ac of seedAlts) {
                            if (ac && !existingAlts.has(ac) && ac !== (cur.codigo_barras || '')) {
                                existingAlts.add(ac);
                                altAdded = true;
                            }
                        }
                        if (altAdded) {
                            cur.codigos_barras_alternativos = Array.from(existingAlts);
                            mod = true;
                        }
                    }
                    if (!cur.barcode_estado && sItem.barcode_estado) {
                        cur.barcode_estado = sItem.barcode_estado;
                        cur.barcode_formato = sItem.barcode_formato || 'CODE128';
                        mod = true;
                    }
                    if (sItem.barcode_url && cur.barcode_url !== sItem.barcode_url) {
                        cur.barcode_url = sItem.barcode_url;
                        mod = true;
                    }
                    if (cur.media_storage !== 'cloud') { cur.media_storage = 'cloud'; mod = true; }
                    if (mod) updated++;
                }
            }

            // Unificar también los Productos Autóctonos Nueva Viasa (PANV) sin duplicar SKUs
            if (window.ViasaProductosExclusivosEngine) {
                if (typeof window.ViasaProductosExclusivosEngine.init === 'function') {
                    window.ViasaProductosExclusivosEngine.init();
                }
                if (typeof window.ViasaProductosExclusivosEngine.sincronizarTodosConPOS === 'function') {
                    window.ViasaProductosExclusivosEngine.sincronizarTodosConPOS();
                }
            }

            // Sincronizar con Almacén e Inventarios (Víveres y PANV)
            this.sincronizarConAlmacen({ forceReset });

            if (added > 0 || updated > 0 || healedExisting > 0 || forceReset) {
                await this.persistirProductosGlobal({ syncCloud: forceReset || added > 0 || healedExisting > 0 });
            }

            this._syncDone = true;
            if (!silent && window.ViasaApp.mostrarNotificacionToast) {
                window.ViasaApp.mostrarNotificacionToast(
                    `✅ Catálogo Maestro de Víveres sincronizado: ${seedList.length} SKUs (${added} nuevos, ${updated} actualizados).`,
                    'success'
                );
            }
            if (window.ViasaApp.currentView === 'pos') {
                window.ViasaApp.renderPOSCategories?.();
                window.ViasaApp.renderPOSProducts?.();
            }
            return { added, updated, total: seedList.length };
        },

        sincronizarConAlmacen({ forceReset = false } = {}) {
            if (!window.ViasaAlmacenEngine) return;
            window.ViasaAlmacenEngine.init();
            if (!Array.isArray(window.ViasaAlmacenEngine.items)) window.ViasaAlmacenEngine.items = [];

            const bySku = new Map();
            window.ViasaAlmacenEngine.items.forEach((it, idx) => {
                const s = String(it.sku_interno || it.sku || '').trim().toUpperCase();
                if (s) bySku.set(s, idx);
            });

            const viveresProds = (window.ViasaApp?.productos || []).filter(p => {
                const org = resolverOrigenProducto(p);
                return org === 'panv' || org === 'viveres' || org === 'charcuteria' || org === 'heladeria' || String(p.sku_interno || p.sku || '').toUpperCase().startsWith('VIV-') || String(p.sku_interno || p.sku || '').toUpperCase().startsWith('PNV-');
            });
            let changed = false;

            for (const p of viveresProds) {
                const sku = String(p.sku_interno || p.sku || '').trim();
                if (!sku) continue;
                const org = resolverOrigenProducto(p);
                const key = sku.toUpperCase();
                const almItem = {
                    id: `ALM-${sku}`,
                    sku,
                    sku_interno: sku,
                    barcode: p.codigoBarras || p.codigo_barras || p.barcode || '',
                    nombre: p.nombre || sku,
                    marca: p.marca || (org === 'panv' ? 'Panadería Nueva Viasa' : ''),
                    presentacion: p.presentacion || '',
                    tabCategoria: org === 'panv' ? 'panv' : 'viveres',
                    subcategoria: org === 'panv' ? 'PANV — Productos Autóctonos Nueva Viasa' : (p.familia || 'Víveres y Abarrotes'),
                    familia_id: p.familia_id || '',
                    unidadAlmacen: 'Bulto x12',
                    unidadPiso: p.unidad || 'UND',
                    factorConversion: 12,
                    stockAlmacen: 2,
                    stockPiso: Number(p.stock_actual ?? p.stock) || 0,
                    stockMinimoTotal: Math.max(6, (Number(p.stock_minimo ?? p.stockMinimo) || 5) * 2),
                    stockMinimoPiso: Number(p.stock_minimo ?? p.stockMinimo) || 5,
                    consumoDiarioProm: 4,
                    costoUnitUSD: Number(p.costo_usd ?? p.costoUSD) || 0,
                    precioVentaUSD: Number(p.precio_sugerido_usd ?? p.precioUSD) || 0,
                    condicion_iva: p.condicion_iva || (p.exentoIVA ? 'EXENTO_0' : 'GENERAL_16'),
                    imagen_url: p.imagen_url || p.imagen || (/^VIV-F\d{2}-\d{3}$/i.test(sku) ? `/media/products/${sku}.webp` : ''),
                    barcode_url: p.barcode_url || (/^VIV-F\d{2}-\d{3}$/i.test(sku) ? `/media/barcodes/${sku}.svg` : ''),
                    qr_url: p.qr_url || (/^VIV-F\d{2}-\d{3}$/i.test(sku) ? `/media/qrcodes/${sku}.svg` : ''),
                    proveedorId: 'PRV-DIST-OR',
                    proveedorNombre: 'Distribuidora de Víveres Nueva Viasa',
                    esPerecedero: p.familia_id === 'fam_charcuteria_refrigerados' || p.familia_id === 'fam_heladeria_congelados',
                    fechaVencimiento: ''
                };

                if (!bySku.has(key)) {
                    window.ViasaAlmacenEngine.items.push(almItem);
                    bySku.set(key, window.ViasaAlmacenEngine.items.length - 1);
                    changed = true;
                } else if (forceReset) {
                    const idx = bySku.get(key);
                    window.ViasaAlmacenEngine.items[idx] = Object.assign({}, window.ViasaAlmacenEngine.items[idx], almItem);
                    changed = true;
                } else {
                    const idx = bySku.get(key);
                    const cur = window.ViasaAlmacenEngine.items[idx];
                    if (!cur.familia_id && almItem.familia_id) { cur.familia_id = almItem.familia_id; changed = true; }
                    if (!cur.imagen_url && almItem.imagen_url) { cur.imagen_url = almItem.imagen_url; changed = true; }
                    if (cur.precioVentaUSD !== almItem.precioVentaUSD && almItem.precioVentaUSD > 0) {
                        cur.precioVentaUSD = almItem.precioVentaUSD;
                        changed = true;
                    }
                    if (cur.stockPiso !== almItem.stockPiso) {
                        cur.stockPiso = almItem.stockPiso;
                        changed = true;
                    }
                }
            }

            if (changed) {
                window.ViasaAlmacenEngine.guardarEstado();
            }
        },

        async persistirProductosGlobal({ syncCloud = true } = {}) {
            const prods = window.ViasaApp?.productos || [];
            try {
                const payload = JSON.stringify({
                    version: 1,
                    actualizado: new Date().toISOString(),
                    productos: prods
                });
                localStorage.setItem('viasa_productos_master_v1', payload);
                const pnvOnly = prods.filter(p => resolverOrigenProducto(p) === 'panv');
                localStorage.setItem('viasa_productos_nueva_viasa_v1', JSON.stringify({
                    version: 1,
                    actualizado: new Date().toISOString(),
                    productos: pnvOnly
                }));
            } catch (e) {
                console.warn('[ViasaViveres] Advertencia guardando master en localStorage:', e);
            }
            if (window.ViasaStorage && typeof window.ViasaStorage.guardarColeccion === 'function') {
                await window.ViasaStorage.guardarColeccion('productos', prods).catch(() => {});
            }
            if (syncCloud && window.ViasaCloudSyncEngine && typeof window.ViasaCloudSyncEngine.sincronizarColeccion === 'function') {
                window.ViasaCloudSyncEngine.sincronizarColeccion('productos', prods).catch(() => {});
            }
        },

        // =====================================================================
        // BARRAS DE 7 PESTAÑAS COMERCIALES, FAMILIAS Y CONTEO CONTINUO
        // =====================================================================
        getOriginLabel(originKey) {
            return ORIGIN_LABELS[String(originKey || 'todos').toLowerCase()] || 'Todos';
        },

        renderPOSOriginAndFamilies(app) {
            const originEl = document.getElementById('pos-origin-tabs');
            const famEl = document.getElementById('pos-viveres-families-bar');
            const prods = Array.isArray(app?.productos) ? app.productos : [];

            const counts = {
                todos: prods.length,
                panv: 0,
                panaderia: 0,
                cafetin: 0,
                viveres: 0,
                charcuteria: 0,
                pasteleria: 0,
                heladeria: 0
            };
            const famCounts = {};

            prods.forEach((p) => {
                const org = resolverOrigenProducto(p);
                if (counts[org] !== undefined) {
                    counts[org]++;
                } else {
                    counts.panaderia++;
                }
                if (org === 'viveres' && p.familia_id) {
                    famCounts[p.familia_id] = (famCounts[p.familia_id] || 0) + 1;
                }
            });

            const activeOrigin = app.origenPOSActivo || 'todos';
            const tabs = [
                { key: 'todos', icon: '', label: 'Todos', count: counts.todos, title: 'Todos los productos activos' },
                { key: 'panv', icon: '👑', label: 'PANV', count: counts.panv, title: 'Productos Autóctonos Nueva Viasa' },
                { key: 'panaderia', icon: '🥖', label: 'Panadería', count: counts.panaderia, title: 'Panadería y Producción Propia' },
                { key: 'cafetin', icon: '☕', label: 'Cafetín', count: counts.cafetin, title: 'Cafetín Nueva Viasa' },
                { key: 'viveres', icon: '🛒', label: 'Víveres', count: counts.viveres, title: 'Víveres' },
                { key: 'charcuteria', icon: '🧀', label: 'Charcutería', count: counts.charcuteria, title: 'Charcutería y Refrigerados' },
                { key: 'pasteleria', icon: '🍰', label: 'Pastelería', count: counts.pasteleria, title: 'Pastelería y Postres' },
                { key: 'heladeria', icon: '🍨', label: 'Heladería', count: counts.heladeria, title: 'Heladería y Congelados' }
            ];

            const quickBarEl = document.getElementById('pos-quick-actions-bar');
            if (quickBarEl) {
                quickBarEl.innerHTML = `
                    <div class="pos-origin-quick-tools">
                        <button type="button" class="pos-viveres-tool-btn" onclick="ViasaViveresEngine.abrirModalAjustePreciosViveres()" title="Tabla editable masiva de costos, márgenes y precios USD/Bs">
                            <i class="fa-solid fa-bolt"></i> Ajuste Rápido de Precios
                        </button>
                        <button type="button" class="pos-viveres-tool-btn" onclick="ViasaViveresEngine.abrirModalExcelViveres()" title="Importar o Exportar catálogo de víveres en Excel/CSV">
                            <i class="fa-solid fa-file-excel"></i> Excel / CSV
                        </button>
                        <button type="button" class="pos-viveres-tool-btn" onclick="ViasaViveresEngine.confirmarSincronizacionBase()" title="Sincronizar / Restaurar Catálogo Base de Víveres">
                            <i class="fa-solid fa-rotate"></i> Sync Base
                        </button>
                    </div>
                `;
            }

            if (originEl) {
                originEl.innerHTML = tabs.map(t => `
                    <button type="button" class="pos-origin-btn ${activeOrigin === t.key ? 'active' : ''}" data-origin="${t.key}" title="${escHtml(t.title)}" onclick="ViasaApp.filtrarOrigenPOS('${t.key}')">
                        ${t.icon ? `<span class="pos-origin-ico" aria-hidden="true">${t.icon}</span>` : ''}
                        <span class="pos-origin-lbl">${t.label}</span>
                        <span class="pos-origin-count">${t.count}</span>
                    </button>
                `).join('');
            }

            if (famEl) {
                if (activeOrigin === 'panv') {
                    famEl.hidden = false;
                    famEl.innerHTML = `
                        <div class="pos-panv-context-bar" role="region" aria-label="Productos Autóctonos Nueva Viasa">
                            <div class="pos-panv-context-title">
                                <span class="pos-panv-crown" aria-hidden="true">👑</span>
                                <div>
                                    <strong>PANV — Productos Autóctonos Nueva Viasa</strong>
                                    <span class="pos-panv-subcount">${counts.panv} productos registrados &bull; Edición libre y trazabilidad unificada</span>
                                </div>
                            </div>
                            <div class="pos-panv-context-actions">
                                <button type="button" class="pos-panv-ctx-btn primary" onclick="ViasaApp.abrirModalPOSAgregarProductoRubro('producto', null, null, 'panv')">
                                    + Nuevo Producto PANV
                                </button>
                                <button type="button" class="pos-panv-ctx-btn" onclick="ViasaProductosExclusivosEngine.abrirModalGestionPANV()">
                                    ⚙️ Gestionar Catálogo PANV
                                </button>
                                <button type="button" class="pos-panv-ctx-btn" onclick="ViasaProductosExclusivosEngine.abrirModalEtiquetasPANV()">
                                    🖨️ Etiquetas / QR PANV
                                </button>
                            </div>
                        </div>
                    `;
                } else if (activeOrigin !== 'viveres') {
                    famEl.hidden = true;
                    famEl.innerHTML = '';
                } else {
                    famEl.hidden = false;
                    const activeFam = app.familiaViveresActiva || 'todas';
                    const familias = this.getFamilias().filter(f => (famCounts[f.id] || 0) > 0);
                    famEl.innerHTML = `
                        <div class="pos-viveres-families-scroll">
                            <button type="button" class="pos-fam-pill ${activeFam === 'todas' ? 'active' : ''}" data-fam="todas" onclick="ViasaApp.filtrarFamiliaViveresPOS('todas')">
                                <span>Todas las Familias</span>
                                <span class="pos-fam-count">${counts.viveres}</span>
                            </button>
                            ${familias.map(f => {
                                const c = famCounts[f.id] || 0;
                                return `
                                    <button type="button" class="pos-fam-pill ${activeFam === f.id ? 'active' : ''}" data-fam="${escHtml(f.id)}" onclick="ViasaApp.filtrarFamiliaViveresPOS('${escHtml(f.id)}')" title="${escHtml(f.nombre)}">
                                        <span>${escHtml(f.icono)} ${escHtml(f.nombre)}</span>
                                        <span class="pos-fam-count">${c}</span>
                                    </button>
                                `;
                            }).join('')}
                        </div>
                    `;
                }
            }
        },

        renderCatalogCountBar(totalFiltrados, totalCatalogo, activeLabel) {
            const bar = document.getElementById('pos-catalog-count-bar');
            if (!bar) return;
            const total = Number(totalCatalogo) || 0;
            const mostrados = Number(totalFiltrados) || 0;
            const suffix = activeLabel && activeLabel !== 'Todos' ? ` &bull; ${escHtml(activeLabel)}` : '';
            const countText = (mostrados === total || total === 0)
                ? `Mostrando <strong>${mostrados}</strong> productos${suffix}`
                : `Mostrando <strong>${mostrados}</strong> de <strong>${total}</strong> productos${suffix}`;
            bar.innerHTML = `<span class="pos-catalog-count-pill">${countText}</span>`;
        },

        confirmarSincronizacionBase() {
            const force = confirm('¿Desea sincronizar el Catálogo Maestro Base de Víveres Nueva Viasa (309 SKUs)?\n\n• Aceptar: Restaura / actualiza descripciones, familias y rutas WebP sin borrar productos propios.\n• Puede cancelar si no desea modificar nada.');
            if (!force) return;
            this.sincronizarCatalogoBase({ forceReset: false, silent: false });
        },

        // =====================================================================
        // MODAL AJUSTE RÁPIDO DE PRECIOS (TABLA EDITABLE EN BLOQUE)
        // =====================================================================
        abrirModalAjustePreciosViveres() {
            document.getElementById('modal-viveres-ajuste-precios')?.remove();
            this._bulkDraft = new Map();
            this._bulkFamilia = 'todas';
            this._bulkQuery = '';
            this._bulkPage = 1;

            const modal = document.createElement('div');
            modal.id = 'modal-viveres-ajuste-precios';
            modal.className = 'viasa-modal-light-overlay';
            modal.onclick = (e) => { if (e.target === modal) modal.remove(); };

            const familias = this.getFamilias();
            const tasa = Number(window.ViasaApp?.tasaBCV) || 36.85;

            modal.innerHTML = `
                <div class="viasa-modal-light-card viveres-bulk-modal">
                    <div class="viasa-modal-light-hdr">
                        <div>
                            <h3>⚡ Ajuste Rápido de Precios y Códigos — Víveres Nueva Viasa</h3>
                            <p>Edición libre sin bloqueos &bull; Tasa BCV activa: <strong>Bs. ${tasa.toFixed(2)}</strong> &bull; Recalcula costo, margen, USD, Bs. e IVA en vivo</p>
                        </div>
                        <button type="button" class="viasa-light-close" onclick="document.getElementById('modal-viveres-ajuste-precios')?.remove()" aria-label="Cerrar">&times;</button>
                    </div>
                    <div class="viveres-bulk-toolbar">
                        <input type="text" id="bulk-viv-search" class="viasa-light-input" placeholder="Buscar por nombre, marca, SKU o código de barras..." oninput="ViasaViveresEngine._filtrarBulkTabla()">
                        <select id="bulk-viv-fam" class="viasa-light-select" onchange="ViasaViveresEngine._filtrarBulkTabla()">
                            <option value="todas">Todas las 10 familias comerciales</option>
                            ${familias.map(f => `<option value="${escHtml(f.id)}">${escHtml(f.icono)} ${escHtml(f.nombre)}</option>`).join('')}
                        </select>
                        <span id="bulk-viv-counter" class="viveres-bulk-pill">0 cambios pendientes</span>
                    </div>
                    <div class="viveres-bulk-table-wrap">
                        <table class="viveres-quick-price-table">
                            <thead>
                                <tr>
                                    <th>SKU / Producto</th>
                                    <th>Código de Barras</th>
                                    <th>Costo USD</th>
                                    <th>Margen %</th>
                                    <th>Precio USD</th>
                                    <th>Precio Bs (BCV)</th>
                                    <th>IVA SENIAT</th>
                                    <th>Stock</th>
                                </tr>
                            </thead>
                            <tbody id="bulk-viv-tbody"></tbody>
                        </table>
                    </div>
                    <div class="viasa-modal-light-ftr">
                        <div id="bulk-viv-pag" class="viveres-bulk-pag"></div>
                        <div style="display:flex; gap:10px; align-items:center;">
                            <button type="button" class="viasa-light-btn-sec" onclick="document.getElementById('modal-viveres-ajuste-precios')?.remove()">Cancelar</button>
                            <button type="button" class="viasa-light-btn-pri" onclick="ViasaViveresEngine.guardarAjusteRapidoPrecios()">
                                💾 Guardar Cambios en Lote
                            </button>
                        </div>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
            this._renderBulkTabla();
        },

        _filtrarBulkTabla() {
            this._bulkQuery = String(document.getElementById('bulk-viv-search')?.value || '').trim().toLowerCase();
            this._bulkFamilia = document.getElementById('bulk-viv-fam')?.value || 'todas';
            this._bulkPage = 1;
            this._renderBulkTabla();
        },

        _getBulkSourceList() {
            const prods = (window.ViasaApp?.productos || []).filter(p => resolverOrigenProducto(p) === 'viveres');
            return prods.filter((p) => {
                if (this._bulkFamilia !== 'todas' && p.familia_id !== this._bulkFamilia) return false;
                if (!this._bulkQuery) return true;
                const hay = `${p.nombre || ''} ${p.marca || ''} ${p.presentacion || ''} ${p.sku_interno || p.sku || ''} ${p.codigoBarras || p.codigo_barras || ''}`.toLowerCase();
                return hay.includes(this._bulkQuery);
            });
        },

        _renderBulkTabla() {
            const tbody = document.getElementById('bulk-viv-tbody');
            const pagEl = document.getElementById('bulk-viv-pag');
            if (!tbody) return;

            const tasa = Number(window.ViasaApp?.tasaBCV) || 36.85;
            const list = this._getBulkSourceList();
            const pageSize = 35;
            const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
            if (this._bulkPage > totalPages) this._bulkPage = totalPages;
            const slice = list.slice((this._bulkPage - 1) * pageSize, this._bulkPage * pageSize);

            tbody.innerHTML = slice.length === 0
                ? `<tr><td colspan="8" style="text-align:center; padding:24px; color:#2C180E;">No hay víveres que coincidan con el filtro.</td></tr>`
                : slice.map((p) => {
                    const sku = escHtml(p.sku_interno || p.sku || p.id);
                    const draft = this._bulkDraft.get(p.id) || {};
                    const barcode = draft.codigo_barras !== undefined ? draft.codigo_barras : (p.codigoBarras || p.codigo_barras || p.barcode || '');
                    const costo = draft.costo_usd !== undefined ? draft.costo_usd : (Number(p.costo_usd ?? p.costoUSD) || 0);
                    const precio = draft.precio_usd !== undefined ? draft.precio_usd : (Number(p.precio_sugerido_usd ?? p.precioUSD) || 0);
                    const margen = draft.margen_pct !== undefined ? draft.margen_pct : (precio > 0 && costo > 0 ? Math.round(((precio - costo) / precio) * 100) : (Number(p.margen_pct) || 30));
                    const iva = draft.condicion_iva !== undefined ? draft.condicion_iva : (p.condicion_iva || (p.exentoIVA ? 'EXENTO_0' : 'GENERAL_16'));
                    const stock = draft.stock_actual !== undefined ? draft.stock_actual : (Number(p.stock_actual ?? p.stock) || 0);
                    const bs = r2(precio * tasa);
                    const pid = escHtml(p.id);

                    return `
                        <tr data-bulk-id="${pid}">
                            <td class="bulk-col-prod">
                                <div class="bulk-prod-name">${escHtml(p.nombre)}</div>
                                <div class="bulk-prod-sku">${sku} &bull; ${escHtml(p.presentacion || p.unidad || '')}</div>
                            </td>
                            <td>
                                <input type="text" class="bulk-cell-inp bulk-inp-bc" value="${escHtml(barcode)}" placeholder="Opcional" oninput="ViasaViveresEngine._onBulkEdit('${pid}', 'barcode', this.value)">
                            </td>
                            <td>
                                <input type="number" step="0.01" class="bulk-cell-inp" id="bulk-costo-${pid}" value="${costo.toFixed(2)}" oninput="ViasaViveresEngine._onBulkEdit('${pid}', 'costo', this.value)">
                            </td>
                            <td>
                                <input type="number" step="1" class="bulk-cell-inp" id="bulk-margen-${pid}" value="${margen}" oninput="ViasaViveresEngine._onBulkEdit('${pid}', 'margen', this.value)">
                            </td>
                            <td>
                                <input type="number" step="0.01" class="bulk-cell-inp bulk-inp-usd" id="bulk-usd-${pid}" value="${precio.toFixed(2)}" oninput="ViasaViveresEngine._onBulkEdit('${pid}', 'usd', this.value)">
                            </td>
                            <td>
                                <input type="number" step="0.01" class="bulk-cell-inp bulk-inp-bs" id="bulk-bs-${pid}" value="${bs.toFixed(2)}" oninput="ViasaViveresEngine._onBulkEdit('${pid}', 'bs', this.value)">
                            </td>
                            <td>
                                <select class="bulk-cell-inp" onchange="ViasaViveresEngine._onBulkEdit('${pid}', 'iva', this.value)">
                                    <option value="EXENTO_0" ${iva === 'EXENTO_0' ? 'selected' : ''}>Exento 0%</option>
                                    <option value="GENERAL_16" ${iva === 'GENERAL_16' ? 'selected' : ''}>IVA 16%</option>
                                    <option value="REDUCIDO_8" ${iva === 'REDUCIDO_8' ? 'selected' : ''}>Reducido 8%</option>
                                </select>
                            </td>
                            <td>
                                <input type="number" step="1" class="bulk-cell-inp" value="${stock}" oninput="ViasaViveresEngine._onBulkEdit('${pid}', 'stock', this.value)">
                            </td>
                        </tr>
                    `;
                }).join('');

            if (pagEl) {
                pagEl.innerHTML = totalPages > 1 ? `
                    <button type="button" class="viasa-light-btn-sec" ${this._bulkPage <= 1 ? 'disabled' : ''} onclick="ViasaViveresEngine._bulkPage--; ViasaViveresEngine._renderBulkTabla();">&lsaquo;</button>
                    <span>Pág. ${this._bulkPage}/${totalPages} (${list.length} SKUs)</span>
                    <button type="button" class="viasa-light-btn-sec" ${this._bulkPage >= totalPages ? 'disabled' : ''} onclick="ViasaViveresEngine._bulkPage++; ViasaViveresEngine._renderBulkTabla();">&rsaquo;</button>
                ` : `<span>${list.length} SKUs</span>`;
            }
        },

        _onBulkEdit(prodId, field, rawVal) {
            const p = (window.ViasaApp?.productos || []).find(x => x.id === prodId);
            if (!p) return;
            const tasa = Number(window.ViasaApp?.tasaBCV) || 36.85;
            const prev = this._bulkDraft.get(prodId) || {
                codigo_barras: p.codigoBarras || p.codigo_barras || p.barcode || '',
                costo_usd: Number(p.costo_usd ?? p.costoUSD) || 0,
                margen_pct: Number(p.margen_pct) || 30,
                precio_usd: Number(p.precio_sugerido_usd ?? p.precioUSD) || 0,
                condicion_iva: p.condicion_iva || (p.exentoIVA ? 'EXENTO_0' : 'GENERAL_16'),
                stock_actual: Number(p.stock_actual ?? p.stock) || 0
            };

            if (field === 'barcode') {
                prev.codigo_barras = String(rawVal || '').trim();
            } else if (field === 'iva') {
                prev.condicion_iva = rawVal || 'GENERAL_16';
            } else if (field === 'stock') {
                prev.stock_actual = Math.max(0, parseInt(rawVal, 10) || 0);
            } else if (field === 'costo') {
                prev.costo_usd = Math.max(0, Number(rawVal) || 0);
                const div = (100 - prev.margen_pct) > 5 ? (100 - prev.margen_pct) / 100 : 0.7;
                prev.precio_usd = r2(prev.costo_usd / div);
                const elUsd = document.getElementById(`bulk-usd-${prodId}`);
                const elBs = document.getElementById(`bulk-bs-${prodId}`);
                if (elUsd) elUsd.value = prev.precio_usd.toFixed(2);
                if (elBs) elBs.value = r2(prev.precio_usd * tasa).toFixed(2);
            } else if (field === 'margen') {
                prev.margen_pct = Number(rawVal) || 0;
                const div = (100 - prev.margen_pct) > 5 ? (100 - prev.margen_pct) / 100 : 0.5;
                prev.precio_usd = r2(prev.costo_usd / div);
                const elUsd = document.getElementById(`bulk-usd-${prodId}`);
                const elBs = document.getElementById(`bulk-bs-${prodId}`);
                if (elUsd) elUsd.value = prev.precio_usd.toFixed(2);
                if (elBs) elBs.value = r2(prev.precio_usd * tasa).toFixed(2);
            } else if (field === 'usd') {
                prev.precio_usd = Math.max(0, Number(rawVal) || 0);
                if (prev.precio_usd > 0 && prev.costo_usd > 0) {
                    prev.margen_pct = Math.round(((prev.precio_usd - prev.costo_usd) / prev.precio_usd) * 100);
                    const elM = document.getElementById(`bulk-margen-${prodId}`);
                    if (elM) elM.value = prev.margen_pct;
                }
                const elBs = document.getElementById(`bulk-bs-${prodId}`);
                if (elBs) elBs.value = r2(prev.precio_usd * tasa).toFixed(2);
            } else if (field === 'bs') {
                const bsVal = Math.max(0, Number(rawVal) || 0);
                prev.precio_usd = r2(bsVal / tasa);
                if (prev.precio_usd > 0 && prev.costo_usd > 0) {
                    prev.margen_pct = Math.round(((prev.precio_usd - prev.costo_usd) / prev.precio_usd) * 100);
                    const elM = document.getElementById(`bulk-margen-${prodId}`);
                    if (elM) elM.value = prev.margen_pct;
                }
                const elUsd = document.getElementById(`bulk-usd-${prodId}`);
                if (elUsd) elUsd.value = prev.precio_usd.toFixed(2);
            }

            this._bulkDraft.set(prodId, prev);
            const ctr = document.getElementById('bulk-viv-counter');
            if (ctr) ctr.textContent = `${this._bulkDraft.size} producto(s) editado(s)`;
        },

        async guardarAjusteRapidoPrecios() {
            if (!this._bulkDraft || this._bulkDraft.size === 0) {
                document.getElementById('modal-viveres-ajuste-precios')?.remove();
                return;
            }
            const tasa = Number(window.ViasaApp?.tasaBCV) || 36.85;
            let count = 0;

            this._bulkDraft.forEach((d, prodId) => {
                const p = (window.ViasaApp?.productos || []).find(x => x.id === prodId);
                if (!p) return;
                p.codigo_barras = d.codigo_barras;
                p.codigoBarras = d.codigo_barras;
                p.barcode = d.codigo_barras;
                p.costo_usd = r2(d.costo_usd);
                p.costoUSD = r2(d.costo_usd);
                p.margen_pct = Number(d.margen_pct) || 0;
                p.precio_sugerido_usd = r2(d.precio_usd);
                p.precioUSD = r2(d.precio_usd);
                p.precioBs = r2(d.precio_usd * tasa);
                p.condicion_iva = d.condicion_iva;
                p.exentoIVA = d.condicion_iva === 'EXENTO_0';
                p.condicionFiscal = d.condicion_iva === 'EXENTO_0' ? 'EXENTO' : (d.condicion_iva === 'REDUCIDO_8' ? 'REDUCIDO_8' : 'GRAVABLE_16');
                p.stock_actual = d.stock_actual;
                p.stock = d.stock_actual;
                p.actualizadoEn = new Date().toISOString();
                count++;
            });

            this.sincronizarConAlmacen({ forceReset: false });
            await this.persistirProductosGlobal({ syncCloud: true });

            document.getElementById('modal-viveres-ajuste-precios')?.remove();
            if (window.ViasaApp) {
                window.ViasaApp.renderPOSProducts?.();
                if (window.ViasaApp.currentView === 'inventario') window.ViasaAlmacenEngine?.render?.();
                window.ViasaApp.mostrarNotificacionToast?.(`✅ ${count} producto(s) actualizados en POS, Almacén y Nube.`, 'success');
            }
        },

        // =====================================================================
        // IMPORTAR / EXPORTAR EXCEL Y CSV
        // =====================================================================
        abrirModalExcelViveres() {
            document.getElementById('modal-viveres-excel')?.remove();
            const modal = document.createElement('div');
            modal.id = 'modal-viveres-excel';
            modal.className = 'viasa-modal-light-overlay';
            modal.onclick = (e) => { if (e.target === modal) modal.remove(); };

            modal.innerHTML = `
                <div class="viasa-modal-light-card" style="max-width:560px;">
                    <div class="viasa-modal-light-hdr">
                        <div>
                            <h3>📥 Importar / Exportar Catálogo de Víveres (Excel / CSV)</h3>
                            <p>Compatible con Microsoft Excel (.xlsx) y CSV universal UTF-8</p>
                        </div>
                        <button type="button" class="viasa-light-close" onclick="document.getElementById('modal-viveres-excel')?.remove()">&times;</button>
                    </div>
                    <div style="padding:20px; display:flex; flex-direction:column; gap:14px; background:#FDFBF7; color:#111111;">
                        <div style="background:#FFFFFF; border:1px solid #E5DFD3; border-radius:10px; padding:14px;">
                            <div style="font-weight:800; color:#2C180E; margin-bottom:8px;">1. Exportar Catálogo Actual</div>
                            <div style="display:flex; gap:10px; flex-wrap:wrap;">
                                <button type="button" class="viasa-light-btn-pri" onclick="ViasaViveresEngine.exportarViveresExcelCSV('xlsx')">📊 Exportar Excel (.xlsx)</button>
                                <button type="button" class="viasa-light-btn-sec" onclick="ViasaViveresEngine.exportarViveresExcelCSV('csv')">📑 Exportar CSV (.csv)</button>
                            </div>
                        </div>
                        <div style="background:#FFFFFF; border:1px solid #E5DFD3; border-radius:10px; padding:14px;">
                            <div style="font-weight:800; color:#2C180E; margin-bottom:8px;">2. Importar Actualización de Precios / Stock / Códigos</div>
                            <p style="font-size:12px; color:#5C4D44; margin:0 0 10px;">Sube un archivo .xlsx o .csv con columna <code>sku_interno</code> para actualizar o crear SKUs sin restricciones.</p>
                            <input type="file" id="viveres-import-file" accept=".xlsx,.xls,.csv" style="display:block; width:100%; font-size:12.5px;" onchange="ViasaViveresEngine.importarViveresExcelCSV(this)">
                        </div>
                    </div>
                    <div class="viasa-modal-light-ftr">
                        <span></span>
                        <button type="button" class="viasa-light-btn-sec" onclick="document.getElementById('modal-viveres-excel')?.remove()">Cerrar</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        exportarViveresExcelCSV(formato = 'xlsx') {
            const tasa = Number(window.ViasaApp?.tasaBCV) || 36.85;
            const rows = (window.ViasaApp?.productos || [])
                .filter(p => resolverOrigenProducto(p) === 'viveres')
                .map(p => ({
                    sku_interno: p.sku_interno || p.sku || '',
                    codigo_barras: p.codigoBarras || p.codigo_barras || p.barcode || '',
                    codigo_qr: p.codigo_qr || `VIASA|SKU:${p.sku_interno || p.sku || p.id}`,
                    nombre: p.nombre || '',
                    marca: p.marca || '',
                    presentacion: p.presentacion || '',
                    unidad: p.unidad || 'UND',
                    familia_id: p.familia_id || '',
                    familia: p.familia || '',
                    costo_usd: r2(p.costo_usd ?? p.costoUSD),
                    margen_pct: Number(p.margen_pct) || 0,
                    precio_usd: r2(p.precio_sugerido_usd ?? p.precioUSD),
                    precio_bs: r2((Number(p.precio_sugerido_usd ?? p.precioUSD) || 0) * tasa),
                    condicion_iva: p.condicion_iva || (p.exentoIVA ? 'EXENTO_0' : 'GENERAL_16'),
                    stock_actual: Number(p.stock_actual ?? p.stock) || 0,
                    stock_minimo: Number(p.stock_minimo ?? p.stockMinimo) || 0,
                    imagen_url: p.imagen_url || p.imagen || ''
                }));

            if (formato === 'xlsx' && window.XLSX) {
                const ws = window.XLSX.utils.json_to_sheet(rows);
                const wb = window.XLSX.utils.book_new();
                window.XLSX.utils.book_append_sheet(wb, ws, 'Viveres_Nueva_Viasa');
                window.XLSX.writeFile(wb, `Catalogo_Viveres_Nueva_Viasa_${new Date().toISOString().slice(0, 10)}.xlsx`);
            } else {
                const headers = Object.keys(rows[0] || { sku_interno: '' });
                const csvLines = [headers.join(',')].concat(rows.map(r => headers.map(h => {
                    const s = String(r[h] ?? '').replace(/"/g, '""');
                    return /[",\n]/.test(s) ? `"${s}"` : s;
                }).join(',')));
                const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `Catalogo_Viveres_Nueva_Viasa_${new Date().toISOString().slice(0, 10)}.csv`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            }
            window.ViasaApp?.mostrarNotificacionToast?.(`✅ Exportados ${rows.length} víveres (${formato.toUpperCase()}).`, 'success');
        },

        async importarViveresExcelCSV(input) {
            const file = input && input.files && input.files[0];
            if (!file) return;
            try {
                let rows = [];
                if (file.name.toLowerCase().endsWith('.csv')) {
                    const text = await file.text();
                    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim() !== '');
                    if (lines.length > 1) {
                        const headers = lines[0].split(',').map(h => h.replace(/^"|"$/g, '').trim());
                        for (let i = 1; i < lines.length; i++) {
                            const vals = lines[i].match(/("([^"]|"")*"|[^,]*)/g) || [];
                            const obj = {};
                            headers.forEach((h, idx) => {
                                obj[h] = String(vals[idx] || '').replace(/^"|"$/g, '').replace(/""/g, '"').trim();
                            });
                            rows.push(obj);
                        }
                    }
                } else if (window.XLSX) {
                    const buf = await file.arrayBuffer();
                    const wb = window.XLSX.read(buf, { type: 'array' });
                    const ws = wb.Sheets[wb.SheetNames[0]];
                    rows = window.XLSX.utils.sheet_to_json(ws, { defval: '' });
                }

                if (!rows.length) {
                    window.ViasaApp?.mostrarNotificacionToast?.('No se detectaron filas válidas para importar.', 'warning');
                    return;
                }

                const tasa = Number(window.ViasaApp?.tasaBCV) || 36.85;
                let applied = 0;

                for (const row of rows) {
                    const sku = String(row.sku_interno || row.sku || '').trim();
                    const nom = String(row.nombre || '').trim();
                    if (!sku && !nom) continue;

                    const idx = window.ViasaApp.productos.findIndex(p =>
                        (sku && String(p.sku_interno || p.sku || '').trim().toUpperCase() === sku.toUpperCase())
                    );

                    const pUsd = row.precio_usd !== '' && row.precio_usd !== undefined ? r2(row.precio_usd) : null;
                    const cUsd = row.costo_usd !== '' && row.costo_usd !== undefined ? r2(row.costo_usd) : null;
                    const stk = row.stock_actual !== '' && row.stock_actual !== undefined ? parseInt(row.stock_actual, 10) : null;
                    const iva = String(row.condicion_iva || '').trim() || null;

                    if (idx !== -1) {
                        const cur = window.ViasaApp.productos[idx];
                        if (nom) cur.nombre = nom;
                        if (row.codigo_barras !== undefined) {
                            const bc = String(row.codigo_barras || '').trim();
                            cur.codigo_barras = bc;
                            cur.codigoBarras = bc;
                            cur.barcode = bc;
                        }
                        if (cUsd !== null) { cur.costo_usd = cUsd; cur.costoUSD = cUsd; }
                        if (pUsd !== null) { cur.precio_sugerido_usd = pUsd; cur.precioUSD = pUsd; cur.precioBs = r2(pUsd * tasa); }
                        if (stk !== null && !isNaN(stk)) { cur.stock_actual = stk; cur.stock = stk; }
                        if (iva) {
                            cur.condicion_iva = iva;
                            cur.exentoIVA = iva === 'EXENTO_0';
                        }
                        applied++;
                    } else {
                        const newSku = sku || `VIV-IMP-${Date.now().toString(36).toUpperCase()}`;
                        const finalPrice = pUsd !== null ? pUsd : 0;
                        window.ViasaApp.productos.push({
                            id: newSku,
                            sku_interno: newSku,
                            sku: newSku,
                            codigo_barras: String(row.codigo_barras || '').trim(),
                            codigoBarras: String(row.codigo_barras || '').trim(),
                            barcode: String(row.codigo_barras || '').trim(),
                            codigo_qr: row.codigo_qr || `VIASA|SKU:${newSku}`,
                            nombre: nom || newSku,
                            marca: row.marca || '',
                            presentacion: row.presentacion || '',
                            unidad: row.unidad || 'UND',
                            familia_id: row.familia_id || 'fam_harinas_despensa',
                            familia: row.familia || 'Víveres y Abarrotes',
                            categoria: 'cat_viveres',
                            origen: 'viveres',
                            costo_usd: cUsd || 0,
                            costoUSD: cUsd || 0,
                            margen_pct: Number(row.margen_pct) || 30,
                            precio_sugerido_usd: finalPrice,
                            precioUSD: finalPrice,
                            precioBs: r2(finalPrice * tasa),
                            condicion_iva: iva || 'GENERAL_16',
                            exentoIVA: iva === 'EXENTO_0',
                            stock_actual: stk !== null && !isNaN(stk) ? stk : 0,
                            stock: stk !== null && !isNaN(stk) ? stk : 0,
                            stock_minimo: Number(row.stock_minimo) || 5,
                            stockMinimo: Number(row.stock_minimo) || 5,
                            imagen_url: row.imagen_url || `/media/products/${newSku}.webp`,
                            imagen: row.imagen_url || `/media/products/${newSku}.webp`,
                            barcode_url: `/media/barcodes/${newSku}.svg`,
                            qr_url: `/media/qrcodes/${newSku}.svg`,
                            media_storage: 'cloud',
                            activo: true
                        });
                        applied++;
                    }
                }

                this.sincronizarConAlmacen({ forceReset: false });
                await this.persistirProductosGlobal({ syncCloud: true });
                document.getElementById('modal-viveres-excel')?.remove();
                window.ViasaApp?.renderPOSProducts?.();
                window.ViasaAlmacenEngine?.render?.();
                window.ViasaApp?.mostrarNotificacionToast?.(`✅ Importación completada: ${applied} registro(s) procesado(s).`, 'success');
            } catch (err) {
                window.ViasaApp?.mostrarNotificacionToast?.(`⚠️ Error importando archivo: ${err.message}`, 'warning');
            }
        }
    };

    window.ViasaViveresEngine = ViasaViveresEngine;
})(window);
