/**
 * ==============================================================================
 * VIASA SYSTEM V1.5 - MÓDULO CONTABILIDAD VIASA (FASE 1)
 * Motor Contable VIASA • Estándar VEN-NIF Venezuela / Contribuyente Ordinario SENIAT
 * Panadería y Pastelería Nueva Viasa, C.A. • RIF: J-31163165-8
 * ==============================================================================
 */
(function (window) {
    'use strict';

    const STORE_CUENTAS = 'contabilidad_cuentas';
    const STORE_COMPROBANTES = 'contabilidad_comprobantes';
    const STORE_CONFIG = 'contabilidad_config';
    const STORE_BITACORA = 'contabilidad_bitacora';

    const LS_CUENTAS = 'viasa_contabilidad_v1_cuentas';
    const LS_COMPROBANTES = 'viasa_contabilidad_v1_comprobantes';
    const LS_CONFIG = 'viasa_contabilidad_v1_config';
    const LS_BITACORA = 'viasa_contabilidad_v1_bitacora';

    const EMPRESA_INFO = {
        razonSocial: 'Panadería y Pastelería Nueva Viasa, C.A.',
        rif: 'J-31163165-8',
        domicilioFiscal: 'Av. San Salvador c/c Calle Colón, Edif. Portugal, PB, Locales 1 y 2, Sector La Sabanita, Ciudad Bolívar, Edo. Bolívar',
        condicion: 'Contribuyente Ordinario SENIAT',
        municipio: 'Alcaldía Angostura del Orinoco (Ciudad Bolívar)'
    };

    const GRUPO_LABELS = {
        '1': 'Activo',
        '2': 'Pasivo',
        '3': 'Patrimonio',
        '4': 'Ingresos',
        '5': 'Costos',
        '6': 'Gastos'
    };

    const DEFAULT_CONFIG = {
        id: 'cfg-principal',
        alicuotaIVA: 16,
        alicuotaIAEMunicipal: 1.5,
        alicuotaPensiones: 9.0,
        ivssFaovIncesPct: 4.5,
        excedenteCreditoAnteriorUSD: 0,
        retencionesISLRManualUSD: 0
    };

    const mkAcc = (codigo, nombre, grupo, naturaleza, aceptaMovimiento = true, padreCodigo = '') => ({
        id: 'CTA-' + codigo.replace(/\./g, '-'),
        codigo,
        nombre,
        grupo: String(grupo),
        naturaleza,
        nivel: codigo.split('.').length,
        padreCodigo,
        aceptaMovimiento,
        activa: true
    });

    const DEFAULT_PLAN_CUENTAS = [
        // 1 ACTIVO
        mkAcc('1', 'ACTIVO', '1', 'Deudora', false, ''),
        mkAcc('1.1', 'ACTIVO CORRIENTE', '1', 'Deudora', false, '1'),
        mkAcc('1.1.01', 'Caja y Efectivo', '1', 'Deudora', false, '1.1'),
        mkAcc('1.1.01.01', 'Caja Principal (Bs.)', '1', 'Deudora', true, '1.1.01'),
        mkAcc('1.1.01.02', 'Caja Divisas (USD)', '1', 'Deudora', true, '1.1.01'),
        mkAcc('1.1.02', 'Bancos y Equivalentes', '1', 'Deudora', false, '1.1'),
        mkAcc('1.1.02.01', 'Bancos Nacionales (Bs.)', '1', 'Deudora', true, '1.1.02'),
        mkAcc('1.1.02.02', 'Punto de Venta / Pago Móvil por Conciliar', '1', 'Deudora', true, '1.1.02'),
        mkAcc('1.1.03', 'Cuentas por Cobrar', '1', 'Deudora', false, '1.1'),
        mkAcc('1.1.03.01', 'Cuentas por Cobrar Clientes', '1', 'Deudora', true, '1.1.03'),
        mkAcc('1.1.03.05', 'Cuentas por Cobrar — CASHEA en Tránsito', '1', 'Deudora', true, '1.1.03'),
        mkAcc('1.1.04', 'Inventarios', '1', 'Deudora', false, '1.1'),
        mkAcc('1.1.04.01', 'Inventario de Materia Prima (Panadería)', '1', 'Deudora', true, '1.1.04'),
        mkAcc('1.1.04.02', 'Inventario de Mercancía / Víveres', '1', 'Deudora', true, '1.1.04'),
        mkAcc('1.1.05', 'Créditos Fiscales', '1', 'Deudora', false, '1.1'),
        mkAcc('1.1.05.01', 'Crédito Fiscal IVA (16%)', '1', 'Deudora', true, '1.1.05'),
        mkAcc('1.1.05.02', 'Excedente de Crédito Fiscal Mes Anterior', '1', 'Deudora', true, '1.1.05'),
        mkAcc('1.2', 'ACTIVO NO CORRIENTE', '1', 'Deudora', false, '1'),
        mkAcc('1.2.01', 'Propiedad, Planta y Equipos', '1', 'Deudora', false, '1.2'),
        mkAcc('1.2.01.01', 'Mobiliario, Hornos y Maquinaria', '1', 'Deudora', true, '1.2.01'),
        mkAcc('1.2.01.99', 'Depreciación Acumulada', '1', 'Acreedora', true, '1.2.01'),

        // 2 PASIVO
        mkAcc('2', 'PASIVO', '2', 'Acreedora', false, ''),
        mkAcc('2.1', 'PASIVO CORRIENTE', '2', 'Acreedora', false, '2'),
        mkAcc('2.1.01.01', 'Cuentas por Pagar Proveedores', '2', 'Acreedora', true, '2.1'),
        mkAcc('2.1.02.01', 'Débito Fiscal IVA (16%)', '2', 'Acreedora', true, '2.1'),
        mkAcc('2.1.02.02', 'IVA por Pagar (Forma 30)', '2', 'Acreedora', true, '2.1'),
        mkAcc('2.1.03.01', 'Retenciones ISLR por Enterar (Decreto 1808)', '2', 'Acreedora', true, '2.1'),
        mkAcc('2.1.04.01', 'Impuesto Municipal (IAE) por Pagar', '2', 'Acreedora', true, '2.1'),
        mkAcc('2.1.05.01', 'Contribución Especial Pensiones (9%) y Parafiscales (IVSS/FAOV/INCES) por Pagar', '2', 'Acreedora', true, '2.1'),
        mkAcc('2.1.06.01', 'Nómina y Prestaciones por Pagar', '2', 'Acreedora', true, '2.1'),

        // 3 PATRIMONIO
        mkAcc('3', 'PATRIMONIO', '3', 'Acreedora', false, ''),
        mkAcc('3.1', 'Capital Contable', '3', 'Acreedora', false, '3'),
        mkAcc('3.1.01.01', 'Capital Social', '3', 'Acreedora', true, '3.1'),
        mkAcc('3.2', 'Resultados', '3', 'Acreedora', false, '3'),
        mkAcc('3.2.01.01', 'Resultados Acumulados', '3', 'Acreedora', true, '3.2'),
        mkAcc('3.2.02.01', 'Resultado del Ejercicio', '3', 'Acreedora', true, '3.2'),

        // 4 INGRESOS
        mkAcc('4', 'INGRESOS', '4', 'Acreedora', false, ''),
        mkAcc('4.1', 'Ingresos Operacionales', '4', 'Acreedora', false, '4'),
        mkAcc('4.1.01.01', 'Ventas Exentas (E) — Panadería y PANV', '4', 'Acreedora', true, '4.1'),
        mkAcc('4.1.01.02', 'Ventas Exentas (E) — Víveres Exentos', '4', 'Acreedora', true, '4.1'),
        mkAcc('4.1.02.01', 'Ventas Gravadas 16% (G) — Pastelería, Cafetín y PANV Gravado', '4', 'Acreedora', true, '4.1'),
        mkAcc('4.1.02.02', 'Ventas Gravadas 16% (G) — Víveres, Charcutería y Heladería', '4', 'Acreedora', true, '4.1'),
        mkAcc('4.2', 'Otros Ingresos y Diferencial Cambiario', '4', 'Acreedora', false, '4'),
        mkAcc('4.2.01.01', 'Ganancia por Diferencial Cambiario (BCV)', '4', 'Acreedora', true, '4.2'),

        // 5 COSTOS DE VENTA Y PRODUCCIÓN
        mkAcc('5', 'COSTOS DE VENTA Y PRODUCCIÓN', '5', 'Deudora', false, ''),
        mkAcc('5.1', 'Costos Directos', '5', 'Deudora', false, '5'),
        mkAcc('5.1.01.01', 'Costo de Materia Prima y Producción Propia', '5', 'Deudora', true, '5.1'),
        mkAcc('5.1.02.01', 'Costo de Mercancía Vendida (Víveres y Reventa)', '5', 'Deudora', true, '5.1'),

        // 6 GASTOS OPERATIVOS Y FINANCIEROS
        mkAcc('6', 'GASTOS OPERATIVOS Y FINANCIEROS', '6', 'Deudora', false, ''),
        mkAcc('6.1', 'Gastos Operativos', '6', 'Deudora', false, '6'),
        mkAcc('6.1.01.01', 'Sueldos, Salarios y Beneficios', '6', 'Deudora', true, '6.1'),
        mkAcc('6.1.02.01', 'Servicios Básicos y Alquiler', '6', 'Deudora', true, '6.1'),
        mkAcc('6.1.03.01', 'Mantenimiento de Equipos y Hornos', '6', 'Deudora', true, '6.1'),
        mkAcc('6.1.04.01', 'Gastos Administrativos y Empaques', '6', 'Deudora', true, '6.1'),
        mkAcc('6.1.04.02', 'Mermas, Retiros y Autoconsumo de Inventarios', '6', 'Deudora', true, '6.1'),
        mkAcc('6.2', 'Gastos Financieros, Plataformas y Diferencial', '6', 'Deudora', false, '6'),
        mkAcc('6.2.01.01', 'Comisiones Bancarias y Puntos de Venta', '6', 'Deudora', true, '6.2'),
        mkAcc('6.2.02.01', 'IGTF Pagado (No Deducible / Gasto)', '6', 'Deudora', true, '6.2'),
        mkAcc('6.2.05.01', 'Comisiones y Cargos Plataforma CASHEA', '6', 'Deudora', true, '6.2'),
        mkAcc('6.2.06.01', 'Pérdida por Diferencial Cambiario (BCV)', '6', 'Deudora', true, '6.2')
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

    function fmtNum(n) {
        return round2(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtUSD(n) {
        const val = round2(n);
        const abs = Math.abs(val);
        return (val < 0 ? '-$' : '$') + abs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtBs(n) {
        const val = round2(n);
        const abs = Math.abs(val);
        return (val < 0 ? '-Bs. ' : 'Bs. ') + abs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function localDateISO(d = new Date()) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    function normalizeFecha(fechaStr) {
        if (!fechaStr) return localDateISO();
        const s = String(fechaStr).trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
        const d = new Date(s);
        return Number.isNaN(d.getTime()) ? localDateISO() : localDateISO(d);
    }

    function fmtFechaVE(iso) {
        if (!iso) return '--/--/----';
        const s = normalizeFecha(iso);
        const p = s.split('-');
        return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s;
    }

    const ViasaContabilidadViasaEngine = {
        initialized: false,
        activeTab: 'dashboard', // 'dashboard' | 'comprobantes' | 'plan_cuentas' | 'libros_iva' | 'islr_seniat' | 'estados_financieros' | 'bancos_cierres'
        estadoFinancieroSubtab: 'resultados', // 'resultados' | 'balance_general' | 'flujo_efectivo' | 'balance' | 'diario' | 'mayor'

        periodoMode: 'mes_actual', // 'hoy' | 'mes_actual' | 'trimestre' | 'anio' | 'personalizado'
        periodoDesde: '',
        periodoHasta: '',
        monedaMode: 'dual', // 'dual' | 'bs' | 'usd'

        filtrosComp: {
            texto: '',
            tipo: 'TODOS',
            origen: 'TODOS',
            estado: 'TODOS'
        },
        filtroPlanTexto: '',
        filtroPlanGrupo: 'TODOS',
        mayorCuentaCodigo: '1.1.03.05',

        cuentas: [],
        comprobantes: [],
        config: { ...DEFAULT_CONFIG },
        bitacora: [],

        _draftComp: null,
        _modalAccountDraft: null,
        _concilModalSelected: new Set(),

        getTasaBCV() {
            const appTasa = Number(window.ViasaApp?.tasaBCV);
            if (appTasa > 0) return appTasa;
            const seniatTasa = Number(window.ViasaContabilidadEngine?.tasaBCV);
            if (seniatTasa > 0) return seniatTasa;
            try {
                const stored = Number(window.ViasaStorage?.getItem?.('tasa_bcv', 0) || localStorage.getItem('viasa_sys_tasa_bcv') || 0);
                if (stored > 0) return stored;
            } catch (_) {}
            return 36.85;
        },

        async init() {
            if (this.initialized) return;
            this.initialized = true;
            await this.cargarDesdeStorage();
            await this._sincronizarPlanBase();
            if (window.ViasaContabilidadFiscalEngine && typeof window.ViasaContabilidadFiscalEngine.init === 'function') {
                await window.ViasaContabilidadFiscalEngine.init();
            }
            if (window.ViasaContabilidadBancosCierresEngine && typeof window.ViasaContabilidadBancosCierresEngine.init === 'function') {
                await window.ViasaContabilidadBancosCierresEngine.init();
            }
            if (window.ViasaContabilidadInventariosLegalEngine && typeof window.ViasaContabilidadInventariosLegalEngine.init === 'function') {
                await window.ViasaContabilidadInventariosLegalEngine.init();
            }
            if (window.ViasaContabilidadSyncBridge && typeof window.ViasaContabilidadSyncBridge.init === 'function') {
                await window.ViasaContabilidadSyncBridge.init();
            }
            if (window.ViasaContabilidadNCUEngine && typeof window.ViasaContabilidadNCUEngine.init === 'function') {
                await window.ViasaContabilidadNCUEngine.init();
            }
            if (window.ViasaContabilidadMetasKpiEngine && typeof window.ViasaContabilidadMetasKpiEngine.init === 'function') {
                await window.ViasaContabilidadMetasKpiEngine.init();
            }
        },

        async cargarDesdeStorage() {
            const parseLS = (key) => {
                try {
                    const raw = localStorage.getItem(key);
                    return raw ? JSON.parse(raw) : null;
                } catch (_) { return null; }
            };

            let cuentasDB = null;
            let compDB = null;
            let cfgDB = null;
            let bitDB = null;

            if (window.ViasaStorage && typeof window.ViasaStorage.obtenerColeccion === 'function') {
                try {
                    if (window.ViasaStorage.initPromise) await window.ViasaStorage.initPromise.catch(() => {});
                    cuentasDB = await window.ViasaStorage.obtenerColeccion(STORE_CUENTAS);
                    compDB = await window.ViasaStorage.obtenerColeccion(STORE_COMPROBANTES);
                    cfgDB = await window.ViasaStorage.obtenerColeccion(STORE_CONFIG);
                    bitDB = await window.ViasaStorage.obtenerColeccion(STORE_BITACORA);
                } catch (_) {}
            }

            const cuentasLS = parseLS(LS_CUENTAS);
            const compLS = parseLS(LS_COMPROBANTES);
            const cfgLS = parseLS(LS_CONFIG);
            const bitLS = parseLS(LS_BITACORA);

            this.cuentas = (Array.isArray(cuentasDB) && cuentasDB.length > 0) ? cuentasDB
                : (Array.isArray(cuentasLS) && cuentasLS.length > 0 ? cuentasLS : []);
            this.comprobantes = (Array.isArray(compDB) && compDB.length > 0) ? compDB
                : (Array.isArray(compLS) && compLS.length > 0 ? compLS : []);
            if (Array.isArray(cfgDB) && cfgDB.length > 0) {
                this.config = { ...DEFAULT_CONFIG, ...cfgDB[0] };
            } else if (cfgLS && typeof cfgLS === 'object') {
                this.config = { ...DEFAULT_CONFIG, ...cfgLS };
            }
            this.bitacora = (Array.isArray(bitDB) && bitDB.length > 0) ? bitDB
                : (Array.isArray(bitLS) && bitLS.length > 0 ? bitLS : []);
        },

        async recargarDesdeStorage({ renderIfActive = false } = {}) {
            await this.cargarDesdeStorage();
            await this._sincronizarPlanBase();
            if (window.ViasaContabilidadFiscalEngine && typeof window.ViasaContabilidadFiscalEngine.cargarDesdeStorage === 'function') {
                await window.ViasaContabilidadFiscalEngine.cargarDesdeStorage();
            }
            if (window.ViasaContabilidadBancosCierresEngine && typeof window.ViasaContabilidadBancosCierresEngine.cargarDesdeStorage === 'function') {
                await window.ViasaContabilidadBancosCierresEngine.cargarDesdeStorage();
            }
            if (window.ViasaContabilidadInventariosLegalEngine && typeof window.ViasaContabilidadInventariosLegalEngine.cargarDesdeStorage === 'function') {
                await window.ViasaContabilidadInventariosLegalEngine.cargarDesdeStorage();
            }
            if (window.ViasaContabilidadNCUEngine && typeof window.ViasaContabilidadNCUEngine.cargarDesdeStorage === 'function') {
                await window.ViasaContabilidadNCUEngine.cargarDesdeStorage();
            }
            if (window.ViasaContabilidadMetasKpiEngine && typeof window.ViasaContabilidadMetasKpiEngine.recargarDesdeStorage === 'function') {
                await window.ViasaContabilidadMetasKpiEngine.recargarDesdeStorage();
            }
            if (renderIfActive && window.ViasaApp?.currentView === 'contabilidad') {
                this.render();
            }
        },

        async _sincronizarPlanBase() {
            const byCode = new Map();
            (this.cuentas || []).forEach(c => {
                if (c && c.codigo) byCode.set(String(c.codigo).trim(), c);
            });
            let added = 0;
            for (const def of DEFAULT_PLAN_CUENTAS) {
                if (!byCode.has(def.codigo)) {
                    byCode.set(def.codigo, { ...def, updatedAt: new Date().toISOString() });
                    added++;
                }
            }
            this.cuentas = Array.from(byCode.values()).sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
            if (added > 0) {
                await this.persistirCuentas();
            }
        },

        async persistirCuentas() {
            try { localStorage.setItem(LS_CUENTAS, JSON.stringify(this.cuentas)); } catch (_) {}
            if (window.ViasaStorage && typeof window.ViasaStorage.guardarColeccion === 'function') {
                try { await window.ViasaStorage.guardarColeccion(STORE_CUENTAS, this.cuentas); } catch (_) {}
            }
        },

        async persistirComprobantes() {
            try { localStorage.setItem(LS_COMPROBANTES, JSON.stringify(this.comprobantes)); } catch (_) {}
            if (window.ViasaStorage && typeof window.ViasaStorage.guardarColeccion === 'function') {
                try { await window.ViasaStorage.guardarColeccion(STORE_COMPROBANTES, this.comprobantes); } catch (_) {}
            }
        },

        async registrarOActualizarComprobanteFiscal(spec) {
            if (!spec || !spec.sourceEventId) return null;
            const fechaEv = normalizeFecha(spec.fecha);
            if (!String(spec.sourceEventId).startsWith('FISCAL:CIERRE_ANUAL:') && window.ViasaContabilidadBancosCierresEngine?.esPeriodoCerrado?.(fechaEv)) {
                window.ViasaApp?.mostrarNotificacionToast?.(`🔒 El período ${fechaEv.slice(0, 7)} está cerrado y bloqueado.`, 'warning');
                return null;
            }
            const tasa = Number(spec.tasaBCV) > 0 ? Number(spec.tasaBCV) : this.getTasaBCV();
            const lineasLimpias = (spec.lineas || []).map(ln => {
                const dB = round2(ln.debeBs !== undefined ? ln.debeBs : (Number(ln.debeUSD || 0) * tasa));
                const hB = round2(ln.haberBs !== undefined ? ln.haberBs : (Number(ln.haberUSD || 0) * tasa));
                const dU = round2(ln.debeUSD !== undefined ? ln.debeUSD : (dB / tasa));
                const hU = round2(ln.haberUSD !== undefined ? ln.haberUSD : (hB / tasa));
                const cta = this.buscarCuenta(ln.cuentaCodigo);
                return {
                    cuentaCodigo: cta ? cta.codigo : String(ln.cuentaCodigo || ''),
                    cuentaNombre: cta ? cta.nombre : String(ln.cuentaNombre || ''),
                    descripcion: String(ln.descripcion || spec.descripcion || ''),
                    debeUSD: dU,
                    haberUSD: hU,
                    debeBs: dB,
                    haberBs: hB
                };
            }).filter(ln => ln.debeBs > 0 || ln.haberBs > 0 || ln.debeUSD > 0 || ln.haberUSD > 0);

            if (lineasLimpias.length < 2) return null;
            let totDB = round2(lineasLimpias.reduce((a, l) => a + l.debeBs, 0));
            let totHB = round2(lineasLimpias.reduce((a, l) => a + l.haberBs, 0));
            let totDU = round2(lineasLimpias.reduce((a, l) => a + l.debeUSD, 0));
            let totHU = round2(lineasLimpias.reduce((a, l) => a + l.haberUSD, 0));

            const diffU = round2(totDU - totHU);
            if (diffU !== 0 && Math.abs(diffU) <= 0.05) {
                const trg = lineasLimpias.find(l => l.haberUSD > 0) || lineasLimpias[lineasLimpias.length - 1];
                if (trg.haberUSD > 0) trg.haberUSD = round2(trg.haberUSD + diffU);
                else trg.debeUSD = round2(trg.debeUSD - diffU);
                totDU = round2(lineasLimpias.reduce((a, l) => a + l.debeUSD, 0));
                totHU = round2(lineasLimpias.reduce((a, l) => a + l.haberUSD, 0));
            }
            const diffB = round2(totDB - totHB);
            if (diffB !== 0 && Math.abs(diffB) <= 2.00) {
                const trg = lineasLimpias.find(l => l.haberBs > 0) || lineasLimpias[lineasLimpias.length - 1];
                if (trg.haberBs > 0) trg.haberBs = round2(trg.haberBs + diffB);
                else trg.debeBs = round2(trg.debeBs - diffB);
                totDB = round2(lineasLimpias.reduce((a, l) => a + l.debeBs, 0));
                totHB = round2(lineasLimpias.reduce((a, l) => a + l.haberBs, 0));
            }

            const existingIdx = this.comprobantes.findIndex(c => c.sourceEventId === spec.sourceEventId);
            const comp = {
                id: existingIdx >= 0 ? this.comprobantes[existingIdx].id : ('CMP-FISC-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
                numero: existingIdx >= 0 ? this.comprobantes[existingIdx].numero : this.generarNumeroCorrelativo(),
                fecha: normalizeFecha(spec.fecha),
                tipo: spec.tipo || 'Diario',
                estado: 'Contabilizado',
                tasaBCV: tasa,
                descripcion: spec.descripcion || '',
                referencia: spec.referencia || '',
                sourceModule: spec.sourceModule || 'FISCAL',
                sourceId: String(spec.sourceId || ''),
                sourceEventId: spec.sourceEventId,
                lineas: lineasLimpias,
                totalDebeUSD: totDU,
                totalHaberUSD: totHU,
                totalDebeBs: totDB,
                totalHaberBs: totHB,
                usuario: 'Motor Fiscal SENIAT',
                updatedAt: new Date().toISOString()
            };

            if (existingIdx >= 0) this.comprobantes[existingIdx] = comp;
            else this.comprobantes.unshift(comp);
            await this.persistirComprobantes();
            await this.registrarBitacora(existingIdx >= 0 ? 'ACTUALIZAR_FISCAL' : 'ASIENTO_FISCAL', 'Comprobante', comp.numero, comp.descripcion);
            if (window.ViasaContabilidadNCUEngine?.upsertDesdeComprobante) {
                window.ViasaContabilidadNCUEngine.upsertDesdeComprobante(comp);
            }
            if (window.ViasaApp?.currentView === 'contabilidad') this.render();
            return comp;
        },

        async persistirConfig() {
            try { localStorage.setItem(LS_CONFIG, JSON.stringify(this.config)); } catch (_) {}
            if (window.ViasaStorage && typeof window.ViasaStorage.guardarColeccion === 'function') {
                try { await window.ViasaStorage.guardarColeccion(STORE_CONFIG, [this.config]); } catch (_) {}
            }
        },

        async registrarBitacora(accion, entidad, entidadId, detalle) {
            const user = window.ViasaAuth?.getCurrentUser?.() || window.ViasaApp?.currentUser;
            const entry = {
                id: 'LOG-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                fechaISO: new Date().toISOString(),
                accion,
                entidad,
                entidadId: String(entidadId || ''),
                detalle: String(detalle || ''),
                usuario: user?.nombreCompleto || user?.username || 'Sistema'
            };
            this.bitacora.unshift(entry);
            if (this.bitacora.length > 300) this.bitacora.length = 300;
            try { localStorage.setItem(LS_BITACORA, JSON.stringify(this.bitacora)); } catch (_) {}
            if (window.ViasaStorage && typeof window.ViasaStorage.guardarColeccion === 'function') {
                try { await window.ViasaStorage.guardarColeccion(STORE_BITACORA, this.bitacora); } catch (_) {}
            }
        },

        generarNumeroCorrelativo() {
            const year = new Date().getFullYear();
            const prefix = `COMP-${year}-`;
            let maxSeq = 0;
            for (const c of this.comprobantes) {
                const m = String(c.numero || '').match(/^COMP-\d{4}-(\d+)$/);
                if (m) maxSeq = Math.max(maxSeq, Number(m[1]) || 0);
            }
            return prefix + String(maxSeq + 1).padStart(4, '0');
        },

        buscarCuenta(codigoOrText) {
            const q = String(codigoOrText || '').trim();
            if (!q) return null;
            const exact = this.cuentas.find(c => c.codigo === q);
            if (exact) return exact;
            const low = q.toLowerCase();
            return this.cuentas.find(c => c.aceptaMovimiento && (`${c.codigo} ${c.nombre}`.toLowerCase() === low || `${c.codigo} — ${c.nombre}`.toLowerCase() === low))
                || this.cuentas.find(c => c.aceptaMovimiento && c.codigo.startsWith(q.split(' ')[0]))
                || null;
        },

        // ======================================================================
        // UTILIDADES DE PERÍODO Y MONEDA
        // ======================================================================
        getRangoFechas() {
            const now = new Date();
            const hoy = localDateISO(now);
            if (this.periodoMode === 'hoy') {
                return { desde: hoy, hasta: hoy, label: 'Hoy (' + fmtFechaVE(hoy) + ')' };
            }
            if (this.periodoMode === 'mes_actual') {
                const y = now.getFullYear();
                const m = String(now.getMonth() + 1).padStart(2, '0');
                return { desde: `${y}-${m}-01`, hasta: hoy, label: 'Mes Actual' };
            }
            if (this.periodoMode === 'trimestre') {
                const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
                const start = new Date(now.getFullYear(), qStartMonth, 1);
                return { desde: localDateISO(start), hasta: hoy, label: 'Trimestre Actual' };
            }
            if (this.periodoMode === 'anio') {
                return { desde: `${now.getFullYear()}-01-01`, hasta: hoy, label: `Año Fiscal ${now.getFullYear()}` };
            }
            const d = this.periodoDesde || `${now.getFullYear()}-01-01`;
            const h = this.periodoHasta || hoy;
            return { desde: d <= h ? d : h, hasta: d <= h ? h : d, label: `${fmtFechaVE(d)} — ${fmtFechaVE(h)}` };
        },

        estaEnPeriodo(fechaStr, rango) {
            const f = normalizeFecha(fechaStr);
            return f >= rango.desde && f <= rango.hasta;
        },

        fmtValor(usd, bsExplicito = null) {
            const rate = this.getTasaBCV();
            const u = round2(usd);
            const b = bsExplicito !== null && bsExplicito !== undefined ? round2(bsExplicito) : round2(u * rate);
            if (this.monedaMode === 'bs') return fmtBs(b);
            if (this.monedaMode === 'usd') return fmtUSD(u);
            return `${fmtBs(b)} <span class="cv-sub-usd">(${fmtUSD(u)})</span>`;
        },

        fmtValorSplit(usd, bsExplicito = null) {
            const rate = this.getTasaBCV();
            const u = round2(usd);
            const b = bsExplicito !== null && bsExplicito !== undefined ? round2(bsExplicito) : round2(u * rate);
            if (this.monedaMode === 'bs') {
                return { primary: fmtBs(b), secondary: '' };
            }
            if (this.monedaMode === 'usd') {
                return { primary: fmtUSD(u), secondary: '' };
            }
            return { primary: fmtBs(b), secondary: fmtUSD(u) };
        },

        // ======================================================================
        // MOTOR ANALÍTICO DE SALDOS Y MÉTRICAS EJECUTIVAS
        // ======================================================================
        calcularSaldosPorCuenta(comprobantesLista, { upToDate = null } = {}) {
            const saldos = new Map();
            this.cuentas.forEach(c => {
                saldos.set(c.codigo, {
                    cuenta: c,
                    debeUSD: 0,
                    haberUSD: 0,
                    debeBs: 0,
                    haberBs: 0,
                    saldoUSD: 0,
                    saldoBs: 0
                });
            });

            for (const comp of (comprobantesLista || [])) {
                if (comp.estado !== 'Contabilizado') continue;
                const fecha = normalizeFecha(comp.fecha);
                if (upToDate && fecha > upToDate) continue;
                const tasaComp = Number(comp.tasaBCV) || this.getTasaBCV();

                for (const ln of (comp.lineas || [])) {
                    const cod = String(ln.cuentaCodigo || '').trim();
                    if (!cod) continue;
                    if (!saldos.has(cod)) {
                        const cta = this.buscarCuenta(cod) || mkAcc(cod, ln.cuentaNombre || cod, cod.charAt(0) || '1', 'Deudora', true);
                        saldos.set(cod, { cuenta: cta, debeUSD: 0, haberUSD: 0, debeBs: 0, haberBs: 0, saldoUSD: 0, saldoBs: 0 });
                    }
                    const entry = saldos.get(cod);
                    const dU = round2(ln.debeUSD || 0);
                    const hU = round2(ln.haberUSD || 0);
                    const dB = round2(ln.debeBs !== undefined && ln.debeBs !== null ? ln.debeBs : dU * tasaComp);
                    const hB = round2(ln.haberBs !== undefined && ln.haberBs !== null ? ln.haberBs : hU * tasaComp);
                    entry.debeUSD = round2(entry.debeUSD + dU);
                    entry.haberUSD = round2(entry.haberUSD + hU);
                    entry.debeBs = round2(entry.debeBs + dB);
                    entry.haberBs = round2(entry.haberBs + hB);
                }
            }

            saldos.forEach((s) => {
                const nat = s.cuenta.naturaleza || 'Deudora';
                if (nat === 'Acreedora') {
                    s.saldoUSD = round2(s.haberUSD - s.debeUSD);
                    s.saldoBs = round2(s.haberBs - s.debeBs);
                } else {
                    s.saldoUSD = round2(s.debeUSD - s.haberUSD);
                    s.saldoBs = round2(s.debeBs - s.haberBs);
                }
            });

            return saldos;
        },

        // rangoOverride permite que otras pestañas (p. ej. Metas y KPIs) consulten un mes
        // específico sin recalcular cifras por su cuenta: la fuente sigue siendo este motor.
        calcularMetricasDashboard(rangoOverride = null) {
            const rango = rangoOverride || this.getRangoFechas();
            const tasaBCV = this.getTasaBCV();

            const compTodos = Array.isArray(this.comprobantes) ? this.comprobantes : [];
            const compContabilizadosAll = compTodos.filter(c => c.estado === 'Contabilizado');
            const compPeriodo = compContabilizadosAll.filter(c => this.estaEnPeriodo(c.fecha, rango));
            const compBorradores = compTodos.filter(c => c.estado === 'Borrador');
            const compDescuadrados = compTodos.filter(c => c.estado !== 'Anulado' && c.estado !== 'Reversado' && Math.abs(round2(c.totalDebeUSD) - round2(c.totalHaberUSD)) >= 0.01);

            const saldosPeriodo = this.calcularSaldosPorCuenta(compPeriodo);
            const saldosAcumulados = this.calcularSaldosPorCuenta(compContabilizadosAll, { upToDate: rango.hasta });

            const getSaldoPer = (cod) => saldosPeriodo.get(cod) || { saldoUSD: 0, saldoBs: 0, debeUSD: 0, haberUSD: 0, debeBs: 0, haberBs: 0 };
            const getSaldoAcu = (cod) => saldosAcumulados.get(cod) || { saldoUSD: 0, saldoBs: 0, debeUSD: 0, haberUSD: 0, debeBs: 0, haberBs: 0 };

            // 1. Ingresos, Costos y Gastos del período (sumando cuentas 4, 5, 6 en libros)
            let ingresosUSD = 0, ingresosBs = 0;
            let costosUSD = 0, costosBs = 0;
            let gastosUSD = 0, gastosBs = 0;
            let debePeriodoUSD = 0, haberPeriodoUSD = 0;
            let debePeriodoBs = 0, haberPeriodoBs = 0;

            saldosPeriodo.forEach((s) => {
                const cod = s.cuenta.codigo;
                debePeriodoUSD = round2(debePeriodoUSD + s.debeUSD);
                haberPeriodoUSD = round2(haberPeriodoUSD + s.haberUSD);
                debePeriodoBs = round2(debePeriodoBs + s.debeBs);
                haberPeriodoBs = round2(haberPeriodoBs + s.haberBs);
                if (!s.cuenta.aceptaMovimiento) return;
                if (cod.startsWith('4.')) {
                    ingresosUSD = round2(ingresosUSD + s.saldoUSD);
                    ingresosBs = round2(ingresosBs + s.saldoBs);
                } else if (cod.startsWith('5.')) {
                    costosUSD = round2(costosUSD + s.saldoUSD);
                    costosBs = round2(costosBs + s.saldoBs);
                } else if (cod.startsWith('6.')) {
                    gastosUSD = round2(gastosUSD + s.saldoUSD);
                    gastosBs = round2(gastosBs + s.saldoBs);
                }
            });

            // Complementar ingresos POS si aún existen ventas recientes en memoria que no estuvieran en periodo/sincronizadas
            const egresosTotalesUSD = round2(costosUSD + gastosUSD);
            const egresosTotalesBs = round2(costosBs + gastosBs);
            const resultadoNetoUSD = round2(ingresosUSD - egresosTotalesUSD);
            const resultadoNetoBs = round2(ingresosBs - egresosTotalesBs);
            const margenNetoPct = ingresosUSD > 0 ? round2((resultadoNetoUSD / ingresosUSD) * 100) : 0;

            // 2. Liquidez Neta acumulada
            const cajaBsUSD = getSaldoAcu('1.1.01.01').saldoUSD;
            const cajaDivUSD = getSaldoAcu('1.1.01.02').saldoUSD;
            const bancosUSD = getSaldoAcu('1.1.02.01').saldoUSD;
            const posConciliarUSD = getSaldoAcu('1.1.02.02').saldoUSD;
            const cxcClientesUSD = getSaldoAcu('1.1.03.01').saldoUSD;
            const casheaTransitoSaldoContableUSD = getSaldoAcu('1.1.03.05').saldoUSD;

            const cxpProveedoresUSD = getSaldoAcu('2.1.01.01').saldoUSD;
            const fiscLive = window.ViasaContabilidadFiscalEngine?.obtenerResumenFiscalDashboard
                ? window.ViasaContabilidadFiscalEngine.obtenerResumenFiscalDashboard(rango, tasaBCV)
                : null;

            const debitoIVAUSD = fiscLive ? fiscLive.debitoIVAUSD : getSaldoPer('2.1.02.01').saldoUSD;
            const creditoIVAUSD = fiscLive ? fiscLive.creditoIVAUSD : getSaldoPer('1.1.05.01').saldoUSD;
            const excedenteAntUSD = fiscLive ? fiscLive.excedenteAntUSD : (Number(this.config.excedenteCreditoAnteriorUSD || 0) + getSaldoAcu('1.1.05.02').saldoUSD);
            const ivaPorPagarUSD = fiscLive ? fiscLive.ivaPorPagarUSD : Math.max(0, round2(debitoIVAUSD - creditoIVAUSD - excedenteAntUSD));
            const ivaAFavorUSD = fiscLive ? fiscLive.ivaAFavorUSD : Math.max(0, round2(-(debitoIVAUSD - creditoIVAUSD - excedenteAntUSD)));

            const retISLRUSD = fiscLive
                ? round2(Math.max(fiscLive.retISLRUSD, getSaldoAcu('2.1.03.01').saldoUSD))
                : round2(getSaldoAcu('2.1.03.01').saldoUSD + Number(this.config.retencionesISLRManualUSD || 0));
            const baseIAEUSD = fiscLive ? fiscLive.baseIAEUSD : round2(
                getSaldoPer('4.1.01.01').saldoUSD +
                getSaldoPer('4.1.01.02').saldoUSD +
                getSaldoPer('4.1.02.01').saldoUSD +
                getSaldoPer('4.1.02.02').saldoUSD
            );
            const iaeEstimadoUSD = fiscLive ? fiscLive.iaeEstimadoUSD : round2(baseIAEUSD * ((Number(this.config.alicuotaIAEMunicipal) || 1.5) / 100));
            const iaeContableUSD = getSaldoAcu('2.1.04.01').saldoUSD;
            const nominaGastoUSD = getSaldoPer('6.1.01.01').saldoUSD;
            const nominaPasivoUSD = getSaldoAcu('2.1.06.01').saldoUSD;
            const pensionesBaseUSD = nominaGastoUSD > 0 ? nominaGastoUSD : round2(ingresosUSD * 0.14);
            const pensiones9USD = fiscLive ? fiscLive.pensiones9USD : round2(pensionesBaseUSD * ((Number(this.config.alicuotaPensiones) || 9) / 100));
            const parafiscalesUSD = fiscLive ? fiscLive.parafiscalesUSD : round2(pensionesBaseUSD * ((Number(this.config.ivssFaovIncesPct) || 4.5) / 100));
            const aportesContableUSD = getSaldoAcu('2.1.05.01').saldoUSD;
            const impuestosPorEnterarUSD = round2(ivaPorPagarUSD + retISLRUSD + Math.max(iaeContableUSD, iaeEstimadoUSD) + Math.max(aportesContableUSD, pensiones9USD));

            const activoLiquidoUSD = round2(cajaBsUSD + cajaDivUSD + bancosUSD + posConciliarUSD + cxcClientesUSD + casheaTransitoSaldoContableUSD);
            const pasivoCorrienteUSD = round2(cxpProveedoresUSD + impuestosPorEnterarUSD + nominaPasivoUSD);
            const liquidezNetaUSD = round2(activoLiquidoUSD - pasivoCorrienteUSD);

            // 3. Radar en Vivo CASHEA VIASA (alineado al período del Dashboard + visibilidad de tránsito previo)
            const cshEngine = window.ViasaCasheaEngine;
            if (cshEngine && !cshEngine.initialized && typeof cshEngine.init === 'function') {
                try { cshEngine.init(); } catch (_) {}
            }
            const opsAll = Array.isArray(cshEngine?.operaciones) ? cshEngine.operaciones : [];
            const opsActivas = opsAll.filter(o => o && o.estado !== 'anulado');
            const opsEnTransitoAll = opsActivas.filter(o => o.estado !== 'liquidado');
            const opsEnTransitoPeriodo = opsEnTransitoAll.filter(o => this.estaEnPeriodo(o.fecha || o.fechaISO, rango));
            const opsEnTransitoPrevias = opsEnTransitoAll.filter(o => normalizeFecha(o.fecha || o.fechaISO) < rango.desde);

            const opsPeriodo = opsActivas.filter(o => this.estaEnPeriodo(o.fecha || o.fechaISO, rango));
            const opsLiquidadasPeriodo = opsActivas.filter(o => o.estado === 'liquidado' && this.estaEnPeriodo(o.fechaLiquidacionReal || o.fecha || o.fechaISO, rango));
            const opsVencidas = opsEnTransitoAll.filter(o => cshEngine?.esVencida ? cshEngine.esVencida(o) : false);

            const casheaTotalVendidoUSD = round2(opsPeriodo.reduce((a, o) => a + (Number(o.totalFacturadoUSD) || 0), 0));
            const casheaInicialesUSD = round2(opsPeriodo.reduce((a, o) => a + (Number(o.inicialUSD) || 0), 0));
            const casheaEnTransitoOpsUSD = round2(opsEnTransitoAll.reduce((a, o) => a + (Number(o.saldoFinanciadoUSD) || 0), 0));
            const casheaEnTransitoPeriodoUSD = round2(opsEnTransitoPeriodo.reduce((a, o) => a + (Number(o.saldoFinanciadoUSD) || 0), 0));
            const casheaEnTransitoPreviasUSD = round2(opsEnTransitoPrevias.reduce((a, o) => a + (Number(o.saldoFinanciadoUSD) || 0), 0));

            const casheaLiquidadoBancoUSD = round2(opsLiquidadasPeriodo.reduce((a, o) => a + (Number(o.montoRealTransferidoUSD ?? o.netoARecibirUSD) || 0), 0));
            const comContabPeriodoUSD = getSaldoPer('6.2.05.01').saldoUSD;
            const casheaComisionesUSD = round2(
                comContabPeriodoUSD > 0
                    ? comContabPeriodoUSD
                    : opsLiquidadasPeriodo.reduce((a, o) => a + (Number(o.comisionUSD) || 0), 0)
            );
            const gananciaDifBs = getSaldoPer('4.2.01.01').saldoBs;
            const perdidaDifBs = getSaldoPer('6.2.06.01').saldoBs;
            const casheaDifCambiarioBs = round2(gananciaDifBs - perdidaDifBs);
            const casheaDifCambiarioUSD = round2(casheaDifCambiarioBs / (tasaBCV || 1));

            const casheaEnTransitoUSD = opsActivas.length > 0 ? casheaEnTransitoOpsUSD : Math.max(0, casheaTransitoSaldoContableUSD);
            const casheaRecuperacionPct = casheaTotalVendidoUSD > 0
                ? round2(((casheaInicialesUSD + casheaLiquidadoBancoUSD) / Math.max(1, casheaTotalVendidoUSD)) * 100)
                : (opsEnTransitoAll.length > 0 ? 0 : 100);

            // 4. Rentabilidad por línea comercial
            const prodPropiaUSD = round2(getSaldoPer('4.1.01.01').saldoUSD + getSaldoPer('4.1.02.01').saldoUSD);
            const reventaUSD = round2(getSaldoPer('4.1.01.02').saldoUSD + getSaldoPer('4.1.02.02').saldoUSD);
            const costoProdPropiaUSD = getSaldoPer('5.1.01.01').saldoUSD;
            const costoReventaUSD = getSaldoPer('5.1.02.01').saldoUSD;

            // 5. Libros IVA & Ventas/Compras
            const ventasExentasUSD = fiscLive ? fiscLive.ventasExentasUSD : round2(getSaldoPer('4.1.01.01').saldoUSD + getSaldoPer('4.1.01.02').saldoUSD);
            const ventasGravadasUSD = fiscLive ? fiscLive.ventasGravadasUSD : round2(getSaldoPer('4.1.02.01').saldoUSD + getSaldoPer('4.1.02.02').saldoUSD);
            const comprasGravadasRealUSD = fiscLive ? fiscLive.comprasGravadasUSD : round2(creditoIVAUSD / 0.16);
            const comprasExentasRealUSD = fiscLive ? fiscLive.comprasExentasUSD : Math.max(0, round2(costosUSD - (creditoIVAUSD / 0.16)));
            const ordenesCompra = Array.isArray(window.ViasaApp?.ordenesCompra) ? window.ViasaApp.ordenesCompra : [];
            const comprasSinControl = fiscLive
                ? fiscLive.sinControlCount
                : ordenesCompra.filter(oc => (oc.estado === 'Recibida' || oc.estado === 'Aprobada') && !oc.numeroControl && !oc.nroControl).length;
            const alertasDiferenciaZ = fiscLive ? fiscLive.alertasDiferenciaZ : 0;

            // Pendientes por sincronizar (POS o Cashea)
            const syncedEvents = new Set(compTodos.map(c => c.sourceEventId).filter(Boolean));
            const ventasPOS = (window.ViasaDatabase?.ventas || []).filter(v => v && !v.esVentaCashea && !String(v.id || '').startsWith('VTA-CSH-'));
            const ventasSinContab = ventasPOS.filter(v => !syncedEvents.has(`POS:VENTA:${v.id}`)).length;
            const casheaSinContab = opsActivas.filter(o => !syncedEvents.has(`CASHEA:VENTA:${o.id}`)).length;

            // 6. Serie diaria para gráfico Ingresos vs Egresos vs Neto
            const serieMap = new Map();
            for (const c of compPeriodo) {
                const f = normalizeFecha(c.fecha);
                if (!serieMap.has(f)) serieMap.set(f, { fecha: f, ingresosUSD: 0, egresosUSD: 0, netoUSD: 0 });
                const bucket = serieMap.get(f);
                for (const ln of (c.lineas || [])) {
                    const cod = String(ln.cuentaCodigo || '');
                    const d = Number(ln.debeUSD) || 0;
                    const h = Number(ln.haberUSD) || 0;
                    if (cod.startsWith('4.')) bucket.ingresosUSD = round2(bucket.ingresosUSD + (h - d));
                    else if (cod.startsWith('5.') || cod.startsWith('6.')) bucket.egresosUSD = round2(bucket.egresosUSD + (d - h));
                }
                bucket.netoUSD = round2(bucket.ingresosUSD - bucket.egresosUSD);
            }
            const serieDiariaCompleta = Array.from(serieMap.values()).sort((a, b) => a.fecha.localeCompare(b.fecha));
            const serieDiaria = serieDiariaCompleta.slice(-10);

            // 7. Flujo por método de pago
            const flujoMetodos = [
                { id: 'efectivo_bs', label: 'Efectivo Bs.', usd: Math.max(0, getSaldoPer('1.1.01.01').debeUSD), color: '#1E7E4A' },
                { id: 'pos_pm', label: 'Punto de Venta / Pago Móvil', usd: Math.max(0, getSaldoPer('1.1.02.02').debeUSD), color: '#2E6F95' },
                { id: 'bancos', label: 'Transferencias Banco', usd: Math.max(0, getSaldoPer('1.1.02.01').debeUSD - casheaLiquidadoBancoUSD), color: '#5A4A3A' },
                { id: 'divisas', label: 'Divisas USD / Zelle', usd: Math.max(0, getSaldoPer('1.1.01.02').debeUSD), color: '#0F766E' },
                { id: 'cashea_ini', label: 'Cashea Inicial Cobrada', usd: Math.max(0, casheaInicialesUSD), color: '#C88A2B' },
                { id: 'cashea_liq', label: 'Cashea Liquidado Banco', usd: Math.max(0, casheaLiquidadoBancoUSD), color: '#B56E09' }
            ];

            return {
                rango,
                tasaBCV,
                ingresosUSD,
                ingresosBs,
                costosUSD,
                costosBs,
                gastosUSD,
                gastosBs,
                egresosTotalesUSD,
                egresosTotalesBs,
                resultadoNetoUSD,
                resultadoNetoBs,
                margenNetoPct,
                activoLiquidoUSD,
                pasivoCorrienteUSD,
                liquidezNetaUSD,
                cajaBsUSD,
                cajaDivUSD,
                bancosUSD,
                posConciliarUSD,
                cxcClientesUSD,
                cxpProveedoresUSD,
                cashea: {
                    totalVendidoUSD: casheaTotalVendidoUSD,
                    inicialesUSD: casheaInicialesUSD,
                    enTransitoUSD: casheaEnTransitoUSD,
                    enTransitoPeriodoUSD: casheaEnTransitoPeriodoUSD,
                    enTransitoPreviasUSD: casheaEnTransitoPreviasUSD,
                    enTransitoPreviasCount: opsEnTransitoPrevias.length,
                    enTransitoCount: opsEnTransitoAll.length,
                    vencidasCount: opsVencidas.length,
                    liquidadasCount: opsLiquidadasPeriodo.length,
                    liquidadoBancoUSD: casheaLiquidadoBancoUSD,
                    comisionesUSD: casheaComisionesUSD,
                    difCambiarioBs: casheaDifCambiarioBs,
                    difCambiarioUSD: casheaDifCambiarioUSD,
                    recuperacionPct: casheaRecuperacionPct,
                    saldoContable110305USD: casheaTransitoSaldoContableUSD,
                    opsEnTransito: opsEnTransitoAll
                },
                fiscal: {
                    debitoIVAUSD,
                    creditoIVAUSD,
                    excedenteAntUSD,
                    ivaPorPagarUSD,
                    ivaAFavorUSD,
                    retISLRUSD,
                    baseIAEUSD,
                    iaeEstimadoUSD,
                    pensiones9USD,
                    parafiscalesUSD,
                    radarSPE: fiscLive?.radarSPE || null,
                    contingencia: fiscLive?.contingencia || null,
                    valorUTBs: Number(fiscLive?.empresaConfig?.valorUTBs || 43)
                },
                submodulos: {
                    contabilizadosCount: compContabilizadosAll.length,
                    contabilizadosPeriodoCount: compPeriodo.length,
                    borradoresCount: compBorradores.length,
                    descuadradosCount: compDescuadrados.length,
                    debePeriodoUSD,
                    haberPeriodoUSD,
                    debePeriodoBs,
                    haberPeriodoBs,
                    cuadradoGlobal: Math.abs(debePeriodoUSD - haberPeriodoUSD) < 0.01,
                    ventasExentasUSD,
                    ventasGravadasUSD,
                    comprasGravadasUSD: comprasGravadasRealUSD,
                    comprasExentasUSD: comprasExentasRealUSD,
                    cxcTotalUSD: round2(cxcClientesUSD + casheaEnTransitoUSD),
                    cxpTotalUSD: round2(cxpProveedoresUSD + impuestosPorEnterarUSD),
                    prodPropiaUSD,
                    costoProdPropiaUSD,
                    reventaUSD,
                    costoReventaUSD,
                    comprasSinControl,
                    alertasDiferenciaZ,
                    ventasSinContab,
                    casheaSinContab
                },
                saldosPeriodo,
                saldosAcumulados,
                serieDiaria,
                serieDiariaCompleta,
                flujoMetodos
            };
        },

        // ======================================================================
        // CAMBIO DE PESTAÑAS Y FILTROS
        // ======================================================================
        // Identificadores legados de "Tablas KPI Mensuales" que ahora se resuelven a Metas y KPIs
        ALIAS_TABS_KPI_LEGADO: ['kpi-financiero', 'kpi', 'tablas-kpi', 'metas-kpis', 'metas_kpi', 'metas', 'tab1_ingresos', 'tab2_egresos', 'tab3_confrontacion'],

        cambiarTab(tabId) {
            this.activeTab = this.ALIAS_TABS_KPI_LEGADO.includes(tabId) ? 'metas_kpis' : tabId;
            this.render();
        },

        cambiarEstadoSubtab(subtab) {
            this.estadoFinancieroSubtab = subtab;
            this.render();
        },

        cambiarPeriodo(mode) {
            this.periodoMode = mode;
            if (mode === 'personalizado' && (!this.periodoDesde || !this.periodoHasta)) {
                const now = new Date();
                this.periodoDesde = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
                this.periodoHasta = localDateISO(now);
            }
            this.render();
        },

        actualizarFechaPersonalizada(campo, val) {
            if (campo === 'desde') this.periodoDesde = val;
            if (campo === 'hasta') this.periodoHasta = val;
            this.render();
        },

        cambiarMoneda(mode) {
            this.monedaMode = mode;
            this.render();
        },

        verAsientosCashea() {
            this.activeTab = 'comprobantes';
            this.filtrosComp.origen = 'CASHEA';
            this.filtrosComp.estado = 'TODOS';
            this.filtrosComp.tipo = 'TODOS';
            this.render();
        },

        verBorradores() {
            this.activeTab = 'comprobantes';
            this.filtrosComp.estado = 'Borrador';
            this.filtrosComp.origen = 'TODOS';
            this.render();
        },

        irAModuloCashea() {
            if (window.ViasaApp && typeof window.ViasaApp.switchView === 'function') {
                window.ViasaApp.switchView('cashea-viasa');
            } else if (window.ViasaApp && typeof window.ViasaApp.navigateTo === 'function') {
                window.ViasaApp.navigateTo('cashea-viasa');
            }
        },

        async sincronizarAhora() {
            let nuevos = 0;
            if (window.ViasaContabilidadSyncBridge && typeof window.ViasaContabilidadSyncBridge.sincronizarTodo === 'function') {
                const res = await window.ViasaContabilidadSyncBridge.sincronizarTodo({ forceNotify: true, silent: false });
                nuevos += Number(res?.nuevosAsientos || 0);
            }
            if (window.ViasaContabilidadFiscalEngine?.sincronizarComprasDesdeProveedores) {
                await window.ViasaContabilidadFiscalEngine.sincronizarComprasDesdeProveedores({ silent: true });
            }
            if (window.ViasaContabilidadInventariosLegalEngine?.cargarDesdeStorage) {
                await window.ViasaContabilidadInventariosLegalEngine.cargarDesdeStorage();
            }
            if (window.ViasaContabilidadNCUEngine?.sincronizarDesdeModulos) {
                await window.ViasaContabilidadNCUEngine.sincronizarDesdeModulos({ persist: true, silent: true });
            }
            this.render();
            window.ViasaApp?.mostrarNotificacionToast?.(
                `🔄 Sincronización contable completada: ${nuevos} nuevo(s) asiento(s) generado(s) • 0 duplicados.`,
                'success'
            );
        },

        // ======================================================================
        // RENDER PRINCIPAL
        // ======================================================================
        render() {
            const container = document.getElementById('contabilidad-content');
            if (!container) return;

            if (!this.initialized) {
                this.init().then(() => this.render());
                return;
            }

            const m = this.calcularMetricasDashboard();

            const ncuRes = window.ViasaContabilidadNCUEngine?.obtenerResumenDashboard?.() || { total: 0, verificados: 0, pendientes: 0, observados: 0, anulados: 0, coberturaPct: 100 };

            const tabs = [
                { id: 'dashboard', icon: 'fa-chart-line', label: 'Dashboard' },
                { id: 'metas_kpis', icon: 'fa-bullseye', label: 'Metas y KPIs' },
                { id: 'comprobantes', icon: 'fa-file-invoice', label: 'Comprobantes', badge: m.submodulos.borradoresCount > 0 ? m.submodulos.borradoresCount : null },
                { id: 'plan_cuentas', icon: 'fa-sitemap', label: 'Plan de Cuentas' },
                { id: 'libros_iva', icon: 'fa-book-open', label: 'Libros IVA' },
                { id: 'islr_seniat', icon: 'fa-landmark', label: 'ISLR / SENIAT' },
                { id: 'estados_financieros', icon: 'fa-scale-balanced', label: 'Estados Financieros' },
                { id: 'bancos_cierres', icon: 'fa-building-columns', label: 'Bancos y Cierres' },
                { id: 'ncu', icon: 'fa-folder-open', label: 'Control Documental (NCU)', badge: (ncuRes.observados + ncuRes.pendientes) > 0 ? (ncuRes.observados + ncuRes.pendientes) : null }
            ];

            let tabHtml = '';
            if (this.activeTab === 'dashboard') tabHtml = this.renderTabDashboard(m);
            else if (this.activeTab === 'comprobantes') tabHtml = this.renderTabComprobantes(m);
            else if (this.activeTab === 'plan_cuentas') tabHtml = this.renderTabPlanCuentas(m);
            else if (this.activeTab === 'libros_iva') tabHtml = this.renderTabLibrosIVA(m);
            else if (this.activeTab === 'islr_seniat') tabHtml = this.renderTabISLR(m);
            else if (this.activeTab === 'estados_financieros') tabHtml = this.renderTabEstadosFinancieros(m);
            else if (this.activeTab === 'bancos_cierres') tabHtml = this.renderTabBancosCierres(m);
            else if (this.activeTab === 'ncu') tabHtml = this.renderTabNCU(m);
            else if (this.activeTab === 'metas_kpis') tabHtml = this.renderTabMetasKpis(m);

            const fiscCfg = window.ViasaContabilidadFiscalEngine?.empresaConfig || EMPRESA_INFO;

            container.innerHTML = `
                <div class="cv-shell" id="cv-module-root">
                    <!-- HEADER CORPORATIVO -->
                    <div class="cv-header-bar">
                        <div class="cv-brand-block">
                            <div class="cv-brand-icon"><i class="fa-solid fa-scale-balanced"></i></div>
                            <div>
                                <div class="cv-title-row">
                                    <h2 class="cv-main-title">CONTABILIDAD VIASA</h2>
                                    <span class="cv-pill-neutral">VEN-NIF</span>
                                    <span class="cv-pill-ok"><i class="fa-solid fa-circle-check"></i> Contribuyente ${esc(fiscCfg.tipoContribuyente || 'Ordinario')}</span>
                                </div>
                                <div class="cv-subtitle">
                                    ${esc(fiscCfg.razonSocial || EMPRESA_INFO.razonSocial)} • RIF: <strong>${esc(fiscCfg.rif || EMPRESA_INFO.rif)}</strong> • Tasa BCV: <strong>${fmtBs(m.tasaBCV)}</strong> • Período: <strong>${esc(m.rango.label)}</strong>
                                </div>
                            </div>
                        </div>

                        <div class="cv-controls-bar">
                            <div class="cv-segmented" title="Período de análisis">
                                <button type="button" class="cv-seg-btn ${this.periodoMode === 'hoy' ? 'active' : ''}" onclick="ViasaContabilidadViasaEngine.cambiarPeriodo('hoy')">Hoy</button>
                                <button type="button" class="cv-seg-btn ${this.periodoMode === 'mes_actual' ? 'active' : ''}" onclick="ViasaContabilidadViasaEngine.cambiarPeriodo('mes_actual')">Mes Actual</button>
                                <button type="button" class="cv-seg-btn ${this.periodoMode === 'trimestre' ? 'active' : ''}" onclick="ViasaContabilidadViasaEngine.cambiarPeriodo('trimestre')">Trimestre</button>
                                <button type="button" class="cv-seg-btn ${this.periodoMode === 'anio' ? 'active' : ''}" onclick="ViasaContabilidadViasaEngine.cambiarPeriodo('anio')">Año Fiscal</button>
                                <button type="button" class="cv-seg-btn ${this.periodoMode === 'personalizado' ? 'active' : ''}" onclick="ViasaContabilidadViasaEngine.cambiarPeriodo('personalizado')">Rango</button>
                            </div>

                            ${this.periodoMode === 'personalizado' ? `
                                <div class="cv-custom-dates">
                                    <input type="date" class="cv-input-sm" value="${esc(this.periodoDesde)}" onchange="ViasaContabilidadViasaEngine.actualizarFechaPersonalizada('desde', this.value)" aria-label="Fecha desde">
                                    <span>a</span>
                                    <input type="date" class="cv-input-sm" value="${esc(this.periodoHasta)}" onchange="ViasaContabilidadViasaEngine.actualizarFechaPersonalizada('hasta', this.value)" aria-label="Fecha hasta">
                                </div>
                            ` : ''}

                            <div class="cv-segmented" title="Moneda de visualización">
                                <button type="button" class="cv-seg-btn ${this.monedaMode === 'dual' ? 'active' : ''}" onclick="ViasaContabilidadViasaEngine.cambiarMoneda('dual')">Dual Bs/USD</button>
                                <button type="button" class="cv-seg-btn ${this.monedaMode === 'bs' ? 'active' : ''}" onclick="ViasaContabilidadViasaEngine.cambiarMoneda('bs')">Bs. BCV</button>
                                <button type="button" class="cv-seg-btn ${this.monedaMode === 'usd' ? 'active' : ''}" onclick="ViasaContabilidadViasaEngine.cambiarMoneda('usd')">USD</button>
                            </div>

                            <button type="button" class="cv-btn-primary" id="cv-btn-sync-now" onclick="ViasaContabilidadViasaEngine.sincronizarAhora()">
                                <i class="fa-solid fa-arrows-rotate"></i> Sincronizar Ahora
                            </button>
                        </div>
                    </div>

                    <!-- NAVEGACIÓN 7 PESTAÑAS EN UNA SOLA LÍNEA -->
                    <nav class="cv-tabs-bar" id="cv-tabs-bar" role="tablist">
                        ${tabs.map(t => `
                            <button type="button"
                                role="tab"
                                data-cv-tab="${t.id}"
                                aria-selected="${this.activeTab === t.id ? 'true' : 'false'}"
                                class="cv-tab-btn ${this.activeTab === t.id ? 'active' : ''}"
                                onclick="ViasaContabilidadViasaEngine.cambiarTab('${t.id}')">
                                <i class="fa-solid ${t.icon}"></i>
                                <span>${esc(t.label)}</span>
                                ${t.badge ? `<span class="cv-tab-badge">${t.badge}</span>` : ''}
                            </button>
                        `).join('')}
                    </nav>

                    <!-- CONTENIDO DE LA PESTAÑA ACTIVA -->
                    <div class="cv-tab-body" id="cv-tab-body">
                        ${tabHtml}
                    </div>

                    <!-- TOOLTIP FLOTANTE PARA GRÁFICOS SVG -->
                    <div id="cv-svg-tooltip" class="cv-svg-tooltip" style="display:none;"></div>
                </div>
            `;

            this._bindChartTooltips(container);
        },

        _bindChartTooltips(root) {
            const tip = root.querySelector('#cv-svg-tooltip');
            if (!tip) return;
            root.querySelectorAll('[data-cv-tip-title]').forEach(el => {
                el.addEventListener('mouseenter', (ev) => {
                    const title = el.getAttribute('data-cv-tip-title') || '';
                    const body = el.getAttribute('data-cv-tip-body') || '';
                    tip.innerHTML = `<strong>${esc(title)}</strong><div>${esc(body)}</div>`;
                    tip.style.display = 'block';
                    this._posTooltip(tip, ev);
                });
                el.addEventListener('mousemove', (ev) => this._posTooltip(tip, ev));
                el.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
            });
        },

        _posTooltip(tip, ev) {
            const x = Math.min(window.innerWidth - 230, ev.clientX + 14);
            const y = Math.max(10, ev.clientY - 48);
            tip.style.left = `${x}px`;
            tip.style.top = `${y}px`;
        },

        // ======================================================================
        // PESTAÑA 1: DASHBOARD EJECUTIVO INTERACTIVO
        // ======================================================================
        renderTabDashboard(m) {
            const ing = this.fmtValorSplit(m.ingresosUSD, m.ingresosBs);
            const egr = this.fmtValorSplit(-m.egresosTotalesUSD, -m.egresosTotalesBs);
            const net = this.fmtValorSplit(m.resultadoNetoUSD, m.resultadoNetoBs);
            const liq = this.fmtValorSplit(m.liquidezNetaUSD);
            const isUtilidad = m.resultadoNetoUSD >= 0;
            const isLiquidoPos = m.liquidezNetaUSD >= 0;

            const csh = m.cashea;
            const fis = m.fiscal;
            const sub = m.submodulos;

            const alertas = [];
            if (sub.borradoresCount > 0) {
                alertas.push({
                    cls: 'amber',
                    icon: 'fa-file-pen',
                    text: `${sub.borradoresCount} comprobante(s) en Borrador pendientes de contabilizar`,
                    action: `ViasaContabilidadViasaEngine.verBorradores()`
                });
            }
            if (sub.descuadradosCount > 0) {
                alertas.push({
                    cls: 'red',
                    icon: 'fa-triangle-exclamation',
                    text: `${sub.descuadradosCount} asiento(s) presentan descuadre Debe vs Haber`,
                    action: `ViasaContabilidadViasaEngine.verBorradores()`
                });
            }
            if (csh.vencidasCount > 0) {
                alertas.push({
                    cls: 'red',
                    icon: 'fa-clock',
                    text: `${csh.vencidasCount} liquidación(es) CASHEA VIASA vencida(s) (>5 días en tránsito)`,
                    action: `ViasaContabilidadViasaEngine.abrirModalConciliarCashea()`
                });
            }
            if (sub.ventasSinContab + sub.casheaSinContab > 0) {
                alertas.push({
                    cls: 'amber',
                    icon: 'fa-arrows-rotate',
                    text: `${sub.ventasSinContab + sub.casheaSinContab} operación(es) POS/Cashea listas para sincronizar`,
                    action: `ViasaContabilidadViasaEngine.sincronizarAhora()`
                });
            }
            if (sub.comprasSinControl > 0) {
                alertas.push({
                    cls: 'amber',
                    icon: 'fa-receipt',
                    text: `${sub.comprasSinControl} compra(s) registrada(s) sin N.° de Control SENIAT`,
                    action: `ViasaContabilidadViasaEngine.cambiarTab('libros_iva')`
                });
            }
            if (sub.alertasDiferenciaZ > 0) {
                alertas.push({
                    cls: 'amber',
                    icon: 'fa-cash-register',
                    text: `${sub.alertasDiferenciaZ} día(s) con diferencia entre Reporte Z y POS/Cashea`,
                    action: `ViasaContabilidadViasaEngine.cambiarTab('libros_iva')`
                });
            }
            if (fis.radarSPE && fis.radarSPE.pctMax >= 70) {
                alertas.push({
                    cls: fis.radarSPE.nivel === 'err' ? 'red' : 'amber',
                    icon: 'fa-gauge-high',
                    text: `SNAT/2026/00099 (${fis.radarSPE.pctMax.toFixed(1)}%): ${fis.radarSPE.estadoTexto}`,
                    action: `ViasaContabilidadViasaEngine.irAConfigFiscal()`
                });
            }
            if (fis.contingencia && fis.contingencia.alertaBaja) {
                alertas.push({
                    cls: 'amber',
                    icon: 'fa-file-circle-exclamation',
                    text: `Talonario de contingencia SNAT/2026/00093 con ${fis.contingencia.disponibles} formato(s) disponible(s)`,
                    action: `ViasaContabilidadViasaEngine.irAConfigFiscal()`
                });
            }
            const ncuSummary = window.ViasaContabilidadNCUEngine?.obtenerResumenDashboard?.() || { total: 0, verificados: 0, pendientes: 0, observados: 0, anulados: 0, coberturaPct: 100 };
            if (ncuSummary.observados > 0) {
                alertas.push({
                    cls: 'red',
                    icon: 'fa-folder-open',
                    text: `${ncuSummary.observados} documento(s) NCU OBSERVADO(s) requieren revisión o reverso contable`,
                    action: `ViasaContabilidadViasaEngine.irANcuConFiltro('OBSERVADO')`
                });
            }

            return `
                <!-- FILA 1: KPIs MAESTROS (POSITIVOS VS NEGATIVOS) -->
                <section class="cv-kpi-grid" aria-label="KPIs Financieros">
                    <div class="cv-kpi-card cv-tone-green" onclick="ViasaContabilidadViasaEngine.cambiarTab('estados_financieros')">
                        <div class="cv-kpi-top">
                            <span class="cv-kpi-label">Ingresos Totales (+)</span>
                            <span class="cv-kpi-badge ok">POS + Cashea + Manual</span>
                        </div>
                        <div class="cv-kpi-val" id="cv-kpi-ingresos">${ing.primary}</div>
                        ${ing.secondary ? `<div class="cv-kpi-sub">${ing.secondary}</div>` : ''}
                        <div class="cv-kpi-foot">Prod. Propia ${fmtUSD(sub.prodPropiaUSD)} • Reventa ${fmtUSD(sub.reventaUSD)}</div>
                    </div>

                    <div class="cv-kpi-card cv-tone-red" onclick="ViasaContabilidadViasaEngine.cambiarTab('comprobantes')">
                        <div class="cv-kpi-top">
                            <span class="cv-kpi-label">Costos y Gastos Totales (-)</span>
                            <span class="cv-kpi-badge err">Compras + Gastos + Comis.</span>
                        </div>
                        <div class="cv-kpi-val" id="cv-kpi-egresos">${egr.primary}</div>
                        ${egr.secondary ? `<div class="cv-kpi-sub">${egr.secondary}</div>` : ''}
                        <div class="cv-kpi-foot">Costos ${fmtUSD(m.costosUSD)} • Gastos/Cashea ${fmtUSD(m.gastosUSD)}</div>
                    </div>

                    <div class="cv-kpi-card ${isUtilidad ? 'cv-tone-green' : 'cv-tone-red'}" onclick="ViasaContabilidadViasaEngine.cambiarTab('estados_financieros')">
                        <div class="cv-kpi-top">
                            <span class="cv-kpi-label">Resultado Neto del Período (+/-)</span>
                            <span class="cv-kpi-badge ${isUtilidad ? 'ok' : 'err'}">${isUtilidad ? 'Utilidad (+)' : 'Pérdida (-)'} ${m.margenNetoPct.toFixed(1)}%</span>
                        </div>
                        <div class="cv-kpi-val" id="cv-kpi-resultado">${net.primary}</div>
                        ${net.secondary ? `<div class="cv-kpi-sub">${net.secondary}</div>` : ''}
                        <div class="cv-kpi-foot">Ingresos − (Costos + Gastos) • Margen neto ${m.margenNetoPct.toFixed(1)}%</div>
                    </div>

                    <div class="cv-kpi-card ${isLiquidoPos ? 'cv-tone-green' : 'cv-tone-amber'}" onclick="ViasaContabilidadViasaEngine.cambiarTab('bancos_cierres')">
                        <div class="cv-kpi-top">
                            <span class="cv-kpi-label">Posición de Liquidez Neta (+/-)</span>
                            <span class="cv-kpi-badge ${isLiquidoPos ? 'ok' : 'warn'}">${isLiquidoPos ? 'Solvencia +' : 'Presión -'}</span>
                        </div>
                        <div class="cv-kpi-val" id="cv-kpi-liquidez">${liq.primary}</div>
                        ${liq.secondary ? `<div class="cv-kpi-sub">${liq.secondary}</div>` : ''}
                        <div class="cv-kpi-foot">Disponible/CxC ${fmtUSD(m.activoLiquidoUSD)} − Oblig. ${fmtUSD(m.pasivoCorrienteUSD)}</div>
                    </div>
                </section>

                <!-- FILA 2: RADAR CASHEA VIASA + SEMÁFORO FISCAL SENIAT -->
                <section class="cv-row2-grid">
                    <!-- IZQUIERDA: RADAR EN VIVO CASHEA VIASA -->
                    <div class="cv-panel-card cv-cashea-radar" id="cv-radar-cashea">
                        <div class="cv-panel-head">
                            <div>
                                <div class="cv-panel-eyebrow"><span class="cv-dot-live"></span> SINCRONIZACIÓN EN TIEMPO REAL • ${esc(m.rango.label.toUpperCase())}</div>
                                <h3 class="cv-panel-title">Radar en Vivo CASHEA VIASA</h3>
                            </div>
                            <span class="cv-badge-transit" id="cv-cashea-transit-count">
                                ${csh.enTransitoCount} op. en tránsito ${csh.vencidasCount > 0 ? `(${csh.vencidasCount} venc.)` : ''}
                            </span>
                        </div>

                        <div class="cv-cashea-metrics">
                            <div class="cv-metric-box">
                                <span>Vendido Cashea (${esc(m.rango.label)})</span>
                                <strong>${this.fmtValor(csh.totalVendidoUSD)}</strong>
                            </div>
                            <div class="cv-metric-box ok">
                                <span>Iniciales Cobradas (+)</span>
                                <strong>${this.fmtValor(csh.inicialesUSD)}</strong>
                            </div>
                            <div class="cv-metric-box warn" id="cv-radar-cashea-transito">
                                <span>Saldo Total en Tránsito (+)</span>
                                <strong>${this.fmtValor(csh.enTransitoUSD)}</strong>
                            </div>
                            <div class="cv-metric-box ok">
                                <span>Liquidaciones en Banco (+)</span>
                                <strong>${this.fmtValor(csh.liquidadoBancoUSD)}</strong>
                            </div>
                            <div class="cv-metric-box err">
                                <span>Comisiones Cashea (-)</span>
                                <strong>${this.fmtValor(-csh.comisionesUSD)}</strong>
                            </div>
                            <div class="cv-metric-box ${csh.difCambiarioBs >= 0 ? 'ok' : 'err'}">
                                <span>Diferencial Cambiario BCV (+/-)</span>
                                <strong>${this.fmtValor(csh.difCambiarioUSD, csh.difCambiarioBs)}</strong>
                            </div>
                        </div>

                        ${csh.enTransitoPreviasCount > 0 ? `
                            <div class="cv-cashea-prev-note" id="cv-cashea-prev-note">
                                <i class="fa-solid fa-circle-info"></i>
                                <span>Incluye <strong>${csh.enTransitoPreviasCount} operación(es) en tránsito acumuladas de períodos previos</strong> (${this.fmtValor(csh.enTransitoPreviasUSD)}) respecto al filtro "${esc(m.rango.label)}".</span>
                            </div>
                        ` : ''}

                        <div class="cv-progress-wrap">
                            <div class="cv-progress-labels">
                                <span>Recuperación de Flujo Cashea (Cobrado/Liquidado vs. En Tránsito)</span>
                                <strong>${csh.recuperacionPct.toFixed(1)}%</strong>
                            </div>
                            <div class="cv-progress-track">
                                <div class="cv-progress-fill" style="width:${Math.min(100, Math.max(0, csh.recuperacionPct))}%"></div>
                            </div>
                        </div>

                        <div class="cv-panel-actions">
                            <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadViasaEngine.verAsientosCashea()">
                                <i class="fa-solid fa-list-check"></i> Ver Asientos Cashea
                            </button>
                            <button type="button" class="cv-btn-amber" id="cv-btn-conciliar-cashea" onclick="ViasaContabilidadViasaEngine.abrirModalConciliarCashea()">
                                <i class="fa-solid fa-scale-balanced"></i> Registrar/Conciliar Liquidación
                            </button>
                            <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadViasaEngine.irAModuloCashea()">
                                <i class="fa-solid fa-arrow-up-right-from-square"></i> Ir a Módulo CASHEA VIASA
                            </button>
                        </div>
                    </div>

                    <!-- DERECHA: SEMÁFORO FISCAL Y TRIBUTARIO SENIAT -->
                    <div class="cv-panel-card" id="cv-semaforo-fiscal">
                        <div class="cv-panel-head">
                            <div>
                                <div class="cv-panel-eyebrow">CONTRIBUYENTE ORDINARIO SENIAT</div>
                                <h3 class="cv-panel-title">Cumplimiento Fiscal y Tributario</h3>
                            </div>
                            <span class="cv-pill-neutral">Forma 30 • IAE • LOTTT</span>
                        </div>

                        <div class="cv-fiscal-list">
                            <div class="cv-fiscal-item" onclick="ViasaContabilidadViasaEngine.cambiarTab('libros_iva')">
                                <div>
                                    <strong>IVA Mensual (Forma 30 — 16%)</strong>
                                    <small>Débito ${fmtUSD(fis.debitoIVAUSD)} vs. Crédito ${fmtUSD(fis.creditoIVAUSD)}</small>
                                </div>
                                <div class="cv-fiscal-val ${fis.ivaPorPagarUSD > 0 ? 'err' : 'ok'}">
                                    ${fis.ivaPorPagarUSD > 0
                                        ? `Por Pagar: ${this.fmtValor(fis.ivaPorPagarUSD)}`
                                        : `Excedente a Favor: ${this.fmtValor(fis.ivaAFavorUSD)}`}
                                </div>
                            </div>

                            <div class="cv-fiscal-item" onclick="ViasaContabilidadViasaEngine.cambiarTab('islr_seniat')">
                                <div>
                                    <strong>Retenciones ISLR (Decreto 1808)</strong>
                                    <small>Pendiente por enterar ante SENIAT</small>
                                </div>
                                <div class="cv-fiscal-val ${fis.retISLRUSD > 0 ? 'warn' : 'ok'}">
                                    ${this.fmtValor(fis.retISLRUSD)}
                                </div>
                            </div>

                            <div class="cv-fiscal-item" onclick="ViasaContabilidadViasaEngine.cambiarTab('islr_seniat')">
                                <div>
                                    <strong>Impuesto Municipal (IAE — Angostura del Orinoco)</strong>
                                    <small>Base bruta: ${fmtUSD(fis.baseIAEUSD)} (${Number(this.config.alicuotaIAEMunicipal || 1.5).toFixed(2)}%)</small>
                                </div>
                                <div class="cv-fiscal-val err">${this.fmtValor(fis.iaeEstimadoUSD)}</div>
                            </div>

                            <div class="cv-fiscal-item" onclick="ViasaContabilidadViasaEngine.cambiarTab('islr_seniat')">
                                <div>
                                    <strong>Aportes Laborales y Pensiones</strong>
                                    <small>Provisión Pensiones (${Number(this.config.alicuotaPensiones || 9)}%) + IVSS/FAOV/INCES</small>
                                </div>
                                <div class="cv-fiscal-val warn">${this.fmtValor(fis.pensiones9USD + fis.parafiscalesUSD)}</div>
                            </div>
                        </div>

                        ${fis.radarSPE ? `
                            <div class="cv-spe-radar-card ${fis.radarSPE.nivel}" id="cv-radar-spe-0099" onclick="ViasaContabilidadViasaEngine.irAConfigFiscal()">
                                <div class="cv-spe-head">
                                    <div>
                                        <strong>Monitor Umbral Contribuyente Especial (SNAT/2026/00099)</strong>
                                        <small>${esc(fis.radarSPE.region)} • UT: ${fmtBs(fis.valorUTBs || 43)} • ${esc(fis.radarSPE.monedaMayorValorNombre)}: ${fmtBs(fis.radarSPE.tasaMayorValorBCV)}</small>
                                    </div>
                                    <span class="cv-kpi-badge ${fis.radarSPE.nivel}">${fis.radarSPE.pctMax.toFixed(1)}%</span>
                                </div>
                                <div class="cv-progress-track" style="margin:6px 0;">
                                    <div class="cv-spe-fill ${fis.radarSPE.nivel}" style="width:${Math.min(100, Math.max(2, fis.radarSPE.pctMax))}%"></div>
                                </div>
                                <div class="cv-spe-foot">
                                    <span>${esc(fis.radarSPE.estadoTexto)}</span>
                                    <strong>Mes: ${fis.radarSPE.pctMensual.toFixed(1)}% (${fmtNum(fis.radarSPE.vecesMes)}/${fmtNum(fis.radarSPE.umbralMensualVeces)}x) • Año: ${fis.radarSPE.pctAnual.toFixed(1)}% (${fmtNum(fis.radarSPE.umbralAnualVeces)}x)</strong>
                                </div>
                            </div>
                        ` : ''}

                        <div class="cv-alerts-box">
                            <div class="cv-alerts-title"><i class="fa-solid fa-traffic-light"></i> Semáforo de Vencimientos y Alertas Preventivas</div>
                            ${alertas.length === 0 ? `
                                <div class="cv-alert-row ok">
                                    <i class="fa-solid fa-circle-check"></i>
                                    <span>Todo cuadrado y al día: 0 borradores pendientes, 0 descuadres y operaciones sincronizadas.</span>
                                </div>
                            ` : alertas.map(a => `
                                <button type="button" class="cv-alert-row ${a.cls}" onclick="${a.action}">
                                    <i class="fa-solid ${a.icon}"></i>
                                    <span>${esc(a.text)}</span>
                                    <i class="fa-solid fa-chevron-right cv-alert-arrow"></i>
                                </button>
                            `).join('')}
                        </div>
                    </div>
                </section>

                <!-- FILA 3: TARJETAS POR SUBMÓDULO + GRÁFICOS SVG NATIVOS -->
                <section class="cv-submodules-grid">
                    <div class="cv-sub-card" onclick="ViasaContabilidadViasaEngine.cambiarTab('comprobantes')">
                        <div class="cv-sub-head">
                            <span>Comprobantes y Partida Doble</span>
                            <span class="cv-kpi-badge ${sub.cuadradoGlobal ? 'ok' : 'err'}">${sub.cuadradoGlobal ? '✓ Cuadrado' : '⚠ Descuadre'}</span>
                        </div>
                        <div class="cv-sub-num">${sub.contabilizadosCount} <small>Contabilizados • ${sub.borradoresCount} Borradores</small></div>
                        <div class="cv-sub-detail">Debe: ${fmtUSD(sub.debePeriodoUSD)} • Haber: ${fmtUSD(sub.haberPeriodoUSD)}</div>
                    </div>

                    <div class="cv-sub-card" onclick="ViasaContabilidadViasaEngine.cambiarTab('libros_iva')">
                        <div class="cv-sub-head">
                            <span>Libros IVA (Compra / Venta)</span>
                            <span class="cv-kpi-badge neutral">16% / 0%</span>
                        </div>
                        <div class="cv-sub-num">${fmtUSD(sub.ventasExentasUSD + sub.ventasGravadasUSD)} <small>Base Ventas</small></div>
                        <div class="cv-sub-detail">Exentas (E): ${fmtUSD(sub.ventasExentasUSD)} • Gravadas (G): ${fmtUSD(sub.ventasGravadasUSD)} • Compras: ${fmtUSD(sub.comprasGravadasUSD + sub.comprasExentasUSD)}</div>
                    </div>

                    <div class="cv-sub-card" onclick="ViasaContabilidadViasaEngine.cambiarTab('bancos_cierres')">
                        <div class="cv-sub-head">
                            <span>Bancos, CxC vs. CxP y Cierres</span>
                            <span class="cv-kpi-badge ${window.ViasaContabilidadBancosCierresEngine?.obtenerEstadoPeriodo?.(localDateISO().slice(0, 7)) === 'Cerrado' ? 'err' : 'ok'}">${window.ViasaContabilidadBancosCierresEngine?.obtenerEstadoPeriodo?.(localDateISO().slice(0, 7)) === 'Cerrado' ? '🔒 Cerrado' : '✓ Mes Abierto'}</span>
                        </div>
                        <div class="cv-sub-num"><span class="cv-txt-green">+${fmtUSD(sub.cxcTotalUSD)}</span> / <span class="cv-txt-red">-${fmtUSD(sub.cxpTotalUSD)}</span></div>
                        <div class="cv-sub-detail">Bancos/Caja ${fmtUSD(m.cajaBsUSD + m.cajaDivUSD + m.bancosUSD + m.posConciliarUSD)} • Clic: Conciliación / Paquete CPC</div>
                    </div>

                    <div class="cv-sub-card" onclick="ViasaContabilidadViasaEngine.cambiarTab('estados_financieros'); ViasaContabilidadViasaEngine.cambiarEstadoSubtab('resultados');">
                        <div class="cv-sub-head">
                            <span>Estados Financieros y Rentabilidad</span>
                            <span class="cv-kpi-badge ok">Propia vs. Reventa</span>
                        </div>
                        <div class="cv-sub-num">${fmtUSD(sub.prodPropiaUSD)} <small>vs. ${fmtUSD(sub.reventaUSD)}</small></div>
                        <div class="cv-sub-detail">Ver Estado Resultados • Balance General • Flujo Efectivo</div>
                    </div>

                    <div class="cv-sub-card cv-sub-card-ncu" id="cv-dash-ncu-card" onclick="ViasaContabilidadViasaEngine.irANcuConFiltro('TODOS')">
                        <div class="cv-sub-head">
                            <span>Control Documental (NCU)</span>
                            <span class="cv-kpi-badge ${ncuSummary.observados > 0 ? 'err' : (ncuSummary.pendientes > 0 ? 'warn' : 'ok')}">${ncuSummary.coberturaPct.toFixed(0)}% verif.</span>
                        </div>
                        <div class="cv-sub-num">${ncuSummary.total} <small>NCU totales</small></div>
                        <div class="cv-ncu-mini-pills">
                            <button type="button" class="cv-kpi-badge ok" onclick="event.stopPropagation(); ViasaContabilidadViasaEngine.irANcuConFiltro('VERIFICADO')">✓ ${ncuSummary.verificados} Verif.</button>
                            <button type="button" class="cv-kpi-badge warn" onclick="event.stopPropagation(); ViasaContabilidadViasaEngine.irANcuConFiltro('PENDIENTE_SOPORTE')">⏳ ${ncuSummary.pendientes} Pend.</button>
                            <button type="button" class="cv-kpi-badge err" onclick="event.stopPropagation(); ViasaContabilidadViasaEngine.irANcuConFiltro('OBSERVADO')">⚠ ${ncuSummary.observados} Obs.</button>
                        </div>
                    </div>
                </section>

                <section class="cv-charts-grid">
                    <div class="cv-panel-card">
                        <div class="cv-panel-head">
                            <h3 class="cv-panel-title"><i class="fa-solid fa-chart-column"></i> Comparativo Ingresos (+) vs. Egresos (-) vs. Resultado Neto</h3>
                            <span class="cv-pill-neutral">USD por Fecha</span>
                        </div>
                        ${this.renderSvgIngresosVsEgresos(m.serieDiaria)}
                    </div>
                    <div class="cv-panel-card">
                        <div class="cv-panel-head">
                            <h3 class="cv-panel-title"><i class="fa-solid fa-wallet"></i> Flujo de Caja por Método de Pago</h3>
                            <span class="cv-pill-neutral">Cobros Reales</span>
                        </div>
                        ${this.renderSvgFlujoMetodos(m.flujoMetodos)}
                    </div>
                </section>
            `;
        },

        renderSvgIngresosVsEgresos(serie) {
            if (!serie || serie.length === 0) {
                return `<div class="cv-empty-box">Sin movimientos contabilizados en el rango seleccionado.</div>`;
            }
            const w = 520, h = 210, padL = 46, padR = 16, padT = 20, padB = 34;
            const plotW = w - padL - padR;
            const plotH = h - padT - padB;
            const maxVal = Math.max(10, ...serie.flatMap(s => [Math.abs(s.ingresosUSD), Math.abs(s.egresosUSD), Math.abs(s.netoUSD)]));
            const groupW = plotW / serie.length;
            const barW = Math.min(22, Math.max(8, groupW * 0.30));

            const points = [];
            const barsSvg = serie.map((s, idx) => {
                const cx = padL + idx * groupW + groupW / 2;
                const hIng = (Math.max(0, s.ingresosUSD) / maxVal) * plotH;
                const hEgr = (Math.max(0, s.egresosUSD) / maxVal) * plotH;
                const yIng = padT + plotH - hIng;
                const yEgr = padT + plotH - hEgr;
                const yNet = padT + plotH - (Math.max(0, s.netoUSD) / maxVal) * plotH;
                points.push(`${cx.toFixed(1)},${yNet.toFixed(1)}`);

                const fechaShort = fmtFechaVE(s.fecha).slice(0, 5);
                const tipBody = `Ingresos: ${fmtUSD(s.ingresosUSD)} | Egresos: ${fmtUSD(s.egresosUSD)} | Neto: ${fmtUSD(s.netoUSD)}`;
                return `
                    <g>
                        <rect x="${(cx - barW - 2).toFixed(1)}" y="${yIng.toFixed(1)}" width="${barW.toFixed(1)}" height="${hIng.toFixed(1)}" rx="3" fill="#1E7E4A"
                            data-cv-tip-title="${esc(fmtFechaVE(s.fecha))} — Ingresos" data-cv-tip-body="${esc(tipBody)}" />
                        <rect x="${(cx + 2).toFixed(1)}" y="${yEgr.toFixed(1)}" width="${barW.toFixed(1)}" height="${hEgr.toFixed(1)}" rx="3" fill="#B42318"
                            data-cv-tip-title="${esc(fmtFechaVE(s.fecha))} — Egresos" data-cv-tip-body="${esc(tipBody)}" />
                        <text x="${cx.toFixed(1)}" y="${h - 10}" text-anchor="middle" font-size="10" fill="#5A4A3A">${esc(fechaShort)}</text>
                    </g>
                `;
            }).join('');

            const dotsSvg = serie.map((s, idx) => {
                const cx = padL + idx * groupW + groupW / 2;
                const yNet = padT + plotH - (Math.max(0, s.netoUSD) / maxVal) * plotH;
                const tipBody = `Neto: ${fmtUSD(s.netoUSD)} (Ing: ${fmtUSD(s.ingresosUSD)} / Egr: ${fmtUSD(s.egresosUSD)})`;
                return `<circle cx="${cx.toFixed(1)}" cy="${yNet.toFixed(1)}" r="4" fill="#B56E09" stroke="#FFFFFF" stroke-width="1.5"
                    data-cv-tip-title="${esc(fmtFechaVE(s.fecha))} — Resultado Neto" data-cv-tip-body="${esc(tipBody)}" />`;
            }).join('');

            return `
                <div class="cv-svg-wrap">
                    <svg viewBox="0 0 ${w} ${h}" class="cv-svg-chart" role="img" aria-label="Gráfico comparativo Ingresos vs Egresos">
                        <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="#D8D1C2" stroke-width="1" />
                        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#D8D1C2" stroke-width="1" />
                        <text x="${padL - 6}" y="${padT + 8}" text-anchor="end" font-size="10" fill="#5A4A3A">${fmtUSD(maxVal)}</text>
                        <text x="${padL - 6}" y="${padT + plotH}" text-anchor="end" font-size="10" fill="#5A4A3A">$0</text>
                        ${barsSvg}
                        ${points.length > 1 ? `<polyline fill="none" stroke="#B56E09" stroke-width="2" points="${points.join(' ')}" />` : ''}
                        ${dotsSvg}
                    </svg>
                    <div class="cv-chart-legend">
                        <span><i style="background:#1E7E4A;"></i> Ingresos (+)</span>
                        <span><i style="background:#B42318;"></i> Costos/Gastos (-)</span>
                        <span><i style="background:#B56E09;"></i> Resultado Neto</span>
                    </div>
                </div>
            `;
        },

        renderSvgFlujoMetodos(metodos) {
            const total = metodos.reduce((a, m) => a + Math.max(0, m.usd), 0);
            const maxBar = Math.max(10, ...metodos.map(m => m.usd));
            const w = 520, rowH = 31, h = metodos.length * rowH + 18;

            const rows = metodos.map((m, i) => {
                const y = 10 + i * rowH;
                const barMaxW = 225;
                const bw = Math.max(4, (Math.max(0, m.usd) / maxBar) * barMaxW);
                const pct = total > 0 ? ((m.usd / total) * 100).toFixed(1) : '0.0';
                return `
                    <g data-cv-tip-title="${esc(m.label)}" data-cv-tip-body="${esc(fmtUSD(m.usd) + ' (' + pct + '% del flujo)')}">
                        <text x="6" y="${y + 15}" font-size="11.5" font-weight="600" fill="#2C180E">${esc(m.label)}</text>
                        <rect x="190" y="${y + 4}" width="${barMaxW}" height="15" rx="4" fill="#F5F2EB" />
                        <rect x="190" y="${y + 4}" width="${bw.toFixed(1)}" height="15" rx="4" fill="${m.color}" />
                        <text x="424" y="${y + 15}" font-size="11.5" font-weight="700" fill="#111111">${esc(fmtUSD(m.usd))} (${pct}%)</text>
                    </g>
                `;
            }).join('');

            return `
                <div class="cv-svg-wrap">
                    <svg viewBox="0 0 ${w} ${h}" class="cv-svg-chart" role="img" aria-label="Flujo de caja por método de pago">
                        ${rows}
                    </svg>
                </div>
            `;
        },

        // ======================================================================
        // PESTAÑA 2: COMPROBANTES CONTABLES VIASA
        // ======================================================================
        obtenerComprobantesFiltrados() {
            const rango = this.getRangoFechas();
            const f = this.filtrosComp;
            const q = String(f.texto || '').trim().toLowerCase();
            return (this.comprobantes || []).filter(c => {
                if (!this.estaEnPeriodo(c.fecha, rango)) return false;
                if (f.tipo !== 'TODOS' && c.tipo !== f.tipo) return false;
                if (f.origen !== 'TODOS' && c.sourceModule !== f.origen) return false;
                if (f.estado !== 'TODOS' && c.estado !== f.estado) return false;
                if (q) {
                    const hay = `${c.numero} ${c.descripcion} ${c.referencia} ${c.sourceModule} ${c.sourceId}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                }
                return true;
            }).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (b.numero || '').localeCompare(a.numero || ''));
        },

        renderTabComprobantes() {
            const list = this.obtenerComprobantesFiltrados();
            const totDebeUSD = round2(list.reduce((a, c) => a + (Number(c.totalDebeUSD) || 0), 0));
            const totHaberUSD = round2(list.reduce((a, c) => a + (Number(c.totalHaberUSD) || 0), 0));

            return `
                <div class="cv-panel-card">
                    <div class="cv-toolbar">
                        <div class="cv-toolbar-filters">
                            <input type="text" class="cv-input" placeholder="Buscar N.°, descripción, referencia, orden Cashea..." value="${esc(this.filtrosComp.texto)}" oninput="ViasaContabilidadViasaEngine.setFiltroComp('texto', this.value)">
                            <select class="cv-select" onchange="ViasaContabilidadViasaEngine.setFiltroComp('tipo', this.value)">
                                ${['TODOS', 'Diario', 'Ingreso', 'Egreso', 'Cashea', 'Ajuste Cambiario', 'Cierre', 'Reverso'].map(t =>
                                    `<option value="${t}" ${this.filtrosComp.tipo === t ? 'selected' : ''}>Tipo: ${t}</option>`
                                ).join('')}
                            </select>
                            <select class="cv-select" onchange="ViasaContabilidadViasaEngine.setFiltroComp('origen', this.value)">
                                ${['TODOS', 'CASHEA', 'POS', 'COMPRAS', 'CAJA', 'MANUAL'].map(o =>
                                    `<option value="${o}" ${this.filtrosComp.origen === o ? 'selected' : ''}>Origen: ${o}</option>`
                                ).join('')}
                            </select>
                            <select class="cv-select" onchange="ViasaContabilidadViasaEngine.setFiltroComp('estado', this.value)">
                                ${['TODOS', 'Contabilizado', 'Borrador', 'Reversado'].map(e =>
                                    `<option value="${e}" ${this.filtrosComp.estado === e ? 'selected' : ''}>Estado: ${e}</option>`
                                ).join('')}
                            </select>
                        </div>
                        <div class="cv-toolbar-actions">
                            <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadViasaEngine.exportarComprobantesCSV()"><i class="fa-solid fa-file-csv"></i> CSV</button>
                            <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadViasaEngine.imprimirListadoComprobantes()"><i class="fa-solid fa-print"></i> Imprimir</button>
                            <button type="button" class="cv-btn-primary" id="cv-btn-new-voucher" onclick="ViasaContabilidadViasaEngine.abrirModalComprobante()"><i class="fa-solid fa-plus"></i> Nuevo Comprobante</button>
                        </div>
                    </div>

                    <div class="cv-summary-strip">
                        <span>Mostrando <strong>${list.length}</strong> comprobante(s)</span>
                        <span>Sumatoria Debe: <strong class="cv-txt-green">${fmtUSD(totDebeUSD)}</strong></span>
                        <span>Sumatoria Haber: <strong class="cv-txt-green">${fmtUSD(totHaberUSD)}</strong></span>
                        <span>Estado Global: <strong class="${Math.abs(totDebeUSD - totHaberUSD) < 0.01 ? 'cv-txt-green' : 'cv-txt-red'}">${Math.abs(totDebeUSD - totHaberUSD) < 0.01 ? '✓ Cuadrado' : '⚠ Descuadre'}</strong></span>
                    </div>

                    <div class="cv-table-wrap">
                        <table class="cv-table" id="cv-comprobantes-table">
                            <thead>
                                <tr>
                                    <th>N.° Comprobante</th>
                                    <th>Fecha</th>
                                    <th>Tipo</th>
                                    <th>Origen</th>
                                    <th>Descripción y Referencia</th>
                                    <th class="num">Tasa BCV</th>
                                    <th class="num">Debe</th>
                                    <th class="num">Haber</th>
                                    <th>Estado</th>
                                    <th>Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${list.length === 0 ? `
                                    <tr><td colspan="10" class="cv-empty-cell">No hay comprobantes para el filtro actual.</td></tr>
                                ` : list.map(c => {
                                    const cuadrado = Math.abs(round2(c.totalDebeUSD) - round2(c.totalHaberUSD)) < 0.01;
                                    const stClass = c.estado === 'Contabilizado' ? 'ok' : (c.estado === 'Borrador' ? 'warn' : 'err');
                                    const ncuLink = window.ViasaContabilidadNCUEngine?.obtenerNCUPorComprobante?.(c) || null;
                                    const ncuObs = ncuLink && (ncuLink.estado_documental === 'OBSERVADO' || ncuLink.estado_documental === 'ANULADO_REVERSADO');
                                    return `
                                        <tr data-comp-id="${esc(c.id)}" data-source-event="${esc(c.sourceEventId || '')}" class="${ncuObs ? 'cv-row-warn' : ''}">
                                            <td><strong>${esc(c.numero)}</strong></td>
                                            <td>${fmtFechaVE(c.fecha)}</td>
                                            <td><span class="cv-pill-neutral">${esc(c.tipo)}</span></td>
                                            <td><span class="cv-origin-tag">${esc(c.sourceModule || 'MANUAL')}</span></td>
                                            <td>
                                                <div class="cv-desc-main">${esc(c.descripcion || 'Sin descripción')}</div>
                                                ${c.referencia ? `<small class="cv-desc-ref">Ref: ${esc(c.referencia)}</small>` : ''}
                                                ${ncuLink ? `<div><button type="button" class="cv-ncu-link-btn" onclick="ViasaContabilidadViasaEngine.irANcuConFiltro('TODOS', '${esc(ncuLink.ncu_id)}')"><i class="fa-solid fa-folder-open"></i> ${esc(ncuLink.ncu_id)} (${esc(ncuLink.estado_documental)})</button></div>` : ''}
                                                ${ncuObs ? `<div class="cv-ncu-comp-alert">⚠ NCU ${esc(ncuLink.ncu_id)} ${esc(ncuLink.estado_documental)}: se sugiere reverso o ajuste contable</div>` : ''}
                                            </td>
                                            <td class="num">${fmtNum(c.tasaBCV || this.getTasaBCV())}</td>
                                            <td class="num">${this.fmtValor(c.totalDebeUSD, c.totalDebeBs)}</td>
                                            <td class="num">${this.fmtValor(c.totalHaberUSD, c.totalHaberBs)}</td>
                                            <td>
                                                <span class="cv-kpi-badge ${stClass}">${esc(c.estado)}</span>
                                                ${!cuadrado ? `<span class="cv-kpi-badge err">Descuadre</span>` : ''}
                                            </td>
                                            <td class="cv-actions-cell">
                                                <button type="button" class="cv-icon-btn" title="Ver / Editar" onclick="ViasaContabilidadViasaEngine.abrirModalComprobante('${esc(c.id)}')">
                                                    <i class="fa-solid ${c.estado === 'Contabilizado' ? 'fa-eye' : 'fa-pen'}"></i>
                                                </button>
                                                ${c.estado === 'Contabilizado' && !String(c.sourceEventId || '').includes(':REVERSO:') ? `
                                                    <button type="button" class="cv-icon-btn ${ncuObs ? 'err' : 'warn'}" title="${ncuObs ? 'Sugerido por NCU Observado/Anulado: Generar Asiento de Reverso' : 'Generar Asiento de Reverso'}" onclick="ViasaContabilidadViasaEngine.reversarComprobante('${esc(c.id)}')">
                                                        <i class="fa-solid fa-rotate-left"></i>
                                                    </button>
                                                ` : ''}
                                                ${c.estado === 'Borrador' ? `
                                                    <button type="button" class="cv-icon-btn err" title="Eliminar Borrador" onclick="ViasaContabilidadViasaEngine.eliminarBorrador('${esc(c.id)}')">
                                                        <i class="fa-solid fa-trash"></i>
                                                    </button>
                                                ` : ''}
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        },

        setFiltroComp(k, v) {
            this.filtrosComp[k] = v;
            this.render();
        },

        abrirModalComprobante(compId = null) {
            const tasaDefault = this.getTasaBCV();
            if (compId) {
                const found = this.comprobantes.find(c => c.id === compId);
                if (!found) return;
                this._draftComp = JSON.parse(JSON.stringify(found));
            } else {
                this._draftComp = {
                    id: 'CMP-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                    numero: this.generarNumeroCorrelativo(),
                    fecha: localDateISO(),
                    tipo: 'Diario',
                    estado: 'Borrador',
                    tasaBCV: tasaDefault,
                    descripcion: '',
                    referencia: '',
                    sourceModule: 'MANUAL',
                    sourceId: '',
                    sourceEventId: '',
                    lineas: [
                        { cuentaCodigo: '', cuentaNombre: '', descripcion: '', debeUSD: 0, haberUSD: 0, debeBs: 0, haberBs: 0 },
                        { cuentaCodigo: '', cuentaNombre: '', descripcion: '', debeUSD: 0, haberUSD: 0, debeBs: 0, haberBs: 0 }
                    ]
                };
            }
            this._renderModalComprobante();
        },

        _renderModalComprobante() {
            const existing = document.getElementById('cv-voucher-modal');
            if (existing) existing.remove();

            const c = this._draftComp;
            if (!c) return;
            const soloLectura = c.estado === 'Contabilizado' || c.estado === 'Reversado';
            const cuentasMov = this.cuentas.filter(x => x.aceptaMovimiento && x.activa !== false);

            const modal = document.createElement('div');
            modal.id = 'cv-voucher-modal';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" role="dialog" aria-modal="true" aria-label="Editor de Comprobante Contable">
                    <div class="cv-modal-head">
                        <div>
                            <h3 class="cv-modal-title">
                                <i class="fa-solid fa-file-invoice"></i>
                                ${soloLectura ? 'Detalle de Comprobante Contabilizado' : 'Comprobante Contable VIASA'}
                                <span class="cv-pill-neutral">${esc(c.numero)}</span>
                            </h3>
                            <div class="cv-modal-sub">Guardado libre en Borrador • Partida doble estricta (Debe = Haber) requerida únicamente para Contabilizar</div>
                        </div>
                        <button type="button" class="cv-modal-close" onclick="ViasaContabilidadViasaEngine.cerrarModalComprobante()">&times;</button>
                    </div>

                    <div class="cv-modal-body">
                        <div class="cv-form-grid">
                            <div>
                                <label class="cv-lbl">Fecha</label>
                                <input type="date" id="cv-comp-fecha" class="cv-input" value="${esc(normalizeFecha(c.fecha))}" ${soloLectura ? 'disabled' : ''}>
                            </div>
                            <div>
                                <label class="cv-lbl">Tipo de Comprobante</label>
                                <select id="cv-comp-tipo" class="cv-select" ${soloLectura ? 'disabled' : ''}>
                                    ${['Diario', 'Ingreso', 'Egreso', 'Cashea', 'Ajuste Cambiario', 'Cierre'].map(t =>
                                        `<option value="${t}" ${c.tipo === t ? 'selected' : ''}>${t}</option>`
                                    ).join('')}
                                </select>
                            </div>
                            <div>
                                <label class="cv-lbl">Tasa BCV Congelada (Bs/USD)</label>
                                <input type="number" step="0.01" id="cv-comp-tasa" class="cv-input" value="${Number(c.tasaBCV || this.getTasaBCV()).toFixed(2)}" ${soloLectura ? 'disabled' : ''} oninput="ViasaContabilidadViasaEngine.recalcularLineasModal()">
                            </div>
                            <div>
                                <label class="cv-lbl">Referencia / Factura / Orden</label>
                                <input type="text" id="cv-comp-ref" class="cv-input" placeholder="Ej: FAC-001055 / CSH-901" value="${esc(c.referencia || '')}" ${soloLectura ? 'disabled' : ''}>
                            </div>
                        </div>

                        <div style="margin-top:10px;">
                            <label class="cv-lbl">Descripción / Concepto del Asiento</label>
                            <input type="text" id="cv-comp-desc" class="cv-input" style="width:100%;" placeholder="Ej: Registro de compra, ajuste o movimiento operativo..." value="${esc(c.descripcion || '')}" ${soloLectura ? 'disabled' : ''}>
                        </div>

                        <datalist id="cv-cuentas-datalist">
                            ${cuentasMov.map(a => `<option value="${esc(a.codigo)}">${esc(a.codigo)} — ${esc(a.nombre)}</option>`).join('')}
                        </datalist>

                        <div class="cv-lines-header">
                            <strong>Líneas del Comprobante (Tab / Enter para agilizar captura)</strong>
                            ${!soloLectura ? `<button type="button" class="cv-btn-outline" onclick="ViasaContabilidadViasaEngine.agregarLineaModal()"><i class="fa-solid fa-plus"></i> Agregar Línea</button>` : ''}
                        </div>

                        <div class="cv-table-wrap">
                            <table class="cv-table cv-lines-table">
                                <thead>
                                    <tr>
                                        <th style="width:28%;">Cuenta Contable</th>
                                        <th style="width:24%;">Detalle / Referencia</th>
                                        <th class="num" style="width:13%;">Debe (USD)</th>
                                        <th class="num" style="width:13%;">Haber (USD)</th>
                                        <th class="num" style="width:17%;">Equivalente (Bs.)</th>
                                        ${!soloLectura ? '<th style="width:5%;"></th>' : ''}
                                    </tr>
                                </thead>
                                <tbody id="cv-comp-lines-body">
                                    ${(c.lineas || []).map((ln, idx) => this._renderFilaLineaModal(ln, idx, soloLectura)).join('')}
                                </tbody>
                            </table>
                        </div>

                        <div id="cv-comp-alert-box" class="cv-inline-alert" style="display:none;"></div>

                        <div class="cv-totals-bar" id="cv-comp-totals-bar"></div>
                    </div>

                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadViasaEngine.cerrarModalComprobante()">Cerrar</button>
                        ${!soloLectura ? `
                            <button type="button" class="cv-btn-amber" id="cv-btn-save-draft" onclick="ViasaContabilidadViasaEngine.guardarModalComprobante('Borrador')">
                                <i class="fa-solid fa-floppy-disk"></i> Guardar Borrador
                            </button>
                            <button type="button" class="cv-btn-primary" id="cv-btn-post-voucher" onclick="ViasaContabilidadViasaEngine.guardarModalComprobante('Contabilizado')">
                                <i class="fa-solid fa-check-double"></i> Contabilizar Comprobante
                            </button>
                        ` : ''}
                    </div>
                </div>
            `;

            document.body.appendChild(modal);
            this.recalcularLineasModal();
        },

        _renderFilaLineaModal(ln, idx, soloLectura) {
            const tasa = Number(this._draftComp?.tasaBCV) || this.getTasaBCV();
            const dU = round2(ln.debeUSD || 0);
            const hU = round2(ln.haberUSD || 0);
            const eqBs = dU > 0 ? round2(ln.debeBs ?? dU * tasa) : round2(ln.haberBs ?? hU * tasa);
            const cta = this.buscarCuenta(ln.cuentaCodigo);
            const ctaName = cta ? cta.nombre : (ln.cuentaNombre || '');

            return `
                <tr data-line-idx="${idx}">
                    <td>
                        <input type="text" list="cv-cuentas-datalist" class="cv-input cv-line-acc" data-field="cuentaCodigo"
                            value="${esc(ln.cuentaCodigo || '')}" placeholder="Código o nombre..."
                            ${soloLectura ? 'disabled' : ''}
                            oninput="ViasaContabilidadViasaEngine.actualizarLineaModal(${idx}, 'cuentaCodigo', this.value)">
                        <div class="cv-line-acc-name" id="cv-line-name-${idx}">${esc(ctaName)}</div>
                    </td>
                    <td>
                        <input type="text" class="cv-input cv-line-desc" data-field="descripcion"
                            value="${esc(ln.descripcion || '')}" placeholder="Concepto línea"
                            ${soloLectura ? 'disabled' : ''}
                            oninput="ViasaContabilidadViasaEngine.actualizarLineaModal(${idx}, 'descripcion', this.value)">
                    </td>
                    <td>
                        <input type="number" step="0.01" min="0" class="cv-input num cv-line-debe" data-field="debeUSD"
                            value="${dU ? dU.toFixed(2) : ''}" placeholder="0.00"
                            ${soloLectura ? 'disabled' : ''}
                            oninput="ViasaContabilidadViasaEngine.actualizarLineaModal(${idx}, 'debeUSD', this.value)">
                    </td>
                    <td>
                        <input type="number" step="0.01" min="0" class="cv-input num cv-line-haber" data-field="haberUSD"
                            value="${hU ? hU.toFixed(2) : ''}" placeholder="0.00"
                            ${soloLectura ? 'disabled' : ''}
                            oninput="ViasaContabilidadViasaEngine.actualizarLineaModal(${idx}, 'haberUSD', this.value)"
                            onkeydown="if(event.key==='Enter'){ event.preventDefault(); ViasaContabilidadViasaEngine.handleEnterEnUltimaLinea(${idx}); }">
                    </td>
                    <td class="num" id="cv-line-bs-${idx}">${fmtBs(eqBs)}</td>
                    ${!soloLectura ? `
                        <td>
                            <button type="button" class="cv-icon-btn err" title="Quitar línea" onclick="ViasaContabilidadViasaEngine.quitarLineaModal(${idx})">&times;</button>
                        </td>
                    ` : ''}
                </tr>
            `;
        },

        actualizarLineaModal(idx, field, val) {
            if (!this._draftComp || !this._draftComp.lineas[idx]) return;
            const ln = this._draftComp.lineas[idx];
            if (field === 'cuentaCodigo') {
                const cta = this.buscarCuenta(val);
                ln.cuentaCodigo = cta ? cta.codigo : String(val || '').trim();
                ln.cuentaNombre = cta ? cta.nombre : '';
                const nameEl = document.getElementById(`cv-line-name-${idx}`);
                if (nameEl) nameEl.textContent = ln.cuentaNombre || (ln.cuentaCodigo ? 'Cuenta no encontrada en Plan' : '');
            } else if (field === 'descripcion') {
                ln.descripcion = val;
            } else if (field === 'debeUSD') {
                ln.debeUSD = round2(Math.max(0, Number(val) || 0));
                if (ln.debeUSD > 0) ln.haberUSD = 0;
                const tasa = Number(document.getElementById('cv-comp-tasa')?.value) || this.getTasaBCV();
                ln.debeBs = round2(ln.debeUSD * tasa);
                ln.haberBs = 0;
                const row = document.querySelector(`#cv-comp-lines-body tr[data-line-idx="${idx}"]`);
                const habInp = row?.querySelector('.cv-line-haber');
                if (habInp && ln.debeUSD > 0) habInp.value = '';
            } else if (field === 'haberUSD') {
                ln.haberUSD = round2(Math.max(0, Number(val) || 0));
                if (ln.haberUSD > 0) ln.debeUSD = 0;
                const tasa = Number(document.getElementById('cv-comp-tasa')?.value) || this.getTasaBCV();
                ln.haberBs = round2(ln.haberUSD * tasa);
                ln.debeBs = 0;
                const row = document.querySelector(`#cv-comp-lines-body tr[data-line-idx="${idx}"]`);
                const debInp = row?.querySelector('.cv-line-debe');
                if (debInp && ln.haberUSD > 0) debInp.value = '';
            }
            this.recalcularLineasModal();
        },

        agregarLineaModal() {
            if (!this._draftComp) return;
            this._syncCamposHeaderDraft();
            this._draftComp.lineas.push({ cuentaCodigo: '', cuentaNombre: '', descripcion: '', debeUSD: 0, haberUSD: 0, debeBs: 0, haberBs: 0 });
            const tbody = document.getElementById('cv-comp-lines-body');
            if (tbody) {
                tbody.innerHTML = this._draftComp.lineas.map((ln, idx) => this._renderFilaLineaModal(ln, idx, false)).join('');
                const lastAcc = tbody.querySelector(`tr[data-line-idx="${this._draftComp.lineas.length - 1}"] .cv-line-acc`);
                if (lastAcc) lastAcc.focus();
            }
            this.recalcularLineasModal();
        },

        handleEnterEnUltimaLinea(idx) {
            if (!this._draftComp) return;
            if (idx === this._draftComp.lineas.length - 1) {
                this.agregarLineaModal();
            }
        },

        quitarLineaModal(idx) {
            if (!this._draftComp || this._draftComp.lineas.length <= 1) return;
            this._syncCamposHeaderDraft();
            this._draftComp.lineas.splice(idx, 1);
            const tbody = document.getElementById('cv-comp-lines-body');
            if (tbody) {
                tbody.innerHTML = this._draftComp.lineas.map((ln, i) => this._renderFilaLineaModal(ln, i, false)).join('');
            }
            this.recalcularLineasModal();
        },

        _syncCamposHeaderDraft() {
            if (!this._draftComp) return;
            const f = document.getElementById('cv-comp-fecha')?.value;
            const t = document.getElementById('cv-comp-tipo')?.value;
            const tasa = Number(document.getElementById('cv-comp-tasa')?.value);
            const ref = document.getElementById('cv-comp-ref')?.value;
            const desc = document.getElementById('cv-comp-desc')?.value;
            if (f) this._draftComp.fecha = f;
            if (t) this._draftComp.tipo = t;
            if (tasa > 0) this._draftComp.tasaBCV = tasa;
            if (ref !== undefined) this._draftComp.referencia = ref.trim();
            if (desc !== undefined) this._draftComp.descripcion = desc.trim();
        },

        recalcularLineasModal() {
            const c = this._draftComp;
            if (!c) return;
            const tasaInput = Number(document.getElementById('cv-comp-tasa')?.value);
            const tasa = tasaInput > 0 ? tasaInput : (Number(c.tasaBCV) || this.getTasaBCV());
            c.tasaBCV = tasa;

            let dU = 0, hU = 0, dB = 0, hB = 0;
            c.lineas.forEach((ln, idx) => {
                const du = round2(ln.debeUSD || 0);
                const hu = round2(ln.haberUSD || 0);
                const db = ln.debeBs !== undefined && c.estado === 'Contabilizado' ? round2(ln.debeBs) : round2(du * tasa);
                const hb = ln.haberBs !== undefined && c.estado === 'Contabilizado' ? round2(ln.haberBs) : round2(hu * tasa);
                if (c.estado !== 'Contabilizado') {
                    ln.debeBs = db;
                    ln.haberBs = hb;
                }
                dU = round2(dU + du);
                hU = round2(hU + hu);
                dB = round2(dB + db);
                hB = round2(hB + hb);
                const bsCell = document.getElementById(`cv-line-bs-${idx}`);
                if (bsCell) bsCell.textContent = fmtBs(du > 0 ? db : hb);
            });

            c.totalDebeUSD = dU;
            c.totalHaberUSD = hU;
            c.totalDebeBs = dB;
            c.totalHaberBs = hB;

            const diffUSD = round2(dU - hU);
            const diffBs = round2(dB - hB);
            const cuadrado = dU > 0 && Math.abs(diffUSD) < 0.005 && Math.abs(diffBs) < 0.02;

            const bar = document.getElementById('cv-comp-totals-bar');
            if (bar) {
                bar.innerHTML = `
                    <div>Total Debe: <strong>${fmtUSD(dU)}</strong> <small>(${fmtBs(dB)})</small></div>
                    <div>Total Haber: <strong>${fmtUSD(hU)}</strong> <small>(${fmtBs(hB)})</small></div>
                    <div class="${cuadrado ? 'cv-txt-green' : 'cv-txt-red'}">
                        ${cuadrado ? '✓ Cuadrado exacto (0,00)' : `⚠ Diferencia: ${fmtUSD(diffUSD)} (${fmtBs(diffBs)})`}
                    </div>
                `;
            }
        },

        async guardarModalComprobante(estadoDestino) {
            if (!this._draftComp) return;
            this._syncCamposHeaderDraft();
            this.recalcularLineasModal();

            const c = this._draftComp;
            const alertBox = document.getElementById('cv-comp-alert-box');
            const showErr = (msg) => {
                if (alertBox) {
                    alertBox.style.display = 'block';
                    alertBox.textContent = msg;
                }
            };

            const fechaComp = normalizeFecha(c.fecha);
            if (window.ViasaContabilidadBancosCierresEngine?.esPeriodoCerrado?.(fechaComp)) {
                showErr(`🔒 Período bloqueado: el mes ${fechaComp.slice(0, 7)} se encuentra CERRADO. Solo un usuario MASTER SENIOR puede reabrirlo desde Bancos y Cierres.`);
                return;
            }

            if (estadoDestino === 'Contabilizado') {
                const lineasValidas = (c.lineas || []).filter(ln => (round2(ln.debeUSD) > 0 || round2(ln.haberUSD) > 0 || round2(ln.debeBs) > 0 || round2(ln.haberBs) > 0));
                if (lineasValidas.length < 2) {
                    showErr('Partida Doble requerida: ingresa al menos 2 líneas válidas (Debe y Haber) para contabilizar.');
                    return;
                }
                const cuentasInvalidas = lineasValidas.filter(ln => !this.buscarCuenta(ln.cuentaCodigo)?.aceptaMovimiento);
                if (cuentasInvalidas.length > 0) {
                    showErr(`Cuenta contable inválida o de título en línea: ${cuentasInvalidas.map(x => x.cuentaCodigo || '(vacía)').join(', ')}. Selecciona cuentas de movimiento.`);
                    return;
                }
                const diffUSD = round2(c.totalDebeUSD - c.totalHaberUSD);
                const diffBs = round2(c.totalDebeBs - c.totalHaberBs);
                if (Math.abs(diffUSD) >= 0.005 || Math.abs(diffBs) >= 0.02 || c.totalDebeUSD <= 0) {
                    showErr(`Descuadre de Partida Doble: Debe (${fmtUSD(c.totalDebeUSD)}) y Haber (${fmtUSD(c.totalHaberUSD)}) deben ser iguales (Diferencia: ${fmtUSD(diffUSD)}). Puedes guardar como Borrador mientras terminas de cuadrarlo.`);
                    return;
                }
                c.lineas = lineasValidas;
            }

            c.estado = estadoDestino;
            c.updatedAt = new Date().toISOString();
            const user = window.ViasaAuth?.getCurrentUser?.() || window.ViasaApp?.currentUser;
            c.usuario = user?.nombreCompleto || user?.username || 'Operador';

            const idx = this.comprobantes.findIndex(x => x.id === c.id);
            if (idx >= 0) this.comprobantes[idx] = c;
            else this.comprobantes.unshift(c);

            await this.persistirComprobantes();
            await this.registrarBitacora(estadoDestino === 'Contabilizado' ? 'CONTABILIZAR' : 'BORRADOR', 'Comprobante', c.numero, `${c.descripcion || c.tipo} (${fmtUSD(c.totalDebeUSD)})`);
            if (estadoDestino === 'Contabilizado' && window.ViasaContabilidadNCUEngine?.upsertDesdeComprobante) {
                window.ViasaContabilidadNCUEngine.upsertDesdeComprobante(c);
            }

            this.cerrarModalComprobante();
            this.render();
            window.ViasaApp?.mostrarNotificacionToast?.(
                estadoDestino === 'Contabilizado'
                    ? `✅ Comprobante ${c.numero} contabilizado correctamente (${fmtUSD(c.totalDebeUSD)}).`
                    : `💾 Borrador ${c.numero} guardado sin bloqueos.`,
                'success'
            );
        },

        cerrarModalComprobante() {
            const m = document.getElementById('cv-voucher-modal');
            if (m) m.remove();
            this._draftComp = null;
        },

        async reversarComprobante(compId) {
            const orig = this.comprobantes.find(c => c.id === compId);
            if (!orig || orig.estado !== 'Contabilizado') return;
            if (window.ViasaContabilidadBancosCierresEngine?.esPeriodoCerrado?.(orig.fecha)) {
                window.ViasaApp?.mostrarNotificacionToast?.(`🔒 El período ${normalizeFecha(orig.fecha).slice(0, 7)} está cerrado y bloqueado.`, 'warning');
                return;
            }
            const revEventId = orig.sourceEventId ? `${orig.sourceEventId}:REVERSO:${Date.now()}` : `MANUAL:REVERSO:${orig.id}:${Date.now()}`;
            const rev = {
                id: 'CMP-REV-' + Date.now(),
                numero: this.generarNumeroCorrelativo(),
                fecha: localDateISO(),
                tipo: 'Reverso',
                estado: 'Contabilizado',
                tasaBCV: orig.tasaBCV || this.getTasaBCV(),
                descripcion: `Reverso contable de ${orig.numero} — ${orig.descripcion || ''}`.trim(),
                referencia: orig.numero,
                sourceModule: orig.sourceModule || 'MANUAL',
                sourceId: orig.sourceId || orig.id,
                sourceEventId: revEventId,
                lineas: (orig.lineas || []).map(ln => ({
                    cuentaCodigo: ln.cuentaCodigo,
                    cuentaNombre: ln.cuentaNombre,
                    descripcion: `Reverso: ${ln.descripcion || orig.numero}`,
                    debeUSD: round2(ln.haberUSD || 0),
                    haberUSD: round2(ln.debeUSD || 0),
                    debeBs: round2(ln.haberBs || 0),
                    haberBs: round2(ln.debeBs || 0)
                })),
                totalDebeUSD: round2(orig.totalHaberUSD),
                totalHaberUSD: round2(orig.totalDebeUSD),
                totalDebeBs: round2(orig.totalHaberBs),
                totalHaberBs: round2(orig.totalDebeBs),
                updatedAt: new Date().toISOString()
            };
            orig.estado = 'Reversado';
            this.comprobantes.unshift(rev);
            await this.persistirComprobantes();
            await this.registrarBitacora('REVERSAR', 'Comprobante', orig.numero, `Generado reverso ${rev.numero}`);
            this.render();
            window.ViasaApp?.mostrarNotificacionToast?.(`🔄 Asiento de reverso ${rev.numero} generado para ${orig.numero}.`, 'info');
        },

        async eliminarBorrador(compId) {
            const idx = this.comprobantes.findIndex(c => c.id === compId && c.estado === 'Borrador');
            if (idx < 0) return;
            if (window.ViasaContabilidadBancosCierresEngine?.esPeriodoCerrado?.(this.comprobantes[idx].fecha)) {
                window.ViasaApp?.mostrarNotificacionToast?.(`🔒 No se pueden eliminar borradores de un período cerrado.`, 'warning');
                return;
            }
            const removed = this.comprobantes.splice(idx, 1)[0];
            await this.persistirComprobantes();
            await this.registrarBitacora('ELIMINAR_BORRADOR', 'Comprobante', removed.numero, removed.descripcion || '');
            this.render();
        },

        // ======================================================================
        // CONCILIADOR RÁPIDO CASHEA DESDE CONTABILIDAD VIASA (BIDIRECCIONAL)
        // ======================================================================
        abrirModalConciliarCashea() {
            const csh = window.ViasaCasheaEngine;
            if (!csh) {
                window.ViasaApp?.mostrarNotificacionToast?.('Módulo CASHEA VIASA no está cargado en esta vista.', 'warning');
                return;
            }
            if (!csh.initialized && typeof csh.init === 'function') csh.init();
            const pendientes = (csh.operaciones || []).filter(o => o && o.estado !== 'liquidado' && o.estado !== 'anulado');
            this._concilModalSelected = new Set(pendientes.slice(0, 1).map(o => o.id));
            this._renderModalConciliarCashea(pendientes);
        },

        _renderModalConciliarCashea(pendientes) {
            const old = document.getElementById('cv-cashea-concil-modal');
            if (old) old.remove();

            const csh = window.ViasaCasheaEngine;
            const tasaActual = this.getTasaBCV();
            const comPorc = round2(csh?.config?.comisionPorcentaje ?? 6.0);
            const selOps = pendientes.filter(o => this._concilModalSelected.has(o.id));
            const brutoUSD = round2(selOps.reduce((a, o) => a + (Number(o.saldoFinanciadoUSD) || 0), 0));
            const comisUSD = round2(brutoUSD * (comPorc / 100));
            const netoUSD = round2(brutoUSD - comisUSD);

            const modal = document.createElement('div');
            modal.id = 'cv-cashea-concil-modal';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:780px;" role="dialog" aria-modal="true" aria-label="Conciliar Liquidación CASHEA VIASA">
                    <div class="cv-modal-head">
                        <div>
                            <h3 class="cv-modal-title"><i class="fa-solid fa-scale-balanced"></i> Conciliar Liquidación CASHEA VIASA → Bancos</h3>
                            <div class="cv-modal-sub">Actualiza bidireccionalmente CASHEA VIASA y genera el asiento contable de Banco, Comisión 6% y Diferencial Cambiario BCV</div>
                        </div>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-cashea-concil-modal')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-form-grid" style="grid-template-columns: repeat(3, 1fr);">
                            <div>
                                <label class="cv-lbl">Referencia Bancaria</label>
                                <input type="text" id="cv-csh-ref" class="cv-input" placeholder="Ej: BNC-2026-99104">
                            </div>
                            <div>
                                <label class="cv-lbl">Monto Real Recibido en Banco (USD)</label>
                                <input type="number" step="0.01" id="cv-csh-monto" class="cv-input" value="${netoUSD > 0 ? netoUSD.toFixed(2) : ''}">
                            </div>
                            <div>
                                <label class="cv-lbl">Tasa BCV Liquidación (Bs/USD)</label>
                                <input type="number" step="0.01" id="cv-csh-tasa" class="cv-input" value="${tasaActual.toFixed(2)}">
                            </div>
                        </div>

                        <div class="cv-summary-strip" style="margin-top:10px;">
                            <span>Seleccionadas: <strong>${selOps.length} de ${pendientes.length}</strong></span>
                            <span>Saldo Bruto: <strong>${fmtUSD(brutoUSD)}</strong></span>
                            <span>Comisión (${comPorc.toFixed(1)}%): <strong class="cv-txt-red">-${fmtUSD(comisUSD)}</strong></span>
                            <span>Neto Esperado: <strong class="cv-txt-green">${fmtUSD(netoUSD)}</strong></span>
                        </div>

                        <div class="cv-table-wrap" style="max-height:240px; overflow:auto;">
                            <table class="cv-table">
                                <thead>
                                    <tr>
                                        <th style="width:34px;">Sel</th>
                                        <th>Orden Cashea</th>
                                        <th>Factura</th>
                                        <th>Cliente</th>
                                        <th class="num">Saldo Tránsito</th>
                                        <th class="num">Neto Banco</th>
                                        <th class="num">Tasa Orig.</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${pendientes.length === 0 ? `
                                        <tr><td colspan="7" class="cv-empty-cell">No hay operaciones CASHEA pendientes en tránsito.</td></tr>
                                    ` : pendientes.map(op => `
                                        <tr>
                                            <td><input type="checkbox" ${this._concilModalSelected.has(op.id) ? 'checked' : ''} onchange="ViasaContabilidadViasaEngine.toggleSelConcilCashea('${esc(op.id)}')"></td>
                                            <td><strong>${esc(op.codigoOrdenCashea)}</strong></td>
                                            <td>#${esc(op.numeroFactura)}</td>
                                            <td>${esc(op.clienteNombre)}</td>
                                            <td class="num">${fmtUSD(op.saldoFinanciadoUSD)}</td>
                                            <td class="num cv-txt-green">${fmtUSD(op.netoARecibirUSD)}</td>
                                            <td class="num">${fmtNum(op.tasaBCV || tasaActual)}</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="document.getElementById('cv-cashea-concil-modal')?.remove()">Cancelar</button>
                        <button type="button" class="cv-btn-primary" id="cv-csh-confirm-concil" onclick="ViasaContabilidadViasaEngine.confirmarConciliacionCashea()">
                            <i class="fa-solid fa-check-double"></i> Confirmar Liquidación y Contabilizar
                        </button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        toggleSelConcilCashea(opId) {
            if (this._concilModalSelected.has(opId)) this._concilModalSelected.delete(opId);
            else this._concilModalSelected.add(opId);
            const pendientes = (window.ViasaCasheaEngine?.operaciones || []).filter(o => o && o.estado !== 'liquidado' && o.estado !== 'anulado');
            this._renderModalConciliarCashea(pendientes);
        },

        async confirmarConciliacionCashea() {
            const csh = window.ViasaCasheaEngine;
            if (!csh || typeof csh.conciliarOperacionesDesdeContabilidad !== 'function') return;
            const opIds = Array.from(this._concilModalSelected);
            const referenciaBancaria = String(document.getElementById('cv-csh-ref')?.value || '').trim() || ('BNC-' + Date.now());
            const montoRealTransferidoUSD = Number(document.getElementById('cv-csh-monto')?.value || 0);
            const tasaBCVLiquidacion = Number(document.getElementById('cv-csh-tasa')?.value || this.getTasaBCV()) || this.getTasaBCV();

            const res = await csh.conciliarOperacionesDesdeContabilidad({
                opIds,
                referenciaBancaria,
                montoRealTransferidoUSD,
                tasaBCVLiquidacion
            });
            if (res && res.ok) {
                document.getElementById('cv-cashea-concil-modal')?.remove();
                this.render();
            }
        },

        // ======================================================================
        // PESTAÑA 3: PLAN DE CUENTAS (100% EDITABLE SIN REQUIRED)
        // ======================================================================
        renderTabPlanCuentas(m) {
            const q = String(this.filtroPlanTexto || '').trim().toLowerCase();
            const g = this.filtroPlanGrupo;
            const filtradas = (this.cuentas || []).filter(c => {
                if (g !== 'TODOS' && c.grupo !== g) return false;
                if (q && !`${c.codigo} ${c.nombre}`.toLowerCase().includes(q)) return false;
                return true;
            });

            const movCount = this.cuentas.filter(c => c.aceptaMovimiento).length;

            return `
                <div class="cv-panel-card">
                    <div class="cv-toolbar">
                        <div class="cv-toolbar-filters">
                            <input type="text" class="cv-input" placeholder="Buscar cuenta por código o nombre..." value="${esc(this.filtroPlanTexto)}" oninput="ViasaContabilidadViasaEngine.setFiltroPlan('texto', this.value)">
                            <select class="cv-select" onchange="ViasaContabilidadViasaEngine.setFiltroPlan('grupo', this.value)">
                                <option value="TODOS" ${g === 'TODOS' ? 'selected' : ''}>Todos los Grupos (1–6)</option>
                                ${Object.entries(GRUPO_LABELS).map(([k, lbl]) =>
                                    `<option value="${k}" ${g === k ? 'selected' : ''}>${k} — ${lbl}</option>`
                                ).join('')}
                            </select>
                        </div>
                        <div class="cv-toolbar-actions">
                            <span class="cv-pill-neutral">${this.cuentas.length} Cuentas (${movCount} de movimiento)</span>
                            <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadViasaEngine.exportarPlanCSV()"><i class="fa-solid fa-file-csv"></i> CSV</button>
                            <button type="button" class="cv-btn-primary" onclick="ViasaContabilidadViasaEngine.abrirModalCuenta()"><i class="fa-solid fa-plus"></i> Nueva Cuenta</button>
                        </div>
                    </div>

                    <div class="cv-table-wrap">
                        <table class="cv-table" id="cv-plan-cuentas-table">
                            <thead>
                                <tr>
                                    <th>Código</th>
                                    <th>Nombre de la Cuenta</th>
                                    <th>Grupo</th>
                                    <th>Naturaleza</th>
                                    <th>Tipo</th>
                                    <th class="num">Saldo Actual</th>
                                    <th>Estado</th>
                                    <th>Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${filtradas.map(c => {
                                    const s = m.saldosAcumulados.get(c.codigo) || { saldoUSD: 0, saldoBs: 0 };
                                    const indentPx = Math.max(0, (c.nivel - 1) * 14);
                                    return `
                                        <tr class="${c.aceptaMovimiento ? '' : 'cv-row-title-acc'}">
                                            <td><strong>${esc(c.codigo)}</strong></td>
                                            <td style="padding-left:${12 + indentPx}px;">${esc(c.nombre)}</td>
                                            <td>${esc(GRUPO_LABELS[c.grupo] || c.grupo)}</td>
                                            <td>${esc(c.naturaleza)}</td>
                                            <td><span class="cv-pill-neutral">${c.aceptaMovimiento ? 'Movimiento' : 'Título'}</span></td>
                                            <td class="num">${c.aceptaMovimiento ? this.fmtValor(s.saldoUSD, s.saldoBs) : '—'}</td>
                                            <td><span class="cv-kpi-badge ${c.activa !== false ? 'ok' : 'err'}">${c.activa !== false ? 'Activa' : 'Inactiva'}</span></td>
                                            <td>
                                                <button type="button" class="cv-icon-btn" title="Editar cuenta" onclick="ViasaContabilidadViasaEngine.abrirModalCuenta('${esc(c.codigo)}')">
                                                    <i class="fa-solid fa-pen"></i>
                                                </button>
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        },

        setFiltroPlan(campo, val) {
            if (campo === 'texto') this.filtroPlanTexto = val;
            if (campo === 'grupo') this.filtroPlanGrupo = val;
            this.render();
        },

        abrirModalCuenta(codigo = null) {
            const old = document.getElementById('cv-account-modal');
            if (old) old.remove();
            const found = codigo ? this.cuentas.find(c => c.codigo === codigo) : null;
            const d = found ? { ...found, isEdit: true } : {
                id: 'CTA-NEW-' + Date.now(),
                codigo: '',
                nombre: '',
                grupo: '6',
                naturaleza: 'Deudora',
                aceptaMovimiento: true,
                activa: true,
                isEdit: false
            };
            this._modalAccountDraft = d;

            const modal = document.createElement('div');
            modal.id = 'cv-account-modal';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:520px;" role="dialog" aria-modal="true" aria-label="Cuenta Contable">
                    <div class="cv-modal-head">
                        <h3 class="cv-modal-title"><i class="fa-solid fa-sitemap"></i> ${d.isEdit ? 'Editar Cuenta Contable' : 'Nueva Cuenta Contable'}</h3>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-account-modal')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-form-grid" style="grid-template-columns: 1fr 1fr;">
                            <div>
                                <label class="cv-lbl">Código Jerárquico</label>
                                <input type="text" id="cv-cta-codigo" class="cv-input" placeholder="Ej: 6.1.05.01" value="${esc(d.codigo)}" ${d.isEdit ? 'readonly' : ''}>
                            </div>
                            <div>
                                <label class="cv-lbl">Grupo Principal</label>
                                <select id="cv-cta-grupo" class="cv-select">
                                    ${Object.entries(GRUPO_LABELS).map(([k, lbl]) => `<option value="${k}" ${d.grupo === k ? 'selected' : ''}>${k} — ${lbl}</option>`).join('')}
                                </select>
                            </div>
                            <div style="grid-column: span 2;">
                                <label class="cv-lbl">Nombre de la Cuenta</label>
                                <input type="text" id="cv-cta-nombre" class="cv-input" style="width:100%;" placeholder="Ej: Gastos de Publicidad y Redes" value="${esc(d.nombre)}">
                            </div>
                            <div>
                                <label class="cv-lbl">Naturaleza</label>
                                <select id="cv-cta-naturaleza" class="cv-select">
                                    <option value="Deudora" ${d.naturaleza === 'Deudora' ? 'selected' : ''}>Deudora</option>
                                    <option value="Acreedora" ${d.naturaleza === 'Acreedora' ? 'selected' : ''}>Acreedora</option>
                                </select>
                            </div>
                            <div>
                                <label class="cv-lbl">Tipo de Cuenta</label>
                                <select id="cv-cta-mov" class="cv-select">
                                    <option value="1" ${d.aceptaMovimiento ? 'selected' : ''}>Acepta Movimiento</option>
                                    <option value="0" ${!d.aceptaMovimiento ? 'selected' : ''}>Cuenta Título / Agrupadora</option>
                                </select>
                            </div>
                            <div>
                                <label class="cv-lbl">Estado</label>
                                <select id="cv-cta-activa" class="cv-select">
                                    <option value="1" ${d.activa !== false ? 'selected' : ''}>Activa</option>
                                    <option value="0" ${d.activa === false ? 'selected' : ''}>Inactiva</option>
                                </select>
                            </div>
                        </div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="document.getElementById('cv-account-modal')?.remove()">Cancelar</button>
                        <button type="button" class="cv-btn-primary" onclick="ViasaContabilidadViasaEngine.guardarCuentaModal()">Guardar Cuenta</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        async guardarCuentaModal() {
            const d = this._modalAccountDraft;
            if (!d) return;
            const codigo = String(document.getElementById('cv-cta-codigo')?.value || '').trim();
            const nombre = String(document.getElementById('cv-cta-nombre')?.value || '').trim();
            const grupo = document.getElementById('cv-cta-grupo')?.value || '1';
            const naturaleza = document.getElementById('cv-cta-naturaleza')?.value || 'Deudora';
            const aceptaMovimiento = document.getElementById('cv-cta-mov')?.value === '1';
            const activa = document.getElementById('cv-cta-activa')?.value === '1';

            if (!codigo && !nombre) {
                window.ViasaApp?.mostrarNotificacionToast?.('Ingresa un código o nombre para guardar la cuenta.', 'warning');
                return;
            }

            const obj = {
                id: d.id,
                codigo: codigo || `CTA.${Date.now().toString().slice(-4)}`,
                nombre: nombre || 'Cuenta sin nombre',
                grupo,
                naturaleza,
                nivel: (codigo || '1.1.01.01').split('.').length,
                padreCodigo: codigo.includes('.') ? codigo.split('.').slice(0, -1).join('.') : '',
                aceptaMovimiento,
                activa,
                updatedAt: new Date().toISOString()
            };

            const idx = this.cuentas.findIndex(x => x.codigo === obj.codigo);
            if (idx >= 0) this.cuentas[idx] = obj;
            else this.cuentas.push(obj);
            this.cuentas.sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));

            await this.persistirCuentas();
            await this.registrarBitacora(d.isEdit ? 'EDITAR_CUENTA' : 'CREAR_CUENTA', 'PlanCuentas', obj.codigo, obj.nombre);
            document.getElementById('cv-account-modal')?.remove();
            this.render();
            window.ViasaApp?.mostrarNotificacionToast?.(`✅ Cuenta ${obj.codigo} — ${obj.nombre} guardada.`, 'success');
        },

        irAConfigFiscal() {
            this.activeTab = 'islr_seniat';
            if (window.ViasaContabilidadFiscalEngine) {
                window.ViasaContabilidadFiscalEngine.islrSubtab = 'config';
            }
            this.render();
        },

        // ======================================================================
        // PESTAÑA 6: ESTADOS FINANCIEROS (DIARIO, MAYOR, BALANCE DE COMPROBACIÓN)
        // ======================================================================
        renderTabEstadosFinancieros(m) {
            const subtabs = [
                { id: 'resultados', label: 'Estado de Resultados' },
                { id: 'balance_general', label: 'Balance General' },
                { id: 'flujo_efectivo', label: 'Flujo de Efectivo' },
                { id: 'balance', label: 'Balance de Comprobación' },
                { id: 'diario', label: 'Libro Diario' },
                { id: 'mayor', label: 'Mayor Analítico' },
                { id: 'libro_art_177', label: 'Libro Art. 177 (Inventarios)' },
                { id: 'inventarios_balances', label: 'Inventarios y Balances' }
            ];

            let body = '';
            const f3 = window.ViasaContabilidadBancosCierresEngine;
            const f4 = window.ViasaContabilidadInventariosLegalEngine;
            if (this.estadoFinancieroSubtab === 'resultados' && f3?.renderSubEstadoResultados) body = f3.renderSubEstadoResultados(m);
            else if (this.estadoFinancieroSubtab === 'balance_general' && f3?.renderSubBalanceGeneral) body = f3.renderSubBalanceGeneral(m);
            else if (this.estadoFinancieroSubtab === 'flujo_efectivo' && f3?.renderSubFlujoEfectivo) body = f3.renderSubFlujoEfectivo(m);
            else if (this.estadoFinancieroSubtab === 'libro_art_177' && f4?.renderSubLibroArt177) body = f4.renderSubLibroArt177(m);
            else if (this.estadoFinancieroSubtab === 'inventarios_balances' && f4?.renderSubInventariosBalances) body = f4.renderSubInventariosBalances(m);
            else if (this.estadoFinancieroSubtab === 'diario') body = this.renderSubLibroDiario(m);
            else if (this.estadoFinancieroSubtab === 'mayor') body = this.renderSubMayorAnalitico(m);
            else body = this.renderSubBalanceComprobacion(m);

            return `
                <div class="cv-panel-card">
                    <div class="cv-toolbar">
                        <div class="cv-segmented" id="cv-ef-subtabs" style="overflow-x:auto; flex-wrap:nowrap;">
                            ${subtabs.map(s => `
                                <button type="button" class="cv-seg-btn ${this.estadoFinancieroSubtab === s.id ? 'active' : ''}" onclick="ViasaContabilidadViasaEngine.cambiarEstadoSubtab('${s.id}')">${esc(s.label)}</button>
                            `).join('')}
                        </div>
                        <div class="cv-toolbar-actions">
                            <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadViasaEngine.exportarEstadoActualCSV()"><i class="fa-solid fa-file-csv"></i> Exportar CSV</button>
                            <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadViasaEngine.imprimirEstadoActual()"><i class="fa-solid fa-print"></i> Imprimir Reporte</button>
                        </div>
                    </div>
                    ${body}
                </div>
            `;
        },

        renderSubLibroDiario(m) {
            const asientos = (this.comprobantes || [])
                .filter(c => c.estado === 'Contabilizado' && this.estaEnPeriodo(c.fecha, m.rango))
                .sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || (a.numero || '').localeCompare(b.numero || ''));

            return `
                <div class="cv-summary-strip">
                    <span>Libro Diario Oficial (${esc(m.rango.label)})</span>
                    <span>Asientos Contabilizados: <strong>${asientos.length}</strong></span>
                    <span>Total Debe: <strong>${this.fmtValor(m.submodulos.debePeriodoUSD, m.submodulos.debePeriodoBs)}</strong></span>
                    <span>Total Haber: <strong>${this.fmtValor(m.submodulos.haberPeriodoUSD, m.submodulos.haberPeriodoBs)}</strong></span>
                </div>
                <div class="cv-table-wrap">
                    <table class="cv-table" id="cv-libro-diario-table">
                        <thead>
                            <tr>
                                <th>Fecha / Comprobante</th>
                                <th>Cuenta</th>
                                <th>Detalle / Descripción</th>
                                <th class="num">Debe</th>
                                <th class="num">Haber</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${asientos.length === 0 ? `<tr><td colspan="5" class="cv-empty-cell">No hay asientos contabilizados en este período.</td></tr>`
                                : asientos.map(c => (c.lineas || []).map((ln, idx) => `
                                    <tr class="${idx === 0 ? 'cv-diario-first' : ''}">
                                        <td>${idx === 0 ? `<strong>${fmtFechaVE(c.fecha)}</strong><div><small>${esc(c.numero)} • ${esc(c.sourceModule || 'MANUAL')}</small></div>` : ''}</td>
                                        <td><strong>${esc(ln.cuentaCodigo)}</strong> ${esc(ln.cuentaNombre)}</td>
                                        <td>${esc(ln.descripcion || c.descripcion)}</td>
                                        <td class="num">${(ln.debeUSD || ln.debeBs) ? this.fmtValor(ln.debeUSD, ln.debeBs) : '—'}</td>
                                        <td class="num">${(ln.haberUSD || ln.haberBs) ? this.fmtValor(ln.haberUSD, ln.haberBs) : '—'}</td>
                                    </tr>
                                `).join('')).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        },

        renderSubMayorAnalitico(m) {
            const cuentasMov = this.cuentas.filter(c => c.aceptaMovimiento);
            const selectedCode = this.mayorCuentaCodigo || '1.1.03.05';
            const cta = this.buscarCuenta(selectedCode) || cuentasMov[0];
            const nat = cta?.naturaleza || 'Deudora';

            const allContab = (this.comprobantes || [])
                .filter(c => c.estado === 'Contabilizado')
                .sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || (a.numero || '').localeCompare(b.numero || ''));

            let saldoAntUSD = 0, saldoAntBs = 0;
            const movimientos = [];

            for (const c of allContab) {
                const f = normalizeFecha(c.fecha);
                const tasa = Number(c.tasaBCV) || m.tasaBCV;
                for (const ln of (c.lineas || [])) {
                    if (ln.cuentaCodigo !== cta.codigo) continue;
                    const dU = round2(ln.debeUSD || 0);
                    const hU = round2(ln.haberUSD || 0);
                    const dB = round2(ln.debeBs !== undefined ? ln.debeBs : dU * tasa);
                    const hB = round2(ln.haberBs !== undefined ? ln.haberBs : hU * tasa);
                    const deltaU = nat === 'Acreedora' ? round2(hU - dU) : round2(dU - hU);
                    const deltaB = nat === 'Acreedora' ? round2(hB - dB) : round2(dB - hB);
                    if (f < m.rango.desde) {
                        saldoAntUSD = round2(saldoAntUSD + deltaU);
                        saldoAntBs = round2(saldoAntBs + deltaB);
                    } else if (f <= m.rango.hasta) {
                        movimientos.push({
                            fecha: f,
                            numero: c.numero,
                            origen: c.sourceModule || 'MANUAL',
                            detalle: ln.descripcion || c.descripcion,
                            debeUSD: dU,
                            haberUSD: hU,
                            debeBs: dB,
                            haberBs: hB,
                            deltaUSD: deltaU,
                            deltaBs: deltaB
                        });
                    }
                }
            }

            let acumUSD = saldoAntUSD;
            let acumBs = saldoAntBs;

            return `
                <div class="cv-summary-strip" style="justify-content:space-between;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <label class="cv-lbl" style="margin:0;">Cuenta:</label>
                        <select class="cv-select" id="cv-mayor-account-select" onchange="ViasaContabilidadViasaEngine.seleccionarCuentaMayor(this.value)">
                            ${cuentasMov.map(a => `<option value="${esc(a.codigo)}" ${a.codigo === cta.codigo ? 'selected' : ''}>${esc(a.codigo)} — ${esc(a.nombre)}</option>`).join('')}
                        </select>
                    </div>
                    <div>Naturaleza: <strong>${esc(nat)}</strong> • Saldo Anterior: <strong>${this.fmtValor(saldoAntUSD, saldoAntBs)}</strong></div>
                </div>
                <div class="cv-table-wrap">
                    <table class="cv-table" id="cv-mayor-table">
                        <thead>
                            <tr>
                                <th>Fecha</th>
                                <th>Comprobante</th>
                                <th>Origen</th>
                                <th>Concepto / Referencia</th>
                                <th class="num">Debe</th>
                                <th class="num">Haber</th>
                                <th class="num">Saldo Acumulado</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr class="cv-row-title-acc">
                                <td colspan="6"><strong>Saldo Anterior al ${fmtFechaVE(m.rango.desde)}</strong></td>
                                <td class="num"><strong>${this.fmtValor(saldoAntUSD, saldoAntBs)}</strong></td>
                            </tr>
                            ${movimientos.length === 0 ? `<tr><td colspan="7" class="cv-empty-cell">Sin movimientos en el rango para ${esc(cta.codigo)}.</td></tr>`
                                : movimientos.map(mv => {
                                    acumUSD = round2(acumUSD + mv.deltaUSD);
                                    acumBs = round2(acumBs + mv.deltaBs);
                                    return `
                                        <tr>
                                            <td>${fmtFechaVE(mv.fecha)}</td>
                                            <td><strong>${esc(mv.numero)}</strong></td>
                                            <td><span class="cv-origin-tag">${esc(mv.origen)}</span></td>
                                            <td>${esc(mv.detalle)}</td>
                                            <td class="num">${mv.debeUSD || mv.debeBs ? this.fmtValor(mv.debeUSD, mv.debeBs) : '—'}</td>
                                            <td class="num">${mv.haberUSD || mv.haberBs ? this.fmtValor(mv.haberUSD, mv.haberBs) : '—'}</td>
                                            <td class="num"><strong>${this.fmtValor(acumUSD, acumBs)}</strong></td>
                                        </tr>
                                    `;
                                }).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        },

        seleccionarCuentaMayor(cod) {
            this.mayorCuentaCodigo = cod;
            this.render();
        },

        renderSubBalanceComprobacion(m) {
            const rows = [];
            let sumDebeUSD = 0, sumHaberUSD = 0, sumDebeBs = 0, sumHaberBs = 0;
            let sumDeudorUSD = 0, sumAcreedorUSD = 0, sumDeudorBs = 0, sumAcreedorBs = 0;

            m.saldosPeriodo.forEach(s => {
                if (!s.cuenta.aceptaMovimiento) return;
                if (s.debeUSD === 0 && s.haberUSD === 0 && s.debeBs === 0 && s.haberBs === 0) return;
                const netoU = round2(s.debeUSD - s.haberUSD);
                const netoB = round2(s.debeBs - s.haberBs);
                const deudorU = netoU > 0 ? netoU : 0;
                const acreedorU = netoU < 0 ? Math.abs(netoU) : 0;
                const deudorB = netoB > 0 ? netoB : 0;
                const acreedorB = netoB < 0 ? Math.abs(netoB) : 0;

                sumDebeUSD = round2(sumDebeUSD + s.debeUSD);
                sumHaberUSD = round2(sumHaberUSD + s.haberUSD);
                sumDebeBs = round2(sumDebeBs + s.debeBs);
                sumHaberBs = round2(sumHaberBs + s.haberBs);
                sumDeudorUSD = round2(sumDeudorUSD + deudorU);
                sumAcreedorUSD = round2(sumAcreedorUSD + acreedorU);
                sumDeudorBs = round2(sumDeudorBs + deudorB);
                sumAcreedorBs = round2(sumAcreedorBs + acreedorB);

                rows.push({ s, deudorU, acreedorU, deudorB, acreedorB });
            });

            rows.sort((a, b) => a.s.cuenta.codigo.localeCompare(b.s.cuenta.codigo, 'es', { numeric: true }));
            const cuadraSumas = Math.abs(sumDebeUSD - sumHaberUSD) < 0.01 && Math.abs(sumDebeBs - sumHaberBs) < 0.05;
            const cuadraSaldos = Math.abs(sumDeudorUSD - sumAcreedorUSD) < 0.01 && Math.abs(sumDeudorBs - sumAcreedorBs) < 0.05;

            return `
                <div class="cv-summary-strip">
                    <span>Balance de Comprobación de Sumas y Saldos (${esc(m.rango.label)})</span>
                    <span class="${cuadraSumas && cuadraSaldos ? 'cv-txt-green' : 'cv-txt-red'}">
                        <strong>${cuadraSumas && cuadraSaldos ? '✓ Balance Cuadrado Exacto (Debe = Haber)' : '⚠ Revisar Descuadre'}</strong>
                    </span>
                </div>
                <div class="cv-table-wrap">
                    <table class="cv-table" id="cv-balance-comprobacion-table">
                        <thead>
                            <tr>
                                <th>Código</th>
                                <th>Cuenta Contable</th>
                                <th class="num">Sumas Debe</th>
                                <th class="num">Sumas Haber</th>
                                <th class="num">Saldo Deudor</th>
                                <th class="num">Saldo Acreedor</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${rows.length === 0 ? `<tr><td colspan="6" class="cv-empty-cell">No hay cuentas con movimiento en el período.</td></tr>`
                                : rows.map(r => `
                                    <tr>
                                        <td><strong>${esc(r.s.cuenta.codigo)}</strong></td>
                                        <td>${esc(r.s.cuenta.nombre)}</td>
                                        <td class="num">${this.fmtValor(r.s.debeUSD, r.s.debeBs)}</td>
                                        <td class="num">${this.fmtValor(r.s.haberUSD, r.s.haberBs)}</td>
                                        <td class="num">${r.deudorU || r.deudorB ? this.fmtValor(r.deudorU, r.deudorB) : '—'}</td>
                                        <td class="num">${r.acreedorU || r.acreedorB ? this.fmtValor(r.acreedorU, r.acreedorB) : '—'}</td>
                                    </tr>
                                `).join('')}
                        </tbody>
                        <tfoot>
                            <tr class="cv-tfoot-totals">
                                <td colspan="2"><strong>TOTALES GENERALES</strong></td>
                                <td class="num"><strong>${this.fmtValor(sumDebeUSD, sumDebeBs)}</strong></td>
                                <td class="num"><strong>${this.fmtValor(sumHaberUSD, sumHaberBs)}</strong></td>
                                <td class="num"><strong>${this.fmtValor(sumDeudorUSD, sumDeudorBs)}</strong></td>
                                <td class="num"><strong>${this.fmtValor(sumAcreedorUSD, sumAcreedorBs)}</strong></td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            `;
        },

        // ======================================================================
        // PESTAÑAS 4, 5 y 7: TOTALES REALES SINCRONIZADOS + PRE-VISTAS FASE 2/3
        // ======================================================================
        renderTabLibrosIVA(m) {
            if (window.ViasaContabilidadFiscalEngine && typeof window.ViasaContabilidadFiscalEngine.renderTabLibrosIVA === 'function') {
                return window.ViasaContabilidadFiscalEngine.renderTabLibrosIVA(m);
            }
            return `<div class="cv-panel-card"><div class="cv-empty-box">Cargando Motor Fiscal de Libros IVA...</div></div>`;
        },

        renderTabISLR(m) {
            if (window.ViasaContabilidadFiscalEngine && typeof window.ViasaContabilidadFiscalEngine.renderTabISLR === 'function') {
                return window.ViasaContabilidadFiscalEngine.renderTabISLR(m);
            }
            return `<div class="cv-panel-card"><div class="cv-empty-box">Cargando Motor Fiscal ISLR / IAE / Parafiscales...</div></div>`;
        },

        async guardarConfigFiscal() {
            this.config.alicuotaIAEMunicipal = round2(document.getElementById('cv-cfg-iae')?.value || 1.5);
            this.config.alicuotaPensiones = round2(document.getElementById('cv-cfg-pen')?.value || 9.0);
            this.config.excedenteCreditoAnteriorUSD = round2(document.getElementById('cv-cfg-exc')?.value || 0);
            this.config.retencionesISLRManualUSD = round2(document.getElementById('cv-cfg-islr')?.value || 0);
            await this.persistirConfig();
            this.render();
            window.ViasaApp?.mostrarNotificacionToast?.('✅ Parámetros fiscales guardados y recalculados.', 'success');
        },

        irANcuConFiltro(estado = 'TODOS', texto = '') {
            this.activeTab = 'ncu';
            if (window.ViasaContabilidadNCUEngine) {
                window.ViasaContabilidadNCUEngine.filtros.estado = estado || 'TODOS';
                window.ViasaContabilidadNCUEngine.filtros.texto = texto || '';
            }
            this.render();
        },

        renderTabMetasKpis(m) {
            if (window.ViasaContabilidadMetasKpiEngine && typeof window.ViasaContabilidadMetasKpiEngine.renderTab === 'function') {
                return window.ViasaContabilidadMetasKpiEngine.renderTab(m);
            }
            return `<div class="cv-panel-card"><div class="cv-empty-box">Cargando Metas y KPIs...</div></div>`;
        },

        renderTabNCU(m) {
            if (window.ViasaContabilidadNCUEngine && typeof window.ViasaContabilidadNCUEngine.renderTabNCU === 'function') {
                return window.ViasaContabilidadNCUEngine.renderTabNCU(m);
            }
            return `<div class="cv-panel-card"><div class="cv-empty-box">Cargando Motor de Control Documental (NCU)...</div></div>`;
        },

        renderTabBancosCierres(m) {
            if (window.ViasaContabilidadBancosCierresEngine && typeof window.ViasaContabilidadBancosCierresEngine.renderTabBancosCierres === 'function') {
                return window.ViasaContabilidadBancosCierresEngine.renderTabBancosCierres(m);
            }
            return `<div class="cv-panel-card"><div class="cv-empty-box">Cargando Motor de Bancos, Conciliación y Cierres...</div></div>`;
        },

        // ======================================================================
        // EXPORTACIONES CSV Y VISTAS IMPRIMIBLES
        // ======================================================================
        _descargarCSV(filename, headers, rows) {
            const lines = [headers.join(',')];
            rows.forEach(r => lines.push(r.map(cell => `"${String(cell == null ? '' : cell).replace(/"/g, '""')}"`).join(',')));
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

        exportarComprobantesCSV() {
            const list = this.obtenerComprobantesFiltrados();
            this._descargarCSV(
                `CONTABILIDAD_VIASA_Comprobantes_${localDateISO()}.csv`,
                ['Numero', 'Fecha', 'Tipo', 'Origen', 'Descripcion', 'Referencia', 'Tasa_BCV', 'Debe_USD', 'Haber_USD', 'Debe_Bs', 'Haber_Bs', 'Estado'],
                list.map(c => [c.numero, c.fecha, c.tipo, c.sourceModule, c.descripcion, c.referencia, c.tasaBCV, round2(c.totalDebeUSD).toFixed(2), round2(c.totalHaberUSD).toFixed(2), round2(c.totalDebeBs).toFixed(2), round2(c.totalHaberBs).toFixed(2), c.estado])
            );
        },

        exportarPlanCSV() {
            this._descargarCSV(
                `CONTABILIDAD_VIASA_PlanCuentas_${localDateISO()}.csv`,
                ['Codigo', 'Nombre', 'Grupo', 'Naturaleza', 'Tipo', 'Estado'],
                this.cuentas.map(c => [c.codigo, c.nombre, GRUPO_LABELS[c.grupo] || c.grupo, c.naturaleza, c.aceptaMovimiento ? 'Movimiento' : 'Titulo', c.activa !== false ? 'Activa' : 'Inactiva'])
            );
        },

        exportarEstadoActualCSV() {
            const m = this.calcularMetricasDashboard();
            if (this.estadoFinancieroSubtab === 'libro_art_177' && window.ViasaContabilidadInventariosLegalEngine?.exportarLibroArt177ExcelCSV) {
                window.ViasaContabilidadInventariosLegalEngine.exportarLibroArt177ExcelCSV();
                return;
            }
            if (this.estadoFinancieroSubtab === 'inventarios_balances' && window.ViasaContabilidadInventariosLegalEngine?.exportarInventariosBalancesExcelCSV) {
                window.ViasaContabilidadInventariosLegalEngine.exportarInventariosBalancesExcelCSV();
                return;
            }
            if (this.estadoFinancieroSubtab === 'balance') {
                const rows = [];
                m.saldosPeriodo.forEach(s => {
                    if (!s.cuenta.aceptaMovimiento || (s.debeUSD === 0 && s.haberUSD === 0)) return;
                    const neto = round2(s.debeUSD - s.haberUSD);
                    rows.push([s.cuenta.codigo, s.cuenta.nombre, s.debeUSD.toFixed(2), s.haberUSD.toFixed(2), (neto > 0 ? neto : 0).toFixed(2), (neto < 0 ? Math.abs(neto) : 0).toFixed(2)]);
                });
                this._descargarCSV(`Balance_Comprobacion_${localDateISO()}.csv`, ['Codigo', 'Cuenta', 'Sumas_Debe_USD', 'Sumas_Haber_USD', 'Deudor_USD', 'Acreedor_USD'], rows);
            } else {
                this.exportarComprobantesCSV();
            }
        },

        imprimirListadoComprobantes() {
            window.print();
        },

        imprimirEstadoActual() {
            if (this.estadoFinancieroSubtab === 'libro_art_177' && window.ViasaContabilidadInventariosLegalEngine?.imprimirLibroArt177) {
                window.ViasaContabilidadInventariosLegalEngine.imprimirLibroArt177();
                return;
            }
            if (this.estadoFinancieroSubtab === 'inventarios_balances' && window.ViasaContabilidadInventariosLegalEngine?.imprimirInventariosBalances) {
                window.ViasaContabilidadInventariosLegalEngine.imprimirInventariosBalances();
                return;
            }
            window.print();
        }
    };

    window.ViasaContabilidadViasaEngine = ViasaContabilidadViasaEngine;
})(window);
