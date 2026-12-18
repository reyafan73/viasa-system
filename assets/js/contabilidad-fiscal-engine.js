/**
 * ==============================================================================
 * VIASA SYSTEM V1.5 - MOTOR FISCAL SENIAT, MUNICIPAL (IAE) Y PARAFISCALES
 * Fase 2 de CONTABILIDAD VIASA:
 *  - Libros de Ventas (Providencia 0071 + Reportes Z + POS + CASHEA VIASA)
 *  - Libro de Compras (IVA 16% + IGTF separado no acreditable)
 *  - Pre-Liquidación Mensual Forma 30 (Cierre Mensual IVA cuadrado)
 *  - Retenciones ISLR Decreto 1808 (PJD/PNR + Sustraendo UT + Comprobante PDF + XML SENIAT)
 *  - Impuesto Municipal IAE (Alcaldía Angostura del Orinoco)
 *  - Contribución Especial Pensiones (9%) + IVSS / FAOV / INCES
 * ==============================================================================
 */
(function (window) {
    'use strict';

    const STORE_REPORTES_Z = 'fiscal_reportes_z';
    const STORE_COMPRAS_IVA = 'fiscal_compras_iva';
    const STORE_FORMA_30 = 'fiscal_forma30';
    const STORE_RET_ISLR = 'fiscal_retenciones_islr';
    const STORE_IAE = 'fiscal_iae_municipal';
    const STORE_PARAF = 'fiscal_parafiscales';
    const STORE_CFG_FISC = 'fiscal_empresa_config';
    const STORE_GUIAS = 'fiscal_guias_despacho';

    const LS_PREFIX = 'viasa_fiscal_v2_';

    const MEDIOS_EMISION_0093 = [
        'Máquina Fiscal (Reporte Z)',
        'Factura Digital (Imprenta Digital)',
        'Formato de Contingencia (Talonario Físico)'
    ];

    const DEFAULT_CONCEPTOS_ISLR = [
        { codigo: '001', nombre: 'Honorarios Profesionales — PNR', tipoPersona: 'PNR', porcentaje: 3.0, aplicaSustraendo: true },
        { codigo: '002', nombre: 'Honorarios Profesionales — PJD', tipoPersona: 'PJD', porcentaje: 5.0, aplicaSustraendo: false },
        { codigo: '017', nombre: 'Alquileres / Arrendamientos Inmuebles — PNR', tipoPersona: 'PNR', porcentaje: 3.0, aplicaSustraendo: true },
        { codigo: '018', nombre: 'Alquileres / Arrendamientos Inmuebles — PJD', tipoPersona: 'PJD', porcentaje: 5.0, aplicaSustraendo: false },
        { codigo: '051', nombre: 'Fletes Nacionales — PNR', tipoPersona: 'PNR', porcentaje: 1.0, aplicaSustraendo: true },
        { codigo: '052', nombre: 'Fletes Nacionales — PJD', tipoPersona: 'PJD', porcentaje: 3.0, aplicaSustraendo: false },
        { codigo: '053', nombre: 'Servicios Mantenimiento / Contratistas — PNR', tipoPersona: 'PNR', porcentaje: 1.0, aplicaSustraendo: true },
        { codigo: '054', nombre: 'Servicios Mantenimiento / Contratistas — PJD', tipoPersona: 'PJD', porcentaje: 2.0, aplicaSustraendo: false },
        { codigo: '057', nombre: 'Publicidad y Propaganda — PNR', tipoPersona: 'PNR', porcentaje: 3.0, aplicaSustraendo: false },
        { codigo: '058', nombre: 'Publicidad y Propaganda — PJD', tipoPersona: 'PJD', porcentaje: 5.0, aplicaSustraendo: false },
        { codigo: '011', nombre: 'Comisiones Mercantiles — PNR', tipoPersona: 'PNR', porcentaje: 3.0, aplicaSustraendo: true },
        { codigo: '012', nombre: 'Comisiones Mercantiles — PJD', tipoPersona: 'PJD', porcentaje: 5.0, aplicaSustraendo: false }
    ];

    const DEFAULT_EMPRESA_CFG = {
        id: 'fiscal-empresa-principal',
        razonSocial: 'Panadería y Pastelería Nueva Viasa, C.A.',
        rif: 'J-31163165-8',
        domicilioFiscal: 'Av. San Salvador c/c Calle Colón, Edif. Portugal, PB, Locales 1 y 2, Sector La Sabanita, Ciudad Bolívar, Edo. Bolívar',
        telefono: '0285-654-3210',
        tipoContribuyente: 'Ordinario',
        serialesMaquinaFiscal: 'JAC205001928',
        valorUTBs: 43.00,
        factorSustraendo: 83.3334,
        calendarioDias: { iva: 15, islr: 10, iae: 15, pensiones: 15 },
        contingencia: {
            imprentaAutorizada: 'Imprenta Autorizada Región Guayana',
            rifImprenta: '',
            providenciaAutorizacion: 'SNAT/2026/00093',
            rangoDesde: 1,
            rangoHasta: 100,
            numeroActual: 1,
            alertaMinima: 20
        },
        speMonitor: {
            monedaMayorValorNombre: 'Euro (EUR) BCV',
            tasaMayorValorBCV: 0,
            region: 'Gerencia Regional de Tributos Internos — Región Guayana / Bolívar',
            umbralMensualVeces: 50000,
            umbralAnualVeces: 600000
        },
        conceptosISLR: DEFAULT_CONCEPTOS_ISLR
    };

    const MESES_NOMBRE = [
        'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];

    function round2(n) {
        const v = Number(n);
        if (!Number.isFinite(v)) return 0;
        return Math.round((v + Number.EPSILON) * 100) / 100;
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function escXml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    function fmtNum(n) {
        return round2(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtBs(n) {
        const v = round2(n);
        return (v < 0 ? '-Bs. ' : 'Bs. ') + Math.abs(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtUSD(n) {
        const v = round2(n);
        return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function sanitizeRifSinGuiones(rif) {
        return String(rif || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    }

    function isRifValido(rif) {
        const clean = sanitizeRifSinGuiones(rif);
        return /^[JVGECP]\d{7,9}$/.test(clean);
    }

    function normFechaISO(f) {
        if (!f) {
            const d = new Date();
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }
        const s = String(f).trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
        const d = new Date(s);
        if (Number.isNaN(d.getTime())) return normFechaISO('');
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function fmtFechaVE(iso) {
        const s = normFechaISO(iso);
        const p = s.split('-');
        return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s;
    }

    function prevPeriodoYYYYMM(yyyymm) {
        const [yStr, mStr] = String(yyyymm || '').split('-');
        let y = Number(yStr) || new Date().getFullYear();
        let m = Number(mStr) || (new Date().getMonth() + 1);
        m -= 1;
        if (m < 1) { m = 12; y -= 1; }
        return `${y}-${String(m).padStart(2, '0')}`;
    }

    const ViasaContabilidadFiscalEngine = {
        initialized: false,
        ivaSubtab: 'ventas',       // 'ventas' | 'compras' | 'forma30'
        islrSubtab: 'retenciones', // 'retenciones' | 'iae' | 'parafiscales' | 'config'

        periodoAnio: new Date().getFullYear(),
        periodoMes: String(new Date().getMonth() + 1).padStart(2, '0'),

        reportesZ: [],
        comprasIVA: [],
        forma30Records: [],
        retencionesISLR: [],
        iaeRecords: [],
        parafiscalesRecords: [],
        guiasDespacho: [],
        empresaConfig: { ...DEFAULT_EMPRESA_CFG },

        _draftZ: null,
        _draftCompra: null,
        _draftRet: null,
        _draftConcepto: null,
        _draftGuia: null,

        getPeriodoYYYYMM() {
            return `${this.periodoAnio}-${String(this.periodoMes).padStart(2, '0')}`;
        },

        getPeriodoCompacto() {
            return `${this.periodoAnio}${String(this.periodoMes).padStart(2, '0')}`;
        },

        getTasaBCV() {
            return window.ViasaContabilidadViasaEngine?.getTasaBCV?.() || Number(window.ViasaApp?.tasaBCV) || 36.85;
        },

        async init() {
            if (this.initialized) return;
            this.initialized = true;
            await this.cargarDesdeStorage();
            await this.sincronizarComprasDesdeProveedores({ silent: true });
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
            this.reportesZ = await this._cargarCol(STORE_REPORTES_Z, 'reportes_z', []);
            this.comprasIVA = await this._cargarCol(STORE_COMPRAS_IVA, 'compras_iva', []);
            this.forma30Records = await this._cargarCol(STORE_FORMA_30, 'forma30', []);
            this.retencionesISLR = await this._cargarCol(STORE_RET_ISLR, 'ret_islr', []);
            this.iaeRecords = await this._cargarCol(STORE_IAE, 'iae', []);
            this.parafiscalesRecords = await this._cargarCol(STORE_PARAF, 'parafiscales', []);
            this.guiasDespacho = await this._cargarCol(STORE_GUIAS, 'guias_despacho', []);
            const cfgArr = await this._cargarCol(STORE_CFG_FISC, 'empresa_cfg', []);
            if (Array.isArray(cfgArr) && cfgArr.length > 0) {
                const rawDom = String(cfgArr[0].domicilioFiscal || '').trim();
                const domNorm = (!rawDom || /^Av\. Libertador, Sector La Sabanita/i.test(rawDom))
                    ? DEFAULT_EMPRESA_CFG.domicilioFiscal
                    : rawDom;
                this.empresaConfig = {
                    ...DEFAULT_EMPRESA_CFG,
                    ...cfgArr[0],
                    domicilioFiscal: domNorm,
                    valorUTBs: Number(cfgArr[0].valorUTBs) > 0 ? Number(cfgArr[0].valorUTBs) : 43.00,
                    calendarioDias: { ...DEFAULT_EMPRESA_CFG.calendarioDias, ...(cfgArr[0].calendarioDias || {}) },
                    contingencia: { ...DEFAULT_EMPRESA_CFG.contingencia, ...(cfgArr[0].contingencia || {}) },
                    speMonitor: { ...DEFAULT_EMPRESA_CFG.speMonitor, ...(cfgArr[0].speMonitor || {}) },
                    conceptosISLR: Array.isArray(cfgArr[0].conceptosISLR) && cfgArr[0].conceptosISLR.length > 0
                        ? cfgArr[0].conceptosISLR
                        : [...DEFAULT_CONCEPTOS_ISLR]
                };
            } else {
                this.empresaConfig = {
                    ...DEFAULT_EMPRESA_CFG,
                    calendarioDias: { ...DEFAULT_EMPRESA_CFG.calendarioDias },
                    contingencia: { ...DEFAULT_EMPRESA_CFG.contingencia },
                    speMonitor: { ...DEFAULT_EMPRESA_CFG.speMonitor },
                    conceptosISLR: [...DEFAULT_CONCEPTOS_ISLR]
                };
            }
        },

        // ======================================================================
        // CONSOLIDACIÓN LIBRO DE VENTAS (POS + CASHEA VIASA + REPORTES Z)
        // ======================================================================
        obtenerLibroVentasMes(periodoYYYYMM = this.getPeriodoYYYYMM()) {
            const tasaFallback = this.getTasaBCV();
            const mapDias = new Map();

            const asegurarDia = (fecha) => {
                if (!mapDias.has(fecha)) {
                    mapDias.set(fecha, {
                        fecha,
                        posFacturas: [],
                        posTotalBs: 0,
                        posExentasBs: 0,
                        posBaseBs: 0,
                        posDebitoBs: 0,
                        casheaOpsCount: 0,
                        posOpsCount: 0,
                        tasaDia: tasaFallback,
                        reporteZ: null
                    });
                }
                return mapDias.get(fecha);
            };

            // 1. Ventas POS regulares (excluyendo VTA-CSH- para no duplicar Cashea)
            const ventasPOS = (window.ViasaDatabase?.ventas || []).filter(v =>
                v && !v.esVentaCashea && !String(v.id || '').startsWith('VTA-CSH-')
            );
            for (const v of ventasPOS) {
                const f = normFechaISO(v.fecha);
                if (!f.startsWith(periodoYYYYMM)) continue;
                const d = asegurarDia(f);
                const tasa = Number(v.tasaBCV) || tasaFallback;
                d.tasaDia = tasa;
                const exBs = round2(v.subtotalExentoBs ?? (Number(v.subtotalExentoUSD || 0) * tasa));
                const grBs = round2(v.subtotalGravadoBs ?? (Number(v.subtotalGravadoUSD || 0) * tasa));
                const ivaBs = round2(v.ivaBs ?? (Number(v.ivaUSD || 0) * tasa));
                const totBs = round2(v.totalBs ?? (exBs + grBs + ivaBs));
                d.posExentasBs = round2(d.posExentasBs + exBs);
                d.posBaseBs = round2(d.posBaseBs + grBs);
                d.posDebitoBs = round2(d.posDebitoBs + ivaBs);
                d.posTotalBs = round2(d.posTotalBs + totBs);
                d.posOpsCount += 1;
                if (v.numeroFactura) d.posFacturas.push(String(v.numeroFactura));
            }

            // 2. Ventas CASHEA VIASA activas -> 100% Débito Fiscal causado en fecha de factura
            const csh = window.ViasaCasheaEngine;
            if (csh && !csh.initialized && typeof csh.init === 'function') {
                try { csh.init(); } catch (_) {}
            }
            const opsCashea = (csh?.operaciones || []).filter(o => o && o.estado !== 'anulado');
            for (const op of opsCashea) {
                const f = normFechaISO(op.fecha || op.fechaISO);
                if (!f.startsWith(periodoYYYYMM)) continue;
                const d = asegurarDia(f);
                const tasa = Number(op.tasaBCV) || tasaFallback;
                d.tasaDia = tasa;
                const exBs = round2((Number(op.subtotalExentoUSD) || 0) * tasa);
                const grBs = round2((Number(op.baseImponibleUSD) || 0) * tasa);
                const ivaBs = round2((Number(op.ivaUSD) || 0) * tasa);
                const totBs = round2((Number(op.totalFacturadoUSD) || 0) * tasa);
                d.posExentasBs = round2(d.posExentasBs + exBs);
                d.posBaseBs = round2(d.posBaseBs + grBs);
                d.posDebitoBs = round2(d.posDebitoBs + ivaBs);
                d.posTotalBs = round2(d.posTotalBs + totBs);
                d.casheaOpsCount += 1;
                if (op.numeroFactura) d.posFacturas.push(String(op.numeroFactura));
            }

            // 3. Reportes Z ingresados manualmente
            for (const z of (this.reportesZ || [])) {
                const f = normFechaISO(z.fecha);
                if (!f.startsWith(periodoYYYYMM)) continue;
                const d = asegurarDia(f);
                d.reporteZ = z;
                if (Number(z.tasaBCV) > 0) d.tasaDia = Number(z.tasaBCV);
            }

            const filas = Array.from(mapDias.values()).sort((a, b) => a.fecha.localeCompare(b.fecha)).map(d => {
                const z = d.reporteZ;
                const factSort = [...d.posFacturas].sort();
                const zEx = z ? round2(z.ventasExentasBs) : d.posExentasBs;
                const zBase = z ? round2(z.baseImponible16Bs) : d.posBaseBs;
                const zDeb = z ? round2(z.debitoFiscal16Bs) : d.posDebitoBs;
                const zNC = z ? round2(z.notasCreditoDebitoBs || 0) : 0;
                const zTot = z ? round2(z.totalVentasConIVABs) : d.posTotalBs;
                const diffZvsPosBs = z ? round2(zTot - d.posTotalBs) : 0;
                const tieneDiferenciaZ = z ? Math.abs(diffZvsPosBs) >= 0.05 : false;
                return {
                    ...d,
                    serialMaquina: z?.serialMaquina || this.empresaConfig.serialesMaquinaFiscal || 'JAC205001928',
                    numeroZ: z?.numeroZ || 'AUTO-POS',
                    medioEmision: z?.medioEmision || 'Máquina Fiscal (Reporte Z)',
                    horaEmision: z?.horaEmision || '20:00',
                    numeroControlDigital: z?.numeroControlDigital || '',
                    imprentaDigital: z?.imprentaDigital || '',
                    clienteRazonSocial: z?.clienteRazonSocial || '',
                    clienteRif: z?.clienteRif || '',
                    monedaOperacion: z?.monedaOperacion || 'Bs.',
                    montoDivisa: round2(z?.montoDivisa || 0),
                    facturaAfectada: z?.facturaAfectada || '',
                    controlOriginal: z?.controlOriginal || '',
                    fechaOriginal: z?.fechaOriginal || '',
                    montoOriginalBs: round2(z?.montoOriginalBs || 0),
                    guiaDespachoRef: z?.guiaDespachoRef || '',
                    facturaInicial: z?.facturaInicial || factSort[0] || '—',
                    facturaFinal: z?.facturaFinal || factSort[factSort.length - 1] || '—',
                    exentasBs: zEx,
                    baseGravadaBs: zBase,
                    debitoFiscalBs: round2(zDeb + zNC),
                    notasBs: zNC,
                    totalConIVABs: zTot,
                    diffZvsPosBs,
                    tieneDiferenciaZ
                };
            });

            const totales = filas.reduce((acc, r) => {
                acc.totalConIVABs = round2(acc.totalConIVABs + r.totalConIVABs);
                acc.exentasBs = round2(acc.exentasBs + r.exentasBs);
                acc.baseGravadaBs = round2(acc.baseGravadaBs + r.baseGravadaBs);
                acc.debitoFiscalBs = round2(acc.debitoFiscalBs + r.debitoFiscalBs);
                acc.notasBs = round2(acc.notasBs + r.notasBs);
                if (r.tieneDiferenciaZ) acc.alertasDiferenciaZ += 1;
                return acc;
            }, { totalConIVABs: 0, exentasBs: 0, baseGravadaBs: 0, debitoFiscalBs: 0, notasBs: 0, alertasDiferenciaZ: 0 });

            return { filas, totales };
        },

        // ======================================================================
        // LIBRO DE COMPRAS IVA (SINCRONIZACIÓN PROVEEDORES + IGTF SEPARADO)
        // ======================================================================
        async sincronizarComprasDesdeProveedores({ silent = true } = {}) {
            const ordenes = Array.isArray(window.ViasaApp?.ordenesCompra) ? window.ViasaApp.ordenesCompra : [];
            const tasa = this.getTasaBCV();
            let added = 0;

            for (const oc of ordenes) {
                if (!oc || !oc.id) continue;
                if (oc.estado && !['Recibida', 'Aprobada', 'Pagada'].includes(oc.estado)) continue;
                if (this.comprasIVA.some(c => c.sourceOcId === oc.id)) continue;

                const tOC = Number(oc.tasaBCV) || tasa;
                const totalUSD = round2(oc.totalUSD || oc.montoUSD || 0);
                if (totalUSD <= 0) continue;
                const esExenta = String(oc.condicionPago || oc.condicionFiscal || '').toLowerCase().includes('exent');
                const totalBs = round2(totalUSD * tOC);
                const exentasBs = esExenta ? totalBs : 0;
                const baseBs = esExenta ? 0 : round2(totalBs / 1.16);
                const creditoBs = esExenta ? 0 : round2(totalBs - baseBs);
                const prov = (window.ViasaApp?.proveedores || []).find(p => p.id === oc.proveedorId || p.nombre === oc.proveedorNombre);

                this.comprasIVA.push({
                    id: 'CMP-IVA-' + oc.id,
                    sourceOcId: oc.id,
                    fecha: normFechaISO(oc.fecha || oc.fechaEmision),
                    rifProveedor: prov?.rif || oc.rifProveedor || '',
                    razonSocial: oc.proveedorNombre || prov?.nombre || 'Proveedor',
                    tipoDocumento: 'Factura',
                    numeroFactura: oc.numeroFactura || oc.numeroOrden || oc.id,
                    numeroControl: oc.numeroControl || oc.nroControl || '',
                    totalConIVABs: totalBs,
                    exentasBs,
                    baseImponible16Bs: baseBs,
                    creditoFiscal16Bs: creditoBs,
                    igtfPagadoBs: round2(oc.igtfBs || 0),
                    tasaBCV: tOC,
                    contabilizada: true
                });
                added++;
            }

            if (added > 0) {
                await this._guardarCol(STORE_COMPRAS_IVA, 'compras_iva', this.comprasIVA);
                if (!silent) window.ViasaApp?.mostrarNotificacionToast?.(`Sincronizadas ${added} compra(s) hacia Libro de Compras.`, 'info');
            }
            return added;
        },

        obtenerLibroComprasMes(periodoYYYYMM = this.getPeriodoYYYYMM()) {
            const filas = (this.comprasIVA || [])
                .filter(c => normFechaISO(c.fecha).startsWith(periodoYYYYMM))
                .sort((a, b) => normFechaISO(a.fecha).localeCompare(normFechaISO(b.fecha)))
                .map((c, idx) => {
                    const signo = c.tipoDocumento === 'Nota de Crédito' ? -1 : 1;
                    const faltaControl = !String(c.numeroControl || '').trim();
                    const rifIncompleto = !isRifValido(c.rifProveedor);
                    return {
                        ...c,
                        nroOperacion: idx + 1,
                        signo,
                        faltaControl,
                        rifIncompleto
                    };
                });

            const totales = filas.reduce((acc, r) => {
                const s = r.signo;
                acc.totalConIVABs = round2(acc.totalConIVABs + s * (Number(r.totalConIVABs) || 0));
                acc.exentasBs = round2(acc.exentasBs + s * (Number(r.exentasBs) || 0));
                acc.baseGravadaBs = round2(acc.baseGravadaBs + s * (Number(r.baseImponible16Bs) || 0));
                acc.creditoFiscalBs = round2(acc.creditoFiscalBs + s * (Number(r.creditoFiscal16Bs) || 0));
                acc.igtfTotalBs = round2(acc.igtfTotalBs + (Number(r.igtfPagadoBs) || 0));
                if (r.faltaControl) acc.sinControlCount += 1;
                if (r.rifIncompleto) acc.rifIncompletoCount += 1;
                return acc;
            }, { totalConIVABs: 0, exentasBs: 0, baseGravadaBs: 0, creditoFiscalBs: 0, igtfTotalBs: 0, sinControlCount: 0, rifIncompletoCount: 0 });

            return { filas, totales };
        },

        // ======================================================================
        // PRE-LIQUIDACIÓN MENSUAL FORMA 30
        // ======================================================================
        calcularForma30Mes(periodoYYYYMM = this.getPeriodoYYYYMM(), depth = 0) {
            const ventas = this.obtenerLibroVentasMes(periodoYYYYMM);
            const compras = this.obtenerLibroComprasMes(periodoYYYYMM);
            const rec = this.forma30Records.find(r => r.periodo === periodoYYYYMM) || null;

            let excedenteAnteriorBs = 0;
            if (rec && rec.excedenteAnteriorOverrideBs !== undefined && rec.excedenteAnteriorOverrideBs !== null && rec.excedenteAnteriorOverrideBs !== '') {
                excedenteAnteriorBs = round2(rec.excedenteAnteriorOverrideBs);
            } else if (depth < 12) {
                // Arrastrar automáticamente del período previo si existe registro o actividad previa
                const prev = prevPeriodoYYYYMM(periodoYYYYMM);
                const prevRec = this.forma30Records.find(r => r.periodo === prev);
                const prevHasCompras = (this.comprasIVA || []).some(c => normFechaISO(c.fecha).startsWith(prev));
                if (prevRec || prevHasCompras) {
                    const calcPrev = this.calcularForma30Mes(prev, depth + 1);
                    excedenteAnteriorBs = round2(calcPrev.excedenteAFavorBs || 0);
                } else {
                    excedenteAnteriorBs = round2((window.ViasaContabilidadViasaEngine?.config?.excedenteCreditoAnteriorUSD || 0) * this.getTasaBCV());
                }
            }

            const debitoMesBs = round2(ventas.totales.debitoFiscalBs);
            const creditoMesBs = round2(compras.totales.creditoFiscalBs);
            const creditoTotalDisponibleBs = round2(creditoMesBs + excedenteAnteriorBs);

            const cuotaAPagarBs = debitoMesBs > creditoTotalDisponibleBs ? round2(debitoMesBs - creditoTotalDisponibleBs) : 0;
            const excedenteAFavorBs = creditoTotalDisponibleBs >= debitoMesBs ? round2(creditoTotalDisponibleBs - debitoMesBs) : 0;

            return {
                periodo: periodoYYYYMM,
                ventasExentasBs: ventas.totales.exentasBs,
                ventasGravadasBs: ventas.totales.baseGravadaBs,
                debitoMesBs,
                creditoMesBs,
                excedenteAnteriorBs,
                creditoTotalDisponibleBs,
                cuotaAPagarBs,
                excedenteAFavorBs,
                igtfNoAcreditableBs: compras.totales.igtfTotalBs,
                estatus: rec?.estatus || 'Borrador',
                numeroPlanilla: rec?.numeroPlanilla || '',
                fechaPago: rec?.fechaPago || '',
                hasManualOverride: !!(rec && rec.excedenteAnteriorOverrideBs !== undefined && rec.excedenteAnteriorOverrideBs !== '')
            };
        },

        // ======================================================================
        // RETENCIONES ISLR (DECRETO 1808 + XML SENIAT)
        // ======================================================================
        calcularImpuestoISLR({ tipoPersona, codigoConcepto, montoObjetoBs, porcentajeCustom = null, sustraendoCustom = null }) {
            const cfg = this.empresaConfig;
            const concepto = (cfg.conceptosISLR || []).find(c => c.codigo === codigoConcepto) || cfg.conceptosISLR[0] || { porcentaje: 5, aplicaSustraendo: false };
            const pct = porcentajeCustom !== null && porcentajeCustom !== undefined && porcentajeCustom !== ''
                ? round2(porcentajeCustom)
                : round2(concepto.porcentaje || 0);
            const ut = Number(cfg.valorUTBs) || 43.00;
            const factor = Number(cfg.factorSustraendo) || 83.3334;
            const aplicaSus = (tipoPersona === 'PNR') && Boolean(concepto.aplicaSustraendo);
            const sustraendoBs = sustraendoCustom !== null && sustraendoCustom !== undefined && sustraendoCustom !== ''
                ? round2(sustraendoCustom)
                : (aplicaSus ? round2(ut * factor * (pct / 100)) : 0);
            const base = round2(montoObjetoBs || 0);
            const retenidoBs = round2(Math.max(0, (base * (pct / 100)) - sustraendoBs));
            return { porcentaje: pct, sustraendoBs, retenidoBs, aplicaSus };
        },

        generarNumeroComprobanteISLR(periodoCompacto = this.getPeriodoCompacto()) {
            let maxSeq = 0;
            for (const r of (this.retencionesISLR || [])) {
                const s = String(r.numeroComprobante || '');
                if (s.startsWith(periodoCompacto)) {
                    const tail = Number(s.slice(6)) || 0;
                    maxSeq = Math.max(maxSeq, tail);
                }
            }
            return `${periodoCompacto}${String(maxSeq + 1).padStart(8, '0')}`;
        },

        generarXMLRetencionesISLR(periodoYYYYMM = this.getPeriodoYYYYMM()) {
            const periodoCompacto = String(periodoYYYYMM).replace('-', '');
            const rifAgente = sanitizeRifSinGuiones(this.empresaConfig.rif || 'J311631658');
            const rows = (this.retencionesISLR || [])
                .filter(r => normFechaISO(r.fechaOperacion).startsWith(periodoYYYYMM))
                .sort((a, b) => (a.numeroComprobante || '').localeCompare(b.numeroComprobante || ''));

            const warnings = [];
            const detallesXml = rows.map((r, idx) => {
                const rifRet = sanitizeRifSinGuiones(r.rifRetenido);
                const numFac = String(r.numeroFactura || '').trim();
                const numCtrl = String(r.numeroControl || '').trim();
                const fechaVE = fmtFechaVE(r.fechaOperacion);
                const cod = String(r.codigoConcepto || '002').replace(/\D/g, '').padStart(3, '0').slice(-3);
                const monto = round2(r.montoOperacionBs || 0).toFixed(2);
                const pct = round2(r.porcentajeRetencion || 0).toFixed(2);

                if (!isRifValido(rifRet)) warnings.push(`Fila ${idx + 1} (${r.razonSocial || 'S/N'}): RIF "${r.rifRetenido}" incompleto para portal SENIAT.`);
                if (!numFac) warnings.push(`Fila ${idx + 1}: Falta N.° de Factura.`);
                if (!numCtrl) warnings.push(`Fila ${idx + 1}: Falta N.° de Control.`);

                return [
                    '  <DetalleRetencion>',
                    `    <RifRetenido>${escXml(rifRet)}</RifRetenido>`,
                    `    <NumeroFactura>${escXml(numFac)}</NumeroFactura>`,
                    `    <NumeroControl>${escXml(numCtrl)}</NumeroControl>`,
                    `    <FechaOperacion>${escXml(fechaVE)}</FechaOperacion>`,
                    `    <CodigoConcepto>${escXml(cod)}</CodigoConcepto>`,
                    `    <MontoOperacion>${monto}</MontoOperacion>`,
                    `    <PorcentajeRetencion>${pct}</PorcentajeRetencion>`,
                    '  </DetalleRetencion>'
                ].join('\n');
            }).join('\n');

            const xml = [
                '<?xml version="1.0" encoding="ISO-8859-1"?>',
                `<RelacionRetencionesISLR Periodo="${escXml(periodoCompacto)}" RifAgente="${escXml(rifAgente)}">`,
                detallesXml,
                '</RelacionRetencionesISLR>'
            ].filter(Boolean).join('\n');

            return {
                filename: `ISLR_${rifAgente}_${periodoCompacto}.xml`,
                xml,
                count: rows.length,
                warnings
            };
        },

        // ======================================================================
        // IMPUESTO MUNICIPAL (IAE ANGOSTURA DEL ORINOCO) + PENSIONES / PARAFISCALES
        // ======================================================================
        obtenerIAEMes(periodoYYYYMM = this.getPeriodoYYYYMM()) {
            const ventas = this.obtenerLibroVentasMes(periodoYYYYMM);
            const ingresosBrutosVentasBs = round2(ventas.totales.exentasBs + ventas.totales.baseGravadaBs);
            const found = this.iaeRecords.find(r => r.periodo === periodoYYYYMM);

            const actividades = found?.actividades && found.actividades.length > 0 ? found.actividades : [
                { id: 'act-pan', codigo: '3117', nombre: 'Panadería, Pastelería y Elaboración Propia', baseBs: round2(ingresosBrutosVentasBs * 0.50), alicuotaPct: 1.50 },
                { id: 'act-viv', codigo: '6201', nombre: 'Víveres, Charcutería y Comercio al Detal', baseBs: round2(ingresosBrutosVentasBs * 0.50), alicuotaPct: 2.00 }
            ];

            const minimoTributableBs = round2(found?.minimoTributableBs ?? 0);
            const deduccionesBs = round2(found?.deduccionesBs ?? 0);
            const baseTotalBs = round2(actividades.reduce((a, ac) => a + (Number(ac.baseBs) || 0), 0));
            const impuestoCalculadoBs = round2(actividades.reduce((a, ac) => a + ((Number(ac.baseBs) || 0) * ((Number(ac.alicuotaPct) || 0) / 100)), 0));
            const impuestoBrutoBs = Math.max(impuestoCalculadoBs, minimoTributableBs);
            const totalAPagarBs = round2(Math.max(0, impuestoBrutoBs - deduccionesBs));

            return {
                periodo: periodoYYYYMM,
                ingresosBrutosVentasBs,
                actividades,
                baseTotalBs,
                impuestoCalculadoBs,
                minimoTributableBs,
                deduccionesBs,
                totalAPagarBs,
                estatus: found?.estatus || 'Pendiente',
                numeroDeclaracion: found?.numeroDeclaracion || ''
            };
        },

        obtenerParafiscalesMes(periodoYYYYMM = this.getPeriodoYYYYMM()) {
            const found = this.parafiscalesRecords.find(r => r.periodo === periodoYYYYMM);
            const baseRemuneracionesBs = found?.baseRemuneracionesBs !== undefined
                ? round2(found.baseRemuneracionesBs)
                : round2(this._estimarNominaBaseBs());

            const pensionesPct = round2(found?.pensionesPct ?? 9.0);
            const ivssRiesgoPct = round2(found?.ivssRiesgoPct ?? 10.0);
            const ivssTrabajadorPct = round2(found?.ivssTrabajadorPct ?? 4.0);
            const faovPatronalPct = round2(found?.faovPatronalPct ?? 2.0);
            const faovTrabajadorPct = round2(found?.faovTrabajadorPct ?? 1.0);
            const incesPatronalPct = round2(found?.incesPatronalPct ?? 2.0);
            const incesUtilidadesPct = round2(found?.incesUtilidadesPct ?? 0.5);

            const pensionesBs = round2(baseRemuneracionesBs * (pensionesPct / 100));
            const ivssPatronalBs = round2(baseRemuneracionesBs * (ivssRiesgoPct / 100));
            const ivssTrabajadorBs = round2(baseRemuneracionesBs * (ivssTrabajadorPct / 100));
            const faovPatronalBs = round2(baseRemuneracionesBs * (faovPatronalPct / 100));
            const faovTrabajadorBs = round2(baseRemuneracionesBs * (faovTrabajadorPct / 100));
            const incesPatronalBs = round2(baseRemuneracionesBs * (incesPatronalPct / 100));
            const incesUtilidadesBs = round2(baseRemuneracionesBs * (incesUtilidadesPct / 100));

            const totalPatronalBs = round2(pensionesBs + ivssPatronalBs + faovPatronalBs + incesPatronalBs);
            const totalRetenidoTrabajadorBs = round2(ivssTrabajadorBs + faovTrabajadorBs + incesUtilidadesBs);
            const totalGeneralBs = round2(totalPatronalBs + totalRetenidoTrabajadorBs);

            return {
                periodo: periodoYYYYMM,
                baseRemuneracionesBs,
                pensionesPct,
                ivssRiesgoPct,
                ivssTrabajadorPct,
                faovPatronalPct,
                faovTrabajadorPct,
                incesPatronalPct,
                incesUtilidadesPct,
                pensionesBs,
                ivssPatronalBs,
                ivssTrabajadorBs,
                faovPatronalBs,
                faovTrabajadorBs,
                incesPatronalBs,
                incesUtilidadesBs,
                totalPatronalBs,
                totalRetenidoTrabajadorBs,
                totalGeneralBs,
                estatus: found?.estatus || 'Pendiente'
            };
        },

        _estimarNominaBaseBs() {
            const emps = Array.isArray(window.ViasaApp?.empleados) ? window.ViasaApp.empleados : [];
            const tasa = this.getTasaBCV();
            if (emps.length > 0) {
                const sumUSD = emps.reduce((a, e) => a + (Number(e.salarioMensualUSD || e.sueldoBaseUSD || 180) || 0), 0);
                if (sumUSD > 0) return round2(sumUSD * tasa);
            }
            return round2(1000 * tasa);
        },

        // ======================================================================
        // CONTINGENCIA SNAT/2026/00093 Y RADAR UMBRAL SPE SNAT/2026/00099
        // ======================================================================
        obtenerResumenContingencia() {
            const c = { ...DEFAULT_EMPRESA_CFG.contingencia, ...(this.empresaConfig?.contingencia || {}) };
            const desde = Math.max(1, parseInt(c.rangoDesde, 10) || 1);
            const hasta = Math.max(desde, parseInt(c.rangoHasta, 10) || desde);
            const actual = Math.max(desde, parseInt(c.numeroActual, 10) || desde);
            const disponibles = Math.max(0, hasta - actual + 1);
            const minimo = Math.max(1, parseInt(c.alertaMinima, 10) || 20);
            return {
                ...c,
                rangoDesde: desde,
                rangoHasta: hasta,
                numeroActual: actual,
                disponibles,
                alertaMinima: minimo,
                alertaBaja: disponibles < minimo
            };
        },

        calcularRadarSPE(tasaUSDBCV = this.getTasaBCV(), rango = null) {
            const cfg = { ...DEFAULT_EMPRESA_CFG.speMonitor, ...(this.empresaConfig?.speMonitor || {}) };
            const periodoMes = (rango && rango.hasta) ? String(rango.hasta).slice(0, 7) : this.getPeriodoYYYYMM();
            const anio = periodoMes.slice(0, 4);

            const tasaUSD = Number(tasaUSDBCV) > 0 ? Number(tasaUSDBCV) : this.getTasaBCV();
            const cfgTasaMayor = Number(cfg.tasaMayorValorBCV) || 0;
            const esEstimadaMayor = !(cfgTasaMayor > 0);
            const tasaMayorValorBCV = esEstimadaMayor ? round2(tasaUSD * 1.09) : round2(cfgTasaMayor);

            // Ingresos brutos del mes y acumulados del año en Bs. (desde comprobantes contabilizados cuenta 4.1.* y Libro de Ventas si no contabilizado)
            const cEng = window.ViasaContabilidadViasaEngine;
            const comps = (cEng?.comprobantes || []).filter(c => c && c.estado === 'Contabilizado');
            let ingMesContabBs = 0;
            let ingAnioContabBs = 0;
            for (const c of comps) {
                const f = normFechaISO(c.fecha);
                if (!f.startsWith(anio)) continue;
                const tasaComp = Number(c.tasaBCV) || tasaUSD;
                for (const ln of (c.lineas || [])) {
                    if (!String(ln.cuentaCodigo || '').startsWith('4.1.')) continue;
                    const montoBs = round2((Number(ln.haberBs !== undefined ? ln.haberBs : (Number(ln.haberUSD || 0) * tasaComp)) || 0)
                        - (Number(ln.debeBs !== undefined ? ln.debeBs : (Number(ln.debeUSD || 0) * tasaComp)) || 0));
                    ingAnioContabBs = round2(ingAnioContabBs + montoBs);
                    if (f.startsWith(periodoMes)) ingMesContabBs = round2(ingMesContabBs + montoBs);
                }
            }

            const ventasMes = this.obtenerLibroVentasMes(periodoMes);
            const ingMesLibroBs = round2((ventasMes?.totales?.exentasBs || 0) + (ventasMes?.totales?.baseGravadaBs || 0));
            const ingresosBrutosMesBs = Math.max(ingMesContabBs, ingMesLibroBs);
            const ingresosBrutosAnioBs = Math.max(ingAnioContabBs, ingresosBrutosMesBs);

            const umbralMensualVeces = Math.max(1, Number(cfg.umbralMensualVeces) || 50000);
            const umbralAnualVeces = Math.max(1, Number(cfg.umbralAnualVeces) || 600000);
            const vecesMes = tasaMayorValorBCV > 0 ? round2(ingresosBrutosMesBs / tasaMayorValorBCV) : 0;
            const vecesAnio = tasaMayorValorBCV > 0 ? round2(ingresosBrutosAnioBs / tasaMayorValorBCV) : 0;
            const pctMensual = round2((vecesMes / umbralMensualVeces) * 100);
            const pctAnual = round2((vecesAnio / umbralAnualVeces) * 100);
            const pctMax = Math.max(pctMensual, pctAnual);

            let nivel = 'ok';
            let estadoTexto = 'Dentro de rango Contribuyente Ordinario';
            if (pctMax >= 95) {
                nivel = 'err';
                estadoTexto = 'Supera umbral referencial para calificación como Sujeto Pasivo Especial';
            } else if (pctMax >= 70) {
                nivel = 'warn';
                estadoTexto = 'Alerta preventiva: acercándose al umbral SNAT/2026/00099';
            }

            return {
                periodoMes,
                anio,
                region: cfg.region || DEFAULT_EMPRESA_CFG.speMonitor.region,
                monedaMayorValorNombre: cfg.monedaMayorValorNombre || 'Euro (EUR) BCV',
                tasaMayorValorBCV,
                esEstimadaMayor,
                umbralMensualVeces,
                umbralAnualVeces,
                umbralMensualBs: round2(umbralMensualVeces * tasaMayorValorBCV),
                umbralAnualBs: round2(umbralAnualVeces * tasaMayorValorBCV),
                ingresosBrutosMesBs,
                ingresosBrutosAnioBs,
                vecesMes,
                vecesAnio,
                pctMensual,
                pctAnual,
                pctMax,
                nivel,
                estadoTexto
            };
        },

        // ======================================================================
        // PUENTE EN TIEMPO REAL HACIA EL DASHBOARD EJECUTIVO DE FASE 1
        // ======================================================================
        obtenerResumenFiscalDashboard(rango = null, tasaBCV = this.getTasaBCV()) {
            const periodo = (rango && rango.hasta) ? String(rango.hasta).slice(0, 7) : this.getPeriodoYYYYMM();
            const ventas = this.obtenerLibroVentasMes(periodo);
            const compras = this.obtenerLibroComprasMes(periodo);
            const f30 = this.calcularForma30Mes(periodo);
            const iae = this.obtenerIAEMes(periodo);
            const paraf = this.obtenerParafiscalesMes(periodo);
            const retsMes = (this.retencionesISLR || []).filter(r => normFechaISO(r.fechaOperacion).startsWith(periodo));
            const retISLRBs = round2(retsMes.filter(r => r.estatus !== 'Pagado').reduce((a, r) => a + (Number(r.impuestoRetenidoBs) || 0), 0));
            const radarSPE = this.calcularRadarSPE(tasaBCV, rango);
            const contingencia = this.obtenerResumenContingencia();

            const toUSD = (bs) => round2((Number(bs) || 0) / (tasaBCV || 1));

            return {
                periodo,
                empresaConfig: this.empresaConfig,
                ventasExentasBs: ventas.totales.exentasBs,
                ventasGravadasBs: ventas.totales.baseGravadaBs,
                debitoIVABs: f30.debitoMesBs,
                comprasExentasBs: compras.totales.exentasBs,
                comprasGravadasBs: compras.totales.baseGravadaBs,
                creditoIVABs: f30.creditoMesBs,
                excedenteAnteriorBs: f30.excedenteAnteriorBs,
                igtfComprasBs: compras.totales.igtfTotalBs,
                ivaPorPagarBs: f30.cuotaAPagarBs,
                ivaAFavorBs: f30.excedenteAFavorBs,
                retISLRBs,
                retISLRCount: retsMes.length,
                iaeBaseBs: iae.baseTotalBs,
                iaeEstimadoBs: iae.totalAPagarBs,
                pensiones9Bs: paraf.pensionesBs,
                parafiscalesBs: round2(paraf.ivssPatronalBs + paraf.faovPatronalBs + paraf.incesPatronalBs),
                sinControlCount: compras.totales.sinControlCount,
                rifIncompletoCount: compras.totales.rifIncompletoCount,
                alertasDiferenciaZ: ventas.totales.alertasDiferenciaZ,
                radarSPE,
                contingencia,
                guiasMesCount: (this.guiasDespacho || []).filter(g => normFechaISO(g.fecha).startsWith(periodo)).length,
                // Equivalentes USD para compatibilidad KPI
                debitoIVAUSD: toUSD(f30.debitoMesBs),
                creditoIVAUSD: toUSD(f30.creditoMesBs),
                excedenteAntUSD: toUSD(f30.excedenteAnteriorBs),
                ivaPorPagarUSD: toUSD(f30.cuotaAPagarBs),
                ivaAFavorUSD: toUSD(f30.excedenteAFavorBs),
                retISLRUSD: toUSD(retISLRBs),
                baseIAEUSD: toUSD(iae.baseTotalBs),
                iaeEstimadoUSD: toUSD(iae.totalAPagarBs),
                pensiones9USD: toUSD(paraf.pensionesBs),
                parafiscalesUSD: toUSD(paraf.ivssPatronalBs + paraf.faovPatronalBs + paraf.incesPatronalBs),
                ventasExentasUSD: toUSD(ventas.totales.exentasBs),
                ventasGravadasUSD: toUSD(ventas.totales.baseGravadaBs),
                comprasGravadasUSD: toUSD(compras.totales.baseGravadaBs),
                comprasExentasUSD: toUSD(compras.totales.exentasBs)
            };
        },

        // ======================================================================
        // SELECTOR DE PERÍODO MENSUAL COMPARTIDO
        // ======================================================================
        cambiarPeriodoFiscal(campo, val) {
            if (campo === 'mes') this.periodoMes = String(val).padStart(2, '0');
            if (campo === 'anio') this.periodoAnio = Number(val) || new Date().getFullYear();
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        renderBarraPeriodoFiscal(subtabsHtml) {
            const curY = new Date().getFullYear();
            const years = [curY - 1, curY, curY + 1];
            return `
                <div class="cv-toolbar">
                    <div class="cv-segmented">${subtabsHtml}</div>
                    <div class="cv-toolbar-actions">
                        <span class="cv-lbl" style="margin:0;">Período Fiscal:</span>
                        <select class="cv-select" id="cv-fiscal-mes" onchange="ViasaContabilidadFiscalEngine.cambiarPeriodoFiscal('mes', this.value)">
                            ${MESES_NOMBRE.map((mNom, i) => {
                                const mv = String(i + 1).padStart(2, '0');
                                return `<option value="${mv}" ${this.periodoMes === mv ? 'selected' : ''}>${mv} — ${mNom}</option>`;
                            }).join('')}
                        </select>
                        <select class="cv-select" id="cv-fiscal-anio" onchange="ViasaContabilidadFiscalEngine.cambiarPeriodoFiscal('anio', this.value)">
                            ${years.map(y => `<option value="${y}" ${Number(this.periodoAnio) === y ? 'selected' : ''}>${y}</option>`).join('')}
                        </select>
                    </div>
                </div>
            `;
        },

        // ======================================================================
        // RENDER PESTAÑA: LIBROS IVA (PROVIDENCIA 0071 + FORMA 30)
        // ======================================================================
        renderTabLibrosIVA() {
            const subtabs = [
                { id: 'ventas', label: 'Libro de Ventas (SNAT/2026/00093)' },
                { id: 'compras', label: 'Libro de Compras (IVA + IGTF)' },
                { id: 'forma30', label: 'Pre-Liquidación Forma 30' },
                { id: 'guias', label: 'Guías de Despacho' }
            ];
            const subtabsHtml = subtabs.map(s => `
                <button type="button" class="cv-seg-btn ${this.ivaSubtab === s.id ? 'active' : ''}" onclick="ViasaContabilidadFiscalEngine.cambiarIvaSubtab('${s.id}')">${esc(s.label)}</button>
            `).join('');

            let body = '';
            if (this.ivaSubtab === 'ventas') body = this.renderSubLibroVentas();
            else if (this.ivaSubtab === 'compras') body = this.renderSubLibroCompras();
            else if (this.ivaSubtab === 'guias') body = this.renderSubGuiasDespacho();
            else body = this.renderSubForma30();

            return `<div class="cv-panel-card">${this.renderBarraPeriodoFiscal(subtabsHtml)}${body}</div>`;
        },

        cambiarIvaSubtab(id) {
            this.ivaSubtab = id;
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        renderSubLibroVentas() {
            const periodo = this.getPeriodoYYYYMM();
            const { filas, totales } = this.obtenerLibroVentasMes(periodo);
            const tasa = this.getTasaBCV();

            return `
                <div class="cv-toolbar" style="margin-top:6px;">
                    <div class="cv-summary-strip" style="margin:0; flex:1;">
                        <span>Total Ventas c/IVA: <strong>${fmtBs(totales.totalConIVABs)}</strong> <small>(${fmtUSD(totales.totalConIVABs / tasa)})</small></span>
                        <span>Exentas (E): <strong>${fmtBs(totales.exentasBs)}</strong></span>
                        <span>Base Gravada 16%: <strong>${fmtBs(totales.baseGravadaBs)}</strong></span>
                        <span>Débito Fiscal 16%: <strong class="cv-txt-red">${fmtBs(totales.debitoFiscalBs)}</strong></span>
                        ${totales.alertasDiferenciaZ > 0 ? `<span class="cv-kpi-badge warn">⚠ ${totales.alertasDiferenciaZ} dif. Reporte Z vs POS</span>` : ''}
                    </div>
                    <div class="cv-toolbar-actions">
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadFiscalEngine.exportarLibroVentasCSV()"><i class="fa-solid fa-file-csv"></i> Exportar Excel/CSV</button>
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadFiscalEngine.imprimirLibroVentas()"><i class="fa-solid fa-print"></i> Vista Imprimible / PDF</button>
                        <button type="button" class="cv-btn-primary" id="cv-btn-add-z" onclick="ViasaContabilidadFiscalEngine.abrirModalReporteZ()"><i class="fa-solid fa-cash-register"></i> Registrar / Ajustar Reporte Z</button>
                    </div>
                </div>
                <div class="cv-fiscal-note">
                    Providencia 0071 y <strong>SNAT/2026/00093</strong> (G.O. 43.484) • Medios admitidos: Máquina Fiscal, Factura Digital (Imprenta Digital) y Contingencia Física • El 100% del Débito Fiscal de POS y <strong>CASHEA VIASA</strong> se reconoce en la fecha de factura.
                </div>
                <div class="cv-table-wrap">
                    <table class="cv-table" id="cv-libro-ventas-table">
                        <thead>
                            <tr>
                                <th>Fecha / Hora</th>
                                <th>Medio de Emisión</th>
                                <th>Máq. / Imprenta Digital</th>
                                <th>Rep. Z / Control</th>
                                <th>Facturas (Ini–Fin)</th>
                                <th class="num">Total Ventas c/IVA (Bs.)</th>
                                <th class="num">Exentas (E) (Bs.)</th>
                                <th class="num">Base 16% (G) (Bs.)</th>
                                <th class="num">Débito Fiscal 16% (Bs.)</th>
                                <th class="num">Bimoneda / Ref. USD</th>
                                <th>Estado / Cuadre</th>
                                <th>Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${filas.length === 0 ? `<tr><td colspan="12" class="cv-empty-cell">Sin operaciones de ventas registradas en ${periodo}.</td></tr>`
                                : filas.map(r => `
                                    <tr class="${r.tieneDiferenciaZ ? 'cv-row-warn' : ''}">
                                        <td><strong>${fmtFechaVE(r.fecha)}</strong><div><small>${esc(r.horaEmision || '20:00')}</small></div></td>
                                        <td><span class="cv-pill-neutral">${esc(r.medioEmision || 'Máquina Fiscal (Reporte Z)')}</span>${r.guiaDespachoRef ? `<div><small>Guía: ${esc(r.guiaDespachoRef)}</small></div>` : ''}</td>
                                        <td>${esc(r.serialMaquina)}${r.imprentaDigital ? `<div><small>${esc(r.imprentaDigital)}</small></div>` : ''}</td>
                                        <td><strong>${esc(r.numeroZ)}</strong>${r.numeroControlDigital ? `<div><small>Ctrl: ${esc(r.numeroControlDigital)}</small></div>` : ''}</td>
                                        <td>${esc(r.facturaInicial)} – ${esc(r.facturaFinal)}${r.facturaAfectada ? `<div><small>NC/ND ref: ${esc(r.facturaAfectada)}</small></div>` : ''}</td>
                                        <td class="num"><strong>${fmtBs(r.totalConIVABs)}</strong></td>
                                        <td class="num">${fmtBs(r.exentasBs)}</td>
                                        <td class="num">${fmtBs(r.baseGravadaBs)}</td>
                                        <td class="num cv-txt-red"><strong>${fmtBs(r.debitoFiscalBs)}</strong></td>
                                        <td class="num">${r.monedaOperacion && r.monedaOperacion !== 'Bs.' && r.montoDivisa > 0 ? `<strong>${esc(r.monedaOperacion)} ${fmtNum(r.montoDivisa)}</strong><div><small>Tasa ${fmtNum(r.tasaDia)}</small></div>` : `${fmtUSD(r.totalConIVABs / (r.tasaDia || tasa))}`}</td>
                                        <td>
                                            ${r.tieneDiferenciaZ
                                                ? `<span class="cv-kpi-badge warn" title="POS+Cashea del día suma ${fmtBs(r.posTotalBs)}">⚠ Dif Z vs POS: ${fmtBs(r.diffZvsPosBs)}</span>`
                                                : (r.reporteZ ? `<span class="cv-kpi-badge ok">✓ Registrado</span>` : `<span class="cv-pill-neutral">Consolidado POS/Cashea (${r.posOpsCount + r.casheaOpsCount})</span>`)}
                                        </td>
                                        <td class="cv-actions-cell">
                                            <button type="button" class="cv-icon-btn" title="Ajustar documento / Reporte Z del día" onclick="ViasaContabilidadFiscalEngine.abrirModalReporteZ('${esc(r.fecha)}')"><i class="fa-solid fa-pen"></i></button>
                                            ${r.reporteZ ? `<button type="button" class="cv-icon-btn warn" title="Generar/Actualizar asiento" onclick="ViasaContabilidadFiscalEngine.contabilizarReporteZ('${esc(r.reporteZ.id)}')"><i class="fa-solid fa-bolt"></i></button>` : ''}
                                        </td>
                                    </tr>
                                `).join('')}
                        </tbody>
                        <tfoot>
                            <tr class="cv-tfoot-totals">
                                <td colspan="5"><strong>TOTALES DEL PERÍODO (${periodo})</strong></td>
                                <td class="num"><strong>${fmtBs(totales.totalConIVABs)}</strong></td>
                                <td class="num"><strong>${fmtBs(totales.exentasBs)}</strong></td>
                                <td class="num"><strong>${fmtBs(totales.baseGravadaBs)}</strong></td>
                                <td class="num cv-txt-red"><strong>${fmtBs(totales.debitoFiscalBs)}</strong></td>
                                <td class="num"><strong>${fmtUSD(totales.totalConIVABs / tasa)}</strong></td>
                                <td colspan="2"></td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            `;
        },

        renderSubLibroCompras() {
            const periodo = this.getPeriodoYYYYMM();
            const { filas, totales } = this.obtenerLibroComprasMes(periodo);
            const tasa = this.getTasaBCV();

            return `
                <div class="cv-toolbar" style="margin-top:6px;">
                    <div class="cv-summary-strip" style="margin:0; flex:1;">
                        <span>Total Compras: <strong>${fmtBs(totales.totalConIVABs)}</strong></span>
                        <span>Base 16%: <strong>${fmtBs(totales.baseGravadaBs)}</strong></span>
                        <span>Crédito Fiscal 16%: <strong class="cv-txt-green">${fmtBs(totales.creditoFiscalBs)}</strong></span>
                        <span>IGTF (Gasto No Acreditable): <strong class="cv-txt-red">${fmtBs(totales.igtfTotalBs)}</strong></span>
                        ${(totales.sinControlCount + totales.rifIncompletoCount) > 0 ? `<span class="cv-kpi-badge warn">⚠ ${totales.sinControlCount} sin N.° Control • ${totales.rifIncompletoCount} RIF incompleto</span>` : ''}
                    </div>
                    <div class="cv-toolbar-actions">
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadFiscalEngine.exportarLibroComprasCSV()"><i class="fa-solid fa-file-csv"></i> Exportar Excel/CSV</button>
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadFiscalEngine.imprimirLibroCompras()"><i class="fa-solid fa-print"></i> Vista Imprimible / PDF</button>
                        <button type="button" class="cv-btn-primary" id="cv-btn-add-compra-iva" onclick="ViasaContabilidadFiscalEngine.abrirModalCompraIVA()"><i class="fa-solid fa-plus"></i> Registrar Factura de Compra</button>
                    </div>
                </div>
                <div class="cv-table-wrap">
                    <table class="cv-table" id="cv-libro-compras-table">
                        <thead>
                            <tr>
                                <th>Op.</th>
                                <th>Fecha / Hora</th>
                                <th>Medio de Emisión</th>
                                <th>RIF Proveedor</th>
                                <th>Razón Social</th>
                                <th>Doc. / Ref. NC-ND</th>
                                <th>N.° Factura</th>
                                <th>N.° Control / Digital</th>
                                <th class="num">Total c/IVA (Bs.)</th>
                                <th class="num">Exentas (Bs.)</th>
                                <th class="num">Base 16% (Bs.)</th>
                                <th class="num">Crédito Fiscal (Bs.)</th>
                                <th class="num">IGTF (Gasto Bs.)</th>
                                <th class="num">Bimoneda / Ref. USD</th>
                                <th>Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${filas.length === 0 ? `<tr><td colspan="15" class="cv-empty-cell">Sin facturas de compra registradas en ${periodo}.</td></tr>`
                                : filas.map(r => `
                                    <tr class="${(r.faltaControl || r.rifIncompleto) ? 'cv-row-warn' : ''}">
                                        <td>${r.nroOperacion}</td>
                                        <td>${fmtFechaVE(r.fecha)}<div><small>${esc(r.horaEmision || '10:00')}</small></div></td>
                                        <td><span class="cv-pill-neutral">${esc(r.medioEmision || 'Factura Digital (Imprenta Digital)')}</span>${r.imprentaDigital ? `<div><small>${esc(r.imprentaDigital)}</small></div>` : ''}</td>
                                        <td>${r.rifIncompleto ? `<span class="cv-kpi-badge warn">⚠ ${esc(r.rifProveedor || 'Falta RIF')}</span>` : esc(r.rifProveedor)}</td>
                                        <td>${esc(r.razonSocial)}</td>
                                        <td><span class="cv-pill-neutral">${esc(r.tipoDocumento || 'Factura')}</span>${r.facturaAfectada ? `<div><small>Ref: ${esc(r.facturaAfectada)}</small></div>` : ''}</td>
                                        <td><strong>${esc(r.numeroFactura)}</strong></td>
                                        <td>${r.faltaControl && !r.numeroControlDigital ? `<span class="cv-kpi-badge warn">⚠ Falta Control</span>` : esc(r.numeroControlDigital || r.numeroControl)}</td>
                                        <td class="num"><strong>${fmtBs(r.signo * r.totalConIVABs)}</strong></td>
                                        <td class="num">${fmtBs(r.signo * r.exentasBs)}</td>
                                        <td class="num">${fmtBs(r.signo * r.baseImponible16Bs)}</td>
                                        <td class="num cv-txt-green"><strong>${fmtBs(r.signo * r.creditoFiscal16Bs)}</strong></td>
                                        <td class="num cv-txt-red">${fmtBs(r.igtfPagadoBs)}</td>
                                        <td class="num">${r.monedaOperacion && r.monedaOperacion !== 'Bs.' && Number(r.montoDivisa) > 0 ? `<strong>${esc(r.monedaOperacion)} ${fmtNum(r.montoDivisa)}</strong><div><small>Tasa ${fmtNum(r.tasaBCV || tasa)}</small></div>` : fmtUSD((r.signo * r.totalConIVABs) / (Number(r.tasaBCV) || tasa))}</td>
                                        <td class="cv-actions-cell">
                                            <button type="button" class="cv-icon-btn" title="Editar factura de compra" onclick="ViasaContabilidadFiscalEngine.abrirModalCompraIVA('${esc(r.id)}')"><i class="fa-solid fa-pen"></i></button>
                                            <button type="button" class="cv-icon-btn err" title="Eliminar registro" onclick="ViasaContabilidadFiscalEngine.eliminarCompraIVA('${esc(r.id)}')"><i class="fa-solid fa-trash"></i></button>
                                        </td>
                                    </tr>
                                `).join('')}
                        </tbody>
                        <tfoot>
                            <tr class="cv-tfoot-totals">
                                <td colspan="8"><strong>TOTALES LIBRO DE COMPRAS (${periodo})</strong></td>
                                <td class="num"><strong>${fmtBs(totales.totalConIVABs)}</strong></td>
                                <td class="num"><strong>${fmtBs(totales.exentasBs)}</strong></td>
                                <td class="num"><strong>${fmtBs(totales.baseGravadaBs)}</strong></td>
                                <td class="num cv-txt-green"><strong>${fmtBs(totales.creditoFiscalBs)}</strong></td>
                                <td class="num cv-txt-red"><strong>${fmtBs(totales.igtfTotalBs)}</strong></td>
                                <td class="num"><strong>${fmtUSD(totales.totalConIVABs / tasa)}</strong></td>
                                <td></td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            `;
        },

        renderSubForma30() {
            const f30 = this.calcularForma30Mes();
            const tasa = this.getTasaBCV();
            const hayCuota = f30.cuotaAPagarBs > 0;

            return `
                <div class="cv-forma30-grid">
                    <div class="cv-panel-card" style="background:#FDFBF7;">
                        <div class="cv-panel-head">
                            <div>
                                <div class="cv-panel-eyebrow">HOJA DE TRABAJO SENIAT • FORMA 30</div>
                                <h3 class="cv-panel-title">Determinación Mensual de IVA (${f30.periodo})</h3>
                            </div>
                            <span class="cv-kpi-badge ${f30.estatus === 'Pagado' ? 'ok' : (f30.estatus === 'Declarado en Portal SENIAT' ? 'warn' : 'neutral')}">${esc(f30.estatus)}</span>
                        </div>

                        <div class="cv-fiscal-list">
                            <div class="cv-fiscal-item" style="cursor:default;">
                                <div><strong>Ventas Internas No Gravadas / Exentas (E)</strong><small>Base exenta del mes</small></div>
                                <div class="cv-fiscal-val">${fmtBs(f30.ventasExentasBs)} <small>(${fmtUSD(f30.ventasExentasBs / tasa)})</small></div>
                            </div>
                            <div class="cv-fiscal-item" style="cursor:default;">
                                <div><strong>Ventas Internas Gravadas Alícuota General (16%)</strong><small>Base imponible Libro de Ventas</small></div>
                                <div class="cv-fiscal-val">${fmtBs(f30.ventasGravadasBs)}</div>
                            </div>
                            <div class="cv-fiscal-item" style="cursor:default;">
                                <div><strong>Total Débito Fiscal del Mes (16%)</strong><small>Causado en ventas POS + CASHEA VIASA / Reportes Z</small></div>
                                <div class="cv-fiscal-val err">${fmtBs(f30.debitoMesBs)}</div>
                            </div>
                            <div class="cv-fiscal-item" style="cursor:default;">
                                <div><strong>Total Crédito Fiscal del Mes (16%)</strong><small>Libro de Compras (IGTF ${fmtBs(f30.igtfNoAcreditableBs)} excluido como gasto)</small></div>
                                <div class="cv-fiscal-val ok">-${fmtBs(f30.creditoMesBs)}</div>
                            </div>
                            <div class="cv-fiscal-item" style="cursor:default;">
                                <div>
                                    <strong>Excedente de Crédito Fiscal Mes Anterior (Bs.)</strong>
                                    <small>Arrastre automático del período previo (100% editable)</small>
                                </div>
                                <div style="display:flex; align-items:center; gap:6px;">
                                    <input type="number" step="0.01" id="cv-f30-excedente-ant" class="cv-input num" style="width:155px;" value="${f30.excedenteAnteriorBs.toFixed(2)}" onchange="ViasaContabilidadFiscalEngine.guardarForma30({ excedenteAnteriorOverrideBs: this.value })">
                                </div>
                            </div>
                        </div>

                        <div class="cv-forma30-result ${hayCuota ? 'err' : 'ok'}" id="cv-forma30-neto-box">
                            <div>
                                <div class="cv-f30-res-lbl">${hayCuota ? 'CUOTA TRIBUTARIA A PAGAR (Bs.)' : 'EXCEDENTE DE CRÉDITO FISCAL A FAVOR (Bs.)'}</div>
                                <small>${hayCuota ? 'Débito Fiscal > (Crédito Fiscal + Excedente Anterior)' : 'Disponible para compensar en el próximo período fiscal'}</small>
                            </div>
                            <div class="cv-f30-res-val">
                                <strong>${fmtBs(hayCuota ? f30.cuotaAPagarBs : f30.excedenteAFavorBs)}</strong>
                                <span>Ref: ${fmtUSD((hayCuota ? f30.cuotaAPagarBs : f30.excedenteAFavorBs) / tasa)}</span>
                            </div>
                        </div>
                    </div>

                    <div class="cv-panel-card">
                        <div class="cv-panel-head">
                            <h3 class="cv-panel-title">Control de Declaración, Pago y Cierre Contable</h3>
                        </div>
                        <div class="cv-form-grid" style="grid-template-columns:1fr;">
                            <div>
                                <label class="cv-lbl">Estatus en Portal SENIAT</label>
                                <select id="cv-f30-estatus" class="cv-select" style="width:100%;" onchange="ViasaContabilidadFiscalEngine.guardarForma30({ estatus: this.value })">
                                    ${['Borrador', 'Declarado en Portal SENIAT', 'Pagado'].map(e => `<option value="${e}" ${f30.estatus === e ? 'selected' : ''}>${e}</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label class="cv-lbl">N.° de Planilla / Certificado Electrónico</label>
                                <input type="text" id="cv-f30-planilla" class="cv-input" style="width:100%;" placeholder="Ej: 26009841201" value="${esc(f30.numeroPlanilla)}" onchange="ViasaContabilidadFiscalEngine.guardarForma30({ numeroPlanilla: this.value })">
                            </div>
                            <div>
                                <label class="cv-lbl">Fecha de Declaración / Pago</label>
                                <input type="date" id="cv-f30-fecha-pago" class="cv-input" style="width:100%;" value="${esc(f30.fechaPago)}" onchange="ViasaContabilidadFiscalEngine.guardarForma30({ fechaPago: this.value })">
                            </div>
                        </div>
                        <div style="display:flex; flex-direction:column; gap:8px; margin-top:16px;">
                            <button type="button" class="cv-btn-primary" id="cv-btn-cierre-iva" style="justify-content:center;" onclick="ViasaContabilidadFiscalEngine.generarAsientoCierreIVA()">
                                <i class="fa-solid fa-bolt"></i> Generar Asiento de Cierre Mensual de IVA
                            </button>
                            <button type="button" class="cv-btn-amber" id="cv-btn-pago-iva" style="justify-content:center;" onclick="ViasaContabilidadFiscalEngine.contabilizarPagoForma30()">
                                <i class="fa-solid fa-building-columns"></i> Contabilizar Pago Forma 30 (Contra Banco)
                            </button>
                        </div>
                    </div>
                </div>
            `;
        },

        async guardarForma30(patch = {}) {
            const periodo = this.getPeriodoYYYYMM();
            let idx = this.forma30Records.findIndex(r => r.periodo === periodo);
            const base = idx >= 0 ? { ...this.forma30Records[idx] } : { id: 'F30-' + periodo, periodo, estatus: 'Borrador' };
            Object.assign(base, patch, { updatedAt: new Date().toISOString() });
            if (idx >= 0) this.forma30Records[idx] = base;
            else this.forma30Records.push(base);
            await this._guardarCol(STORE_FORMA_30, 'forma30', this.forma30Records);
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        async generarAsientoCierreIVA() {
            const f30 = this.calcularForma30Mes();
            const tasa = this.getTasaBCV();
            const deb = round2(f30.debitoMesBs);
            const cred = round2(f30.creditoMesBs);
            const excAnt = round2(f30.excedenteAnteriorBs);

            if (deb === 0 && cred === 0) {
                window.ViasaApp?.mostrarNotificacionToast?.('No hay Débito ni Crédito Fiscal para cerrar en este mes.', 'warning');
                return null;
            }

            const lineas = [];
            if (deb >= cred) {
                const cuotaAntesExc = round2(deb - cred);
                const excUsado = round2(Math.min(excAnt, cuotaAntesExc));
                const porPagar = round2(cuotaAntesExc - excUsado);
                if (deb > 0) lineas.push({ cuentaCodigo: '2.1.02.01', descripcion: `Cierre Débito Fiscal IVA ${f30.periodo}`, debeBs: deb, haberBs: 0, debeUSD: round2(deb / tasa), haberUSD: 0 });
                if (cred > 0) lineas.push({ cuentaCodigo: '1.1.05.01', descripcion: `Compensación Crédito Fiscal IVA ${f30.periodo}`, debeBs: 0, haberBs: cred, debeUSD: 0, haberUSD: round2(cred / tasa) });
                if (excUsado > 0) lineas.push({ cuentaCodigo: '1.1.05.02', descripcion: `Aplicación Excedente Anterior ${f30.periodo}`, debeBs: 0, haberBs: excUsado, debeUSD: 0, haberUSD: round2(excUsado / tasa) });
                if (porPagar > 0) lineas.push({ cuentaCodigo: '2.1.02.02', descripcion: `Cuota Tributaria Forma 30 por Pagar ${f30.periodo}`, debeBs: 0, haberBs: porPagar, debeUSD: 0, haberUSD: round2(porPagar / tasa) });
            } else {
                const nuevoExc = round2(cred - deb);
                if (deb > 0) lineas.push({ cuentaCodigo: '2.1.02.01', descripcion: `Cierre Débito Fiscal IVA ${f30.periodo}`, debeBs: deb, haberBs: 0, debeUSD: round2(deb / tasa), haberUSD: 0 });
                lineas.push({ cuentaCodigo: '1.1.05.02', descripcion: `Excedente Crédito Fiscal a Favor ${f30.periodo}`, debeBs: nuevoExc, haberBs: 0, debeUSD: round2(nuevoExc / tasa), haberUSD: 0 });
                lineas.push({ cuentaCodigo: '1.1.05.01', descripcion: `Cierre Crédito Fiscal IVA ${f30.periodo}`, debeBs: 0, haberBs: cred, debeUSD: 0, haberUSD: round2(cred / tasa) });
            }

            const comp = await window.ViasaContabilidadViasaEngine?.registrarOActualizarComprobanteFiscal?.({
                fecha: `${f30.periodo}-28`,
                tipo: 'Cierre',
                tasaBCV: tasa,
                descripcion: `Cierre Mensual de IVA — Forma 30 (${f30.periodo})`,
                referencia: f30.numeroPlanilla || `F30-${f30.periodo}`,
                sourceModule: 'FISCAL_IVA',
                sourceId: f30.periodo,
                sourceEventId: `FISCAL:CIERRE_IVA:${f30.periodo}`,
                lineas
            });

            if (comp) {
                window.ViasaApp?.mostrarNotificacionToast?.(`✅ Asiento de Cierre Mensual IVA ${comp.numero} generado (${fmtBs(comp.totalDebeBs)}).`, 'success');
            }
            return comp;
        },

        async contabilizarPagoForma30() {
            const f30 = this.calcularForma30Mes();
            if (!(f30.cuotaAPagarBs > 0)) {
                window.ViasaApp?.mostrarNotificacionToast?.('No hay cuota tributaria a pagar en este período (existe excedente a favor).', 'info');
                return null;
            }
            const tasa = this.getTasaBCV();
            const montoBs = f30.cuotaAPagarBs;
            const montoUSD = round2(montoBs / tasa);
            const comp = await window.ViasaContabilidadViasaEngine?.registrarOActualizarComprobanteFiscal?.({
                fecha: f30.fechaPago || normFechaISO(),
                tipo: 'Egreso',
                tasaBCV: tasa,
                descripcion: `Pago Planilla Forma 30 IVA SENIAT (${f30.periodo})`,
                referencia: f30.numeroPlanilla || `F30-${f30.periodo}`,
                sourceModule: 'FISCAL_IVA',
                sourceId: f30.periodo,
                sourceEventId: `FISCAL:PAGO_IVA:${f30.periodo}`,
                lineas: [
                    { cuentaCodigo: '2.1.02.02', descripcion: `Cancelación IVA Forma 30 ${f30.periodo}`, debeBs: montoBs, haberBs: 0, debeUSD: montoUSD, haberUSD: 0 },
                    { cuentaCodigo: '1.1.02.01', descripcion: `Débito bancario pago SENIAT Forma 30 ${f30.periodo}`, debeBs: 0, haberBs: montoBs, debeUSD: 0, haberUSD: montoUSD }
                ]
            });
            await this.guardarForma30({ estatus: 'Pagado', fechaPago: f30.fechaPago || normFechaISO() });
            return comp;
        },

        // ======================================================================
        // MODALES Y CRUD: REPORTE Z Y COMPRA IVA
        // ======================================================================
        abrirModalReporteZ(fechaPreset = '') {
            const old = document.getElementById('cv-modal-reporte-z');
            if (old) old.remove();
            const fecha = fechaPreset || normFechaISO();
            const existing = this.reportesZ.find(z => normFechaISO(z.fecha) === fecha);
            const libroDia = this.obtenerLibroVentasMes(fecha.slice(0, 7)).filas.find(f => f.fecha === fecha);
            const d = existing ? { ...existing } : {
                id: 'Z-' + Date.now(),
                fecha,
                horaEmision: new Date().toTimeString().slice(0, 5),
                medioEmision: 'Máquina Fiscal (Reporte Z)',
                serialMaquina: this.empresaConfig.serialesMaquinaFiscal || 'JAC205001928',
                numeroZ: '',
                numeroControlDigital: '',
                imprentaDigital: '',
                clienteRazonSocial: '',
                clienteRif: '',
                monedaOperacion: 'Bs.',
                montoDivisa: 0,
                facturaAfectada: '',
                controlOriginal: '',
                fechaOriginal: '',
                montoOriginalBs: 0,
                guiaDespachoRef: '',
                facturaInicial: libroDia?.facturaInicial !== '—' ? libroDia?.facturaInicial : '',
                facturaFinal: libroDia?.facturaFinal !== '—' ? libroDia?.facturaFinal : '',
                totalVentasConIVABs: libroDia ? libroDia.posTotalBs : 0,
                ventasExentasBs: libroDia ? libroDia.posExentasBs : 0,
                baseImponible16Bs: libroDia ? libroDia.posBaseBs : 0,
                debitoFiscal16Bs: libroDia ? libroDia.posDebitoBs : 0,
                notasCreditoDebitoBs: 0,
                tasaBCV: this.getTasaBCV()
            };
            this._draftZ = d;

            const modal = document.createElement('div');
            modal.id = 'cv-modal-reporte-z';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:840px;" role="dialog" aria-modal="true" aria-label="Reporte Z / Facturación SNAT/2026/00093">
                    <div class="cv-modal-head">
                        <div>
                            <h3 class="cv-modal-title"><i class="fa-solid fa-cash-register"></i> Registrar / Ajustar Venta Fiscal (Providencia 0071 y SNAT/2026/00093)</h3>
                            <div class="cv-modal-sub">Soporta Máquina Fiscal, Factura Digital, Contingencia Física, Bimoneda y Trazabilidad NC/ND sin campos bloqueantes</div>
                        </div>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-modal-reporte-z')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-form-grid" style="grid-template-columns:repeat(3,1fr);">
                            <div>
                                <label class="cv-lbl">Medio de Emisión (SNAT/2026/00093)</label>
                                <select id="cv-z-medio" class="cv-select" style="width:100%;">
                                    ${MEDIOS_EMISION_0093.map(m => `<option value="${esc(m)}" ${(d.medioEmision || 'Máquina Fiscal (Reporte Z)') === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
                                </select>
                            </div>
                            <div><label class="cv-lbl">Fecha del Documento / Z</label><input type="date" id="cv-z-fecha" class="cv-input" style="width:100%;" value="${esc(normFechaISO(d.fecha))}"></div>
                            <div><label class="cv-lbl">Hora de Emisión (HH:MM)</label><input type="time" id="cv-z-hora" class="cv-input" style="width:100%;" value="${esc(d.horaEmision || '20:00')}"></div>
                            <div><label class="cv-lbl">Serial Máquina Fiscal</label><input type="text" id="cv-z-serial" class="cv-input" style="width:100%;" value="${esc(d.serialMaquina)}"></div>
                            <div><label class="cv-lbl">N.° Reporte Z / Lote</label><input type="text" id="cv-z-numero" class="cv-input" style="width:100%;" placeholder="Ej: Z-0148" value="${esc(d.numeroZ)}"></div>
                            <div><label class="cv-lbl">N.° Control Digital / Contingencia</label><input type="text" id="cv-z-ctrl-dig" class="cv-input" style="width:100%;" placeholder="00-0001500" value="${esc(d.numeroControlDigital || '')}"></div>
                            <div><label class="cv-lbl">ID Imprenta Digital (si aplica)</label><input type="text" id="cv-z-imprenta" class="cv-input" style="width:100%;" placeholder="RIF / Aut. Imprenta Digital" value="${esc(d.imprentaDigital || '')}"></div>
                            <div><label class="cv-lbl">Cliente Razón Social (Crédito Fiscal)</label><input type="text" id="cv-z-cli-nom" class="cv-input" style="width:100%;" placeholder="Consumidor Final / Empresa" value="${esc(d.clienteRazonSocial || '')}"></div>
                            <div><label class="cv-lbl">RIF Cliente</label><input type="text" id="cv-z-cli-rif" class="cv-input" style="width:100%;" placeholder="J-00000000-0" value="${esc(d.clienteRif || '')}"></div>
                            <div><label class="cv-lbl">Factura Inicial</label><input type="text" id="cv-z-fac-ini" class="cv-input" style="width:100%;" placeholder="0001050" value="${esc(d.facturaInicial)}"></div>
                            <div><label class="cv-lbl">Factura Final</label><input type="text" id="cv-z-fac-fin" class="cv-input" style="width:100%;" placeholder="0001095" value="${esc(d.facturaFinal)}"></div>
                            <div><label class="cv-lbl">Guía de Despacho Ref.</label><input type="text" id="cv-z-guia" class="cv-input" style="width:100%;" placeholder="GD-202612-0001" value="${esc(d.guiaDespachoRef || '')}"></div>
                            <div>
                                <label class="cv-lbl">Moneda Operación</label>
                                <select id="cv-z-moneda" class="cv-select" style="width:100%;">
                                    <option value="Bs." ${(d.monedaOperacion || 'Bs.') === 'Bs.' ? 'selected' : ''}>Bolívares (Bs.)</option>
                                    <option value="USD" ${d.monedaOperacion === 'USD' ? 'selected' : ''}>Dólares (USD)</option>
                                    <option value="EUR" ${d.monedaOperacion === 'EUR' ? 'selected' : ''}>Euros (EUR)</option>
                                </select>
                            </div>
                            <div><label class="cv-lbl">Monto en Divisa (si aplica)</label><input type="number" step="0.01" id="cv-z-divisa" class="cv-input num" value="${Number(d.montoDivisa || 0).toFixed(2)}" oninput="ViasaContabilidadFiscalEngine._syncDivisaZ()"></div>
                            <div><label class="cv-lbl">Tasa BCV Aplicada (Bs.)</label><input type="number" step="0.01" id="cv-z-tasa" class="cv-input num" value="${Number(d.tasaBCV || this.getTasaBCV()).toFixed(2)}" oninput="ViasaContabilidadFiscalEngine._syncDivisaZ()"></div>
                            <div><label class="cv-lbl">Total Ventas c/IVA (Bs.)</label><input type="number" step="0.01" id="cv-z-total" class="cv-input num" value="${Number(d.totalVentasConIVABs || 0).toFixed(2)}" oninput="ViasaContabilidadFiscalEngine._autoCalcZ()"></div>
                            <div><label class="cv-lbl">Ventas Exentas (E) (Bs.)</label><input type="number" step="0.01" id="cv-z-exentas" class="cv-input num" value="${Number(d.ventasExentasBs || 0).toFixed(2)}" oninput="ViasaContabilidadFiscalEngine._autoCalcZ()"></div>
                            <div><label class="cv-lbl">Notas Crédito / Débito (Bs.)</label><input type="number" step="0.01" id="cv-z-notas" class="cv-input num" value="${Number(d.notasCreditoDebitoBs || 0).toFixed(2)}"></div>
                            <div><label class="cv-lbl">Base Imponible 16% (G) (Bs.)</label><input type="number" step="0.01" id="cv-z-base" class="cv-input num" value="${Number(d.baseImponible16Bs || 0).toFixed(2)}"></div>
                            <div><label class="cv-lbl">Débito Fiscal 16% (Bs.)</label><input type="number" step="0.01" id="cv-z-debito" class="cv-input num" value="${Number(d.debitoFiscal16Bs || 0).toFixed(2)}"></div>
                            <div><label class="cv-lbl">NC/ND: Factura Afectada</label><input type="text" id="cv-z-fac-afect" class="cv-input" style="width:100%;" placeholder="N.° Factura Original" value="${esc(d.facturaAfectada || '')}"></div>
                            <div><label class="cv-lbl">NC/ND: Control Original</label><input type="text" id="cv-z-ctrl-orig" class="cv-input" style="width:100%;" placeholder="Control Original" value="${esc(d.controlOriginal || '')}"></div>
                            <div><label class="cv-lbl">NC/ND: Fecha Original</label><input type="date" id="cv-z-fecha-orig" class="cv-input" style="width:100%;" value="${esc(d.fechaOriginal || '')}"></div>
                            <div><label class="cv-lbl">NC/ND: Monto Original (Bs.)</label><input type="number" step="0.01" id="cv-z-monto-orig" class="cv-input num" value="${Number(d.montoOriginalBs || 0).toFixed(2)}"></div>
                        </div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="document.getElementById('cv-modal-reporte-z')?.remove()">Cancelar</button>
                        <button type="button" class="cv-btn-amber" id="cv-btn-save-z-only" onclick="ViasaContabilidadFiscalEngine.guardarModalReporteZ(false)">Guardar en Libro</button>
                        <button type="button" class="cv-btn-primary" id="cv-btn-save-z-post" onclick="ViasaContabilidadFiscalEngine.guardarModalReporteZ(true)"><i class="fa-solid fa-bolt"></i> Guardar y Contabilizar</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        _syncDivisaZ() {
            const mon = document.getElementById('cv-z-moneda')?.value || 'Bs.';
            const divisa = Number(document.getElementById('cv-z-divisa')?.value || 0);
            const tasa = Number(document.getElementById('cv-z-tasa')?.value || 0);
            if (mon !== 'Bs.' && divisa > 0 && tasa > 0) {
                const totEl = document.getElementById('cv-z-total');
                if (totEl) totEl.value = round2(divisa * tasa).toFixed(2);
                this._autoCalcZ();
            }
        },

        _autoCalcZ() {
            const tot = Number(document.getElementById('cv-z-total')?.value || 0);
            const ex = Number(document.getElementById('cv-z-exentas')?.value || 0);
            const gravConIva = Math.max(0, round2(tot - ex));
            const base = round2(gravConIva / 1.16);
            const deb = round2(gravConIva - base);
            const elB = document.getElementById('cv-z-base');
            const elD = document.getElementById('cv-z-debito');
            if (elB) elB.value = base.toFixed(2);
            if (elD) elD.value = deb.toFixed(2);
        },

        async guardarModalReporteZ(contabilizar = false) {
            if (!this._draftZ) return;
            const z = {
                ...this._draftZ,
                fecha: normFechaISO(document.getElementById('cv-z-fecha')?.value),
                horaEmision: String(document.getElementById('cv-z-hora')?.value || '20:00').slice(0, 5),
                medioEmision: document.getElementById('cv-z-medio')?.value || 'Máquina Fiscal (Reporte Z)',
                serialMaquina: String(document.getElementById('cv-z-serial')?.value || '').trim(),
                numeroZ: String(document.getElementById('cv-z-numero')?.value || '').trim() || ('Z-' + String(Date.now()).slice(-4)),
                numeroControlDigital: String(document.getElementById('cv-z-ctrl-dig')?.value || '').trim(),
                imprentaDigital: String(document.getElementById('cv-z-imprenta')?.value || '').trim(),
                clienteRazonSocial: String(document.getElementById('cv-z-cli-nom')?.value || '').trim(),
                clienteRif: String(document.getElementById('cv-z-cli-rif')?.value || '').trim().toUpperCase(),
                guiaDespachoRef: String(document.getElementById('cv-z-guia')?.value || '').trim(),
                monedaOperacion: document.getElementById('cv-z-moneda')?.value || 'Bs.',
                montoDivisa: round2(document.getElementById('cv-z-divisa')?.value || 0),
                facturaInicial: String(document.getElementById('cv-z-fac-ini')?.value || '').trim(),
                facturaFinal: String(document.getElementById('cv-z-fac-fin')?.value || '').trim(),
                tasaBCV: Number(document.getElementById('cv-z-tasa')?.value || this.getTasaBCV()) || this.getTasaBCV(),
                totalVentasConIVABs: round2(document.getElementById('cv-z-total')?.value || 0),
                ventasExentasBs: round2(document.getElementById('cv-z-exentas')?.value || 0),
                notasCreditoDebitoBs: round2(document.getElementById('cv-z-notas')?.value || 0),
                baseImponible16Bs: round2(document.getElementById('cv-z-base')?.value || 0),
                debitoFiscal16Bs: round2(document.getElementById('cv-z-debito')?.value || 0),
                facturaAfectada: String(document.getElementById('cv-z-fac-afect')?.value || '').trim(),
                controlOriginal: String(document.getElementById('cv-z-ctrl-orig')?.value || '').trim(),
                fechaOriginal: String(document.getElementById('cv-z-fecha-orig')?.value || '').trim(),
                montoOriginalBs: round2(document.getElementById('cv-z-monto-orig')?.value || 0),
                updatedAt: new Date().toISOString()
            };

            const idx = this.reportesZ.findIndex(x => x.id === z.id || normFechaISO(x.fecha) === z.fecha);
            if (idx >= 0) this.reportesZ[idx] = z;
            else this.reportesZ.push(z);
            await this._guardarCol(STORE_REPORTES_Z, 'reportes_z', this.reportesZ);

            if (contabilizar) {
                await this.contabilizarReporteZ(z.id);
            }
            window.ViasaContabilidadNCUEngine?.upsertDesdeFiscal?.('REPORTE_Z', z);
            document.getElementById('cv-modal-reporte-z')?.remove();
            this._draftZ = null;
            window.ViasaContabilidadViasaEngine?.render?.();
            window.ViasaApp?.mostrarNotificacionToast?.(`✅ Reporte Z ${z.numeroZ} guardado en Libro de Ventas.`, 'success');
        },

        async contabilizarReporteZ(zId) {
            const z = this.reportesZ.find(x => x.id === zId);
            if (!z) return null;
            const tasa = Number(z.tasaBCV) || this.getTasaBCV();
            const totBs = round2(z.totalVentasConIVABs || 0);
            if (totBs <= 0) return null;
            const exBs = round2(z.ventasExentasBs || 0);
            const baseBs = round2(z.baseImponible16Bs || 0);
            const debBs = round2((z.debitoFiscal16Bs || 0) + (z.notasCreditoDebitoBs || 0));
            const sumH = round2(exBs + baseBs + debBs);
            const ajusteBs = round2(totBs - sumH);
            const baseAdj = round2(baseBs + ajusteBs);

            const lineas = [
                { cuentaCodigo: '1.1.01.01', descripcion: `Cierre Reporte Z ${z.numeroZ} (${fmtFechaVE(z.fecha)})`, debeBs: totBs, haberBs: 0, debeUSD: round2(totBs / tasa), haberUSD: 0 }
            ];
            if (exBs > 0) lineas.push({ cuentaCodigo: '4.1.01.01', descripcion: `Ventas Exentas Z ${z.numeroZ}`, debeBs: 0, haberBs: exBs, debeUSD: 0, haberUSD: round2(exBs / tasa) });
            if (baseAdj > 0) lineas.push({ cuentaCodigo: '4.1.02.01', descripcion: `Ventas Gravadas Z ${z.numeroZ}`, debeBs: 0, haberBs: baseAdj, debeUSD: 0, haberUSD: round2(baseAdj / tasa) });
            if (debBs > 0) lineas.push({ cuentaCodigo: '2.1.02.01', descripcion: `Débito Fiscal IVA Z ${z.numeroZ}`, debeBs: 0, haberBs: debBs, debeUSD: 0, haberUSD: round2(debBs / tasa) });

            return window.ViasaContabilidadViasaEngine?.registrarOActualizarComprobanteFiscal?.({
                fecha: z.fecha,
                tipo: 'Ingreso',
                tasaBCV: tasa,
                descripcion: `Consolidación Fiscal Reporte Z ${z.numeroZ} (Máq. ${z.serialMaquina})`,
                referencia: z.numeroZ,
                sourceModule: 'FISCAL_Z',
                sourceId: z.id,
                sourceEventId: `FISCAL:REPORTE_Z:${z.id}`,
                lineas
            });
        },

        abrirModalCompraIVA(compraId = null) {
            const old = document.getElementById('cv-modal-compra-iva');
            if (old) old.remove();
            const found = compraId ? this.comprasIVA.find(c => c.id === compraId) : null;
            const d = found ? { ...found } : {
                id: 'CMP-IVA-' + Date.now(),
                fecha: normFechaISO(),
                horaEmision: new Date().toTimeString().slice(0, 5),
                medioEmision: 'Factura Digital (Imprenta Digital)',
                rifProveedor: '',
                razonSocial: '',
                tipoDocumento: 'Factura',
                numeroFactura: '',
                numeroControl: '',
                numeroControlDigital: '',
                imprentaDigital: '',
                monedaOperacion: 'Bs.',
                montoDivisa: 0,
                facturaAfectada: '',
                controlOriginal: '',
                fechaOriginal: '',
                montoOriginalBs: 0,
                guiaDespachoRef: '',
                totalConIVABs: 0,
                exentasBs: 0,
                baseImponible16Bs: 0,
                creditoFiscal16Bs: 0,
                igtfPagadoBs: 0,
                tasaBCV: this.getTasaBCV()
            };
            this._draftCompra = d;
            const provs = Array.isArray(window.ViasaApp?.proveedores) ? window.ViasaApp.proveedores : [];

            const modal = document.createElement('div');
            modal.id = 'cv-modal-compra-iva';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:860px;" role="dialog" aria-modal="true" aria-label="Factura de Compra IVA SNAT/2026/00093">
                    <div class="cv-modal-head">
                        <div>
                            <h3 class="cv-modal-title"><i class="fa-solid fa-file-invoice-dollar"></i> ${found ? 'Editar Factura de Compra' : 'Registrar Factura de Compra (Libro Compras IVA — SNAT/2026/00093)'}</h3>
                            <div class="cv-modal-sub">Medio de emisión, control digital, soporte bimoneda, trazabilidad NC/ND e IGTF separado no acreditable</div>
                        </div>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-modal-compra-iva')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-form-grid" style="grid-template-columns:repeat(3,1fr);">
                            <div>
                                <label class="cv-lbl">Proveedor Guardado (Opcional)</label>
                                <select class="cv-select" style="width:100%;" onchange="ViasaContabilidadFiscalEngine._seleccionarProvCompra(this.value)">
                                    <option value="">— Manual / Seleccionar —</option>
                                    ${provs.map(p => `<option value="${esc(p.id)}">${esc(p.nombre)} (${esc(p.rif || '')})</option>`).join('')}
                                </select>
                            </div>
                            <div><label class="cv-lbl">RIF Proveedor</label><input type="text" id="cv-civa-rif" class="cv-input" placeholder="J-12345678-9" value="${esc(d.rifProveedor)}"></div>
                            <div><label class="cv-lbl">Razón Social</label><input type="text" id="cv-civa-razon" class="cv-input" placeholder="Nombre del proveedor" value="${esc(d.razonSocial)}"></div>
                            <div>
                                <label class="cv-lbl">Medio de Emisión (SNAT/2026/00093)</label>
                                <select id="cv-civa-medio" class="cv-select" style="width:100%;">
                                    ${MEDIOS_EMISION_0093.map(m => `<option value="${esc(m)}" ${(d.medioEmision || 'Factura Digital (Imprenta Digital)') === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
                                </select>
                            </div>
                            <div><label class="cv-lbl">Fecha de Factura</label><input type="date" id="cv-civa-fecha" class="cv-input" value="${esc(normFechaISO(d.fecha))}"></div>
                            <div><label class="cv-lbl">Hora de Emisión (HH:MM)</label><input type="time" id="cv-civa-hora" class="cv-input" value="${esc(d.horaEmision || '10:00')}"></div>
                            <div>
                                <label class="cv-lbl">Tipo de Documento</label>
                                <select id="cv-civa-tipo" class="cv-select" style="width:100%;">
                                    ${['Factura', 'Nota de Débito', 'Nota de Crédito'].map(t => `<option value="${t}" ${d.tipoDocumento === t ? 'selected' : ''}>${t}</option>`).join('')}
                                </select>
                            </div>
                            <div><label class="cv-lbl">N.° de Factura</label><input type="text" id="cv-civa-fac" class="cv-input" placeholder="000412" value="${esc(d.numeroFactura)}"></div>
                            <div><label class="cv-lbl">N.° de Control Físico / Digital</label><input type="text" id="cv-civa-ctrl" class="cv-input" placeholder="00-001829" value="${esc(d.numeroControl)}"></div>
                            <div><label class="cv-lbl">N.° Control Digital (Imprenta)</label><input type="text" id="cv-civa-ctrl-dig" class="cv-input" placeholder="DIG-0001829" value="${esc(d.numeroControlDigital || '')}"></div>
                            <div><label class="cv-lbl">Imprenta Digital Autorizada</label><input type="text" id="cv-civa-imprenta" class="cv-input" placeholder="Nombre o RIF Imprenta" value="${esc(d.imprentaDigital || '')}"></div>
                            <div><label class="cv-lbl">Guía de Despacho Ref.</label><input type="text" id="cv-civa-guia" class="cv-input" placeholder="Opcional" value="${esc(d.guiaDespachoRef || '')}"></div>
                            <div>
                                <label class="cv-lbl">Moneda Factura</label>
                                <select id="cv-civa-moneda" class="cv-select" style="width:100%;">
                                    <option value="Bs." ${(d.monedaOperacion || 'Bs.') === 'Bs.' ? 'selected' : ''}>Bolívares (Bs.)</option>
                                    <option value="USD" ${d.monedaOperacion === 'USD' ? 'selected' : ''}>Dólares (USD)</option>
                                    <option value="EUR" ${d.monedaOperacion === 'EUR' ? 'selected' : ''}>Euros (EUR)</option>
                                </select>
                            </div>
                            <div><label class="cv-lbl">Monto en Divisa (si aplica)</label><input type="number" step="0.01" id="cv-civa-divisa" class="cv-input num" value="${Number(d.montoDivisa || 0).toFixed(2)}" oninput="ViasaContabilidadFiscalEngine._syncDivisaCompra()"></div>
                            <div><label class="cv-lbl">Tasa BCV (Bs.)</label><input type="number" step="0.01" id="cv-civa-tasa" class="cv-input num" value="${Number(d.tasaBCV || this.getTasaBCV()).toFixed(2)}" oninput="ViasaContabilidadFiscalEngine._syncDivisaCompra()"></div>
                            <div><label class="cv-lbl">Total Compra c/IVA (Bs.)</label><input type="number" step="0.01" id="cv-civa-total" class="cv-input num" value="${Number(d.totalConIVABs || 0).toFixed(2)}" oninput="ViasaContabilidadFiscalEngine._autoCalcCompraIVA()"></div>
                            <div><label class="cv-lbl">Exentas / Sin Derecho Crédito (Bs.)</label><input type="number" step="0.01" id="cv-civa-exentas" class="cv-input num" value="${Number(d.exentasBs || 0).toFixed(2)}" oninput="ViasaContabilidadFiscalEngine._autoCalcCompraIVA()"></div>
                            <div><label class="cv-lbl">Base Imponible 16% (Bs.)</label><input type="number" step="0.01" id="cv-civa-base" class="cv-input num" value="${Number(d.baseImponible16Bs || 0).toFixed(2)}"></div>
                            <div><label class="cv-lbl">Crédito Fiscal 16% (Bs.)</label><input type="number" step="0.01" id="cv-civa-cred" class="cv-input num" value="${Number(d.creditoFiscal16Bs || 0).toFixed(2)}"></div>
                            <div><label class="cv-lbl">IGTF Pagado 3% (Gasto Bs.)</label><input type="number" step="0.01" id="cv-civa-igtf" class="cv-input num" value="${Number(d.igtfPagadoBs || 0).toFixed(2)}"></div>
                            <div><label class="cv-lbl">NC/ND: Factura Afectada</label><input type="text" id="cv-civa-fac-afect" class="cv-input" placeholder="Factura original" value="${esc(d.facturaAfectada || '')}"></div>
                            <div><label class="cv-lbl">NC/ND: Control Original</label><input type="text" id="cv-civa-ctrl-orig" class="cv-input" placeholder="Control original" value="${esc(d.controlOriginal || '')}"></div>
                            <div><label class="cv-lbl">NC/ND: Fecha Original</label><input type="date" id="cv-civa-fecha-orig" class="cv-input" value="${esc(d.fechaOriginal || '')}"></div>
                            <div><label class="cv-lbl">NC/ND: Monto Original (Bs.)</label><input type="number" step="0.01" id="cv-civa-monto-orig" class="cv-input num" value="${Number(d.montoOriginalBs || 0).toFixed(2)}"></div>
                        </div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="document.getElementById('cv-modal-compra-iva')?.remove()">Cancelar</button>
                        <button type="button" class="cv-btn-amber" id="cv-btn-save-civa-only" onclick="ViasaContabilidadFiscalEngine.guardarModalCompraIVA(false)">Guardar en Libro</button>
                        <button type="button" class="cv-btn-primary" id="cv-btn-save-civa-post" onclick="ViasaContabilidadFiscalEngine.guardarModalCompraIVA(true)"><i class="fa-solid fa-bolt"></i> Guardar y Contabilizar</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        _seleccionarProvCompra(provId) {
            const p = (window.ViasaApp?.proveedores || []).find(x => x.id === provId);
            if (!p) return;
            const r = document.getElementById('cv-civa-rif');
            const z = document.getElementById('cv-civa-razon');
            if (r) r.value = p.rif || '';
            if (z) z.value = p.nombre || '';
        },

        _syncDivisaCompra() {
            const mon = document.getElementById('cv-civa-moneda')?.value || 'Bs.';
            const divisa = Number(document.getElementById('cv-civa-divisa')?.value || 0);
            const tasa = Number(document.getElementById('cv-civa-tasa')?.value || 0);
            if (mon !== 'Bs.' && divisa > 0 && tasa > 0) {
                const totEl = document.getElementById('cv-civa-total');
                if (totEl) totEl.value = round2(divisa * tasa).toFixed(2);
                this._autoCalcCompraIVA();
            }
        },

        _autoCalcCompraIVA() {
            const tot = Number(document.getElementById('cv-civa-total')?.value || 0);
            const ex = Number(document.getElementById('cv-civa-exentas')?.value || 0);
            const grav = Math.max(0, round2(tot - ex));
            const base = round2(grav / 1.16);
            const cred = round2(grav - base);
            const bEl = document.getElementById('cv-civa-base');
            const cEl = document.getElementById('cv-civa-cred');
            if (bEl) bEl.value = base.toFixed(2);
            if (cEl) cEl.value = cred.toFixed(2);
        },

        async guardarModalCompraIVA(contabilizar = false) {
            if (!this._draftCompra) return;
            const c = {
                ...this._draftCompra,
                fecha: normFechaISO(document.getElementById('cv-civa-fecha')?.value),
                horaEmision: String(document.getElementById('cv-civa-hora')?.value || '10:00').slice(0, 5),
                medioEmision: document.getElementById('cv-civa-medio')?.value || 'Factura Digital (Imprenta Digital)',
                rifProveedor: String(document.getElementById('cv-civa-rif')?.value || '').trim().toUpperCase(),
                razonSocial: String(document.getElementById('cv-civa-razon')?.value || '').trim() || 'Proveedor General',
                tipoDocumento: document.getElementById('cv-civa-tipo')?.value || 'Factura',
                numeroFactura: String(document.getElementById('cv-civa-fac')?.value || '').trim(),
                numeroControl: String(document.getElementById('cv-civa-ctrl')?.value || '').trim(),
                numeroControlDigital: String(document.getElementById('cv-civa-ctrl-dig')?.value || '').trim(),
                imprentaDigital: String(document.getElementById('cv-civa-imprenta')?.value || '').trim(),
                guiaDespachoRef: String(document.getElementById('cv-civa-guia')?.value || '').trim(),
                monedaOperacion: document.getElementById('cv-civa-moneda')?.value || 'Bs.',
                montoDivisa: round2(document.getElementById('cv-civa-divisa')?.value || 0),
                facturaAfectada: String(document.getElementById('cv-civa-fac-afect')?.value || '').trim(),
                controlOriginal: String(document.getElementById('cv-civa-ctrl-orig')?.value || '').trim(),
                fechaOriginal: String(document.getElementById('cv-civa-fecha-orig')?.value || '').trim(),
                montoOriginalBs: round2(document.getElementById('cv-civa-monto-orig')?.value || 0),
                tasaBCV: Number(document.getElementById('cv-civa-tasa')?.value || this.getTasaBCV()) || this.getTasaBCV(),
                totalConIVABs: round2(document.getElementById('cv-civa-total')?.value || 0),
                exentasBs: round2(document.getElementById('cv-civa-exentas')?.value || 0),
                baseImponible16Bs: round2(document.getElementById('cv-civa-base')?.value || 0),
                creditoFiscal16Bs: round2(document.getElementById('cv-civa-cred')?.value || 0),
                igtfPagadoBs: round2(document.getElementById('cv-civa-igtf')?.value || 0),
                updatedAt: new Date().toISOString()
            };

            const idx = this.comprasIVA.findIndex(x => x.id === c.id);
            if (idx >= 0) this.comprasIVA[idx] = c;
            else this.comprasIVA.unshift(c);
            await this._guardarCol(STORE_COMPRAS_IVA, 'compras_iva', this.comprasIVA);

            if (contabilizar && c.totalConIVABs > 0) {
                const tasa = c.tasaBCV;
                const costoBs = round2(c.exentasBs + c.baseImponible16Bs);
                const credBs = round2(c.creditoFiscal16Bs);
                const igtfBs = round2(c.igtfPagadoBs);
                const totalPasivoBs = round2(costoBs + credBs + igtfBs);
                const lineas = [];
                if (costoBs > 0) lineas.push({ cuentaCodigo: '5.1.02.01', descripcion: `Compra ${c.numeroFactura} — ${c.razonSocial}`, debeBs: costoBs, haberBs: 0, debeUSD: round2(costoBs / tasa), haberUSD: 0 });
                if (credBs > 0) lineas.push({ cuentaCodigo: '1.1.05.01', descripcion: `Crédito Fiscal IVA 16% Fac ${c.numeroFactura}`, debeBs: credBs, haberBs: 0, debeUSD: round2(credBs / tasa), haberUSD: 0 });
                if (igtfBs > 0) lineas.push({ cuentaCodigo: '6.2.02.01', descripcion: `IGTF Pagado (Gasto No Acreditable) Fac ${c.numeroFactura}`, debeBs: igtfBs, haberBs: 0, debeUSD: round2(igtfBs / tasa), haberUSD: 0 });
                lineas.push({ cuentaCodigo: '2.1.01.01', descripcion: `CxP ${c.razonSocial} (${c.numeroFactura})`, debeBs: 0, haberBs: totalPasivoBs, debeUSD: 0, haberUSD: round2(totalPasivoBs / tasa) });

                await window.ViasaContabilidadViasaEngine?.registrarOActualizarComprobanteFiscal?.({
                    fecha: c.fecha,
                    tipo: 'Egreso',
                    tasaBCV: tasa,
                    descripcion: `Compra Libro IVA ${c.numeroFactura} — ${c.razonSocial}`,
                    referencia: `${c.numeroFactura} / ${c.numeroControl || 'S/C'}`,
                    sourceModule: 'COMPRAS',
                    sourceId: c.id,
                    sourceEventId: `FISCAL:COMPRA:${c.id}`,
                    lineas
                });
            }
            window.ViasaContabilidadNCUEngine?.upsertDesdeFiscal?.('COMPRA_IVA', c);

            document.getElementById('cv-modal-compra-iva')?.remove();
            this._draftCompra = null;
            window.ViasaContabilidadViasaEngine?.render?.();
            window.ViasaApp?.mostrarNotificacionToast?.(`✅ Factura de compra ${c.numeroFactura || c.id} registrada en Libro de Compras.`, 'success');
        },

        async eliminarCompraIVA(compraId) {
            this.comprasIVA = this.comprasIVA.filter(c => c.id !== compraId);
            await this._guardarCol(STORE_COMPRAS_IVA, 'compras_iva', this.comprasIVA);
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        // ======================================================================
        // RENDER PESTAÑA: ISLR / SENIAT + IAE + PARAFISCALES + CONFIG FISCAL
        // ======================================================================
        renderTabISLR() {
            const subtabs = [
                { id: 'retenciones', label: 'Retenciones ISLR (Decreto 1808)' },
                { id: 'iae', label: 'Municipal (IAE)' },
                { id: 'parafiscales', label: 'Pensiones y Parafiscales' },
                { id: 'config', label: 'Configuración Fiscal' }
            ];
            const subtabsHtml = subtabs.map(s => `
                <button type="button" class="cv-seg-btn ${this.islrSubtab === s.id ? 'active' : ''}" onclick="ViasaContabilidadFiscalEngine.cambiarIslrSubtab('${s.id}')">${esc(s.label)}</button>
            `).join('');

            let body = '';
            if (this.islrSubtab === 'retenciones') body = this.renderSubRetencionesISLR();
            else if (this.islrSubtab === 'iae') body = this.renderSubIAEMunicipal();
            else if (this.islrSubtab === 'parafiscales') body = this.renderSubParafiscales();
            else body = this.renderSubConfigFiscal();

            return `<div class="cv-panel-card">${this.renderBarraPeriodoFiscal(subtabsHtml)}${body}</div>`;
        },

        cambiarIslrSubtab(id) {
            this.islrSubtab = id;
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        renderSubRetencionesISLR() {
            const periodo = this.getPeriodoYYYYMM();
            const rows = (this.retencionesISLR || [])
                .filter(r => normFechaISO(r.fechaOperacion).startsWith(periodo))
                .sort((a, b) => (b.numeroComprobante || '').localeCompare(a.numeroComprobante || ''));
            const totalRetBs = round2(rows.reduce((a, r) => a + (Number(r.impuestoRetenidoBs) || 0), 0));
            const pendienteBs = round2(rows.filter(r => r.estatus !== 'Pagado').reduce((a, r) => a + (Number(r.impuestoRetenidoBs) || 0), 0));

            return `
                <div class="cv-toolbar" style="margin-top:6px;">
                    <div class="cv-summary-strip" style="margin:0; flex:1;">
                        <span>UT Vigente: <strong>${fmtBs(this.empresaConfig.valorUTBs)}</strong></span>
                        <span>Retenido en ${periodo}: <strong class="cv-txt-red">${fmtBs(totalRetBs)}</strong></span>
                        <span>Pendiente por Enterar: <strong class="${pendienteBs > 0 ? 'cv-txt-red' : 'cv-txt-green'}">${fmtBs(pendienteBs)}</strong></span>
                    </div>
                    <div class="cv-toolbar-actions">
                        <button type="button" class="cv-btn-outline" id="cv-btn-islr-conceptos" onclick="ViasaContabilidadFiscalEngine.abrirModalConceptosISLR()"><i class="fa-solid fa-table-list"></i> Conceptos 1808 (${this.empresaConfig.conceptosISLR.length})</button>
                        <button type="button" class="cv-btn-amber" id="cv-btn-xml-islr" onclick="ViasaContabilidadFiscalEngine.descargarXMLISLR()"><i class="fa-solid fa-file-code"></i> Descargar XML Mensual SENIAT</button>
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadFiscalEngine.contabilizarEnteramientoISLR()"><i class="fa-solid fa-building-columns"></i> Enterar a Banco</button>
                        <button type="button" class="cv-btn-primary" id="cv-btn-add-islr" onclick="ViasaContabilidadFiscalEngine.abrirModalRetencionISLR()"><i class="fa-solid fa-plus"></i> Nueva Retención ISLR</button>
                    </div>
                </div>

                <div class="cv-table-wrap">
                    <table class="cv-table" id="cv-retenciones-islr-table">
                        <thead>
                            <tr>
                                <th>Comprobante</th>
                                <th>Fecha</th>
                                <th>RIF</th>
                                <th>Sujeto Retenido</th>
                                <th>Tipo</th>
                                <th>Cód. Concepto</th>
                                <th>Factura / Control</th>
                                <th class="num">Base (Bs.)</th>
                                <th class="num">%</th>
                                <th class="num">Sustraendo</th>
                                <th class="num">Retenido (Bs.)</th>
                                <th>Estatus</th>
                                <th>Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${rows.length === 0 ? `<tr><td colspan="13" class="cv-empty-cell">No hay retenciones ISLR registradas en ${periodo}.</td></tr>`
                                : rows.map(r => `
                                    <tr>
                                        <td><strong>${esc(r.numeroComprobante)}</strong></td>
                                        <td>${fmtFechaVE(r.fechaOperacion)}</td>
                                        <td>${esc(r.rifRetenido)}</td>
                                        <td>${esc(r.razonSocial)}</td>
                                        <td><span class="cv-pill-neutral">${esc(r.tipoPersona)}</span></td>
                                        <td><strong>${esc(r.codigoConcepto)}</strong> <small>${esc(r.conceptoNombre || '')}</small></td>
                                        <td>${esc(r.numeroFactura)} / ${esc(r.numeroControl || '—')}</td>
                                        <td class="num">${fmtBs(r.montoOperacionBs)}</td>
                                        <td class="num">${Number(r.porcentajeRetencion || 0).toFixed(2)}%</td>
                                        <td class="num">${fmtBs(r.sustraendoBs || 0)}</td>
                                        <td class="num cv-txt-red"><strong>${fmtBs(r.impuestoRetenidoBs)}</strong></td>
                                        <td><span class="cv-kpi-badge ${r.estatus === 'Pagado' ? 'ok' : 'warn'}">${esc(r.estatus || 'Por Enterar')}</span></td>
                                        <td class="cv-actions-cell">
                                            <button type="button" class="cv-icon-btn" title="Comprobante Retención ISLR (PDF/Imprimir)" onclick="ViasaContabilidadFiscalEngine.imprimirComprobanteISLR('${esc(r.id)}')"><i class="fa-solid fa-print"></i></button>
                                            <button type="button" class="cv-icon-btn err" title="Eliminar retención" onclick="ViasaContabilidadFiscalEngine.eliminarRetencionISLR('${esc(r.id)}')"><i class="fa-solid fa-trash"></i></button>
                                        </td>
                                    </tr>
                                `).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        },

        abrirModalRetencionISLR() {
            const old = document.getElementById('cv-modal-ret-islr');
            if (old) old.remove();
            const provs = Array.isArray(window.ViasaApp?.proveedores) ? window.ViasaApp.proveedores : [];
            const defConc = this.empresaConfig.conceptosISLR[1] || this.empresaConfig.conceptosISLR[0];
            this._draftRet = {
                id: 'ISLR-' + Date.now(),
                numeroComprobante: this.generarNumeroComprobanteISLR(),
                fechaOperacion: normFechaISO(),
                rifRetenido: '',
                razonSocial: '',
                tipoPersona: defConc?.tipoPersona || 'PJD',
                codigoConcepto: defConc?.codigo || '002',
                numeroFactura: '',
                numeroControl: '',
                montoOperacionBs: 0,
                porcentajeRetencion: defConc?.porcentaje || 5.0,
                sustraendoBs: 0,
                impuestoRetenidoBs: 0,
                estatus: 'Por Enterar'
            };

            const modal = document.createElement('div');
            modal.id = 'cv-modal-ret-islr';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:780px;" role="dialog" aria-modal="true" aria-label="Nueva Retención ISLR">
                    <div class="cv-modal-head">
                        <div>
                            <h3 class="cv-modal-title"><i class="fa-solid fa-file-shield"></i> Registrar Retención de ISLR (Decreto 1808) <span class="cv-pill-neutral">${esc(this._draftRet.numeroComprobante)}</span></h3>
                            <div class="cv-modal-sub">Cálculo automático PJD / PNR con Sustraendo UT (${fmtBs(this.empresaConfig.valorUTBs)} × ${this.empresaConfig.factorSustraendo} × %)</div>
                        </div>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-modal-ret-islr')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-form-grid" style="grid-template-columns:repeat(3,1fr);">
                            <div>
                                <label class="cv-lbl">Proveedor (Opcional)</label>
                                <select class="cv-select" style="width:100%;" onchange="ViasaContabilidadFiscalEngine._seleccionarProvISLR(this.value)">
                                    <option value="">— Ingreso Manual —</option>
                                    ${provs.map(p => `<option value="${esc(p.id)}">${esc(p.nombre)} (${esc(p.rif || '')})</option>`).join('')}
                                </select>
                            </div>
                            <div><label class="cv-lbl">RIF Sujeto Retenido</label><input type="text" id="cv-islr-rif" class="cv-input" placeholder="J-12345678-9 / V-12345678-0"></div>
                            <div><label class="cv-lbl">Razón Social / Nombre</label><input type="text" id="cv-islr-razon" class="cv-input" placeholder="Beneficiario del pago"></div>
                            <div><label class="cv-lbl">Fecha Pago / Abono</label><input type="date" id="cv-islr-fecha" class="cv-input" value="${esc(this._draftRet.fechaOperacion)}"></div>
                            <div>
                                <label class="cv-lbl">Tipo de Persona</label>
                                <select id="cv-islr-persona" class="cv-select" style="width:100%;" onchange="ViasaContabilidadFiscalEngine._recalcularModalISLR(true)">
                                    <option value="PJD">PJD — Persona Jurídica Domiciliada</option>
                                    <option value="PNR">PNR — Persona Natural Residente</option>
                                </select>
                            </div>
                            <div>
                                <label class="cv-lbl">Concepto Decreto 1808</label>
                                <select id="cv-islr-concepto" class="cv-select" style="width:100%;" onchange="ViasaContabilidadFiscalEngine._recalcularModalISLR(true)">
                                    ${this.empresaConfig.conceptosISLR.map(c => `<option value="${esc(c.codigo)}" ${c.codigo === this._draftRet.codigoConcepto ? 'selected' : ''}>${esc(c.codigo)} — ${esc(c.nombre)} (${c.porcentaje}%)</option>`).join('')}
                                </select>
                            </div>
                            <div><label class="cv-lbl">N.° de Factura</label><input type="text" id="cv-islr-fac" class="cv-input" placeholder="000120"></div>
                            <div><label class="cv-lbl">N.° de Control</label><input type="text" id="cv-islr-ctrl" class="cv-input" placeholder="00-001920"></div>
                            <div><label class="cv-lbl">Monto Objeto Retención (Bs.)</label><input type="number" step="0.01" id="cv-islr-monto" class="cv-input num" value="0.00" oninput="ViasaContabilidadFiscalEngine._recalcularModalISLR(false)"></div>
                            <div><label class="cv-lbl">Porcentaje (%)</label><input type="number" step="0.01" id="cv-islr-pct" class="cv-input num" value="${Number(defConc?.porcentaje || 5).toFixed(2)}" oninput="ViasaContabilidadFiscalEngine._recalcularModalISLR(false, true)"></div>
                            <div><label class="cv-lbl">Sustraendo PNR (Bs.)</label><input type="number" step="0.01" id="cv-islr-sus" class="cv-input num" value="0.00" oninput="ViasaContabilidadFiscalEngine._recalcularModalISLR(false, true)"></div>
                            <div><label class="cv-lbl">Total Impuesto Retenido (Bs.)</label><input type="number" step="0.01" id="cv-islr-ret" class="cv-input num" value="0.00" style="font-weight:900; color:#B42318;"></div>
                        </div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="document.getElementById('cv-modal-ret-islr')?.remove()">Cancelar</button>
                        <button type="button" class="cv-btn-primary" id="cv-btn-save-islr" onclick="ViasaContabilidadFiscalEngine.guardarModalRetencionISLR()"><i class="fa-solid fa-check-double"></i> Guardar y Contabilizar Retención</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        _seleccionarProvISLR(provId) {
            const p = (window.ViasaApp?.proveedores || []).find(x => x.id === provId);
            if (!p) return;
            const rif = p.rif || '';
            const rEl = document.getElementById('cv-islr-rif');
            const nEl = document.getElementById('cv-islr-razon');
            const perEl = document.getElementById('cv-islr-persona');
            if (rEl) rEl.value = rif;
            if (nEl) nEl.value = p.nombre || '';
            if (perEl && /^[VE]/i.test(rif.trim())) perEl.value = 'PNR';
            else if (perEl && /^J/i.test(rif.trim())) perEl.value = 'PJD';
            this._recalcularModalISLR(true);
        },

        _recalcularModalISLR(resetFromConcept = false, useCustomPctSus = false) {
            const tipoPersona = document.getElementById('cv-islr-persona')?.value || 'PJD';
            const codigoConcepto = document.getElementById('cv-islr-concepto')?.value || '002';
            const montoObjetoBs = Number(document.getElementById('cv-islr-monto')?.value || 0);
            const pctCustom = !resetFromConcept && useCustomPctSus ? document.getElementById('cv-islr-pct')?.value : null;
            const susCustom = !resetFromConcept && useCustomPctSus ? document.getElementById('cv-islr-sus')?.value : null;

            const calc = this.calcularImpuestoISLR({
                tipoPersona,
                codigoConcepto,
                montoObjetoBs,
                porcentajeCustom: pctCustom,
                sustraendoCustom: susCustom
            });

            if (!useCustomPctSus) {
                const pctEl = document.getElementById('cv-islr-pct');
                const susEl = document.getElementById('cv-islr-sus');
                if (pctEl) pctEl.value = calc.porcentaje.toFixed(2);
                if (susEl) susEl.value = calc.sustraendoBs.toFixed(2);
            }
            const retEl = document.getElementById('cv-islr-ret');
            if (retEl) retEl.value = calc.retenidoBs.toFixed(2);
        },

        async guardarModalRetencionISLR() {
            if (!this._draftRet) return;
            const fechaOp = normFechaISO(document.getElementById('cv-islr-fecha')?.value);
            const codigoConcepto = document.getElementById('cv-islr-concepto')?.value || '002';
            const conc = this.empresaConfig.conceptosISLR.find(c => c.codigo === codigoConcepto);
            const item = {
                id: this._draftRet.id,
                numeroComprobante: this.generarNumeroComprobanteISLR(fechaOp.slice(0, 7).replace('-', '')),
                fechaOperacion: fechaOp,
                rifRetenido: String(document.getElementById('cv-islr-rif')?.value || '').trim().toUpperCase(),
                razonSocial: String(document.getElementById('cv-islr-razon')?.value || '').trim() || 'Sujeto Retenido',
                tipoPersona: document.getElementById('cv-islr-persona')?.value || 'PJD',
                codigoConcepto,
                conceptoNombre: conc?.nombre || '',
                numeroFactura: String(document.getElementById('cv-islr-fac')?.value || '').trim(),
                numeroControl: String(document.getElementById('cv-islr-ctrl')?.value || '').trim(),
                montoOperacionBs: round2(document.getElementById('cv-islr-monto')?.value || 0),
                porcentajeRetencion: round2(document.getElementById('cv-islr-pct')?.value || 0),
                sustraendoBs: round2(document.getElementById('cv-islr-sus')?.value || 0),
                impuestoRetenidoBs: round2(document.getElementById('cv-islr-ret')?.value || 0),
                estatus: 'Por Enterar',
                tasaBCV: this.getTasaBCV(),
                updatedAt: new Date().toISOString()
            };

            this.retencionesISLR.unshift(item);
            await this._guardarCol(STORE_RET_ISLR, 'ret_islr', this.retencionesISLR);

            if (item.impuestoRetenidoBs > 0) {
                const tasa = item.tasaBCV;
                const mBs = item.impuestoRetenidoBs;
                const mUSD = round2(mBs / tasa);
                await window.ViasaContabilidadViasaEngine?.registrarOActualizarComprobanteFiscal?.({
                    fecha: item.fechaOperacion,
                    tipo: 'Diario',
                    tasaBCV: tasa,
                    descripcion: `Retención ISLR #${item.numeroComprobante} — ${item.razonSocial} (Cód. ${item.codigoConcepto})`,
                    referencia: `${item.numeroComprobante} / Fac ${item.numeroFactura}`,
                    sourceModule: 'FISCAL_ISLR',
                    sourceId: item.id,
                    sourceEventId: `FISCAL:ISLR_RET:${item.id}`,
                    lineas: [
                        { cuentaCodigo: '2.1.01.01', descripcion: `Descuento Retención ISLR a ${item.razonSocial}`, debeBs: mBs, haberBs: 0, debeUSD: mUSD, haberUSD: 0 },
                        { cuentaCodigo: '2.1.03.01', descripcion: `ISLR Retenido por Enterar #${item.numeroComprobante}`, debeBs: 0, haberBs: mBs, debeUSD: 0, haberUSD: mUSD }
                    ]
                });
            }

            document.getElementById('cv-modal-ret-islr')?.remove();
            window.ViasaContabilidadNCUEngine?.upsertDesdeFiscal?.('RET_ISLR', item);
            this._draftRet = null;
            window.ViasaContabilidadViasaEngine?.render?.();
            window.ViasaApp?.mostrarNotificacionToast?.(`✅ Retención ISLR #${item.numeroComprobante} registrada (${fmtBs(item.impuestoRetenidoBs)}).`, 'success');
        },

        async contabilizarEnteramientoISLR() {
            const periodo = this.getPeriodoYYYYMM();
            const pendientes = this.retencionesISLR.filter(r => normFechaISO(r.fechaOperacion).startsWith(periodo) && r.estatus !== 'Pagado');
            const totalBs = round2(pendientes.reduce((a, r) => a + (Number(r.impuestoRetenidoBs) || 0), 0));
            if (totalBs <= 0) {
                window.ViasaApp?.mostrarNotificacionToast?.('No hay retenciones ISLR pendientes por enterar en este período.', 'info');
                return null;
            }
            const tasa = this.getTasaBCV();
            const totalUSD = round2(totalBs / tasa);
            const comp = await window.ViasaContabilidadViasaEngine?.registrarOActualizarComprobanteFiscal?.({
                fecha: normFechaISO(),
                tipo: 'Egreso',
                tasaBCV: tasa,
                descripcion: `Enteramiento Mensual Retenciones ISLR Decreto 1808 (${periodo})`,
                referencia: `ISLR-${periodo}`,
                sourceModule: 'FISCAL_ISLR',
                sourceId: periodo,
                sourceEventId: `FISCAL:ISLR_PAGO:${periodo}`,
                lineas: [
                    { cuentaCodigo: '2.1.03.01', descripcion: `Enteramiento ISLR ${periodo}`, debeBs: totalBs, haberBs: 0, debeUSD: totalUSD, haberUSD: 0 },
                    { cuentaCodigo: '1.1.02.01', descripcion: `Pago SENIAT Retenciones ISLR ${periodo}`, debeBs: 0, haberBs: totalBs, debeUSD: 0, haberUSD: totalUSD }
                ]
            });
            pendientes.forEach(r => { r.estatus = 'Pagado'; });
            await this._guardarCol(STORE_RET_ISLR, 'ret_islr', this.retencionesISLR);
            window.ViasaContabilidadViasaEngine?.render?.();
            return comp;
        },

        async eliminarRetencionISLR(id) {
            this.retencionesISLR = this.retencionesISLR.filter(r => r.id !== id);
            await this._guardarCol(STORE_RET_ISLR, 'ret_islr', this.retencionesISLR);
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        descargarXMLISLR() {
            const res = this.generarXMLRetencionesISLR();
            if (res.count === 0) {
                window.ViasaApp?.mostrarNotificacionToast?.('No existen retenciones registradas en este mes para exportar el XML SENIAT.', 'warning');
                return res;
            }
            if (res.warnings.length > 0) {
                window.ViasaApp?.mostrarNotificacionToast?.(`⚠ XML generado con ${res.warnings.length} advertencia(s): ${res.warnings[0]}`, 'warning');
            } else {
                window.ViasaApp?.mostrarNotificacionToast?.(`✅ XML SENIAT ${res.filename} descargado (${res.count} detalle(s)).`, 'success');
            }
            const blob = new Blob([res.xml], { type: 'application/xml;charset=ISO-8859-1' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = res.filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            return res;
        },

        abrirModalConceptosISLR() {
            const old = document.getElementById('cv-modal-conceptos-islr');
            if (old) old.remove();
            const list = this.empresaConfig.conceptosISLR || [];
            const modal = document.createElement('div');
            modal.id = 'cv-modal-conceptos-islr';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:760px;" role="dialog" aria-modal="true" aria-label="Conceptos Decreto 1808">
                    <div class="cv-modal-head">
                        <h3 class="cv-modal-title"><i class="fa-solid fa-table-list"></i> Catálogo Decreto 1808 y Unidad Tributaria</h3>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-modal-conceptos-islr')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-table-wrap" style="max-height:260px; overflow:auto;">
                            <table class="cv-table">
                                <thead><tr><th>Código</th><th>Concepto</th><th>Persona</th><th class="num">%</th><th>Sustraendo</th></tr></thead>
                                <tbody>
                                    ${list.map((c, i) => `<tr>
                                        <td><strong>${esc(c.codigo)}</strong></td>
                                        <td><input type="text" class="cv-input" style="width:100%;" value="${esc(c.nombre)}" onchange="ViasaContabilidadFiscalEngine._editarConcepto(${i}, 'nombre', this.value)"></td>
                                        <td><select class="cv-select" onchange="ViasaContabilidadFiscalEngine._editarConcepto(${i}, 'tipoPersona', this.value)"><option value="PJD" ${c.tipoPersona === 'PJD' ? 'selected' : ''}>PJD</option><option value="PNR" ${c.tipoPersona === 'PNR' ? 'selected' : ''}>PNR</option></select></td>
                                        <td class="num"><input type="number" step="0.1" class="cv-input num" style="width:72px;" value="${c.porcentaje}" onchange="ViasaContabilidadFiscalEngine._editarConcepto(${i}, 'porcentaje', this.value)"></td>
                                        <td><input type="checkbox" ${c.aplicaSustraendo ? 'checked' : ''} onchange="ViasaContabilidadFiscalEngine._editarConcepto(${i}, 'aplicaSustraendo', this.checked)"></td>
                                    </tr>`).join('')}
                                </tbody>
                            </table>
                        </div>
                        <div class="cv-form-grid" style="grid-template-columns:1fr 2fr 1fr 1fr 1fr; margin-top:12px;">
                            <input type="text" id="cv-nc-cod" class="cv-input" placeholder="Cód. 099">
                            <input type="text" id="cv-nc-nom" class="cv-input" placeholder="Nuevo concepto">
                            <select id="cv-nc-per" class="cv-select"><option value="PJD">PJD</option><option value="PNR">PNR</option></select>
                            <input type="number" step="0.1" id="cv-nc-pct" class="cv-input num" placeholder="%">
                            <button type="button" class="cv-btn-primary" onclick="ViasaContabilidadFiscalEngine.agregarConceptoISLR()">+ Agregar</button>
                        </div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-primary" onclick="document.getElementById('cv-modal-conceptos-islr')?.remove(); ViasaContabilidadViasaEngine?.render?.();">Listo</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        async _editarConcepto(idx, field, val) {
            const c = this.empresaConfig.conceptosISLR[idx];
            if (!c) return;
            c[field] = field === 'porcentaje' ? round2(val) : val;
            await this._guardarCol(STORE_CFG_FISC, 'empresa_cfg', [this.empresaConfig]);
        },

        async agregarConceptoISLR() {
            const codigo = String(document.getElementById('cv-nc-cod')?.value || '').trim().padStart(3, '0');
            const nombre = String(document.getElementById('cv-nc-nom')?.value || '').trim() || 'Concepto personalizado';
            const tipoPersona = document.getElementById('cv-nc-per')?.value || 'PJD';
            const porcentaje = round2(document.getElementById('cv-nc-pct')?.value || 5);
            this.empresaConfig.conceptosISLR.push({ codigo, nombre, tipoPersona, porcentaje, aplicaSustraendo: tipoPersona === 'PNR' });
            await this._guardarCol(STORE_CFG_FISC, 'empresa_cfg', [this.empresaConfig]);
            this.abrirModalConceptosISLR();
        },

        // ======================================================================
        // SUB-PESTAÑA: MUNICIPAL IAE (ANGOSTURA DEL ORINOCO)
        // ======================================================================
        renderSubIAEMunicipal() {
            const iae = this.obtenerIAEMes();
            const tasa = this.getTasaBCV();

            return `
                <div class="cv-forma30-grid">
                    <div class="cv-panel-card" style="background:#FDFBF7;">
                        <div class="cv-panel-head">
                            <div>
                                <div class="cv-panel-eyebrow">ALCALDÍA MUNICIPIO ANGOSTURA DEL ORINOCO</div>
                                <h3 class="cv-panel-title">Impuesto Actividades Económicas (IAE — ${iae.periodo})</h3>
                            </div>
                            <span class="cv-kpi-badge ${iae.estatus === 'Pagado' ? 'ok' : 'warn'}">${esc(iae.estatus)}</span>
                        </div>
                        <div class="cv-summary-strip">
                            <span>Ingresos Brutos Ventas (POS+Cashea): <strong>${fmtBs(iae.ingresosBrutosVentasBs)}</strong></span>
                            <span>Base Total Declarada: <strong>${fmtBs(iae.baseTotalBs)}</strong></span>
                        </div>
                        <div class="cv-table-wrap">
                            <table class="cv-table">
                                <thead><tr><th>Cód.</th><th>Actividad Económica</th><th class="num">Base Imponible (Bs.)</th><th class="num">Alícuota %</th><th class="num">Impuesto (Bs.)</th></tr></thead>
                                <tbody>
                                    ${iae.actividades.map((ac, idx) => {
                                        const imp = round2((Number(ac.baseBs) || 0) * ((Number(ac.alicuotaPct) || 0) / 100));
                                        return `<tr>
                                            <td><input type="text" class="cv-input" style="width:72px;" value="${esc(ac.codigo)}" onchange="ViasaContabilidadFiscalEngine._actualizarActIAE(${idx}, 'codigo', this.value)"></td>
                                            <td><input type="text" class="cv-input" style="width:100%;" value="${esc(ac.nombre)}" onchange="ViasaContabilidadFiscalEngine._actualizarActIAE(${idx}, 'nombre', this.value)"></td>
                                            <td class="num"><input type="number" step="0.01" class="cv-input num" style="width:130px;" value="${Number(ac.baseBs || 0).toFixed(2)}" onchange="ViasaContabilidadFiscalEngine._actualizarActIAE(${idx}, 'baseBs', this.value)"></td>
                                            <td class="num"><input type="number" step="0.01" class="cv-input num" style="width:80px;" value="${Number(ac.alicuotaPct || 0).toFixed(2)}" onchange="ViasaContabilidadFiscalEngine._actualizarActIAE(${idx}, 'alicuotaPct', this.value)"></td>
                                            <td class="num"><strong>${fmtBs(imp)}</strong></td>
                                        </tr>`;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>
                        <div class="cv-forma30-result err" style="margin-top:12px;">
                            <div>
                                <div class="cv-f30-res-lbl">TOTAL IMPUESTO MUNICIPAL IAE A DECLARAR</div>
                                <small>Calculado ${fmtBs(iae.impuestoCalculadoBs)} vs. Mínimo ${fmtBs(iae.minimoTributableBs)} − Deducciones ${fmtBs(iae.deduccionesBs)}</small>
                            </div>
                            <div class="cv-f30-res-val"><strong>${fmtBs(iae.totalAPagarBs)}</strong><span>Ref: ${fmtUSD(iae.totalAPagarBs / tasa)}</span></div>
                        </div>
                    </div>

                    <div class="cv-panel-card">
                        <h3 class="cv-panel-title" style="margin-bottom:10px;">Parámetros y Asientos IAE</h3>
                        <div class="cv-form-grid" style="grid-template-columns:1fr;">
                            <div><label class="cv-lbl">Mínimo Tributable Mensual (Bs.)</label><input type="number" step="0.01" class="cv-input" style="width:100%;" value="${iae.minimoTributableBs.toFixed(2)}" onchange="ViasaContabilidadFiscalEngine.guardarIAECampo('minimoTributableBs', this.value)"></div>
                            <div><label class="cv-lbl">Deducciones / Anticipos (Bs.)</label><input type="number" step="0.01" class="cv-input" style="width:100%;" value="${iae.deduccionesBs.toFixed(2)}" onchange="ViasaContabilidadFiscalEngine.guardarIAECampo('deduccionesBs', this.value)"></div>
                            <div>
                                <label class="cv-lbl">Estatus Municipal</label>
                                <select class="cv-select" style="width:100%;" onchange="ViasaContabilidadFiscalEngine.guardarIAECampo('estatus', this.value)">
                                    ${['Pendiente', 'Declarado', 'Pagado'].map(e => `<option value="${e}" ${iae.estatus === e ? 'selected' : ''}>${e}</option>`).join('')}
                                </select>
                            </div>
                        </div>
                        <div style="display:flex; flex-direction:column; gap:8px; margin-top:14px;">
                            <button type="button" class="cv-btn-primary" id="cv-btn-prov-iae" style="justify-content:center;" onclick="ViasaContabilidadFiscalEngine.contabilizarIAE('provision')"><i class="fa-solid fa-bolt"></i> Contabilizar Provisión IAE</button>
                            <button type="button" class="cv-btn-amber" id="cv-btn-pago-iae" style="justify-content:center;" onclick="ViasaContabilidadFiscalEngine.contabilizarIAE('pago')"><i class="fa-solid fa-building-columns"></i> Contabilizar Pago IAE</button>
                        </div>
                    </div>
                </div>
            `;
        },

        async _actualizarActIAE(idx, field, val) {
            const iae = this.obtenerIAEMes();
            const acts = iae.actividades.map(a => ({ ...a }));
            if (!acts[idx]) return;
            acts[idx][field] = (field === 'baseBs' || field === 'alicuotaPct') ? round2(val) : val;
            await this.guardarIAECampo('actividades', acts);
        },

        async guardarIAECampo(field, val) {
            const periodo = this.getPeriodoYYYYMM();
            const idx = this.iaeRecords.findIndex(r => r.periodo === periodo);
            const cur = idx >= 0 ? { ...this.iaeRecords[idx] } : { ...this.obtenerIAEMes(periodo), id: 'IAE-' + periodo };
            cur[field] = (field === 'minimoTributableBs' || field === 'deduccionesBs') ? round2(val) : val;
            cur.updatedAt = new Date().toISOString();
            if (idx >= 0) this.iaeRecords[idx] = cur;
            else this.iaeRecords.push(cur);
            await this._guardarCol(STORE_IAE, 'iae', this.iaeRecords);
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        async contabilizarIAE(modo = 'provision') {
            const iae = this.obtenerIAEMes();
            const montoBs = iae.totalAPagarBs;
            if (montoBs <= 0) {
                window.ViasaApp?.mostrarNotificacionToast?.('El monto IAE del período es Bs. 0,00.', 'warning');
                return null;
            }
            const tasa = this.getTasaBCV();
            const montoUSD = round2(montoBs / tasa);
            const esPago = modo === 'pago';
            const comp = await window.ViasaContabilidadViasaEngine?.registrarOActualizarComprobanteFiscal?.({
                fecha: normFechaISO(),
                tipo: esPago ? 'Egreso' : 'Diario',
                tasaBCV: tasa,
                descripcion: `${esPago ? 'Pago' : 'Provisión'} Impuesto Municipal IAE Angostura del Orinoco (${iae.periodo})`,
                referencia: `IAE-${iae.periodo}`,
                sourceModule: 'FISCAL_IAE',
                sourceId: iae.periodo,
                sourceEventId: `FISCAL:${esPago ? 'IAE_PAGO' : 'IAE_PROV'}:${iae.periodo}`,
                lineas: esPago
                    ? [
                        { cuentaCodigo: '2.1.04.01', descripcion: `Cancelación IAE ${iae.periodo}`, debeBs: montoBs, haberBs: 0, debeUSD: montoUSD, haberUSD: 0 },
                        { cuentaCodigo: '1.1.02.01', descripcion: `Pago Alcaldía IAE ${iae.periodo}`, debeBs: 0, haberBs: montoBs, debeUSD: 0, haberUSD: montoUSD }
                    ]
                    : [
                        { cuentaCodigo: '6.1.04.01', descripcion: `Gasto Impuesto Municipal IAE ${iae.periodo}`, debeBs: montoBs, haberBs: 0, debeUSD: montoUSD, haberUSD: 0 },
                        { cuentaCodigo: '2.1.04.01', descripcion: `IAE por Pagar ${iae.periodo}`, debeBs: 0, haberBs: montoBs, debeUSD: 0, haberUSD: montoUSD }
                    ]
            });
            if (esPago) await this.guardarIAECampo('estatus', 'Pagado');
            return comp;
        },

        // ======================================================================
        // SUB-PESTAÑA: PENSIONES (9%) Y PARAFISCALES
        // ======================================================================
        renderSubParafiscales() {
            const p = this.obtenerParafiscalesMes();
            const tasa = this.getTasaBCV();

            return `
                <div class="cv-forma30-grid">
                    <div class="cv-panel-card" style="background:#FDFBF7;">
                        <div class="cv-panel-head">
                            <div>
                                <div class="cv-panel-eyebrow">LEY PROTECCIÓN PENSIONES + SEGURIDAD SOCIAL</div>
                                <h3 class="cv-panel-title">Contribución Pensiones (9%) y Parafiscales (${p.periodo})</h3>
                            </div>
                            <span class="cv-kpi-badge ${p.estatus === 'Pagado' ? 'ok' : 'warn'}">${esc(p.estatus)}</span>
                        </div>
                        <div class="cv-form-grid" style="grid-template-columns:repeat(3,1fr); margin-bottom:12px;">
                            <div>
                                <label class="cv-lbl">Base Remuneraciones Mensuales (Bs.)</label>
                                <input type="number" step="0.01" id="cv-paraf-base" class="cv-input num" value="${p.baseRemuneracionesBs.toFixed(2)}" onchange="ViasaContabilidadFiscalEngine.guardarParafCampo('baseRemuneracionesBs', this.value)">
                            </div>
                            <div>
                                <label class="cv-lbl">Alícuota Pensiones (%)</label>
                                <input type="number" step="0.1" class="cv-input num" value="${p.pensionesPct.toFixed(1)}" onchange="ViasaContabilidadFiscalEngine.guardarParafCampo('pensionesPct', this.value)">
                            </div>
                            <div>
                                <label class="cv-lbl">Riesgo IVSS Patronal (%)</label>
                                <select class="cv-select" style="width:100%;" onchange="ViasaContabilidadFiscalEngine.guardarParafCampo('ivssRiesgoPct', this.value)">
                                    ${[9, 10, 11].map(r => `<option value="${r}" ${Number(p.ivssRiesgoPct) === r ? 'selected' : ''}>Riesgo ${r}% (+ 4% Trab.)</option>`).join('')}
                                </select>
                            </div>
                        </div>

                        <div class="cv-table-wrap">
                            <table class="cv-table">
                                <thead><tr><th>Concepto Legal</th><th class="num">Aporte Patronal (Bs.)</th><th class="num">Retenido Trabajador (Bs.)</th><th class="num">Total Obligación (Bs.)</th></tr></thead>
                                <tbody>
                                    <tr><td><strong>Contribución Especial Pensiones (${p.pensionesPct}%)</strong></td><td class="num"><strong>${fmtBs(p.pensionesBs)}</strong></td><td class="num">—</td><td class="num"><strong>${fmtBs(p.pensionesBs)}</strong></td></tr>
                                    <tr><td>IVSS Seguro Social (${p.ivssRiesgoPct}% / ${p.ivssTrabajadorPct}%)</td><td class="num">${fmtBs(p.ivssPatronalBs)}</td><td class="num">${fmtBs(p.ivssTrabajadorBs)}</td><td class="num">${fmtBs(p.ivssPatronalBs + p.ivssTrabajadorBs)}</td></tr>
                                    <tr><td>FAOV / Banavih (${p.faovPatronalPct}% / ${p.faovTrabajadorPct}%)</td><td class="num">${fmtBs(p.faovPatronalBs)}</td><td class="num">${fmtBs(p.faovTrabajadorBs)}</td><td class="num">${fmtBs(p.faovPatronalBs + p.faovTrabajadorBs)}</td></tr>
                                    <tr><td>INCES (${p.incesPatronalPct}% / ${p.incesUtilidadesPct}%)</td><td class="num">${fmtBs(p.incesPatronalBs)}</td><td class="num">${fmtBs(p.incesUtilidadesBs)}</td><td class="num">${fmtBs(p.incesPatronalBs + p.incesUtilidadesBs)}</td></tr>
                                </tbody>
                                <tfoot>
                                    <tr class="cv-tfoot-totals">
                                        <td><strong>TOTAL PARAFISCAL Y PENSIONES</strong></td>
                                        <td class="num"><strong>${fmtBs(p.totalPatronalBs)}</strong></td>
                                        <td class="num"><strong>${fmtBs(p.totalRetenidoTrabajadorBs)}</strong></td>
                                        <td class="num cv-txt-red"><strong>${fmtBs(p.totalGeneralBs)}</strong></td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>

                    <div class="cv-panel-card">
                        <h3 class="cv-panel-title" style="margin-bottom:10px;">Estatus y Contabilización</h3>
                        <div class="cv-metric-box warn" style="margin-bottom:12px;">
                            <span>Total Obligación Patronal + Retenciones</span>
                            <strong>${fmtBs(p.totalGeneralBs)} (${fmtUSD(p.totalGeneralBs / tasa)})</strong>
                        </div>
                        <label class="cv-lbl">Estatus Declaración</label>
                        <select class="cv-select" style="width:100%; margin-bottom:14px;" onchange="ViasaContabilidadFiscalEngine.guardarParafCampo('estatus', this.value)">
                            ${['Pendiente', 'Declarado', 'Pagado'].map(e => `<option value="${e}" ${p.estatus === e ? 'selected' : ''}>${e}</option>`).join('')}
                        </select>
                        <div style="display:flex; flex-direction:column; gap:8px;">
                            <button type="button" class="cv-btn-primary" id="cv-btn-prov-paraf" style="justify-content:center;" onclick="ViasaContabilidadFiscalEngine.contabilizarParafiscales('provision')"><i class="fa-solid fa-bolt"></i> Contabilizar Provisión Parafiscal</button>
                            <button type="button" class="cv-btn-amber" id="cv-btn-pago-paraf" style="justify-content:center;" onclick="ViasaContabilidadFiscalEngine.contabilizarParafiscales('pago')"><i class="fa-solid fa-building-columns"></i> Contabilizar Pago Parafiscal</button>
                        </div>
                    </div>
                </div>
            `;
        },

        async guardarParafCampo(field, val) {
            const periodo = this.getPeriodoYYYYMM();
            const idx = this.parafiscalesRecords.findIndex(r => r.periodo === periodo);
            const cur = idx >= 0 ? { ...this.parafiscalesRecords[idx] } : { id: 'PARAF-' + periodo, periodo, estatus: 'Pendiente' };
            cur[field] = field === 'estatus' ? val : round2(val);
            cur.updatedAt = new Date().toISOString();
            if (idx >= 0) this.parafiscalesRecords[idx] = cur;
            else this.parafiscalesRecords.push(cur);
            await this._guardarCol(STORE_PARAF, 'parafiscales', this.parafiscalesRecords);
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        async contabilizarParafiscales(modo = 'provision') {
            const p = this.obtenerParafiscalesMes();
            const montoBs = p.totalPatronalBs;
            if (montoBs <= 0) return null;
            const tasa = this.getTasaBCV();
            const montoUSD = round2(montoBs / tasa);
            const esPago = modo === 'pago';
            const comp = await window.ViasaContabilidadViasaEngine?.registrarOActualizarComprobanteFiscal?.({
                fecha: normFechaISO(),
                tipo: esPago ? 'Egreso' : 'Diario',
                tasaBCV: tasa,
                descripcion: `${esPago ? 'Pago' : 'Provisión'} Pensiones (9%) y Parafiscales IVSS/FAOV/INCES (${p.periodo})`,
                referencia: `PARAF-${p.periodo}`,
                sourceModule: 'FISCAL_PARAF',
                sourceId: p.periodo,
                sourceEventId: `FISCAL:${esPago ? 'PARAF_PAGO' : 'PARAF_PROV'}:${p.periodo}`,
                lineas: esPago
                    ? [
                        { cuentaCodigo: '2.1.05.01', descripcion: `Cancelación Pensiones y Parafiscales ${p.periodo}`, debeBs: montoBs, haberBs: 0, debeUSD: montoUSD, haberUSD: 0 },
                        { cuentaCodigo: '1.1.02.01', descripcion: `Pago Banco Pensiones/Parafiscales ${p.periodo}`, debeBs: 0, haberBs: montoBs, debeUSD: 0, haberUSD: montoUSD }
                    ]
                    : [
                        { cuentaCodigo: '6.1.01.01', descripcion: `Gasto Pensiones 9% + Parafiscales ${p.periodo}`, debeBs: montoBs, haberBs: 0, debeUSD: montoUSD, haberUSD: 0 },
                        { cuentaCodigo: '2.1.05.01', descripcion: `Pensiones 9% y Parafiscales por Pagar ${p.periodo}`, debeBs: 0, haberBs: montoBs, debeUSD: 0, haberUSD: montoUSD }
                    ]
            });
            if (esPago) await this.guardarParafCampo('estatus', 'Pagado');
            return comp;
        },

        // ======================================================================
        // SUB-PESTAÑA: GUÍAS DE DESPACHO / ÓRDENES DE ENTREGA (SNAT/2026/00093)
        // ======================================================================
        generarNumeroGuiaDespacho() {
            const p = this.getPeriodoCompacto();
            const prefix = `GD-${p}-`;
            const nums = (this.guiasDespacho || [])
                .map(g => String(g.numeroGuia || ''))
                .filter(n => n.startsWith(prefix))
                .map(n => parseInt(n.slice(prefix.length), 10) || 0);
            const next = (nums.length > 0 ? Math.max(...nums) : 0) + 1;
            return `${prefix}${String(next).padStart(4, '0')}`;
        },

        renderSubGuiasDespacho() {
            const periodo = this.getPeriodoYYYYMM();
            const rows = (this.guiasDespacho || [])
                .filter(g => normFechaISO(g.fecha).startsWith(periodo))
                .sort((a, b) => (b.numeroGuia || '').localeCompare(a.numeroGuia || ''));

            return `
                <div class="cv-fiscal-note">
                    <strong>SNAT/2026/00093 — Guías de Despacho y Órdenes de Entrega:</strong> Control correlativo opcional para traslados de mercancía, pedidos B2B o despachos vinculados a facturación.
                </div>
                <div class="cv-toolbar" style="margin-top:6px;">
                    <div class="cv-summary-strip" style="margin:0; flex:1;">
                        <span>Guías Emitidas (${periodo}): <strong>${rows.length}</strong></span>
                    </div>
                    <div class="cv-toolbar-actions">
                        <button type="button" class="cv-btn-primary" id="cv-btn-add-guia" onclick="ViasaContabilidadFiscalEngine.abrirModalGuiaDespacho()">
                            <i class="fa-solid fa-truck-fast"></i> Nueva Guía de Despacho / Orden de Entrega
                        </button>
                    </div>
                </div>
                <div class="cv-table-wrap">
                    <table class="cv-table" id="cv-guias-despacho-table">
                        <thead>
                            <tr>
                                <th>N.° Guía</th>
                                <th>Fecha / Hora</th>
                                <th>Destinatario / Cliente</th>
                                <th>RIF / C.I.</th>
                                <th>Detalle / Traslado</th>
                                <th>Factura Vinculada</th>
                                <th class="num">Monto Ref. (Bs.)</th>
                                <th>Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${rows.length === 0 ? `<tr><td colspan="8" class="cv-empty-cell">Sin guías de despacho registradas en ${periodo}.</td></tr>`
                                : rows.map(g => `
                                    <tr>
                                        <td><strong>${esc(g.numeroGuia)}</strong></td>
                                        <td>${fmtFechaVE(g.fecha)} <small>${esc(g.horaEmision || '')}</small></td>
                                        <td>${esc(g.destinatario)}</td>
                                        <td>${esc(g.rifDestinatario || '—')}</td>
                                        <td>${esc(g.detalle || '—')} ${g.vehiculo ? `<div><small>${esc(g.vehiculo)}</small></div>` : ''}</td>
                                        <td>${esc(g.facturaVinculada || '—')}</td>
                                        <td class="num">${fmtBs(g.montoRefBs || 0)}</td>
                                        <td class="cv-actions-cell">
                                            <button type="button" class="cv-icon-btn err" title="Eliminar guía" onclick="ViasaContabilidadFiscalEngine.eliminarGuiaDespacho('${esc(g.id)}')"><i class="fa-solid fa-trash"></i></button>
                                        </td>
                                    </tr>
                                `).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        },

        abrirModalGuiaDespacho() {
            const old = document.getElementById('cv-modal-guia-desp');
            if (old) old.remove();
            const nro = this.generarNumeroGuiaDespacho();
            const modal = document.createElement('div');
            modal.id = 'cv-modal-guia-desp';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:680px;" role="dialog" aria-modal="true" aria-label="Nueva Guía de Despacho">
                    <div class="cv-modal-head">
                        <div>
                            <h3 class="cv-modal-title"><i class="fa-solid fa-truck-fast"></i> Nueva Guía de Despacho / Orden de Entrega <span class="cv-pill-neutral">${esc(nro)}</span></h3>
                            <div class="cv-modal-sub">SNAT/2026/00093 • Guardado libre sin campos obligatorios</div>
                        </div>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-modal-guia-desp')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-form-grid" style="grid-template-columns:repeat(3,1fr);">
                            <div><label class="cv-lbl">N.° de Guía</label><input type="text" id="cv-gd-num" class="cv-input" value="${esc(nro)}"></div>
                            <div><label class="cv-lbl">Fecha</label><input type="date" id="cv-gd-fecha" class="cv-input" value="${esc(normFechaISO())}"></div>
                            <div><label class="cv-lbl">Hora</label><input type="time" id="cv-gd-hora" class="cv-input" value="${esc(new Date().toTimeString().slice(0, 5))}"></div>
                            <div style="grid-column:span 2;"><label class="cv-lbl">Destinatario / Cliente</label><input type="text" id="cv-gd-dest" class="cv-input" placeholder="Nombre o razón social"></div>
                            <div><label class="cv-lbl">RIF / Cédula</label><input type="text" id="cv-gd-rif" class="cv-input" placeholder="J-00000000-0"></div>
                            <div><label class="cv-lbl">Vehículo / Conductor</label><input type="text" id="cv-gd-veh" class="cv-input" placeholder="Placa / Chofer"></div>
                            <div><label class="cv-lbl">Factura Vinculada (Opcional)</label><input type="text" id="cv-gd-fac" class="cv-input" placeholder="0001055"></div>
                            <div><label class="cv-lbl">Monto Referencial (Bs.)</label><input type="number" step="0.01" id="cv-gd-monto" class="cv-input num" value="0.00"></div>
                            <div style="grid-column:span 3;"><label class="cv-lbl">Detalle de Mercancía / Ruta</label><input type="text" id="cv-gd-det" class="cv-input" placeholder="Ej: 40x Pan Campesino + 20x Bolsas Canilla hacia cliente corporativo"></div>
                        </div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="document.getElementById('cv-modal-guia-desp')?.remove()">Cancelar</button>
                        <button type="button" class="cv-btn-primary" id="cv-btn-save-guia" onclick="ViasaContabilidadFiscalEngine.guardarModalGuiaDespacho()">Guardar Guía</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        async guardarModalGuiaDespacho() {
            const g = {
                id: 'GD-' + Date.now(),
                numeroGuia: String(document.getElementById('cv-gd-num')?.value || '').trim() || this.generarNumeroGuiaDespacho(),
                fecha: normFechaISO(document.getElementById('cv-gd-fecha')?.value),
                horaEmision: String(document.getElementById('cv-gd-hora')?.value || '').slice(0, 5),
                destinatario: String(document.getElementById('cv-gd-dest')?.value || '').trim() || 'Destinatario General',
                rifDestinatario: String(document.getElementById('cv-gd-rif')?.value || '').trim().toUpperCase(),
                vehiculo: String(document.getElementById('cv-gd-veh')?.value || '').trim(),
                facturaVinculada: String(document.getElementById('cv-gd-fac')?.value || '').trim(),
                montoRefBs: round2(document.getElementById('cv-gd-monto')?.value || 0),
                detalle: String(document.getElementById('cv-gd-det')?.value || '').trim(),
                updatedAt: new Date().toISOString()
            };
            this.guiasDespacho.unshift(g);
            await this._guardarCol(STORE_GUIAS, 'guias_despacho', this.guiasDespacho);
            window.ViasaContabilidadNCUEngine?.upsertDesdeFiscal?.('GUIA', g);
            document.getElementById('cv-modal-guia-desp')?.remove();
            window.ViasaContabilidadViasaEngine?.render?.();
            window.ViasaApp?.mostrarNotificacionToast?.(`✅ Guía de Despacho ${g.numeroGuia} registrada.`, 'success');
        },

        async eliminarGuiaDespacho(guiaId) {
            this.guiasDespacho = (this.guiasDespacho || []).filter(g => g.id !== guiaId);
            await this._guardarCol(STORE_GUIAS, 'guias_despacho', this.guiasDespacho);
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        // ======================================================================
        // SUB-PESTAÑA: CONFIGURACIÓN FISCAL DE LA EMPRESA
        // ======================================================================
        renderSubConfigFiscal() {
            const c = this.empresaConfig;
            const cont = this.obtenerResumenContingencia();
            const spe = this.calcularRadarSPE(this.getTasaBCV());

            return `
                <div class="cv-panel-card" style="background:#FDFBF7; margin-bottom:14px;">
                    <div class="cv-panel-head">
                        <div>
                            <h3 class="cv-panel-title">Configuración Fiscal Oficial (Alimenta PDFs, Libros SNAT/2026/00093 y XML SENIAT)</h3>
                            <div class="cv-modal-sub">Todos los campos son editables libremente sin bloqueos • UT vigente SNAT/2025/000048: Bs. 43,00</div>
                        </div>
                        <button type="button" class="cv-btn-primary" id="cv-btn-save-fiscal-cfg" onclick="ViasaContabilidadFiscalEngine.guardarConfigFiscalEmpresa()"><i class="fa-solid fa-floppy-disk"></i> Guardar Configuración Fiscal</button>
                    </div>
                    <div class="cv-form-grid" style="grid-template-columns:repeat(3,1fr);">
                        <div style="grid-column:span 2;"><label class="cv-lbl">Razón Social Oficial</label><input type="text" id="cv-fcfg-razon" class="cv-input" style="width:100%;" value="${esc(c.razonSocial)}"></div>
                        <div><label class="cv-lbl">RIF de la Empresa</label><input type="text" id="cv-fcfg-rif" class="cv-input" style="width:100%;" value="${esc(c.rif)}"></div>
                        <div style="grid-column:span 2;"><label class="cv-lbl">Domicilio Fiscal</label><input type="text" id="cv-fcfg-dir" class="cv-input" style="width:100%;" value="${esc(c.domicilioFiscal)}"></div>
                        <div>
                            <label class="cv-lbl">Condición de Contribuyente</label>
                            <select id="cv-fcfg-tipo" class="cv-select" style="width:100%;">
                                <option value="Ordinario" ${c.tipoContribuyente === 'Ordinario' ? 'selected' : ''}>Contribuyente Ordinario</option>
                                <option value="Especial" ${c.tipoContribuyente === 'Especial' ? 'selected' : ''}>Sujeto Pasivo Especial (SPE)</option>
                            </select>
                        </div>
                        <div><label class="cv-lbl">Serial(es) Máquina Fiscal</label><input type="text" id="cv-fcfg-serial" class="cv-input" style="width:100%;" value="${esc(c.serialesMaquinaFiscal)}"></div>
                        <div><label class="cv-lbl">Valor Unidad Tributaria (UT Bs.)</label><input type="number" step="0.01" id="cv-fcfg-ut" class="cv-input num" value="${Number(c.valorUTBs).toFixed(2)}"></div>
                        <div><label class="cv-lbl">Factor Sustraendo PNR (83.3334)</label><input type="number" step="0.0001" id="cv-fcfg-factor" class="cv-input num" value="${Number(c.factorSustraendo).toFixed(4)}"></div>
                    </div>
                </div>

                <div class="cv-forma30-grid">
                    <div class="cv-panel-card" style="background:#FFFFFF;">
                        <div class="cv-panel-head">
                            <div>
                                <div class="cv-panel-eyebrow">PROVIDENCIA SNAT/2026/00093 (G.O. 43.484)</div>
                                <h3 class="cv-panel-title">Talonarios de Contingencia (Formato Físico)</h3>
                            </div>
                            <span class="cv-kpi-badge ${cont.alertaBaja ? 'err' : 'ok'}">${cont.disponibles} disponibles</span>
                        </div>
                        <div class="cv-form-grid" style="grid-template-columns:repeat(2,1fr);">
                            <div><label class="cv-lbl">Imprenta Autorizada</label><input type="text" id="cv-cont-imprenta" class="cv-input" style="width:100%;" value="${esc(cont.imprentaAutorizada)}"></div>
                            <div><label class="cv-lbl">RIF Imprenta</label><input type="text" id="cv-cont-rif" class="cv-input" style="width:100%;" value="${esc(cont.rifImprenta)}"></div>
                            <div><label class="cv-lbl">Rango Desde (N.° Control)</label><input type="number" id="cv-cont-desde" class="cv-input num" style="width:100%;" value="${cont.rangoDesde}"></div>
                            <div><label class="cv-lbl">Rango Hasta (N.° Control)</label><input type="number" id="cv-cont-hasta" class="cv-input num" style="width:100%;" value="${cont.rangoHasta}"></div>
                            <div><label class="cv-lbl">Próximo N.° Disponible</label><input type="number" id="cv-cont-actual" class="cv-input num" style="width:100%;" value="${cont.numeroActual}"></div>
                            <div><label class="cv-lbl">Alerta Preventiva (&lt; formatos)</label><input type="number" id="cv-cont-alerta" class="cv-input num" style="width:100%;" value="${cont.alertaMinima}"></div>
                        </div>
                        ${cont.alertaBaja ? `<div class="cv-inline-alert" style="margin-top:10px;">⚠ Quedan menos de ${cont.alertaMinima} formatos de contingencia disponibles (${cont.disponibles}). Solicitar nuevo talonario ante imprenta autorizada.</div>` : ''}
                    </div>

                    <div class="cv-panel-card" style="background:#FFFFFF;">
                        <div class="cv-panel-head">
                            <div>
                                <div class="cv-panel-eyebrow">PROVIDENCIA SNAT/2026/00099 (VIGENTE 01/11/2026)</div>
                                <h3 class="cv-panel-title">Radar Umbral Contribuyente Especial</h3>
                            </div>
                            <span class="cv-kpi-badge ${spe.nivel}">${spe.pctMax.toFixed(1)}% umbral</span>
                        </div>
                        <div class="cv-form-grid" style="grid-template-columns:repeat(2,1fr);">
                            <div style="grid-column:span 2;"><label class="cv-lbl">Región Gerencia Regional SENIAT</label><input type="text" id="cv-spe-region" class="cv-input" style="width:100%;" value="${esc(spe.region)}"></div>
                            <div><label class="cv-lbl">Moneda de Mayor Valor BCV</label><input type="text" id="cv-spe-moneda" class="cv-input" style="width:100%;" value="${esc(spe.monedaMayorValorNombre)}"></div>
                            <div><label class="cv-lbl">Tasa Oficial BCV Mayor Valor (Bs.)</label><input type="number" step="0.01" id="cv-spe-tasa" class="cv-input num" style="width:100%;" value="${Number(this.empresaConfig?.speMonitor?.tasaMayorValorBCV || 0).toFixed(2)}" placeholder="${spe.tasaMayorValorBCV.toFixed(2)}"></div>
                            <div><label class="cv-lbl">Umbral Mensual Regional (veces)</label><input type="number" id="cv-spe-umes" class="cv-input num" style="width:100%;" value="${spe.umbralMensualVeces}"></div>
                            <div><label class="cv-lbl">Umbral Anual Regional (veces)</label><input type="number" id="cv-spe-uanio" class="cv-input num" style="width:100%;" value="${spe.umbralAnualVeces}"></div>
                        </div>
                        <div class="cv-fiscal-note" style="margin-top:10px; margin-bottom:0;">
                            Tasa aplicada: <strong>${fmtBs(spe.tasaMayorValorBCV)}</strong> ${spe.esEstimadaMayor ? '(referencial editable hasta ingresar EUR BCV del día)' : '(oficial BCV configurada)'} • Mensual: <strong>${spe.pctMensual.toFixed(1)}%</strong> (${fmtNum(spe.vecesMes)} / ${fmtNum(spe.umbralMensualVeces, 0)} veces) • Anual: <strong>${spe.pctAnual.toFixed(1)}%</strong>.
                        </div>
                    </div>
                </div>
            `;
        },

        async guardarConfigFiscalEmpresa() {
            this.empresaConfig.razonSocial = String(document.getElementById('cv-fcfg-razon')?.value || '').trim() || DEFAULT_EMPRESA_CFG.razonSocial;
            this.empresaConfig.rif = String(document.getElementById('cv-fcfg-rif')?.value || '').trim().toUpperCase() || DEFAULT_EMPRESA_CFG.rif;
            this.empresaConfig.domicilioFiscal = String(document.getElementById('cv-fcfg-dir')?.value || '').trim();
            this.empresaConfig.tipoContribuyente = document.getElementById('cv-fcfg-tipo')?.value || 'Ordinario';
            this.empresaConfig.serialesMaquinaFiscal = String(document.getElementById('cv-fcfg-serial')?.value || '').trim();
            this.empresaConfig.valorUTBs = round2(document.getElementById('cv-fcfg-ut')?.value || 43);
            this.empresaConfig.factorSustraendo = Number(document.getElementById('cv-fcfg-factor')?.value || 83.3334) || 83.3334;
            this.empresaConfig.contingencia = {
                imprentaAutorizada: String(document.getElementById('cv-cont-imprenta')?.value || '').trim(),
                rifImprenta: String(document.getElementById('cv-cont-rif')?.value || '').trim().toUpperCase(),
                providenciaAutorizacion: 'SNAT/2026/00093',
                rangoDesde: parseInt(document.getElementById('cv-cont-desde')?.value || 1, 10) || 1,
                rangoHasta: parseInt(document.getElementById('cv-cont-hasta')?.value || 100, 10) || 100,
                numeroActual: parseInt(document.getElementById('cv-cont-actual')?.value || 1, 10) || 1,
                alertaMinima: parseInt(document.getElementById('cv-cont-alerta')?.value || 20, 10) || 20
            };
            this.empresaConfig.speMonitor = {
                region: String(document.getElementById('cv-spe-region')?.value || '').trim() || DEFAULT_EMPRESA_CFG.speMonitor.region,
                monedaMayorValorNombre: String(document.getElementById('cv-spe-moneda')?.value || '').trim() || 'Euro (EUR) BCV',
                tasaMayorValorBCV: round2(document.getElementById('cv-spe-tasa')?.value || 0),
                umbralMensualVeces: parseInt(document.getElementById('cv-spe-umes')?.value || 50000, 10) || 50000,
                umbralAnualVeces: parseInt(document.getElementById('cv-spe-uanio')?.value || 600000, 10) || 600000
            };
            await this._guardarCol(STORE_CFG_FISC, 'empresa_cfg', [this.empresaConfig]);
            window.ViasaContabilidadViasaEngine?.render?.();
            window.ViasaApp?.mostrarNotificacionToast?.('✅ Configuración fiscal oficial y parámetros SNAT 2026 actualizados.', 'success');
        },

        // ======================================================================
        // EXPORTACIONES CSV E IMPRESIÓN OFICIAL (PDF / IMPRIMIR)
        // ======================================================================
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
        },

        exportarLibroVentasCSV() {
            const periodo = this.getPeriodoYYYYMM();
            const { filas } = this.obtenerLibroVentasMes(periodo);
            this._dlCSV(`Libro_Ventas_IVA_${periodo}.csv`,
                ['Fecha', 'Hora', 'Medio_Emision', 'Serial_Maquina', 'Imprenta_Digital', 'Reporte_Z', 'Control_Digital', 'Factura_Inicial', 'Factura_Final', 'Moneda', 'Monto_Divisa', 'Tasa_BCV', 'Total_Ventas_IVA_Bs', 'Exentas_Bs', 'Base_16_Bs', 'Debito_Fiscal_16_Bs', 'Factura_Afectada_NC_ND', 'Guia_Despacho'],
                filas.map(r => [r.fecha, r.horaEmision, r.medioEmision, r.serialMaquina, r.imprentaDigital, r.numeroZ, r.numeroControlDigital, r.facturaInicial, r.facturaFinal, r.monedaOperacion, r.montoDivisa, r.tasaDia, r.totalConIVABs.toFixed(2), r.exentasBs.toFixed(2), r.baseGravadaBs.toFixed(2), r.debitoFiscalBs.toFixed(2), r.facturaAfectada, r.guiaDespachoRef])
            );
        },

        exportarLibroComprasCSV() {
            const periodo = this.getPeriodoYYYYMM();
            const { filas } = this.obtenerLibroComprasMes(periodo);
            this._dlCSV(`Libro_Compras_IVA_${periodo}.csv`,
                ['Op', 'Fecha', 'Hora', 'Medio_Emision', 'RIF', 'Razon_Social', 'Tipo', 'Factura', 'Control', 'Control_Digital', 'Imprenta_Digital', 'Moneda', 'Monto_Divisa', 'Tasa_BCV', 'Total_Bs', 'Exentas_Bs', 'Base_16_Bs', 'Credito_Fiscal_Bs', 'IGTF_Gasto_Bs', 'Factura_Afectada_NC_ND'],
                filas.map(r => [r.nroOperacion, r.fecha, r.horaEmision || '', r.medioEmision || '', r.rifProveedor, r.razonSocial, r.tipoDocumento, r.numeroFactura, r.numeroControl, r.numeroControlDigital || '', r.imprentaDigital || '', r.monedaOperacion || 'Bs.', Number(r.montoDivisa || 0).toFixed(2), Number(r.tasaBCV || 0).toFixed(2), (r.signo * r.totalConIVABs).toFixed(2), (r.signo * r.exentasBs).toFixed(2), (r.signo * r.baseImponible16Bs).toFixed(2), (r.signo * r.creditoFiscal16Bs).toFixed(2), Number(r.igtfPagadoBs || 0).toFixed(2), r.facturaAfectada || ''])
            );
        },

        generarHTMLComprobanteISLR(retId) {
            const r = this.retencionesISLR.find(x => x.id === retId);
            if (!r) return '';
            const c = this.empresaConfig;
            return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Comprobante Retención ISLR ${esc(r.numeroComprobante)}</title>
                <style>body{font-family:Arial,sans-serif;color:#111;margin:28px;font-size:12px;} .hdr{border-bottom:2px solid #2C180E;padding-bottom:10px;margin-bottom:16px;display:flex;justify-content:space-between;} .box{border:1px solid #ccc;padding:10px;border-radius:6px;margin-bottom:14px;} table{width:100%;border-collapse:collapse;margin-top:10px;} th,td{border:1px solid #bbb;padding:6px 8px;text-align:left;} th{background:#f5f2eb;} .num{text-align:right;} .signs{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:55px;text-align:center;} .line{border-top:1px solid #111;padding-top:6px;font-weight:bold;}</style></head>
                <body>
                    <div class="hdr"><div><h2 style="margin:0;">COMPROBANTE DE RETENCIÓN DE I.S.L.R.</h2><div>Decreto N.° 1.808 (G.O. N.° 36.203)</div></div><div style="text-align:right;"><strong>N.° Comprobante:</strong> ${esc(r.numeroComprobante)}<br><strong>Fecha Emisión:</strong> ${fmtFechaVE(r.fechaOperacion)}<br><strong>Período Fiscal:</strong> ${esc(normFechaISO(r.fechaOperacion).slice(0, 7))}</div></div>
                    <div class="box"><strong>AGENTE DE RETENCIÓN:</strong> ${esc(c.razonSocial)} • <strong>RIF:</strong> ${esc(c.rif)}<br><strong>Domicilio Fiscal:</strong> ${esc(c.domicilioFiscal)}</div>
                    <div class="box"><strong>SUJETO RETENIDO:</strong> ${esc(r.razonSocial)} • <strong>RIF:</strong> ${esc(r.rifRetenido)} • <strong>Tipo Persona:</strong> ${esc(r.tipoPersona)}</div>
                    <table><thead><tr><th>Fecha</th><th>N.° Factura</th><th>N.° Control</th><th>Cód.</th><th>Concepto</th><th class="num">Monto Base (Bs.)</th><th class="num">%</th><th class="num">Sustraendo</th><th class="num">ISLR Retenido (Bs.)</th></tr></thead>
                    <tbody><tr><td>${fmtFechaVE(r.fechaOperacion)}</td><td>${esc(r.numeroFactura)}</td><td>${esc(r.numeroControl || '—')}</td><td>${esc(r.codigoConcepto)}</td><td>${esc(r.conceptoNombre)}</td><td class="num">${fmtNum(r.montoOperacionBs)}</td><td class="num">${Number(r.porcentajeRetencion).toFixed(2)}%</td><td class="num">${fmtNum(r.sustraendoBs)}</td><td class="num"><strong>${fmtNum(r.impuestoRetenidoBs)}</strong></td></tr></tbody></table>
                    <div class="signs"><div><div class="line">AGENTE DE RETENCIÓN (Firma y Sello)<br>${esc(c.razonSocial)}</div></div><div><div class="line">RECIBIDO CONFORME SUJETO RETENIDO<br>${esc(r.razonSocial)}</div></div></div>
                </body></html>`;
        },

        imprimirComprobanteISLR(retId) {
            const html = this.generarHTMLComprobanteISLR(retId);
            if (!html) return;
            const win = window.open('', '_blank', 'width=920,height=720');
            if (!win) {
                window.ViasaApp?.mostrarNotificacionToast?.('Permite ventanas emergentes para imprimir el comprobante.', 'warning');
                return;
            }
            win.document.write(html);
            win.document.close();
            setTimeout(() => win.print(), 200);
        },

        imprimirLibroVentas() {
            const periodo = this.getPeriodoYYYYMM();
            const { filas, totales } = this.obtenerLibroVentasMes(periodo);
            const c = this.empresaConfig;
            const win = window.open('', '_blank', 'width=1024,height=740');
            if (!win) return;
            win.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Libro de Ventas IVA ${periodo}</title>
                <style>body{font-family:Arial,sans-serif;margin:20px;font-size:11px;} table{width:100%;border-collapse:collapse;} th,td{border:1px solid #999;padding:5px;} th{background:#f5f2eb;} .num{text-align:right;}</style></head>
                <body><h3>${esc(c.razonSocial)} (RIF: ${esc(c.rif)}) — LIBRO DE VENTAS IVA (${periodo})</h3>
                <table><thead><tr><th>Fecha</th><th>Máquina</th><th>Rep. Z</th><th>Facturas</th><th class="num">Total c/IVA (Bs.)</th><th class="num">Exentas (Bs.)</th><th class="num">Base 16% (Bs.)</th><th class="num">Débito 16% (Bs.)</th></tr></thead>
                <tbody>${filas.map(r => `<tr><td>${fmtFechaVE(r.fecha)}</td><td>${esc(r.serialMaquina)}</td><td>${esc(r.numeroZ)}</td><td>${esc(r.facturaInicial)}-${esc(r.facturaFinal)}</td><td class="num">${fmtNum(r.totalConIVABs)}</td><td class="num">${fmtNum(r.exentasBs)}</td><td class="num">${fmtNum(r.baseGravadaBs)}</td><td class="num">${fmtNum(r.debitoFiscalBs)}</td></tr>`).join('')}</tbody>
                <tfoot><tr><th colspan="4">TOTALES</th><th class="num">${fmtNum(totales.totalConIVABs)}</th><th class="num">${fmtNum(totales.exentasBs)}</th><th class="num">${fmtNum(totales.baseGravadaBs)}</th><th class="num">${fmtNum(totales.debitoFiscalBs)}</th></tr></tfoot></table></body></html>`);
            win.document.close();
            setTimeout(() => win.print(), 200);
        },

        imprimirLibroCompras() {
            const periodo = this.getPeriodoYYYYMM();
            const { filas, totales } = this.obtenerLibroComprasMes(periodo);
            const c = this.empresaConfig;
            const win = window.open('', '_blank', 'width=1024,height=740');
            if (!win) return;
            win.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Libro de Compras IVA ${periodo}</title>
                <style>body{font-family:Arial,sans-serif;margin:20px;font-size:11px;} table{width:100%;border-collapse:collapse;} th,td{border:1px solid #999;padding:5px;} th{background:#f5f2eb;} .num{text-align:right;}</style></head>
                <body><h3>${esc(c.razonSocial)} (RIF: ${esc(c.rif)}) — LIBRO DE COMPRAS IVA (${periodo})</h3>
                <table><thead><tr><th>Op</th><th>Fecha</th><th>RIF</th><th>Proveedor</th><th>Factura</th><th>Control</th><th class="num">Total (Bs.)</th><th class="num">Exentas</th><th class="num">Base 16%</th><th class="num">Crédito 16%</th><th class="num">IGTF</th></tr></thead>
                <tbody>${filas.map(r => `<tr><td>${r.nroOperacion}</td><td>${fmtFechaVE(r.fecha)}</td><td>${esc(r.rifProveedor)}</td><td>${esc(r.razonSocial)}</td><td>${esc(r.numeroFactura)}</td><td>${esc(r.numeroControl)}</td><td class="num">${fmtNum(r.signo * r.totalConIVABs)}</td><td class="num">${fmtNum(r.signo * r.exentasBs)}</td><td class="num">${fmtNum(r.signo * r.baseImponible16Bs)}</td><td class="num">${fmtNum(r.signo * r.creditoFiscal16Bs)}</td><td class="num">${fmtNum(r.igtfPagadoBs)}</td></tr>`).join('')}</tbody>
                <tfoot><tr><th colspan="6">TOTALES</th><th class="num">${fmtNum(totales.totalConIVABs)}</th><th class="num">${fmtNum(totales.exentasBs)}</th><th class="num">${fmtNum(totales.baseGravadaBs)}</th><th class="num">${fmtNum(totales.creditoFiscalBs)}</th><th class="num">${fmtNum(totales.igtfTotalBs)}</th></tr></tfoot></table></body></html>`);
            win.document.close();
            setTimeout(() => win.print(), 200);
        }
    };

    window.ViasaContabilidadFiscalEngine = ViasaContabilidadFiscalEngine;
})(window);
