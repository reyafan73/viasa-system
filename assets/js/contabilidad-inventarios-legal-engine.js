/**
 * ==============================================================================
 * VIASA SYSTEM V1.5 - FASE 4 CONTABILIDAD VIASA (BLINDAJE LEGAL INVENTARIOS)
 *  - Libro de Entradas y Salidas de Inventarios (Art. 177 Reglamento LISLR)
 *    Valoración estricta a Costo Histórico en Bolívares (Promedio Ponderado / PEPS)
 *  - Libro de Inventarios y Balances (Código de Comercio — Art. 32 y 35)
 *  - Registro de Mermas, Retiros y Autoconsumo con Asiento Contable Cuadrado
 *  - Exportación Excel / CSV / PDF Oficial con Membrete Corporativo VIASA
 * ==============================================================================
 */
(function (window) {
    'use strict';

    const STORE_MOVS = 'contabilidad_inv_art177_movs';
    const STORE_CFG = 'contabilidad_inv_art177_config';
    const LS_PREFIX = 'viasa_inv_legal_f4_';

    const MOTIVOS_MERMA = [
        'Merma/Vencimiento',
        'Retiro',
        'Autoconsumo',
        'Ajuste Físico'
    ];

    function round2(n) {
        const v = Number(n);
        if (!Number.isFinite(v)) return 0;
        return Math.round((v + Number.EPSILON) * 100) / 100;
    }

    function round3(n) {
        const v = Number(n);
        if (!Number.isFinite(v)) return 0;
        return Math.round((v + Number.EPSILON) * 1000) / 1000;
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmtNum(n, dec = 2) {
        const v = dec === 3 ? round3(n) : round2(n);
        return v.toLocaleString('es-VE', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    }

    function fmtCant(n) {
        const v = round3(n);
        const isInt = Math.abs(v - Math.round(v)) < 0.001;
        return v.toLocaleString('es-VE', { minimumFractionDigits: isInt ? 0 : 2, maximumFractionDigits: 3 });
    }

    function fmtBs(n) {
        const v = round2(n);
        return (v < 0 ? '-Bs. ' : 'Bs. ') + Math.abs(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtUSD(n) {
        const v = round2(n);
        return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function normFecha(f) {
        if (!f) {
            const d = new Date();
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }
        const s = String(f).trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
        const d = new Date(s);
        if (Number.isNaN(d.getTime())) return normFecha('');
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function fmtFechaVE(iso) {
        const s = normFecha(iso);
        const p = s.split('-');
        return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s;
    }

    function normalizarUnidad(u) {
        const s = String(u || '').trim();
        if (!s || /^unidad(es)?$/i.test(s) || /^unds?$/i.test(s)) return 'Unds';
        return s;
    }

    const ViasaContabilidadInventariosLegalEngine = {
        initialized: false,
        movimientos: [],
        config: {
            id: 'art177-cfg-principal',
            metodoValoracion: 'PROMEDIO_PONDERADO', // 'PROMEDIO_PONDERADO' | 'PEPS'
            updatedAt: ''
        },
        periodoMes: '',
        filtroTexto: '',
        filtroGrupo: 'CON_MOVIMIENTO', // 'TODOS' | 'CON_MOVIMIENTO' | 'MATERIA_PRIMA' | 'PROPIA' | 'VIVERES'
        _draftMerma: null,

        getPeriodoDefault() {
            const fEng = window.ViasaContabilidadFiscalEngine;
            if (fEng && typeof fEng.getPeriodoYYYYMM === 'function') {
                return fEng.getPeriodoYYYYMM();
            }
            const d = new Date();
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        },

        getPeriodo() {
            if (!this.periodoMes) this.periodoMes = this.getPeriodoDefault();
            return this.periodoMes;
        },

        getTasaBCV() {
            return window.ViasaContabilidadViasaEngine?.getTasaBCV?.() || Number(window.ViasaApp?.tasaBCV) || 36.85;
        },

        getEmpresaCfg() {
            return window.ViasaContabilidadFiscalEngine?.empresaConfig || {
                razonSocial: 'Panadería y Pastelería Nueva Viasa, C.A.',
                rif: 'J-31163165-8',
                domicilioFiscal: 'Av. San Salvador c/c Calle Colón, Edif. Portugal, PB, Locales 1 y 2, Sector La Sabanita, Ciudad Bolívar, Edo. Bolívar'
            };
        },

        async init() {
            if (this.initialized) return;
            this.initialized = true;
            await this.cargarDesdeStorage();
        },

        async recargarDesdeStorage({ renderIfActive = false } = {}) {
            await this.cargarDesdeStorage();
            if (renderIfActive && window.ViasaApp?.currentView === 'contabilidad') {
                window.ViasaContabilidadViasaEngine?.render?.();
            }
        },

        async _cargarCol(storeName, lsKey, fallback = []) {
            let dbData = null;
            if (window.ViasaStorage && typeof window.ViasaStorage.obtenerColeccion === 'function') {
                try {
                    if (window.ViasaStorage.initPromise) await window.ViasaStorage.initPromise.catch(() => {});
                    dbData = await window.ViasaStorage.obtenerColeccion(storeName);
                } catch (_) {}
            }
            if (Array.isArray(dbData) && dbData.length > 0) return dbData;
            try {
                const raw = localStorage.getItem(LS_PREFIX + lsKey);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
                }
            } catch (_) {}
            return fallback;
        },

        async _guardarCol(storeName, lsKey, data) {
            try { localStorage.setItem(LS_PREFIX + lsKey, JSON.stringify(data)); } catch (_) {}
            if (window.ViasaStorage && typeof window.ViasaStorage.guardarColeccion === 'function') {
                try { await window.ViasaStorage.guardarColeccion(storeName, data); } catch (_) {}
            }
        },

        async cargarDesdeStorage() {
            this.movimientos = await this._cargarCol(STORE_MOVS, 'movs', []);
            const cfgArr = await this._cargarCol(STORE_CFG, 'cfg', []);
            if (Array.isArray(cfgArr) && cfgArr.length > 0) {
                this.config = {
                    ...this.config,
                    ...cfgArr[0],
                    metodoValoracion: cfgArr[0].metodoValoracion === 'PEPS' ? 'PEPS' : 'PROMEDIO_PONDERADO'
                };
            }
        },

        // ======================================================================
        // CONSOLIDACIÓN DE CATÁLOGO E INVENTARIO HISTÓRICO (ART. 177 RLISLR)
        // ======================================================================
        _recolectarSkusBase() {
            const mapa = new Map();
            const tasa = this.getTasaBCV();

            const clasificarGrupo = (tabCat, origen, subcat, sku, nombre) => {
                const tc = String(tabCat || '').toLowerCase();
                const o = String(origen || '').toLowerCase();
                const sc = String(subcat || '').toLowerCase();
                const sk = String(sku || '').toUpperCase();
                const nm = String(nombre || '').toLowerCase();
                if (sk.startsWith('MP-') || tc.includes('materia') || sc.includes('materia prima') || /harina de trigo panadera|levadura fresca|az[uú]car refinada industrial|manteca industrial/i.test(nm)) {
                    return 'MATERIA_PRIMA';
                }
                if (tc === 'propia' || o === 'panv' || o === 'panaderia' || o === 'pasteleria' || o === 'cafetin' || sk.startsWith('PNV-')) {
                    return 'PROPIA';
                }
                return 'VIVERES';
            };

            const upsertSku = (item) => {
                const rawSku = String(item.sku || item.id || '').trim();
                if (!rawSku) return;
                const key = rawSku.toUpperCase();
                const prev = mapa.get(key);
                const stock = Math.max(0, round3(item.stock ?? 0));
                const costoHistBs = item.costoHistBs > 0
                    ? round2(item.costoHistBs)
                    : (item.costoUSD > 0 ? round2(item.costoUSD * tasa) : (prev?.costoHistBs || 0));

                if (!prev) {
                    mapa.set(key, {
                        sku: rawSku,
                        id: item.id || rawSku,
                        nombre: String(item.nombre || rawSku).trim(),
                        unidad: normalizarUnidad(item.unidad),
                        grupo: item.grupo || clasificarGrupo(item.tabCat, item.origen, item.subcat, rawSku, item.nombre),
                        stockActual: stock,
                        costoHistBs: costoHistBs > 0 ? costoHistBs : round2(Math.max(1, (Number(item.precioUSD) || 1) * 0.70 * tasa)),
                        precioUSD: round2(item.precioUSD || 0)
                    });
                } else {
                    if (stock > prev.stockActual) prev.stockActual = stock;
                    if (costoHistBs > 0 && prev.costoHistBs <= 0) prev.costoHistBs = costoHistBs;
                    if (item.grupo === 'MATERIA_PRIMA') prev.grupo = 'MATERIA_PRIMA';
                }
            };

            // 1. Almacén e Inventarios (Depósito + Piso en unidades base)
            const alm = window.ViasaAlmacenEngine;
            if (alm && typeof alm.init === 'function') {
                try { if (!Array.isArray(alm.items) || alm.items.length === 0) alm.init(); } catch (_) {}
                for (const it of (alm.items || [])) {
                    if (!it) continue;
                    const totBase = typeof alm.calcularStockTotalBase === 'function'
                        ? alm.calcularStockTotalBase(it)
                        : ((Number(it.stockAlmacen) || 0) * (Number(it.factorConversion) || 1) + (Number(it.stockPiso) || 0));
                    upsertSku({
                        id: it.id,
                        sku: it.sku || it.id,
                        nombre: it.nombre,
                        unidad: it.unidadPiso || 'Unds',
                        tabCat: it.tabCategoria,
                        subcat: it.subcategoria,
                        stock: totBase,
                        costoUSD: Number(it.costoUnitUSD || 0),
                        costoHistBs: Number(it.costoHistoricoBs || 0),
                        precioUSD: Number(it.precioVentaUSD || 0)
                    });
                }
            }

            // 2. Productos POS / Víveres / PANV
            const prodsPos = Array.isArray(window.ViasaDatabase?.productos) ? window.ViasaDatabase.productos : [];
            for (const p of prodsPos) {
                if (!p) continue;
                const sku = p.sku_interno || p.sku || p.id;
                const precioUSD = Number(p.precio_sugerido_usd ?? p.precio_usd ?? p.pvp_usd ?? p.precioUSD ?? 0);
                const costoUSD = Number(p.costo_usd ?? p.costoUSD ?? (precioUSD > 0 ? precioUSD * 0.72 : 0));
                upsertSku({
                    id: p.id || sku,
                    sku,
                    nombre: p.nombre,
                    unidad: p.unidad || p.presentacion || 'Unds',
                    origen: p.origen || p.categoria,
                    subcat: p.familia_nombre || p.categoria,
                    stock: Number(p.stock_actual ?? p.stock ?? 0),
                    costoUSD,
                    costoHistBs: Number(p.costo_historico_bs || 0),
                    precioUSD
                });
            }

            return mapa;
        },

        calcularLibroArt177Mes(periodoYYYYMM = this.getPeriodo(), opts = {}) {
            const periodo = String(periodoYYYYMM || this.getPeriodo()).slice(0, 7);
            const metodo = opts.metodoValoracion || this.config.metodoValoracion || 'PROMEDIO_PONDERADO';
            const tasaActual = this.getTasaBCV();
            const skusMap = this._recolectarSkusBase();

            // Estructuras por SKU para entradas, salidas y mermas del mes
            const movPorSku = new Map();
            const ensureAcc = (skuKey) => {
                if (!movPorSku.has(skuKey)) {
                    movPorSku.set(skuKey, {
                        capasEntrada: [], // { fecha, cant, costoUnitBs, costoTotalBs }
                        entradasCant: 0,
                        entradasBs: 0,
                        salidasCant: 0,
                        mermasCant: 0,
                        mermasBs: 0,
                        motivosSet: new Set()
                    });
                }
                return movPorSku.get(skuKey);
            };

            const resolveSkuKey = (skuOrId, nombreFallback = '') => {
                const s = String(skuOrId || '').trim().toUpperCase();
                if (s && skusMap.has(s)) return s;
                for (const [k, v] of skusMap.entries()) {
                    if (String(v.id || '').toUpperCase() === s) return k;
                    if (nombreFallback && v.nombre.toLowerCase() === String(nombreFallback).toLowerCase().trim()) return k;
                }
                return s || null;
            };

            // 1. Kardex de Almacén (Entradas y Salidas del período)
            const kardex = Array.isArray(window.ViasaAlmacenEngine?.kardex) ? window.ViasaAlmacenEngine.kardex : [];
            for (const k of kardex) {
                if (!k) continue;
                const f = normFecha(k.fechaISO);
                if (!f.startsWith(periodo)) continue;
                const key = resolveSkuKey(k.sku || k.itemId, k.nombre);
                if (!key || !skusMap.has(key)) continue;
                const acc = ensureAcc(key);
                const meta = skusMap.get(key);
                const cant = Math.abs(round3(k.cantidadBase || 0));
                if (cant <= 0) continue;

                if (k.tipo === 'ENTRADA_COMPRA' || k.tipo === 'ENTRADA_PRODUCCION') {
                    const cUnitBs = Number(k.costoUnitBs) > 0 ? round2(k.costoUnitBs) : meta.costoHistBs;
                    const totBs = round2(cant * cUnitBs);
                    acc.entradasCant = round3(acc.entradasCant + cant);
                    acc.entradasBs = round2(acc.entradasBs + totBs);
                    acc.capasEntrada.push({ fecha: f, cant, costoUnitBs: cUnitBs, costoTotalBs: totBs });
                } else if (k.tipo === 'SALIDA_VENTA' || k.tipo === 'CONSUMO_PRODUCCION') {
                    acc.salidasCant = round3(acc.salidasCant + cant);
                } else if (k.tipo === 'AJUSTE_CONTEO_CIEGO' && Number(k.cantidadBase) < 0) {
                    const cBs = round2(cant * meta.costoHistBs);
                    acc.mermasCant = round3(acc.mermasCant + cant);
                    acc.mermasBs = round2(acc.mermasBs + cBs);
                    acc.motivosSet.add('Ajuste Físico');
                }
            }

            // 2. Ventas POS del período (cuando no hayan generado kardex duplicado)
            const kardexSalesByRef = new Set(kardex.filter(k => k && k.tipo === 'SALIDA_VENTA' && k.referencia).map(k => String(k.referencia)));
            const ventasPOS = Array.isArray(window.ViasaDatabase?.ventas) ? window.ViasaDatabase.ventas : [];
            for (const v of ventasPOS) {
                if (!v || !Array.isArray(v.items)) continue;
                const f = normFecha(v.fecha);
                if (!f.startsWith(periodo)) continue;
                if (v.numeroFactura && kardexSalesByRef.has(String(v.numeroFactura))) continue;
                for (const it of v.items) {
                    const key = resolveSkuKey(it.sku || it.productoId || it.id, it.nombre);
                    if (!key || !skusMap.has(key)) continue;
                    const acc = ensureAcc(key);
                    const cant = Math.abs(round3(it.cantidad || 1));
                    acc.salidasCant = round3(acc.salidasCant + cant);
                }
            }

            // 3. Mermas / Retiros / Autoconsumo / Entradas manuales Art. 177 del período
            const mermasDB = Array.isArray(window.ViasaDatabase?.mermas) ? window.ViasaDatabase.mermas : [];
            for (const m of mermasDB) {
                if (!m) continue;
                const f = normFecha(m.fecha);
                if (!f.startsWith(periodo)) continue;
                const key = resolveSkuKey(m.sku || m.productoId, m.producto || m.nombre);
                if (!key || !skusMap.has(key)) continue;
                const acc = ensureAcc(key);
                const meta = skusMap.get(key);
                const cant = Math.abs(round3(m.cantidad || 0));
                if (cant <= 0) continue;
                const cUnitBs = Number(m.costoUnitBs) > 0 ? round2(m.costoUnitBs) : meta.costoHistBs;
                acc.mermasCant = round3(acc.mermasCant + cant);
                acc.mermasBs = round2(acc.mermasBs + round2(cant * cUnitBs));
                acc.motivosSet.add(m.motivo || 'Merma/Vencimiento');
            }

            for (const mv of (this.movimientos || [])) {
                if (!mv) continue;
                const f = normFecha(mv.fecha);
                if (!f.startsWith(periodo)) continue;
                const key = resolveSkuKey(mv.sku, mv.nombre);
                if (!key || !skusMap.has(key)) continue;
                const acc = ensureAcc(key);
                const meta = skusMap.get(key);
                const cant = Math.abs(round3(mv.cantidad || 0));
                if (cant <= 0) continue;
                const cUnitBs = Number(mv.costoUnitBs) > 0 ? round2(mv.costoUnitBs) : meta.costoHistBs;
                if (mv.tipoMovimiento === 'ENTRADA') {
                    const totBs = round2(cant * cUnitBs);
                    acc.entradasCant = round3(acc.entradasCant + cant);
                    acc.entradasBs = round2(acc.entradasBs + totBs);
                    acc.capasEntrada.push({ fecha: f, cant, costoUnitBs: cUnitBs, costoTotalBs: totBs });
                } else {
                    acc.mermasCant = round3(acc.mermasCant + cant);
                    acc.mermasBs = round2(acc.mermasBs + round2(cant * cUnitBs));
                    acc.motivosSet.add(mv.motivo || 'Merma/Vencimiento');
                }
            }

            // 4. Valoración estricta a Costo Histórico en Bolívares (Promedio Ponderado o PEPS)
            const filas = [];
            for (const [key, meta] of skusMap.entries()) {
                const acc = movPorSku.get(key) || {
                    capasEntrada: [],
                    entradasCant: 0,
                    entradasBs: 0,
                    salidasCant: 0,
                    mermasCant: 0,
                    mermasBs: 0,
                    motivosSet: new Set()
                };

                // Derivar Inventario Inicial coherente con stock actual + movimientos del período
                const cantEntradas = round3(acc.entradasCant);
                const cantSalidas = round3(acc.salidasCant);
                const cantMermas = round3(acc.mermasCant);
                const cantInicial = Math.max(0, round3(meta.stockActual - cantEntradas + cantSalidas + cantMermas));
                const costoUnitInicialBs = round2(meta.costoHistBs);
                const totalInicialBs = round2(cantInicial * costoUnitInicialBs);

                const cantTotalDisp = round3(cantInicial + cantEntradas);
                const totalDispBs = round2(totalInicialBs + acc.entradasBs);

                let costoUnitPromBs = costoUnitInicialBs;
                let salidasBs = 0;
                let mermasBs = round2(acc.mermasBs);
                let valorFinalBs = 0;
                const cantFinal = Math.max(0, round3(cantInicial + cantEntradas - cantSalidas - cantMermas));

                if (metodo === 'PEPS') {
                    // Flujo estricto PEPS por capas históricas
                    const capas = [];
                    if (cantInicial > 0) capas.push({ cant: cantInicial, costo: costoUnitInicialBs });
                    acc.capasEntrada
                        .slice()
                        .sort((a, b) => a.fecha.localeCompare(b.fecha))
                        .forEach(c => capas.push({ cant: c.cant, costo: c.costoUnitBs }));

                    const consumirPEPS = (reqCant) => {
                        let rem = round3(reqCant);
                        let costAcc = 0;
                        while (rem > 0.0001 && capas.length > 0) {
                            const head = capas[0];
                            const take = Math.min(rem, head.cant);
                            costAcc += take * head.costo;
                            head.cant = round3(head.cant - take);
                            rem = round3(rem - take);
                            if (head.cant <= 0.0001) capas.shift();
                        }
                        if (rem > 0.0001) costAcc += rem * costoUnitInicialBs;
                        return round2(costAcc);
                    };

                    salidasBs = consumirPEPS(cantSalidas);
                    const mermasPepsBs = cantMermas > 0 ? consumirPEPS(cantMermas) : 0;
                    if (mermasBs <= 0) mermasBs = mermasPepsBs;
                    valorFinalBs = round2(capas.reduce((s, cp) => s + (cp.cant * cp.costo), 0));
                    if (cantFinal > 0 && valorFinalBs === 0) valorFinalBs = round2(cantFinal * costoUnitInicialBs);
                    costoUnitPromBs = cantFinal > 0 ? round2(valorFinalBs / cantFinal) : costoUnitInicialBs;
                } else {
                    // Promedio Ponderado Histórico en Bolívares
                    costoUnitPromBs = cantTotalDisp > 0 ? round2(totalDispBs / cantTotalDisp) : costoUnitInicialBs;
                    salidasBs = round2(cantSalidas * costoUnitPromBs);
                    if (mermasBs <= 0 && cantMermas > 0) mermasBs = round2(cantMermas * costoUnitPromBs);
                    valorFinalBs = cantFinal > 0 ? Math.max(0, round2(totalDispBs - salidasBs - mermasBs)) : 0;
                    if (cantFinal > 0 && valorFinalBs === 0) valorFinalBs = round2(cantFinal * costoUnitPromBs);
                    if (cantFinal > 0) costoUnitPromBs = round2(valorFinalBs / cantFinal);
                }

                const tieneActividad = cantInicial > 0 || cantEntradas > 0 || cantSalidas > 0 || cantMermas > 0 || cantFinal > 0;
                const motivoMerma = acc.motivosSet.size > 0 ? Array.from(acc.motivosSet).join(', ') : '—';

                filas.push({
                    sku: meta.sku,
                    id: meta.id,
                    nombre: meta.nombre,
                    unidad: meta.unidad,
                    grupo: meta.grupo,
                    tieneActividad,
                    cantInicial,
                    costoUnitInicialBs,
                    totalInicialBs,
                    cantEntradas,
                    entradasBs: round2(acc.entradasBs),
                    cantSalidas,
                    salidasBs,
                    cantMermas,
                    motivoMerma,
                    mermasBs,
                    cantFinal,
                    costoUnitFinalBs: costoUnitPromBs,
                    valorFinalBs,
                    valorFinalUSDRef: round2(valorFinalBs / (tasaActual || 1))
                });
            }

            filas.sort((a, b) => {
                if (a.tieneActividad !== b.tieneActividad) return a.tieneActividad ? -1 : 1;
                return a.sku.localeCompare(b.sku, 'es', { numeric: true });
            });

            const totales = filas.reduce((acc, r) => {
                acc.totInicialBs = round2(acc.totInicialBs + r.totalInicialBs);
                acc.totEntradasBs = round2(acc.totEntradasBs + r.entradasBs);
                acc.totSalidasBs = round2(acc.totSalidasBs + r.salidasBs);
                acc.totMermasBs = round2(acc.totMermasBs + r.mermasBs);
                acc.totFinalBs = round2(acc.totFinalBs + r.valorFinalBs);
                acc.totFinalUSDRef = round2(acc.totFinalUSDRef + r.valorFinalUSDRef);
                acc.cantFinalTotal = round3(acc.cantFinalTotal + r.cantFinal);
                if (r.grupo === 'MATERIA_PRIMA') acc.porGrupo.materiaPrimaBs = round2(acc.porGrupo.materiaPrimaBs + r.valorFinalBs);
                else if (r.grupo === 'PROPIA') acc.porGrupo.produccionPropiaBs = round2(acc.porGrupo.produccionPropiaBs + r.valorFinalBs);
                else acc.porGrupo.viveresReventaBs = round2(acc.porGrupo.viveresReventaBs + r.valorFinalBs);
                if (r.tieneActividad) acc.skusActivos += 1;
                return acc;
            }, {
                totInicialBs: 0,
                totEntradasBs: 0,
                totSalidasBs: 0,
                totMermasBs: 0,
                totFinalBs: 0,
                totFinalUSDRef: 0,
                cantFinalTotal: 0,
                skusActivos: 0,
                porGrupo: { materiaPrimaBs: 0, produccionPropiaBs: 0, viveresReventaBs: 0 }
            });

            return {
                periodo,
                metodo,
                tasaActual,
                filas,
                totales
            };
        },

        // ======================================================================
        // SUB-PESTAÑA 1: LIBRO DE ENTRADAS Y SALIDAS (ART. 177 RLISLR)
        // ======================================================================
        async cambiarMetodoValoracion(metodo) {
            this.config.metodoValoracion = metodo === 'PEPS' ? 'PEPS' : 'PROMEDIO_PONDERADO';
            this.config.updatedAt = new Date().toISOString();
            await this._guardarCol(STORE_CFG, 'cfg', [this.config]);
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        cambiarPeriodoArt177(val) {
            if (val) this.periodoMes = String(val).slice(0, 7);
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        setFiltroArt177(campo, val) {
            if (campo === 'texto') this.filtroTexto = val;
            if (campo === 'grupo') this.filtroGrupo = val;
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        renderSubLibroArt177(m) {
            const periodo = this.getPeriodo();
            const data = this.calcularLibroArt177Mes(periodo);
            const q = String(this.filtroTexto || '').trim().toLowerCase();

            const filasVisibles = data.filas.filter(r => {
                if (this.filtroGrupo === 'CON_MOVIMIENTO' && !r.tieneActividad) return false;
                if (this.filtroGrupo === 'MATERIA_PRIMA' && r.grupo !== 'MATERIA_PRIMA') return false;
                if (this.filtroGrupo === 'PROPIA' && r.grupo !== 'PROPIA') return false;
                if (this.filtroGrupo === 'VIVERES' && r.grupo !== 'VIVERES') return false;
                if (q && !`${r.sku} ${r.nombre}`.toLowerCase().includes(q)) return false;
                return true;
            });

            const mermasMes = (this.movimientos || [])
                .filter(mv => mv && normFecha(mv.fecha).startsWith(periodo))
                .sort((a, b) => normFecha(b.fecha).localeCompare(normFecha(a.fecha)));

            return `
                <div class="cv-fiscal-note">
                    <strong>Art. 177 Reglamento de la Ley de ISLR:</strong> Control mensual obligatorio de entradas, salidas, mermas, retiros y autoconsumo valorado estrictamente a <strong>Costo Histórico en Bolívares</strong> (${data.metodo === 'PEPS' ? 'PEPS / FIFO' : 'Promedio Ponderado'}).
                </div>

                <div class="cv-toolbar">
                    <div class="cv-toolbar-filters">
                        <label class="cv-lbl" style="margin:0;">Mes:</label>
                        <input type="month" id="cv-art177-mes" class="cv-input" value="${esc(periodo)}" onchange="ViasaContabilidadInventariosLegalEngine.cambiarPeriodoArt177(this.value)">
                        <label class="cv-lbl" style="margin:0;">Método:</label>
                        <select id="cv-art177-metodo" class="cv-select" onchange="ViasaContabilidadInventariosLegalEngine.cambiarMetodoValoracion(this.value)">
                            <option value="PROMEDIO_PONDERADO" ${data.metodo === 'PROMEDIO_PONDERADO' ? 'selected' : ''}>Promedio Ponderado</option>
                            <option value="PEPS" ${data.metodo === 'PEPS' ? 'selected' : ''}>PEPS (Primero Entrar, Primero Salir)</option>
                        </select>
                        <input type="text" id="cv-art177-buscar" class="cv-input" placeholder="Buscar SKU o descripción..." value="${esc(this.filtroTexto)}" oninput="ViasaContabilidadInventariosLegalEngine.setFiltroArt177('texto', this.value)">
                        <select id="cv-art177-grupo" class="cv-select" onchange="ViasaContabilidadInventariosLegalEngine.setFiltroArt177('grupo', this.value)">
                            <option value="CON_MOVIMIENTO" ${this.filtroGrupo === 'CON_MOVIMIENTO' ? 'selected' : ''}>Con Stock o Mov. (${data.totales.skusActivos})</option>
                            <option value="TODOS" ${this.filtroGrupo === 'TODOS' ? 'selected' : ''}>Todo el Catálogo (${data.filas.length})</option>
                            <option value="MATERIA_PRIMA" ${this.filtroGrupo === 'MATERIA_PRIMA' ? 'selected' : ''}>Materia Prima</option>
                            <option value="PROPIA" ${this.filtroGrupo === 'PROPIA' ? 'selected' : ''}>Producción Propia / PANV</option>
                            <option value="VIVERES" ${this.filtroGrupo === 'VIVERES' ? 'selected' : ''}>Víveres y Reventa</option>
                        </select>
                    </div>
                    <div class="cv-toolbar-actions">
                        <button type="button" class="cv-btn-amber" id="cv-btn-add-merma-177" onclick="ViasaContabilidadInventariosLegalEngine.abrirModalMermaRetiro()">
                            <i class="fa-solid fa-plus"></i> Registrar Merma / Retiro / Autoconsumo
                        </button>
                        <button type="button" class="cv-btn-outline" id="cv-btn-csv-177" onclick="ViasaContabilidadInventariosLegalEngine.exportarLibroArt177ExcelCSV()">
                            <i class="fa-solid fa-file-excel"></i> Excel / CSV
                        </button>
                        <button type="button" class="cv-btn-outline" id="cv-btn-pdf-177" onclick="ViasaContabilidadInventariosLegalEngine.imprimirLibroArt177()">
                            <i class="fa-solid fa-print"></i> PDF Oficial Art. 177
                        </button>
                    </div>
                </div>

                <div class="cv-summary-strip">
                    <span>Inicial Hist.: <strong>${fmtBs(data.totales.totInicialBs)}</strong></span>
                    <span>Entradas: <strong class="cv-txt-green">+${fmtBs(data.totales.totEntradasBs)}</strong></span>
                    <span>Salidas Ventas: <strong class="cv-txt-red">-${fmtBs(data.totales.totSalidasBs)}</strong></span>
                    <span>Mermas/Retiros: <strong class="cv-txt-amber">-${fmtBs(data.totales.totMermasBs)}</strong></span>
                    <span>Inventario Final (Bs.): <strong>${fmtBs(data.totales.totFinalBs)}</strong> <small>(Ref. ${fmtUSD(data.totales.totFinalUSDRef)})</small></span>
                </div>

                <div class="cv-table-wrap" style="max-height:430px; overflow:auto;">
                    <table class="cv-table cv-table-art177" id="cv-libro-art177-table">
                        <thead>
                            <tr>
                                <th rowspan="2">SKU</th>
                                <th rowspan="2">Descripción</th>
                                <th rowspan="2">Unid.</th>
                                <th colspan="3" class="cv-th-group">Inventario Inicial</th>
                                <th colspan="2" class="cv-th-group ok">Entradas (Compras / Prod.)</th>
                                <th colspan="2" class="cv-th-group err">Salidas por Ventas</th>
                                <th colspan="3" class="cv-th-group warn">Mermas / Retiros / Autoconsumo</th>
                                <th colspan="4" class="cv-th-group">Inventario Final</th>
                            </tr>
                            <tr>
                                <th class="num">Cant.</th>
                                <th class="num">Costo Hist. (Bs.)</th>
                                <th class="num">Total Ini. (Bs.)</th>
                                <th class="num">Cant.</th>
                                <th class="num">Costo Ent. (Bs.)</th>
                                <th class="num">Cant.</th>
                                <th class="num">Costo Sal. (Bs.)</th>
                                <th class="num">Cant.</th>
                                <th>Motivo</th>
                                <th class="num">Costo (Bs.)</th>
                                <th class="num">Cant. Final</th>
                                <th class="num">Costo Prom. (Bs.)</th>
                                <th class="num">Valor Final (Bs.)</th>
                                <th class="num">Ref. USD</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${filasVisibles.length === 0 ? `<tr><td colspan="17" class="cv-empty-cell">No hay artículos con los filtros seleccionados.</td></tr>`
                                : filasVisibles.map(r => `
                                    <tr>
                                        <td><strong>${esc(r.sku)}</strong></td>
                                        <td>${esc(r.nombre)}</td>
                                        <td>${esc(r.unidad)}</td>
                                        <td class="num">${fmtCant(r.cantInicial)}</td>
                                        <td class="num">${fmtBs(r.costoUnitInicialBs)}</td>
                                        <td class="num">${fmtBs(r.totalInicialBs)}</td>
                                        <td class="num cv-txt-green">${r.cantEntradas > 0 ? fmtCant(r.cantEntradas) : '0'}</td>
                                        <td class="num cv-txt-green">${fmtBs(r.entradasBs)}</td>
                                        <td class="num cv-txt-red">${r.cantSalidas > 0 ? fmtCant(r.cantSalidas) : '0'}</td>
                                        <td class="num cv-txt-red">${fmtBs(r.salidasBs)}</td>
                                        <td class="num cv-txt-amber">${r.cantMermas > 0 ? fmtCant(r.cantMermas) : '0'}</td>
                                        <td>${esc(r.motivoMerma)}</td>
                                        <td class="num cv-txt-amber">${fmtBs(r.mermasBs)}</td>
                                        <td class="num"><strong>${fmtCant(r.cantFinal)}</strong></td>
                                        <td class="num">${fmtBs(r.costoUnitFinalBs)}</td>
                                        <td class="num"><strong>${fmtBs(r.valorFinalBs)}</strong></td>
                                        <td class="num">${fmtUSD(r.valorFinalUSDRef)}</td>
                                    </tr>
                                `).join('')}
                        </tbody>
                        <tfoot>
                            <tr class="cv-tfoot-totals">
                                <td colspan="3"><strong>TOTALES GENERALES ART. 177 (${esc(periodo)})</strong></td>
                                <td colspan="2"></td>
                                <td class="num"><strong>${fmtBs(data.totales.totInicialBs)}</strong></td>
                                <td></td>
                                <td class="num cv-txt-green"><strong>${fmtBs(data.totales.totEntradasBs)}</strong></td>
                                <td></td>
                                <td class="num cv-txt-red"><strong>${fmtBs(data.totales.totSalidasBs)}</strong></td>
                                <td colspan="2"></td>
                                <td class="num cv-txt-amber"><strong>${fmtBs(data.totales.totMermasBs)}</strong></td>
                                <td class="num"><strong>${fmtCant(data.totales.cantFinalTotal)}</strong></td>
                                <td></td>
                                <td class="num"><strong>${fmtBs(data.totales.totFinalBs)}</strong></td>
                                <td class="num"><strong>${fmtUSD(data.totales.totFinalUSDRef)}</strong></td>
                            </tr>
                        </tfoot>
                    </table>
                </div>

                ${mermasMes.length > 0 ? `
                    <div style="margin-top:12px;">
                        <h4 style="margin:0 0 6px 0; font-size:12.5px; color:#2C180E;">Registro Detallado de Mermas, Retiros y Autoconsumo (${mermasMes.length})</h4>
                        <div class="cv-table-wrap">
                            <table class="cv-table" id="cv-art177-mermas-list">
                                <thead><tr><th>Fecha</th><th>SKU</th><th>Producto</th><th>Motivo</th><th class="num">Cant.</th><th class="num">Costo Unit. (Bs.)</th><th class="num">Total (Bs.)</th><th>Observación</th><th>Acción</th></tr></thead>
                                <tbody>
                                    ${mermasMes.map(mv => `
                                        <tr>
                                            <td>${fmtFechaVE(mv.fecha)}</td>
                                            <td><strong>${esc(mv.sku)}</strong></td>
                                            <td>${esc(mv.nombre)}</td>
                                            <td><span class="cv-kpi-badge warn">${esc(mv.motivo)}</span></td>
                                            <td class="num">${fmtCant(mv.cantidad)}</td>
                                            <td class="num">${fmtBs(mv.costoUnitBs)}</td>
                                            <td class="num cv-txt-red"><strong>${fmtBs(mv.costoTotalBs)}</strong></td>
                                            <td>${esc(mv.observacion || '—')}</td>
                                            <td><button type="button" class="cv-icon-btn err" title="Eliminar movimiento" onclick="ViasaContabilidadInventariosLegalEngine.eliminarMovimientoArt177('${esc(mv.id)}')"><i class="fa-solid fa-trash"></i></button></td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ` : ''}
            `;
        },

        abrirModalMermaRetiro() {
            const old = document.getElementById('cv-modal-merma-177');
            if (old) old.remove();

            const data = this.calcularLibroArt177Mes(this.getPeriodo());
            const skusList = data.filas.slice(0, 400);
            const first = skusList[0] || { sku: '', nombre: '', costoUnitFinalBs: 0 };

            const modal = document.createElement('div');
            modal.id = 'cv-modal-merma-177';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:680px;" role="dialog" aria-modal="true" aria-label="Registrar Merma, Retiro o Autoconsumo">
                    <div class="cv-modal-head">
                        <div>
                            <h3 class="cv-modal-title"><i class="fa-solid fa-boxes-stacked"></i> Registrar Merma / Retiro / Autoconsumo (Art. 177 RLISLR)</h3>
                            <div class="cv-modal-sub">Valorado a Costo Histórico en Bolívares • Genera asiento cuadrado automático en Comprobantes</div>
                        </div>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-modal-merma-177')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-form-grid" style="grid-template-columns:repeat(2,1fr);">
                            <div style="grid-column:span 2;">
                                <label class="cv-lbl">Artículo / SKU del Catálogo</label>
                                <select id="cv-m177-sku" class="cv-select" style="width:100%;" onchange="ViasaContabilidadInventariosLegalEngine._onSelectSkuMerma(this.value)">
                                    ${skusList.map(r => `<option value="${esc(r.sku)}" data-cost="${r.costoUnitFinalBs.toFixed(2)}" data-name="${esc(r.nombre)}" data-grp="${esc(r.grupo)}">${esc(r.sku)} — ${esc(r.nombre)} (Disp: ${fmtCant(r.cantFinal)} • Costo: ${fmtBs(r.costoUnitFinalBs)})</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label class="cv-lbl">Fecha del Movimiento</label>
                                <input type="date" id="cv-m177-fecha" class="cv-input" style="width:100%;" value="${esc(normFecha())}">
                            </div>
                            <div>
                                <label class="cv-lbl">Motivo Legal Art. 177</label>
                                <select id="cv-m177-motivo" class="cv-select" style="width:100%;">
                                    ${MOTIVOS_MERMA.map(mt => `<option value="${esc(mt)}">${esc(mt)}</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label class="cv-lbl">Cantidad</label>
                                <input type="number" step="0.01" id="cv-m177-cant" class="cv-input num" style="width:100%;" value="1" oninput="ViasaContabilidadInventariosLegalEngine._recalcMermaTotal()">
                            </div>
                            <div>
                                <label class="cv-lbl">Costo Unitario Histórico (Bs.)</label>
                                <input type="number" step="0.01" id="cv-m177-costo" class="cv-input num" style="width:100%;" value="${Number(first.costoUnitFinalBs || 0).toFixed(2)}" oninput="ViasaContabilidadInventariosLegalEngine._recalcMermaTotal()">
                            </div>
                            <div style="grid-column:span 2;">
                                <label class="cv-lbl">Observación / Respaldo de Acta</label>
                                <input type="text" id="cv-m177-obs" class="cv-input" style="width:100%;" placeholder="Ej: Pan del día anterior / retiro gerencial / conteo físico">
                            </div>
                        </div>
                        <div class="cv-totals-bar" style="margin-top:12px;">
                            <span>Costo Total Histórico del Movimiento:</span>
                            <strong id="cv-m177-total-preview" class="cv-txt-red">${fmtBs(first.costoUnitFinalBs || 0)}</strong>
                        </div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="document.getElementById('cv-modal-merma-177')?.remove()">Cancelar</button>
                        <button type="button" class="cv-btn-primary" id="cv-btn-save-m177" onclick="ViasaContabilidadInventariosLegalEngine.guardarModalMermaRetiro()">
                            <i class="fa-solid fa-check-double"></i> Guardar y Contabilizar
                        </button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        _onSelectSkuMerma(sku) {
            const sel = document.getElementById('cv-m177-sku');
            const opt = sel?.selectedOptions?.[0];
            const costEl = document.getElementById('cv-m177-costo');
            if (opt && costEl) {
                costEl.value = Number(opt.dataset.cost || 0).toFixed(2);
                this._recalcMermaTotal();
            }
        },

        _recalcMermaTotal() {
            const cant = Math.max(0, Number(document.getElementById('cv-m177-cant')?.value || 0));
            const cost = Math.max(0, Number(document.getElementById('cv-m177-costo')?.value || 0));
            const prev = document.getElementById('cv-m177-total-preview');
            if (prev) prev.textContent = fmtBs(round2(cant * cost));
        },

        async guardarModalMermaRetiro() {
            const sel = document.getElementById('cv-m177-sku');
            const opt = sel?.selectedOptions?.[0];
            const sku = String(sel?.value || '').trim();
            const nombre = String(opt?.dataset?.name || sku || 'Artículo sin especificar');
            const grupo = String(opt?.dataset?.grp || 'VIVERES');
            const fecha = normFecha(document.getElementById('cv-m177-fecha')?.value);
            const motivo = String(document.getElementById('cv-m177-motivo')?.value || 'Merma/Vencimiento');
            const cantidad = Math.max(0, round3(document.getElementById('cv-m177-cant')?.value || 0));
            const costoUnitBs = Math.max(0, round2(document.getElementById('cv-m177-costo')?.value || 0));
            const observacion = String(document.getElementById('cv-m177-obs')?.value || '').trim();
            const costoTotalBs = round2(cantidad * costoUnitBs);
            const tasa = this.getTasaBCV();

            const rec = {
                id: 'M177-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
                tipoMovimiento: 'MERMA_RETIRO',
                sku,
                nombre,
                grupo,
                fecha,
                motivo,
                cantidad,
                costoUnitBs,
                costoTotalBs,
                observacion,
                tasaBCV: tasa,
                updatedAt: new Date().toISOString()
            };

            this.movimientos.unshift(rec);
            await this._guardarCol(STORE_MOVS, 'movs', this.movimientos);

            let compMerma = null;
            if (costoTotalBs > 0 && window.ViasaContabilidadViasaEngine?.registrarOActualizarComprobanteFiscal) {
                const ctaInv = grupo === 'MATERIA_PRIMA'
                    ? { codigo: '1.1.04.01', nombre: 'Inventario de Materia Prima (Panadería)' }
                    : { codigo: '1.1.04.02', nombre: 'Inventario de Mercancía / Víveres' };
                const montoUSD = round2(costoTotalBs / (tasa || 1));

                compMerma = await window.ViasaContabilidadViasaEngine.registrarOActualizarComprobanteFiscal({
                    fecha,
                    tipo: 'Ajuste',
                    tasaBCV: tasa,
                    descripcion: `${motivo} Art. 177 RLISLR — ${nombre} (${fmtCant(cantidad)} unid.)`,
                    referencia: `ART177-${sku}`,
                    sourceModule: 'INVENTARIOS_177',
                    sourceId: rec.id,
                    sourceEventId: `INV177:MERMA:${rec.id}`,
                    lineas: [
                        {
                            cuentaCodigo: '6.1.04.02',
                            cuentaNombre: 'Mermas, Retiros y Autoconsumo de Inventarios',
                            descripcion: `${motivo} ${sku} — ${observacion || nombre}`,
                            debeBs: costoTotalBs,
                            haberBs: 0,
                            debeUSD: montoUSD,
                            haberUSD: 0
                        },
                        {
                            cuentaCodigo: ctaInv.codigo,
                            cuentaNombre: ctaInv.nombre,
                            descripcion: `Descargo costo histórico Art. 177 (${sku})`,
                            debeBs: 0,
                            haberBs: costoTotalBs,
                            debeUSD: 0,
                            haberUSD: montoUSD
                        }
                    ]
                });
            }
            window.ViasaContabilidadNCUEngine?.upsertDesdeArt177?.(rec, compMerma);

            document.getElementById('cv-modal-merma-177')?.remove();
            window.ViasaContabilidadViasaEngine?.render?.();
            window.ViasaApp?.mostrarNotificacionToast?.(`✅ ${motivo} registrada en Libro Art. 177 (${fmtBs(costoTotalBs)}).`, 'success');
            return rec;
        },

        async eliminarMovimientoArt177(movId) {
            this.movimientos = (this.movimientos || []).filter(m => m.id !== movId);
            await this._guardarCol(STORE_MOVS, 'movs', this.movimientos);
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        exportarLibroArt177ExcelCSV() {
            const data = this.calcularLibroArt177Mes(this.getPeriodo());
            const rows = [
                ['SKU', 'Descripcion', 'Unidad', 'Cant_Inicial', 'Costo_Unit_Inicial_Bs', 'Total_Inicial_Bs', 'Cant_Entradas', 'Costo_Entradas_Bs', 'Cant_Salidas', 'Costo_Salidas_Bs', 'Cant_Mermas', 'Motivo_Merma', 'Costo_Mermas_Bs', 'Cant_Final', 'Costo_Prom_Final_Bs', 'Valor_Final_Bs', 'Ref_USD']
            ];
            data.filas.forEach(r => {
                rows.push([
                    r.sku, r.nombre, r.unidad,
                    r.cantInicial, r.costoUnitInicialBs, r.totalInicialBs,
                    r.cantEntradas, r.entradasBs,
                    r.cantSalidas, r.salidasBs,
                    r.cantMermas, r.motivoMerma, r.mermasBs,
                    r.cantFinal, r.costoUnitFinalBs, r.valorFinalBs, r.valorFinalUSDRef
                ]);
            });

            if (window.XLSX && typeof window.XLSX.utils?.book_new === 'function') {
                const wb = window.XLSX.utils.book_new();
                const ws = window.XLSX.utils.aoa_to_sheet(rows);
                window.XLSX.utils.book_append_sheet(wb, ws, 'Libro_Art_177');
                window.XLSX.writeFile(wb, `Libro_Art177_LISLR_VIASA_${data.periodo}.xlsx`);
                return true;
            }
            this._dlCSV(`Libro_Art177_LISLR_VIASA_${data.periodo}.csv`, rows[0], rows.slice(1));
            return true;
        },

        generarHTMLLibroArt177() {
            const data = this.calcularLibroArt177Mes(this.getPeriodo());
            const c = this.getEmpresaCfg();
            const visibles = data.filas.filter(r => r.tieneActividad).slice(0, 500);
            return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Libro Art. 177 RLISLR - ${esc(data.periodo)}</title>
                <style>body{font-family:Arial,sans-serif;color:#111;margin:20px;font-size:10.5px;} .hdr{border-bottom:2px solid #2C180E;padding-bottom:8px;margin-bottom:12px;display:flex;justify-content:space-between;} table{width:100%;border-collapse:collapse;} th,td{border:1px solid #999;padding:4px 5px;} th{background:#f5f2eb;color:#2C180E;} .num{text-align:right;}</style></head>
                <body>
                    <div class="hdr">
                        <div><h2 style="margin:0;">${esc(c.razonSocial)}</h2><div>RIF: <strong>${esc(c.rif)}</strong> • ${esc(c.domicilioFiscal)}</div></div>
                        <div style="text-align:right;"><strong>LIBRO DE ENTRADAS Y SALIDAS DE INVENTARIOS (ART. 177 RLISLR)</strong><br>Período: ${esc(data.periodo)} • Método: ${esc(data.metodo)}<br>Moneda: Bolívares Históricos (Bs.)</div>
                    </div>
                    <table>
                        <thead><tr><th>SKU</th><th>Descripción</th><th>Unid.</th><th class="num">Ini. Cant</th><th class="num">Ini. Bs.</th><th class="num">Ent. Cant</th><th class="num">Ent. Bs.</th><th class="num">Sal. Cant</th><th class="num">Sal. Bs.</th><th class="num">Merma Cant</th><th class="num">Merma Bs.</th><th class="num">Final Cant</th><th class="num">Final Costo Bs.</th><th class="num">Final Valor Bs.</th></tr></thead>
                        <tbody>${visibles.map(r => `<tr><td>${esc(r.sku)}</td><td>${esc(r.nombre)}</td><td>${esc(r.unidad)}</td><td class="num">${fmtCant(r.cantInicial)}</td><td class="num">${fmtNum(r.totalInicialBs)}</td><td class="num">${fmtCant(r.cantEntradas)}</td><td class="num">${fmtNum(r.entradasBs)}</td><td class="num">${fmtCant(r.cantSalidas)}</td><td class="num">${fmtNum(r.salidasBs)}</td><td class="num">${fmtCant(r.cantMermas)}</td><td class="num">${fmtNum(r.mermasBs)}</td><td class="num">${fmtCant(r.cantFinal)}</td><td class="num">${fmtNum(r.costoUnitFinalBs)}</td><td class="num"><strong>${fmtNum(r.valorFinalBs)}</strong></td></tr>`).join('')}</tbody>
                        <tfoot><tr><th colspan="4">TOTALES</th><th class="num">${fmtNum(data.totales.totInicialBs)}</th><th></th><th class="num">${fmtNum(data.totales.totEntradasBs)}</th><th></th><th class="num">${fmtNum(data.totales.totSalidasBs)}</th><th></th><th class="num">${fmtNum(data.totales.totMermasBs)}</th><th class="num">${fmtCant(data.totales.cantFinalTotal)}</th><th></th><th class="num">${fmtNum(data.totales.totFinalBs)}</th></tr></tfoot>
                    </table>
                </body></html>`;
        },

        imprimirLibroArt177() {
            const win = window.open('', '_blank', 'width=1120,height=760');
            if (!win) {
                window.ViasaApp?.mostrarNotificacionToast?.('Permite ventanas emergentes para generar el PDF Art. 177.', 'warning');
                return;
            }
            win.document.write(this.generarHTMLLibroArt177());
            win.document.close();
            setTimeout(() => win.print(), 200);
        },

        // ======================================================================
        // SUB-PESTAÑA 2: LIBRO DE INVENTARIOS Y BALANCES (ART. 32 Y 35 C.Co.)
        // ======================================================================
        obtenerResumenInventariosYBalances(m) {
            const cEng = window.ViasaContabilidadViasaEngine;
            const f3 = window.ViasaContabilidadBancosCierresEngine;
            const rango = m?.rango || cEng?.getRangoFechas?.() || { desde: normFecha().slice(0, 7) + '-01', hasta: normFecha(), label: 'Mes Actual' };
            const periodo = String(rango.hasta || normFecha()).slice(0, 7);
            const art177 = this.calcularLibroArt177Mes(periodo);
            const er = f3?.calcularEstadoResultados ? f3.calcularEstadoResultados(rango) : null;
            const bg = f3?.calcularBalanceGeneral ? f3.calcularBalanceGeneral(rango.hasta) : null;
            const tasa = this.getTasaBCV();

            const saldosAcu = m?.saldosAcumulados || cEng?.calcularSaldosPorCuenta?.(cEng.comprobantes || [], { upToDate: rango.hasta }) || new Map();
            const gAcu = (cod) => saldosAcu.get(cod) || { saldoUSD: 0, saldoBs: 0 };

            const bancosLista = Array.isArray(f3?.cuentasBancarias) ? f3.cuentasBancarias : [];
            const disponibilidades = [
                { rubro: '1.1.01.01 — Caja Principal (Bs.)', bs: gAcu('1.1.01.01').saldoBs, usd: gAcu('1.1.01.01').saldoUSD },
                { rubro: '1.1.01.02 — Caja Divisas (USD)', bs: gAcu('1.1.01.02').saldoBs, usd: gAcu('1.1.01.02').saldoUSD },
                { rubro: `1.1.02.01 — Bancos Nacionales (${bancosLista.length} cuentas)`, bs: gAcu('1.1.02.01').saldoBs, usd: gAcu('1.1.02.01').saldoUSD },
                { rubro: '1.1.02.02 — Punto de Venta / Pago Móvil por Conciliar', bs: gAcu('1.1.02.02').saldoBs, usd: gAcu('1.1.02.02').saldoUSD }
            ];

            const cxcClientes = gAcu('1.1.03.01');
            const cxcCashea = gAcu('1.1.03.05');
            const casheaEnTransitoCount = (window.ViasaCasheaEngine?.operaciones || []).filter(o => o && o.estado !== 'liquidado' && o.estado !== 'anulado').length;

            const inventariosDetalle = [
                { categoria: 'Inventario de Materia Prima Panadera (Art. 177 Costo Histórico)', bs: art177.totales.porGrupo.materiaPrimaBs, usd: round2(art177.totales.porGrupo.materiaPrimaBs / tasa) },
                { categoria: 'Inventario de Producción Propia / PANV (Art. 177 Costo Histórico)', bs: art177.totales.porGrupo.produccionPropiaBs, usd: round2(art177.totales.porGrupo.produccionPropiaBs / tasa) },
                { categoria: 'Inventario de Víveres, Charcutería y Heladería (Art. 177 Costo Histórico)', bs: art177.totales.porGrupo.viveresReventaBs, usd: round2(art177.totales.porGrupo.viveresReventaBs / tasa) }
            ];

            const pasivosDetalle = [
                { rubro: '2.1.01.01 — Cuentas por Pagar Proveedores', bs: gAcu('2.1.01.01').saldoBs, usd: gAcu('2.1.01.01').saldoUSD },
                { rubro: '2.1.02.01/02 — Débito Fiscal e IVA Forma 30 por Pagar', bs: round2(gAcu('2.1.02.01').saldoBs + gAcu('2.1.02.02').saldoBs), usd: round2(gAcu('2.1.02.01').saldoUSD + gAcu('2.1.02.02').saldoUSD) },
                { rubro: '2.1.03.01 — Retenciones ISLR Decreto 1808 por Enterar', bs: gAcu('2.1.03.01').saldoBs, usd: gAcu('2.1.03.01').saldoUSD },
                { rubro: '2.1.04.01 — Impuesto Municipal (IAE Angostura) por Pagar', bs: gAcu('2.1.04.01').saldoBs, usd: gAcu('2.1.04.01').saldoUSD },
                { rubro: '2.1.05.01 — Contribución Pensiones 9% y Parafiscales (IVSS/FAOV/INCES)', bs: gAcu('2.1.05.01').saldoBs, usd: gAcu('2.1.05.01').saldoUSD },
                { rubro: '2.1.06.01 — Nómina y Prestaciones por Pagar', bs: gAcu('2.1.06.01').saldoBs, usd: gAcu('2.1.06.01').saldoUSD }
            ];

            return {
                periodo,
                fechaCorte: rango.hasta,
                rangoLabel: rango.label,
                empresa: this.getEmpresaCfg(),
                tasa,
                disponibilidades,
                cxcClientes,
                cxcCashea,
                casheaEnTransitoCount,
                inventariosDetalle,
                inventarioTotalBs: art177.totales.totFinalBs,
                inventarioTotalUSD: art177.totales.totFinalUSDRef,
                propiedadPlantaBs: gAcu('1.2.01.01').saldoBs,
                propiedadPlantaUSD: gAcu('1.2.01.01').saldoUSD,
                deprecAcumBs: gAcu('1.2.01.99').saldoBs,
                deprecAcumUSD: gAcu('1.2.01.99').saldoUSD,
                pasivosDetalle,
                er,
                bg
            };
        },

        renderSubInventariosBalances(m) {
            const cEng = window.ViasaContabilidadViasaEngine;
            const d = this.obtenerResumenInventariosYBalances(m);
            const c = d.empresa;
            const bg = d.bg;
            const er = d.er;

            return `
                <div class="cv-fiscal-note">
                    <strong>Libro de Inventarios y Balances (Art. 32 y 35 Código de Comercio de Venezuela):</strong> Relación valorada de Activos, Inventario Final a Costo Histórico (Art. 177), Pasivos, Patrimonio y Estados Financieros Resumidos al cierre del período.
                </div>

                <div class="cv-toolbar">
                    <div class="cv-summary-strip" style="margin:0; flex:1;">
                        <span><strong>${esc(c.razonSocial)}</strong> • RIF: <strong>${esc(c.rif)}</strong></span>
                        <span>Corte al: <strong>${fmtFechaVE(d.fechaCorte)}</strong></span>
                        <span class="cv-kpi-badge ${bg?.cuadrado ? 'ok' : 'err'}">${bg?.cuadrado ? '✓ Ecuación Patrimonial Cuadrada' : '⚠ Revisar Descuadre'}</span>
                    </div>
                    <div class="cv-toolbar-actions">
                        <button type="button" class="cv-btn-outline" id="cv-btn-csv-invbal" onclick="ViasaContabilidadInventariosLegalEngine.exportarInventariosBalancesExcelCSV()">
                            <i class="fa-solid fa-file-excel"></i> Excel / CSV
                        </button>
                        <button type="button" class="cv-btn-primary" id="cv-btn-pdf-invbal" onclick="ViasaContabilidadInventariosLegalEngine.imprimirInventariosBalances()">
                            <i class="fa-solid fa-print"></i> PDF Oficial Art. 32 y 35 C.Co.
                        </button>
                    </div>
                </div>

                <div class="cv-invbal-sheet" id="cv-invbal-report-body">
                    <div class="cv-invbal-section">
                        <h4>1. DETALLE VALORADO DE ACTIVOS</h4>
                        <div class="cv-table-wrap">
                            <table class="cv-table">
                                <thead><tr><th>Rubro / Subgrupo</th><th class="num">Bolívares (Bs. BCV)</th><th class="num">Equiv. USD</th></tr></thead>
                                <tbody>
                                    <tr class="cv-row-title-acc"><td colspan="3">A. Disponibilidades (Caja y Bancos)</td></tr>
                                    ${d.disponibilidades.map(x => `<tr><td>${esc(x.rubro)}</td><td class="num">${fmtBs(x.bs)}</td><td class="num">${fmtUSD(x.usd)}</td></tr>`).join('')}
                                    <tr class="cv-row-title-acc"><td colspan="3">B. Cuentas por Cobrar</td></tr>
                                    <tr><td>1.1.03.01 — Cuentas por Cobrar Clientes</td><td class="num">${fmtBs(d.cxcClientes.saldoBs)}</td><td class="num">${fmtUSD(d.cxcClientes.saldoUSD)}</td></tr>
                                    <tr><td>1.1.03.05 — Cuentas por Cobrar — CASHEA VIASA en Tránsito (${d.casheaEnTransitoCount} op.)</td><td class="num">${fmtBs(d.cxcCashea.saldoBs)}</td><td class="num">${fmtUSD(d.cxcCashea.saldoUSD)}</td></tr>
                                    <tr class="cv-row-title-acc"><td colspan="3">C. Inventario Final Valorado a Costo Histórico (Art. 177 RLISLR)</td></tr>
                                    ${d.inventariosDetalle.map(inv => `<tr><td>${esc(inv.categoria)}</td><td class="num">${fmtBs(inv.bs)}</td><td class="num">${fmtUSD(inv.usd)}</td></tr>`).join('')}
                                    <tr class="cv-tfoot-totals"><td><strong>Subtotal Inventarios Valorados (Art. 177)</strong></td><td class="num"><strong>${fmtBs(d.inventarioTotalBs)}</strong></td><td class="num"><strong>${fmtUSD(d.inventarioTotalUSD)}</strong></td></tr>
                                    <tr class="cv-row-title-acc"><td colspan="3">D. Propiedad, Planta, Equipos y Depreciación</td></tr>
                                    <tr><td>1.2.01.01 — Mobiliario, Hornos y Maquinaria</td><td class="num">${fmtBs(d.propiedadPlantaBs)}</td><td class="num">${fmtUSD(d.propiedadPlantaUSD)}</td></tr>
                                    <tr><td>1.2.01.99 — Depreciación Acumulada</td><td class="num cv-txt-red">${fmtBs(-d.deprecAcumBs)}</td><td class="num cv-txt-red">${fmtUSD(-d.deprecAcumUSD)}</td></tr>
                                </tbody>
                                <tfoot>
                                    <tr class="cv-tfoot-totals">
                                        <td><strong>TOTAL ACTIVO CONTABLE (LIBROS VEN-NIF)</strong></td>
                                        <td class="num"><strong>${cEng?.fmtValor ? fmtBs(bg?.totalActivoBs || 0) : fmtBs(0)}</strong></td>
                                        <td class="num"><strong>${fmtUSD(bg?.totalActivoUSD || 0)}</strong></td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>

                    <div class="cv-invbal-section">
                        <h4>2. DETALLE VALORADO DE PASIVOS Y OBLIGACIONES</h4>
                        <div class="cv-table-wrap">
                            <table class="cv-table">
                                <thead><tr><th>Cuenta / Obligación Legal</th><th class="num">Bolívares (Bs. BCV)</th><th class="num">Equiv. USD</th></tr></thead>
                                <tbody>
                                    ${d.pasivosDetalle.map(p => `<tr><td>${esc(p.rubro)}</td><td class="num">${fmtBs(p.bs)}</td><td class="num">${fmtUSD(p.usd)}</td></tr>`).join('')}
                                </tbody>
                                <tfoot>
                                    <tr class="cv-tfoot-totals">
                                        <td><strong>TOTAL PASIVO CORRIENTE Y OBLIGACIONES</strong></td>
                                        <td class="num"><strong>${fmtBs(bg?.totalPasivoBs || 0)}</strong></td>
                                        <td class="num"><strong>${fmtUSD(bg?.totalPasivoUSD || 0)}</strong></td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>

                    <div class="cv-forma30-grid" style="grid-template-columns:1fr 1fr;">
                        <div class="cv-invbal-section">
                            <h4>3. PATRIMONIO Y BALANCE GENERAL RESUMIDO</h4>
                            <div class="cv-table-wrap">
                                <table class="cv-table">
                                    <tbody>
                                        ${(bg?.patrimonio || []).map(pt => `<tr><td><strong>${esc(pt.codigo)}</strong> ${esc(pt.nombre)}</td><td class="num">${fmtBs(pt.bs)}</td><td class="num">${fmtUSD(pt.usd)}</td></tr>`).join('')}
                                        <tr class="cv-tfoot-totals"><td><strong>TOTAL PATRIMONIO</strong></td><td class="num"><strong>${fmtBs(bg?.totalPatrimonioBs || 0)}</strong></td><td class="num"><strong>${fmtUSD(bg?.totalPatrimonioUSD || 0)}</strong></td></tr>
                                        <tr class="cv-tfoot-totals"><td><strong>TOTAL PASIVO + PATRIMONIO</strong></td><td class="num"><strong>${fmtBs(bg?.totalPasivoPatBs || 0)}</strong></td><td class="num"><strong>${fmtUSD(bg?.totalPasivoPatUSD || 0)}</strong></td></tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div class="cv-invbal-section">
                            <h4>4. ESTADO DE RESULTADOS RESUMIDO (${esc(d.rangoLabel)})</h4>
                            <div class="cv-table-wrap">
                                <table class="cv-table">
                                    <tbody>
                                        <tr><td>Ingresos Operativos (Propia + Reventa)</td><td class="num">${fmtBs(er?.actual?.totalIngresosOpBs || 0)}</td><td class="num">${fmtUSD(er?.actual?.totalIngresosOpUSD || 0)}</td></tr>
                                        <tr><td>Costos de Producción y Venta</td><td class="num cv-txt-red">${fmtBs(-(er?.actual?.totalCostosBs || 0))}</td><td class="num cv-txt-red">${fmtUSD(-(er?.actual?.totalCostosUSD || 0))}</td></tr>
                                        <tr><td>Gastos Operativos y Financieros / CASHEA</td><td class="num cv-txt-red">${fmtBs(-((er?.actual?.totalGastosOpBs || 0) + (er?.actual?.totalFinBs || 0)))}</td><td class="num cv-txt-red">${fmtUSD(-((er?.actual?.totalGastosOpUSD || 0) + (er?.actual?.totalFinUSD || 0)))}</td></tr>
                                        <tr class="cv-tfoot-totals">
                                            <td><strong>RESULTADO NETO DEL PERÍODO</strong></td>
                                            <td class="num ${(er?.actual?.utilNetaUSD || 0) >= 0 ? 'cv-txt-green' : 'cv-txt-red'}"><strong>${fmtBs(er?.actual?.utilNetaBs || 0)}</strong></td>
                                            <td class="num ${(er?.actual?.utilNetaUSD || 0) >= 0 ? 'cv-txt-green' : 'cv-txt-red'}"><strong>${fmtUSD(er?.actual?.utilNetaUSD || 0)}</strong></td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>

                    <div class="cv-invbal-cert-box">
                        <p><strong>CERTIFICACIÓN LEGAL (ART. 32 Y 35 CÓDIGO DE COMERCIO / VEN-NIF PYME):</strong> Nosotros, abajo firmantes, certificamos que los rubros detallados en el presente Libro de Inventarios y Balances reflejan razonablemente la situación financiera, disponibilidades, cuentas por cobrar (incluyendo CASHEA VIASA), inventarios valorados a costo histórico (Art. 177 RLISLR), pasivos y resultados de <strong>${esc(c.razonSocial)}</strong> (RIF: ${esc(c.rif)}) al ${fmtFechaVE(d.fechaCorte)}.</p>
                        <div class="cv-invbal-signs">
                            <div class="cv-sign-slot">
                                <div class="cv-sign-line"></div>
                                <strong>Representante Legal / Gerencia</strong>
                                <small>${esc(c.razonSocial)} • RIF: ${esc(c.rif)}</small>
                            </div>
                            <div class="cv-sign-slot">
                                <div class="cv-sign-line"></div>
                                <strong>Contador Público Colegiado (CPC)</strong>
                                <small>Firma, Sello y N.° de Inscripción CPC</small>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        },

        generarFilasInventariosBalancesSheet(m = null) {
            const d = this.obtenerResumenInventariosYBalances(m);
            const rows = [
                ['LIBRO DE INVENTARIOS Y BALANCES (ART. 32 Y 35 CODIGO DE COMERCIO)', d.empresa.razonSocial, 'RIF: ' + d.empresa.rif, 'Corte: ' + d.fechaCorte],
                ['Seccion', 'Concepto', 'Bolivares_Bs', 'Ref_USD']
            ];
            d.disponibilidades.forEach(x => rows.push(['ACTIVO - Disponibilidades', x.rubro, x.bs, x.usd]));
            rows.push(['ACTIVO - CxC', 'Cuentas por Cobrar Clientes', d.cxcClientes.saldoBs, d.cxcClientes.saldoUSD]);
            rows.push(['ACTIVO - CxC', `CASHEA VIASA en Transito (${d.casheaEnTransitoCount} op.)`, d.cxcCashea.saldoBs, d.cxcCashea.saldoUSD]);
            d.inventariosDetalle.forEach(i => rows.push(['ACTIVO - Inventarios Art. 177', i.categoria, i.bs, i.usd]));
            rows.push(['ACTIVO - Inventarios Art. 177', 'Subtotal Inventarios Art. 177', d.inventarioTotalBs, d.inventarioTotalUSD]);
            rows.push(['ACTIVO - No Corriente', 'Propiedad, Planta y Equipos', d.propiedadPlantaBs, d.propiedadPlantaUSD]);
            rows.push(['ACTIVO - No Corriente', 'Depreciacion Acumulada', -d.deprecAcumBs, -d.deprecAcumUSD]);
            rows.push(['TOTAL ACTIVO', 'TOTAL ACTIVO CONTABLE', d.bg?.totalActivoBs || 0, d.bg?.totalActivoUSD || 0]);
            d.pasivosDetalle.forEach(p => rows.push(['PASIVO', p.rubro, p.bs, p.usd]));
            rows.push(['TOTAL PASIVO', 'TOTAL PASIVO', d.bg?.totalPasivoBs || 0, d.bg?.totalPasivoUSD || 0]);
            (d.bg?.patrimonio || []).forEach(pt => rows.push(['PATRIMONIO', pt.codigo + ' ' + pt.nombre, pt.bs, pt.usd]));
            rows.push(['TOTAL PASIVO + PATRIMONIO', 'TOTAL PASIVO + PATRIMONIO', d.bg?.totalPasivoPatBs || 0, d.bg?.totalPasivoPatUSD || 0]);
            rows.push(['ESTADO DE RESULTADOS', 'Ingresos Operativos', d.er?.actual?.totalIngresosOpBs || 0, d.er?.actual?.totalIngresosOpUSD || 0]);
            rows.push(['ESTADO DE RESULTADOS', 'Resultado Neto del Periodo', d.er?.actual?.utilNetaBs || 0, d.er?.actual?.utilNetaUSD || 0]);
            return rows;
        },

        exportarInventariosBalancesExcelCSV() {
            const rows = this.generarFilasInventariosBalancesSheet();
            const periodo = this.getPeriodo();
            if (window.XLSX && typeof window.XLSX.utils?.book_new === 'function') {
                const wb = window.XLSX.utils.book_new();
                const ws = window.XLSX.utils.aoa_to_sheet(rows);
                window.XLSX.utils.book_append_sheet(wb, ws, 'Inventarios_Balances');
                window.XLSX.writeFile(wb, `Libro_Inventarios_Balances_VIASA_${periodo}.xlsx`);
                return true;
            }
            this._dlCSV(`Libro_Inventarios_Balances_VIASA_${periodo}.csv`, rows[1], rows.slice(2));
            return true;
        },

        generarHTMLInventariosBalances(m = null) {
            const d = this.obtenerResumenInventariosYBalances(m);
            const c = d.empresa;
            return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Libro de Inventarios y Balances - ${esc(d.periodo)}</title>
                <style>body{font-family:Arial,sans-serif;color:#111;margin:24px;font-size:11px;} .hdr{border-bottom:3px solid #2C180E;padding-bottom:8px;margin-bottom:14px;display:flex;justify-content:space-between;} h4{color:#2C180E;margin:14px 0 6px 0;border-bottom:1px solid #ccc;padding-bottom:3px;} table{width:100%;border-collapse:collapse;margin-bottom:10px;} th,td{border:1px solid #999;padding:5px 7px;} th{background:#f5f2eb;color:#2C180E;} .num{text-align:right;} .signs{display:grid;grid-template-columns:1fr 1fr;gap:48px;margin-top:48px;text-align:center;} .sline{border-top:1px solid #111;padding-top:6px;font-weight:bold;}</style></head>
                <body>
                    <div class="hdr">
                        <div><h2 style="margin:0;">${esc(c.razonSocial)}</h2><div>RIF: <strong>${esc(c.rif)}</strong> • ${esc(c.domicilioFiscal)}</div></div>
                        <div style="text-align:right;"><strong>LIBRO DE INVENTARIOS Y BALANCES</strong><br>Código de Comercio Art. 32 y 35<br>Corte al: ${fmtFechaVE(d.fechaCorte)}</div>
                    </div>
                    <h4>1. DETALLE DE ACTIVOS (DISPONIBILIDADES, CXC, INVENTARIOS ART. 177 Y ACTIVOS FIJOS)</h4>
                    <table><thead><tr><th>Rubro</th><th class="num">Bolívares (Bs.)</th><th class="num">Equiv. USD</th></tr></thead><tbody>
                        ${d.disponibilidades.map(x => `<tr><td>${esc(x.rubro)}</td><td class="num">${fmtNum(x.bs)}</td><td class="num">${fmtNum(x.usd)}</td></tr>`).join('')}
                        <tr><td>Cuentas por Cobrar Clientes</td><td class="num">${fmtNum(d.cxcClientes.saldoBs)}</td><td class="num">${fmtNum(d.cxcClientes.saldoUSD)}</td></tr>
                        <tr><td>Cuentas por Cobrar CASHEA VIASA en Tránsito (${d.casheaEnTransitoCount} op.)</td><td class="num">${fmtNum(d.cxcCashea.saldoBs)}</td><td class="num">${fmtNum(d.cxcCashea.saldoUSD)}</td></tr>
                        ${d.inventariosDetalle.map(i => `<tr><td>${esc(i.categoria)}</td><td class="num">${fmtNum(i.bs)}</td><td class="num">${fmtNum(i.usd)}</td></tr>`).join('')}
                        <tr><td><strong>TOTAL ACTIVO CONTABLE</strong></td><td class="num"><strong>${fmtNum(d.bg?.totalActivoBs || 0)}</strong></td><td class="num"><strong>${fmtNum(d.bg?.totalActivoUSD || 0)}</strong></td></tr>
                    </tbody></table>
                    <h4>2. PASIVOS, PATRIMONIO Y RESULTADO DEL PERÍODO</h4>
                    <table><thead><tr><th>Rubro</th><th class="num">Bolívares (Bs.)</th><th class="num">Equiv. USD</th></tr></thead><tbody>
                        ${d.pasivosDetalle.map(p => `<tr><td>${esc(p.rubro)}</td><td class="num">${fmtNum(p.bs)}</td><td class="num">${fmtNum(p.usd)}</td></tr>`).join('')}
                        <tr><td><strong>TOTAL PASIVO + PATRIMONIO</strong></td><td class="num"><strong>${fmtNum(d.bg?.totalPasivoPatBs || 0)}</strong></td><td class="num"><strong>${fmtNum(d.bg?.totalPasivoPatUSD || 0)}</strong></td></tr>
                        <tr><td><strong>Resultado Neto del Período (${esc(d.rangoLabel)})</strong></td><td class="num"><strong>${fmtNum(d.er?.actual?.utilNetaBs || 0)}</strong></td><td class="num"><strong>${fmtNum(d.er?.actual?.utilNetaUSD || 0)}</strong></td></tr>
                    </tbody></table>
                    <div class="signs">
                        <div><div class="sline">Representante Legal / Gerencia<br>${esc(c.razonSocial)}</div></div>
                        <div><div class="sline">Contador Público Colegiado (CPC)<br>Firma y Sello</div></div>
                    </div>
                </body></html>`;
        },

        imprimirInventariosBalances() {
            const win = window.open('', '_blank', 'width=1024,height=760');
            if (!win) {
                window.ViasaApp?.mostrarNotificacionToast?.('Permite ventanas emergentes para imprimir el Libro de Inventarios y Balances.', 'warning');
                return;
            }
            win.document.write(this.generarHTMLInventariosBalances());
            win.document.close();
            setTimeout(() => win.print(), 200);
        },

        _dlCSV(filename, headers, rows) {
            const lines = [headers.join(',')];
            rows.forEach(r => lines.push(r.map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',')));
            const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        }
    };

    window.ViasaContabilidadInventariosLegalEngine = ViasaContabilidadInventariosLegalEngine;
})(window);
