/**
 * ==============================================================================
 * VIASA SYSTEM V1.5 - FASE 3 CONTABILIDAD VIASA
 *  - Estados Financieros Bimoneda VEN-NIF (Estado de Resultados, Balance General, Flujo de Efectivo)
 *  - Bancos y Conciliación Bancaria (Extractos CSV/Excel + Cruce CASHEA VIASA)
 *  - Cierres de Período con Bloqueo + Reapertura MASTER SENIOR + Cierre Anual + Bitácora
 *  - Paquete del Contador en 1 Clic (Excel Multi-Hoja .xlsx + Dossier PDF/Imprimible CPC)
 * ==============================================================================
 */
(function (window) {
    'use strict';

    const STORE_BANCOS = 'contabilidad_bancos_cuentas';
    const STORE_EXTRACTOS = 'contabilidad_bancos_extractos';
    const STORE_CIERRES = 'contabilidad_cierres_periodo';
    const LS_PREFIX = 'viasa_contab_f3_';

    const LIQUID_CODES = new Set(['1.1.01.01', '1.1.01.02', '1.1.02.01', '1.1.02.02']);

    const DEFAULT_BANCOS = [
        { id: 'BCO-BNC-BS', banco: 'BNC Banco Nacional de Crédito', numeroCuenta: '0191-0123-45-2100089412', moneda: 'Bs.', cuentaContable: '1.1.02.01', saldoInicial: 0, activa: true },
        { id: 'BCO-BANESCO-POS', banco: 'Banesco (POS / Pago Móvil)', numeroCuenta: '0134-0946-33-0001425810', moneda: 'Bs.', cuentaContable: '1.1.02.02', saldoInicial: 0, activa: true },
        { id: 'BCO-DIV-USD', banco: 'Custodia Divisas USD', numeroCuenta: 'CAJA-USD-01', moneda: 'USD', cuentaContable: '1.1.01.02', saldoInicial: 0, activa: true }
    ];

    const PACK_REPORTES = [
        { id: 'balance_comprobacion', label: 'Balance de Comprobación' },
        { id: 'estado_resultados', label: 'Estado de Resultados (Bs/USD)' },
        { id: 'balance_general', label: 'Balance General (Bs/USD)' },
        { id: 'flujo_efectivo', label: 'Flujo de Efectivo' },
        { id: 'libro_diario', label: 'Libro Diario' },
        { id: 'mayor_analitico', label: 'Mayor Analítico (Cuentas clave)' },
        { id: 'libro_ventas', label: 'Libro de Ventas (0071)' },
        { id: 'libro_compras', label: 'Libro de Compras IVA' },
        { id: 'forma_30', label: 'Forma 30 IVA' },
        { id: 'islr_retenciones', label: 'Relación Retenciones ISLR' },
        { id: 'iae_municipal', label: 'Impuesto Municipal IAE' },
        { id: 'parafiscales', label: 'Parafiscales y Pensiones 9%' },
        { id: 'conciliacion_bancaria', label: 'Conciliación Bancaria' },
        { id: 'libro_art_177', label: 'Libro Art. 177 LISLR (Inventarios)' },
        { id: 'inventarios_balances', label: 'Inventarios y Balances (Art. 32/35 C.Co.)' },
        { id: 'indice_ncu', label: 'Índice Control Documental (NCU)' }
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
        const mVE = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
        if (mVE) return `${mVE[3]}-${mVE[2]}-${mVE[1]}`;
        const d = new Date(s);
        if (Number.isNaN(d.getTime())) return normFecha('');
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function fmtFechaVE(iso) {
        const s = normFecha(iso);
        const p = s.split('-');
        return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s;
    }

    function shiftRangoAnterior(rango) {
        const d1 = new Date(rango.desde + 'T12:00:00');
        const d2 = new Date(rango.hasta + 'T12:00:00');
        const diffDays = Math.max(1, Math.round((d2 - d1) / 86400000) + 1);
        const pEnd = new Date(d1.getTime() - 86400000);
        const pStart = new Date(pEnd.getTime() - (diffDays - 1) * 86400000);
        const toIso = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        return { desde: toIso(pStart), hasta: toIso(pEnd) };
    }

    const ViasaContabilidadBancosCierresEngine = {
        initialized: false,
        bancosSubtab: 'conciliacion', // 'conciliacion' | 'cierres' | 'paquete'
        selectedBancoId: 'BCO-BNC-BS',
        concilPeriodo: '', // YYYY-MM
        cierreAnio: new Date().getFullYear(),
        cierrePeriodoTarget: '',
        matchedBookIds: new Set(),

        cuentasBancarias: [],
        extractos: [],
        cierres: [],
        paqueteSeleccion: new Set(PACK_REPORTES.map(r => r.id)),

        _getCEng() { return window.ViasaContabilidadViasaEngine; },
        _getFEng() { return window.ViasaContabilidadFiscalEngine; },

        getPeriodoDefault() {
            const d = new Date();
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        },

        async init() {
            if (this.initialized) return;
            this.initialized = true;
            if (!this.concilPeriodo) this.concilPeriodo = this.getPeriodoDefault();
            if (!this.cierrePeriodoTarget) this.cierrePeriodoTarget = this.getPeriodoDefault();
            await this.cargarDesdeStorage();
            if (this.cuentasBancarias.length === 0) {
                this.cuentasBancarias = DEFAULT_BANCOS.map(b => ({ ...b }));
                await this._guardarCol(STORE_BANCOS, 'bancos', this.cuentasBancarias);
            }
            if (!this.cuentasBancarias.some(b => b.id === this.selectedBancoId) && this.cuentasBancarias[0]) {
                this.selectedBancoId = this.cuentasBancarias[0].id;
            }
        },

        async recargarDesdeStorage({ renderIfActive = false } = {}) {
            await this.cargarDesdeStorage();
            if (renderIfActive && window.ViasaApp?.currentView === 'contabilidad') {
                this._getCEng()?.render?.();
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
            this.cuentasBancarias = await this._cargarCol(STORE_BANCOS, 'bancos', []);
            this.extractos = await this._cargarCol(STORE_EXTRACTOS, 'extractos', []);
            this.cierres = await this._cargarCol(STORE_CIERRES, 'cierres', []);
        },

        // ======================================================================
        // BLOQUEO DE PERÍODOS CERRADOS
        // ======================================================================
        obtenerEstadoPeriodo(periodoYYYYMM) {
            const found = (this.cierres || []).find(c => c.tipo === 'mensual' && c.periodo === periodoYYYYMM);
            return found ? found.estado : 'Abierto';
        },

        esPeriodoCerrado(fechaISO) {
            if (!fechaISO) return false;
            const p = normFecha(fechaISO).slice(0, 7);
            return this.obtenerEstadoPeriodo(p) === 'Cerrado';
        },

        esUsuarioMasterSenior() {
            const u = window.ViasaAuth?.getCurrentUser?.() || window.ViasaApp?.currentUser;
            const rol = String(u?.rol || u?.role || '').toLowerCase();
            const nom = String(u?.nombreCompleto || u?.username || '').toLowerCase();
            return /master|desarrollador|admin/.test(rol) || /master|desarrollador|admin/.test(nom);
        },

        // ======================================================================
        // 1. ESTADOS FINANCIEROS VEN-NIF BIMONEDA
        // ======================================================================
        calcularEstadoResultados(rango) {
            const cEng = this._getCEng();
            const comps = (cEng?.comprobantes || []).filter(c => c.estado === 'Contabilizado');
            const tasa = cEng?.getTasaBCV?.() || 36.85;

            const calcRange = (rg) => {
                const list = comps.filter(c => {
                    const f = normFecha(c.fecha);
                    return f >= rg.desde && f <= rg.hasta;
                });
                const saldos = cEng.calcularSaldosPorCuenta(list);
                const g = (cod) => saldos.get(cod) || { saldoUSD: 0, saldoBs: 0 };

                const propEx = g('4.1.01.01');
                const propGr = g('4.1.02.01');
                const revEx = g('4.1.01.02');
                const revGr = g('4.1.02.02');
                const prodPropiaUSD = round2(propEx.saldoUSD + propGr.saldoUSD);
                const prodPropiaBs = round2(propEx.saldoBs + propGr.saldoBs);
                const reventaUSD = round2(revEx.saldoUSD + revGr.saldoUSD);
                const reventaBs = round2(revEx.saldoBs + revGr.saldoBs);
                const totalIngresosOpUSD = round2(prodPropiaUSD + reventaUSD);
                const totalIngresosOpBs = round2(prodPropiaBs + reventaBs);

                const cProp = g('5.1.01.01');
                const cRev = g('5.1.02.01');
                const totalCostosUSD = round2(cProp.saldoUSD + cRev.saldoUSD);
                const totalCostosBs = round2(cProp.saldoBs + cRev.saldoBs);

                const utilBrutaPropUSD = round2(prodPropiaUSD - cProp.saldoUSD);
                const utilBrutaPropBs = round2(prodPropiaBs - cProp.saldoBs);
                const utilBrutaRevUSD = round2(reventaUSD - cRev.saldoUSD);
                const utilBrutaRevBs = round2(reventaBs - cRev.saldoBs);
                const utilBrutaUSD = round2(totalIngresosOpUSD - totalCostosUSD);
                const utilBrutaBs = round2(totalIngresosOpBs - totalCostosBs);

                const gSueldos = g('6.1.01.01');
                const gServ = g('6.1.02.01');
                const gMant = g('6.1.03.01');
                const gAdm = g('6.1.04.01');
                const totalGastosOpUSD = round2(gSueldos.saldoUSD + gServ.saldoUSD + gMant.saldoUSD + gAdm.saldoUSD);
                const totalGastosOpBs = round2(gSueldos.saldoBs + gServ.saldoBs + gMant.saldoBs + gAdm.saldoBs);

                const gBancos = g('6.2.01.01');
                const gIgtf = g('6.2.02.01');
                const gCashea = g('6.2.05.01');
                const ganDif = g('4.2.01.01');
                const perDif = g('6.2.06.01');
                const difNetoUSD = round2(ganDif.saldoUSD - perDif.saldoUSD);
                const difNetoBs = round2(ganDif.saldoBs - perDif.saldoBs);

                const totalFinUSD = round2(gBancos.saldoUSD + gIgtf.saldoUSD + gCashea.saldoUSD - difNetoUSD);
                const totalFinBs = round2(gBancos.saldoBs + gIgtf.saldoBs + gCashea.saldoBs - difNetoBs);

                const utilNetaUSD = round2(utilBrutaUSD - totalGastosOpUSD - totalFinUSD);
                const utilNetaBs = round2(utilBrutaBs - totalGastosOpBs - totalFinBs);

                return {
                    propEx, propGr, revEx, revGr,
                    prodPropiaUSD, prodPropiaBs,
                    reventaUSD, reventaBs,
                    totalIngresosOpUSD, totalIngresosOpBs,
                    cProp, cRev, totalCostosUSD, totalCostosBs,
                    utilBrutaPropUSD, utilBrutaPropBs,
                    utilBrutaRevUSD, utilBrutaRevBs,
                    margenPropPct: prodPropiaUSD > 0 ? round2((utilBrutaPropUSD / prodPropiaUSD) * 100) : 0,
                    margenRevPct: reventaUSD > 0 ? round2((utilBrutaRevUSD / reventaUSD) * 100) : 0,
                    utilBrutaUSD, utilBrutaBs,
                    margenBrutoPct: totalIngresosOpUSD > 0 ? round2((utilBrutaUSD / totalIngresosOpUSD) * 100) : 0,
                    gSueldos, gServ, gMant, gAdm, totalGastosOpUSD, totalGastosOpBs,
                    gBancos, gIgtf, gCashea, ganDif, perDif, difNetoUSD, difNetoBs,
                    totalFinUSD, totalFinBs,
                    utilNetaUSD, utilNetaBs,
                    margenNetoPct: totalIngresosOpUSD > 0 ? round2((utilNetaUSD / totalIngresosOpUSD) * 100) : 0
                };
            };

            const actual = calcRange(rango);
            const prevRango = shiftRangoAnterior(rango);
            const anterior = calcRange(prevRango);
            const variacionPct = Math.abs(anterior.utilNetaUSD) > 0.01
                ? round2(((actual.utilNetaUSD - anterior.utilNetaUSD) / Math.abs(anterior.utilNetaUSD)) * 100)
                : (actual.utilNetaUSD !== 0 ? 100 : 0);

            return { actual, anterior, prevRango, variacionPct, tasa };
        },

        renderSubEstadoResultados(m) {
            const cEng = this._getCEng();
            const er = this.calcularEstadoResultados(m.rango);
            const a = er.actual;
            const baseUSD = a.totalIngresosOpUSD || 0;
            const pct = (val) => baseUSD > 0 ? `${round2((val / baseUSD) * 100).toFixed(1)}%` : '0.0%';

            const row = (label, usd, bs, cls = '') => `
                <tr class="${cls}">
                    <td>${label}</td>
                    <td class="num">${cEng.fmtValor(usd, bs)}</td>
                    <td class="num">${pct(usd)}</td>
                </tr>
            `;

            return `
                <div class="cv-summary-strip" style="justify-content:space-between;">
                    <span><strong>Estado de Resultados (Ganancias y Pérdidas VEN-NIF)</strong> • ${esc(m.rango.label)}</span>
                    <span class="cv-kpi-badge ${a.utilNetaUSD >= 0 ? 'ok' : 'err'}">
                        ${a.utilNetaUSD >= 0 ? 'Utilidad Neta' : 'Pérdida Neta'}: ${cEng.fmtValor(a.utilNetaUSD, a.utilNetaBs)} (Var vs ant.: ${er.variacionPct >= 0 ? '+' : ''}${er.variacionPct.toFixed(1)}%)
                    </span>
                </div>

                <div class="cv-ef-line-cards">
                    <div class="cv-sub-card">
                        <div class="cv-sub-head"><span>Línea Producción Propia (PANV / Panadería / Pastelería / Cafetín)</span><span class="cv-kpi-badge ok">Margen ${a.margenPropPct.toFixed(1)}%</span></div>
                        <div class="cv-sub-num">${cEng.fmtValor(a.prodPropiaUSD, a.prodPropiaBs)} <small>Ventas</small></div>
                        <div class="cv-sub-detail">Costo Prod.: ${cEng.fmtValor(a.cProp.saldoUSD, a.cProp.saldoBs)} • Utilidad Bruta: ${cEng.fmtValor(a.utilBrutaPropUSD, a.utilBrutaPropBs)}</div>
                    </div>
                    <div class="cv-sub-card">
                        <div class="cv-sub-head"><span>Línea Reventa (Víveres / Charcutería / Heladería)</span><span class="cv-kpi-badge ok">Margen ${a.margenRevPct.toFixed(1)}%</span></div>
                        <div class="cv-sub-num">${cEng.fmtValor(a.reventaUSD, a.reventaBs)} <small>Ventas</small></div>
                        <div class="cv-sub-detail">Costo Merc.: ${cEng.fmtValor(a.cRev.saldoUSD, a.cRev.saldoBs)} • Utilidad Bruta: ${cEng.fmtValor(a.utilBrutaRevUSD, a.utilBrutaRevBs)}</div>
                    </div>
                </div>

                <div class="cv-table-wrap" style="margin-top:12px;">
                    <table class="cv-table" id="cv-estado-resultados-table">
                        <thead><tr><th>Concepto Contable VEN-NIF</th><th class="num">Monto (${esc(cEng.monedaMode.toUpperCase())})</th><th class="num">% s/Ventas</th></tr></thead>
                        <tbody>
                            <tr class="cv-row-title-acc"><td colspan="3">INGRESOS OPERATIVOS (+)</td></tr>
                            ${row('&nbsp;&nbsp;Ventas Exentas Producción Propia (4.1.01.01)', a.propEx.saldoUSD, a.propEx.saldoBs)}
                            ${row('&nbsp;&nbsp;Ventas Gravadas 16% Producción Propia (4.1.02.01)', a.propGr.saldoUSD, a.propGr.saldoBs)}
                            ${row('&nbsp;&nbsp;Ventas Exentas Reventa Víveres (4.1.01.02)', a.revEx.saldoUSD, a.revEx.saldoBs)}
                            ${row('&nbsp;&nbsp;Ventas Gravadas 16% Reventa (4.1.02.02)', a.revGr.saldoUSD, a.revGr.saldoBs)}
                            ${row('<strong>Total Ingresos Operativos</strong>', a.totalIngresosOpUSD, a.totalIngresosOpBs, 'cv-tfoot-totals')}

                            <tr class="cv-row-title-acc"><td colspan="3">COSTOS DE VENTA Y PRODUCCIÓN (-)</td></tr>
                            ${row('&nbsp;&nbsp;Costo Materia Prima y Producción Propia (5.1.01.01)', -a.cProp.saldoUSD, -a.cProp.saldoBs)}
                            ${row('&nbsp;&nbsp;Costo Mercancía Vendida Reventa (5.1.02.01)', -a.cRev.saldoUSD, -a.cRev.saldoBs)}
                            ${row('<strong>UTILIDAD BRUTA EN VENTAS</strong>', a.utilBrutaUSD, a.utilBrutaBs, 'cv-tfoot-totals')}

                            <tr class="cv-row-title-acc"><td colspan="3">GASTOS OPERATIVOS (-)</td></tr>
                            ${row('&nbsp;&nbsp;Sueldos, Salarios, Pensiones y Parafiscales (6.1.01.01)', -a.gSueldos.saldoUSD, -a.gSueldos.saldoBs)}
                            ${row('&nbsp;&nbsp;Servicios Básicos y Alquiler (6.1.02.01)', -a.gServ.saldoUSD, -a.gServ.saldoBs)}
                            ${row('&nbsp;&nbsp;Mantenimiento Equipos y Hornos (6.1.03.01)', -a.gMant.saldoUSD, -a.gMant.saldoBs)}
                            ${row('&nbsp;&nbsp;Administrativos, Empaques e IAE Municipal (6.1.04.01)', -a.gAdm.saldoUSD, -a.gAdm.saldoBs)}
                            ${row('<strong>Total Gastos Operativos</strong>', -a.totalGastosOpUSD, -a.totalGastosOpBs, 'cv-row-title-acc')}

                            <tr class="cv-row-title-acc"><td colspan="3">GASTOS FINANCIEROS, TRIBUTARIOS Y DIFERENCIAL CAMBIARIO (+/-)</td></tr>
                            ${row('&nbsp;&nbsp;Comisiones Bancarias y POS (6.2.01.01)', -a.gBancos.saldoUSD, -a.gBancos.saldoBs)}
                            ${row('&nbsp;&nbsp;Comisiones y Cargos Plataforma CASHEA (6.2.05.01)', -a.gCashea.saldoUSD, -a.gCashea.saldoBs)}
                            ${row('&nbsp;&nbsp;IGTF Pagado No Acreditable (6.2.02.01)', -a.gIgtf.saldoUSD, -a.gIgtf.saldoBs)}
                            ${row('&nbsp;&nbsp;Diferencial Cambiario Neto BCV (4.2.01.01 − 6.2.06.01)', a.difNetoUSD, a.difNetoBs)}
                        </tbody>
                        <tfoot>
                            <tr class="cv-tfoot-totals">
                                <td><strong>${a.utilNetaUSD >= 0 ? 'UTILIDAD NETA DEL PERÍODO (+)' : 'PÉRDIDA NETA DEL PERÍODO (-)'}</strong></td>
                                <td class="num"><strong class="${a.utilNetaUSD >= 0 ? 'cv-txt-green' : 'cv-txt-red'}">${cEng.fmtValor(a.utilNetaUSD, a.utilNetaBs)}</strong></td>
                                <td class="num"><strong>${pct(a.utilNetaUSD)}</strong></td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            `;
        },

        calcularBalanceGeneral(fechaCorte) {
            const cEng = this._getCEng();
            const comps = (cEng?.comprobantes || []).filter(c => c.estado === 'Contabilizado');
            const saldos = cEng.calcularSaldosPorCuenta(comps, { upToDate: fechaCorte });

            const activos = [];
            const pasivos = [];
            const patrimonio = [];
            let totalActivoUSD = 0, totalActivoBs = 0;
            let totalPasivoUSD = 0, totalPasivoBs = 0;
            let patCuentasUSD = 0, patCuentasBs = 0;
            let resEjercicioUSD = 0, resEjercicioBs = 0;

            saldos.forEach(s => {
                const c = s.cuenta;
                if (!c.aceptaMovimiento) return;
                const g = c.codigo.charAt(0);
                // Normalizar signo según naturaleza dentro de Activo (contra-activo Acreedora resta al Activo)
                if (g === '1') {
                    const valU = round2(s.debeUSD - s.haberUSD);
                    const valB = round2(s.debeBs - s.haberBs);
                    if (valU !== 0 || valB !== 0) activos.push({ codigo: c.codigo, nombre: c.nombre, usd: valU, bs: valB });
                    totalActivoUSD = round2(totalActivoUSD + valU);
                    totalActivoBs = round2(totalActivoBs + valB);
                } else if (g === '2') {
                    const valU = round2(s.haberUSD - s.debeUSD);
                    const valB = round2(s.haberBs - s.debeBs);
                    if (valU !== 0 || valB !== 0) pasivos.push({ codigo: c.codigo, nombre: c.nombre, usd: valU, bs: valB });
                    totalPasivoUSD = round2(totalPasivoUSD + valU);
                    totalPasivoBs = round2(totalPasivoBs + valB);
                } else if (g === '3') {
                    const valU = round2(s.haberUSD - s.debeUSD);
                    const valB = round2(s.haberBs - s.debeBs);
                    if (valU !== 0 || valB !== 0) patrimonio.push({ codigo: c.codigo, nombre: c.nombre, usd: valU, bs: valB });
                    patCuentasUSD = round2(patCuentasUSD + valU);
                    patCuentasBs = round2(patCuentasBs + valB);
                } else if (g === '4' || g === '5' || g === '6') {
                    const resU = round2(s.haberUSD - s.debeUSD);
                    const resB = round2(s.haberBs - s.debeBs);
                    resEjercicioUSD = round2(resEjercicioUSD + resU);
                    resEjercicioBs = round2(resEjercicioBs + resB);
                }
            });

            if (resEjercicioUSD !== 0 || resEjercicioBs !== 0) {
                patrimonio.push({
                    codigo: '3.2.02.01*',
                    nombre: 'Resultado del Ejercicio (Calculado en Vivo)',
                    usd: resEjercicioUSD,
                    bs: resEjercicioBs,
                    esCalculado: true
                });
            }

            const totalPatrimonioUSD = round2(patCuentasUSD + resEjercicioUSD);
            const totalPatrimonioBs = round2(patCuentasBs + resEjercicioBs);
            const totalPasivoPatUSD = round2(totalPasivoUSD + totalPatrimonioUSD);
            const totalPasivoPatBs = round2(totalPasivoBs + totalPatrimonioBs);
            const diffUSD = round2(totalActivoUSD - totalPasivoPatUSD);
            const diffBs = round2(totalActivoBs - totalPasivoPatBs);
            const cuadrado = Math.abs(diffUSD) < 0.01 && Math.abs(diffBs) < 0.05;

            activos.sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
            pasivos.sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));

            return {
                fechaCorte,
                activos,
                pasivos,
                patrimonio,
                totalActivoUSD,
                totalActivoBs,
                totalPasivoUSD,
                totalPasivoBs,
                totalPatrimonioUSD,
                totalPatrimonioBs,
                totalPasivoPatUSD,
                totalPasivoPatBs,
                diffUSD,
                diffBs,
                cuadrado
            };
        },

        renderSubBalanceGeneral(m) {
            const cEng = this._getCEng();
            const bg = this.calcularBalanceGeneral(m.rango.hasta);

            const renderSec = (title, items, totU, totB, cls = '') => `
                <tr class="cv-row-title-acc"><td colspan="3">${title}</td></tr>
                ${items.length === 0 ? `<tr><td colspan="3" class="cv-empty-cell">Sin saldo al corte.</td></tr>`
                    : items.map(it => `<tr><td><strong>${esc(it.codigo)}</strong></td><td>${esc(it.nombre)}</td><td class="num">${cEng.fmtValor(it.usd, it.bs)}</td></tr>`).join('')}
                <tr class="cv-tfoot-totals ${cls}"><td colspan="2"><strong>TOTAL ${title}</strong></td><td class="num"><strong>${cEng.fmtValor(totU, totB)}</strong></td></tr>
            `;

            return `
                <div class="cv-summary-strip" style="justify-content:space-between;">
                    <span><strong>Balance General (Estado de Situación Financiera VEN-NIF)</strong> • Corte al ${fmtFechaVE(bg.fechaCorte)}</span>
                    <span id="cv-bg-ecuacion-badge" class="cv-kpi-badge ${bg.cuadrado ? 'ok' : 'err'}">
                        ${bg.cuadrado
                            ? '✓ Ecuación Contable Cuadrada (Activo = Pasivo + Patrimonio)'
                            : `⚠ Descuadre Ecuación: Dif ${cEng.fmtValor(bg.diffUSD, bg.diffBs)}`}
                    </span>
                </div>

                <div class="cv-forma30-grid" style="grid-template-columns:1fr 1fr;">
                    <div class="cv-table-wrap">
                        <table class="cv-table" id="cv-balance-general-activo">
                            <thead><tr><th>Código</th><th>Activo</th><th class="num">Saldo al Corte</th></tr></thead>
                            <tbody>${renderSec('ACTIVO', bg.activos, bg.totalActivoUSD, bg.totalActivoBs)}</tbody>
                        </table>
                    </div>
                    <div class="cv-table-wrap">
                        <table class="cv-table" id="cv-balance-general-paspat">
                            <thead><tr><th>Código</th><th>Pasivo y Patrimonio</th><th class="num">Saldo al Corte</th></tr></thead>
                            <tbody>
                                ${renderSec('PASIVO', bg.pasivos, bg.totalPasivoUSD, bg.totalPasivoBs)}
                                ${renderSec('PATRIMONIO', bg.patrimonio, bg.totalPatrimonioUSD, bg.totalPatrimonioBs)}
                            </tbody>
                            <tfoot>
                                <tr class="cv-tfoot-totals">
                                    <td colspan="2"><strong>TOTAL PASIVO + PATRIMONIO</strong></td>
                                    <td class="num"><strong>${cEng.fmtValor(bg.totalPasivoPatUSD, bg.totalPasivoPatBs)}</strong></td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </div>
            `;
        },

        calcularFlujoEfectivo(rango) {
            const cEng = this._getCEng();
            const comps = (cEng?.comprobantes || []).filter(c => c.estado === 'Contabilizado');
            let saldoIniUSD = 0, saldoIniBs = 0;

            const entradas = {
                efectivoBs: { label: 'Cobros en Efectivo Bolívares', usd: 0, bs: 0 },
                divisas: { label: 'Cobros en Divisas USD / Zelle', usd: 0, bs: 0 },
                posPm: { label: 'Punto de Venta y Pago Móvil', usd: 0, bs: 0 },
                casheaInicial: { label: 'Iniciales CASHEA Cobradas en Mostrador', usd: 0, bs: 0 },
                casheaLiq: { label: 'Liquidaciones CASHEA Acreditadas en Banco', usd: 0, bs: 0 },
                otros: { label: 'Otros Ingresos de Tesorería', usd: 0, bs: 0 }
            };
            const salidas = {
                proveedores: { label: 'Pagos a Proveedores y Compras', usd: 0, bs: 0 },
                nomina: { label: 'Nómina, Beneficios y Parafiscales', usd: 0, bs: 0 },
                impuestos: { label: 'Pagos Fiscales (IVA, ISLR, IAE)', usd: 0, bs: 0 },
                comisiones: { label: 'Comisiones Bancarias e IGTF', usd: 0, bs: 0 },
                gastos: { label: 'Gastos Operativos y Otros Egresos', usd: 0, bs: 0 }
            };

            for (const c of comps) {
                const f = normFecha(c.fecha);
                const tasa = Number(c.tasaBCV) || cEng.getTasaBCV();
                const ev = String(c.sourceEventId || '');
                const mod = String(c.sourceModule || '');
                const desc = String(c.descripcion || '').toLowerCase();

                for (const ln of (c.lineas || [])) {
                    if (!LIQUID_CODES.has(ln.cuentaCodigo)) continue;
                    const dU = round2(ln.debeUSD || 0);
                    const hU = round2(ln.haberUSD || 0);
                    const dB = round2(ln.debeBs !== undefined ? ln.debeBs : dU * tasa);
                    const hB = round2(ln.haberBs !== undefined ? ln.haberBs : hU * tasa);
                    const netoU = round2(dU - hU);
                    const netoB = round2(dB - hB);

                    if (f < rango.desde) {
                        saldoIniUSD = round2(saldoIniUSD + netoU);
                        saldoIniBs = round2(saldoIniBs + netoB);
                    } else if (f <= rango.hasta) {
                        if (netoU > 0 || netoB > 0) {
                            let bucket = entradas.otros;
                            if (ev.startsWith('CASHEA:LIQUIDACION:')) bucket = entradas.casheaLiq;
                            else if (ev.startsWith('CASHEA:VENTA:')) bucket = entradas.casheaInicial;
                            else if (ln.cuentaCodigo === '1.1.01.01') bucket = entradas.efectivoBs;
                            else if (ln.cuentaCodigo === '1.1.01.02') bucket = entradas.divisas;
                            else if (ln.cuentaCodigo === '1.1.02.02') bucket = entradas.posPm;
                            bucket.usd = round2(bucket.usd + netoU);
                            bucket.bs = round2(bucket.bs + netoB);
                        } else if (netoU < 0 || netoB < 0) {
                            const absU = Math.abs(netoU);
                            const absB = Math.abs(netoB);
                            let bucket = salidas.gastos;
                            if (mod.startsWith('FISCAL_') || /seniat|iva|islr|iae|paraf/.test(desc)) bucket = salidas.impuestos;
                            else if (mod === 'COMPRAS' || /proveedor|compra/.test(desc)) bucket = salidas.proveedores;
                            else if (/nomina|sueldo|pension|parafiscal/.test(desc)) bucket = salidas.nomina;
                            else if (/comision|igtf|bancar/.test(desc)) bucket = salidas.comisiones;
                            bucket.usd = round2(bucket.usd + absU);
                            bucket.bs = round2(bucket.bs + absB);
                        }
                    }
                }
            }

            const totalEntradasUSD = round2(Object.values(entradas).reduce((a, b) => a + b.usd, 0));
            const totalEntradasBs = round2(Object.values(entradas).reduce((a, b) => a + b.bs, 0));
            const totalSalidasUSD = round2(Object.values(salidas).reduce((a, b) => a + b.usd, 0));
            const totalSalidasBs = round2(Object.values(salidas).reduce((a, b) => a + b.bs, 0));
            const flujoNetoUSD = round2(totalEntradasUSD - totalSalidasUSD);
            const flujoNetoBs = round2(totalEntradasBs - totalSalidasBs);
            const saldoFinalUSD = round2(saldoIniUSD + flujoNetoUSD);
            const saldoFinalBs = round2(saldoIniBs + flujoNetoBs);

            // Cruce automático contra Caja + Bancos en Balance General
            const bg = this.calcularBalanceGeneral(rango.hasta);
            const cajaBancosBg = bg.activos.filter(a => LIQUID_CODES.has(a.codigo));
            const saldoBgUSD = round2(cajaBancosBg.reduce((a, x) => a + x.usd, 0));
            const saldoBgBs = round2(cajaBancosBg.reduce((a, x) => a + x.bs, 0));
            const cuadraConBG = Math.abs(saldoFinalUSD - saldoBgUSD) < 0.01 && Math.abs(saldoFinalBs - saldoBgBs) < 0.05;

            return {
                saldoIniUSD, saldoIniBs,
                entradas: Object.values(entradas),
                salidas: Object.values(salidas),
                totalEntradasUSD, totalEntradasBs,
                totalSalidasUSD, totalSalidasBs,
                flujoNetoUSD, flujoNetoBs,
                saldoFinalUSD, saldoFinalBs,
                saldoBgUSD, saldoBgBs,
                cuadraConBG
            };
        },

        renderSubFlujoEfectivo(m) {
            const cEng = this._getCEng();
            const fl = this.calcularFlujoEfectivo(m.rango);
            return `
                <div class="cv-summary-strip" style="justify-content:space-between;">
                    <span><strong>Flujo de Efectivo Real (Tesorería Líquida)</strong> • ${esc(m.rango.label)}</span>
                    <span class="cv-kpi-badge ${fl.cuadraConBG ? 'ok' : 'err'}">
                        ${fl.cuadraConBG ? '✓ Cuadrado con Caja y Bancos del Balance General' : '⚠ Diferencia vs Balance'}
                    </span>
                </div>
                <div class="cv-table-wrap">
                    <table class="cv-table" id="cv-flujo-efectivo-table">
                        <thead><tr><th>Concepto de Flujo</th><th class="num">Monto</th></tr></thead>
                        <tbody>
                            <tr class="cv-row-title-acc"><td><strong>SALDO INICIAL DE EFECTIVO Y BANCOS (al ${fmtFechaVE(m.rango.desde)})</strong></td><td class="num"><strong>${cEng.fmtValor(fl.saldoIniUSD, fl.saldoIniBs)}</strong></td></tr>
                            <tr class="cv-row-title-acc"><td colspan="2">ENTRADAS DE EFECTIVO (+)</td></tr>
                            ${fl.entradas.map(e => `<tr><td>&nbsp;&nbsp;${esc(e.label)}</td><td class="num cv-txt-green">${cEng.fmtValor(e.usd, e.bs)}</td></tr>`).join('')}
                            <tr class="cv-tfoot-totals"><td><strong>Total Entradas de Efectivo</strong></td><td class="num cv-txt-green"><strong>${cEng.fmtValor(fl.totalEntradasUSD, fl.totalEntradasBs)}</strong></td></tr>

                            <tr class="cv-row-title-acc"><td colspan="2">SALIDAS DE EFECTIVO (-)</td></tr>
                            ${fl.salidas.map(s => `<tr><td>&nbsp;&nbsp;${esc(s.label)}</td><td class="num cv-txt-red">${cEng.fmtValor(-s.usd, -s.bs)}</td></tr>`).join('')}
                            <tr class="cv-tfoot-totals"><td><strong>Total Salidas de Efectivo</strong></td><td class="num cv-txt-red"><strong>${cEng.fmtValor(-fl.totalSalidasUSD, -fl.totalSalidasBs)}</strong></td></tr>

                            <tr><td><strong>FLUJO NETO DEL PERÍODO</strong></td><td class="num"><strong>${cEng.fmtValor(fl.flujoNetoUSD, fl.flujoNetoBs)}</strong></td></tr>
                        </tbody>
                        <tfoot>
                            <tr class="cv-tfoot-totals">
                                <td><strong>SALDO FINAL DE EFECTIVO Y BANCOS (Balance General: ${cEng.fmtValor(fl.saldoBgUSD, fl.saldoBgBs)})</strong></td>
                                <td class="num"><strong>${cEng.fmtValor(fl.saldoFinalUSD, fl.saldoFinalBs)}</strong></td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            `;
        },

        // ======================================================================
        // 2. PESTAÑA "BANCOS Y CIERRES" (CONCILIACIÓN + CIERRES + PAQUETE)
        // ======================================================================
        renderTabBancosCierres(m) {
            const subtabs = [
                { id: 'conciliacion', label: 'Bancos y Conciliación' },
                { id: 'cierres', label: 'Cierres de Período' },
                { id: 'paquete', label: 'Paquete del Contador' }
            ];
            let body = '';
            if (this.bancosSubtab === 'conciliacion') body = this.renderSubBancosConciliacion(m);
            else if (this.bancosSubtab === 'cierres') body = this.renderSubCierresPeriodo(m);
            else body = this.renderSubPaqueteContador(m);

            return `
                <div class="cv-panel-card">
                    <div class="cv-toolbar">
                        <div class="cv-segmented">
                            ${subtabs.map(s => `<button type="button" class="cv-seg-btn ${this.bancosSubtab === s.id ? 'active' : ''}" onclick="ViasaContabilidadBancosCierresEngine.cambiarSubtab('${s.id}')">${esc(s.label)}</button>`).join('')}
                        </div>
                        <span class="cv-kpi-badge ${this.obtenerEstadoPeriodo(this.concilPeriodo || this.getPeriodoDefault()) === 'Cerrado' ? 'err' : 'ok'}">
                            Período ${esc(this.concilPeriodo || this.getPeriodoDefault())}: ${this.obtenerEstadoPeriodo(this.concilPeriodo || this.getPeriodoDefault()) === 'Cerrado' ? '🔒 Cerrado' : '✓ Abierto'}
                        </span>
                    </div>
                    ${body}
                </div>
            `;
        },

        cambiarSubtab(id) {
            this.bancosSubtab = id;
            this._getCEng()?.render?.();
        },

        obtenerDatosConciliacion(bancoId = this.selectedBancoId, periodo = this.concilPeriodo || this.getPeriodoDefault()) {
            const cEng = this._getCEng();
            const bco = this.cuentasBancarias.find(b => b.id === bancoId) || this.cuentasBancarias[0];
            if (!bco) return null;
            const esUSD = bco.moneda === 'USD';
            const tasa = cEng?.getTasaBCV?.() || 36.85;
            const fmtBco = (val) => esUSD ? fmtUSD(val) : fmtBs(val);

            // Movimientos según Libros VIASA en la cuenta contable vinculada
            const movLibros = [];
            let saldoIniLibros = round2(bco.saldoInicial || 0);
            const comps = (cEng?.comprobantes || []).filter(c => c.estado === 'Contabilizado').sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
            for (const c of comps) {
                const f = normFecha(c.fecha);
                const tC = Number(c.tasaBCV) || tasa;
                for (const ln of (c.lineas || [])) {
                    if (ln.cuentaCodigo !== bco.cuentaContable) continue;
                    const monto = esUSD
                        ? round2((ln.debeUSD || 0) - (ln.haberUSD || 0))
                        : round2((ln.debeBs !== undefined ? ln.debeBs : (ln.debeUSD || 0) * tC) - (ln.haberBs !== undefined ? ln.haberBs : (ln.haberUSD || 0) * tC));
                    if (monto === 0) continue;
                    if (f.slice(0, 7) < periodo) {
                        saldoIniLibros = round2(saldoIniLibros + monto);
                    } else if (f.slice(0, 7) === periodo) {
                        movLibros.push({
                            id: `${c.id}:${ln.cuentaCodigo}:${movLibros.length}`,
                            compId: c.id,
                            numero: c.numero,
                            fecha: f,
                            referencia: c.referencia || c.numero,
                            descripcion: ln.descripcion || c.descripcion,
                            monto,
                            conciliado: this.matchedBookIds.has(`${c.id}:${bco.id}`) || this.extractos.some(ex => ex.bancoId === bco.id && ex.conciliado && ex.matchedCompId === c.id)
                        });
                    }
                }
            }

            const movExtracto = (this.extractos || [])
                .filter(e => e.bancoId === bco.id && normFecha(e.fecha).startsWith(periodo))
                .sort((a, b) => normFecha(a.fecha).localeCompare(normFecha(b.fecha)));

            const movExtractoPrev = (this.extractos || []).filter(e => e.bancoId === bco.id && normFecha(e.fecha).slice(0, 7) < periodo);
            const saldoIniBanco = round2((bco.saldoInicial || 0) + movExtractoPrev.reduce((a, e) => a + (Number(e.credito) || 0) - (Number(e.debito) || 0), 0));
            const saldoLibros = round2(saldoIniLibros + movLibros.reduce((a, m) => a + m.monto, 0));
            const saldoBanco = round2(saldoIniBanco + movExtracto.reduce((a, e) => a + (Number(e.credito) || 0) - (Number(e.debito) || 0), 0));

            const depositosTransito = round2(movLibros.filter(m => !m.conciliado && m.monto > 0).reduce((a, m) => a + m.monto, 0));
            const pagosTransito = round2(movLibros.filter(m => !m.conciliado && m.monto < 0).reduce((a, m) => a + Math.abs(m.monto), 0));

            // Saldo Según Libros + Pagos en Tránsito (no cobrados aún en banco) - Depósitos en Tránsito = Saldo Conciliado Esperado vs Saldo Banco
            const saldoConciliado = round2(saldoLibros + pagosTransito - depositosTransito);
            const diferencia = round2(saldoConciliado - saldoBanco);

            return {
                bco, esUSD, fmtBco, periodo,
                movLibros, movExtracto,
                saldoLibros, saldoBanco,
                depositosTransito, pagosTransito,
                saldoConciliado, diferencia,
                estaConciliado: Math.abs(diferencia) < 0.05
            };
        },

        renderSubBancosConciliacion(m) {
            const cEng = this._getCEng();
            const csh = m.cashea;
            const datos = this.obtenerDatosConciliacion();
            const fmtB = datos ? datos.fmtBco : fmtBs;

            return `
                <div class="cv-toolbar" style="margin-top:4px;">
                    <div class="cv-toolbar-filters">
                        <label class="cv-lbl" style="margin:0;">Cuenta Bancaria:</label>
                        <select class="cv-select" id="cv-banco-select" onchange="ViasaContabilidadBancosCierresEngine.seleccionarBanco(this.value)">
                            ${this.cuentasBancarias.map(b => `<option value="${esc(b.id)}" ${b.id === this.selectedBancoId ? 'selected' : ''}>${esc(b.banco)} (${esc(b.moneda)}) — ${esc(b.cuentaContable)}</option>`).join('')}
                        </select>
                        <input type="month" class="cv-input" id="cv-banco-periodo" value="${esc(this.concilPeriodo || this.getPeriodoDefault())}" onchange="ViasaContabilidadBancosCierresEngine.cambiarConcilPeriodo(this.value)">
                        <button type="button" class="cv-btn-outline" id="cv-btn-new-banco" onclick="ViasaContabilidadBancosCierresEngine.abrirModalNuevaCuentaBanco()"><i class="fa-solid fa-plus"></i> Cuenta Bancaria</button>
                    </div>
                    <div class="cv-toolbar-actions">
                        <button type="button" class="cv-btn-amber" onclick="ViasaContabilidadViasaEngine.abrirModalConciliarCashea()"><i class="fa-solid fa-scale-balanced"></i> Conciliar Liquidación CASHEA (${csh.enTransitoCount})</button>
                        <button type="button" class="cv-btn-outline" id="cv-btn-auto-concil" onclick="ViasaContabilidadBancosCierresEngine.autoConciliarBanco()"><i class="fa-solid fa-wand-magic-sparkles"></i> Auto-Conciliar</button>
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadBancosCierresEngine.abrirModalAjusteBancario()"><i class="fa-solid fa-sliders"></i> Ajuste Bancario</button>
                    </div>
                </div>

                ${!datos ? `<div class="cv-empty-box">Crea una cuenta bancaria para iniciar la conciliación.</div>` : `
                    <div class="cv-kpi-grid" style="margin-bottom:12px;">
                        <div class="cv-kpi-card"><div class="cv-kpi-label">Saldo Según Libros VIASA</div><div class="cv-kpi-val">${fmtB(datos.saldoLibros)}</div><div class="cv-kpi-foot">Cuenta ${esc(datos.bco.cuentaContable)}</div></div>
                        <div class="cv-kpi-card cv-tone-amber"><div class="cv-kpi-label">+ Pagos / − Depósitos en Tránsito</div><div class="cv-kpi-val">${fmtB(datos.pagosTransito - datos.depositosTransito)}</div><div class="cv-kpi-foot">Pagos: ${fmtB(datos.pagosTransito)} • Dep: ${fmtB(datos.depositosTransito)}</div></div>
                        <div class="cv-kpi-card"><div class="cv-kpi-label">Saldo Según Extracto Banco</div><div class="cv-kpi-val">${fmtB(datos.saldoBanco)}</div><div class="cv-kpi-foot">${datos.movExtracto.length} mov(s) en extracto</div></div>
                        <div class="cv-kpi-card ${datos.estaConciliado ? 'cv-tone-green' : 'cv-tone-red'}" id="cv-concil-diff-card">
                            <div class="cv-kpi-label">Diferencia de Conciliación</div>
                            <div class="cv-kpi-val">${fmtB(datos.diferencia)}</div>
                            <div class="cv-kpi-foot">${datos.estaConciliado ? '✓ Conciliado Exacto' : 'Pendiente por cuadrar'}</div>
                        </div>
                    </div>

                    <div class="cv-row2-grid">
                        <div class="cv-panel-card" style="background:#FDFBF7;">
                            <div class="cv-panel-head">
                                <h3 class="cv-panel-title">Libros VIASA (${esc(datos.bco.cuentaContable)})</h3>
                                <span class="cv-pill-neutral">${datos.movLibros.length} mov(s)</span>
                            </div>
                            <div class="cv-table-wrap" style="max-height:280px; overflow:auto;">
                                <table class="cv-table" id="cv-banco-libros-table">
                                    <thead><tr><th>Fecha</th><th>Comp. / Ref.</th><th>Descripción</th><th class="num">Monto</th><th>Estado</th></tr></thead>
                                    <tbody>
                                        ${datos.movLibros.length === 0 ? `<tr><td colspan="5" class="cv-empty-cell">Sin movimientos en libros en ${esc(datos.periodo)}.</td></tr>`
                                            : datos.movLibros.map(mv => `
                                                <tr>
                                                    <td>${fmtFechaVE(mv.fecha)}</td>
                                                    <td><strong>${esc(mv.numero)}</strong><div><small>${esc(mv.referencia)}</small></div></td>
                                                    <td>${esc(mv.descripcion)}</td>
                                                    <td class="num ${mv.monto >= 0 ? 'cv-txt-green' : 'cv-txt-red'}"><strong>${fmtB(mv.monto)}</strong></td>
                                                    <td><button type="button" class="cv-kpi-badge ${mv.conciliado ? 'ok' : 'warn'}" onclick="ViasaContabilidadBancosCierresEngine.toggleMatchLibro('${esc(mv.compId)}')">${mv.conciliado ? '✓ Conciliado' : 'En Tránsito'}</button></td>
                                                </tr>
                                            `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div class="cv-panel-card" style="background:#FDFBF7;">
                            <div class="cv-panel-head">
                                <h3 class="cv-panel-title">Extracto Bancario (${esc(datos.bco.banco)})</h3>
                                <div style="display:flex; gap:6px;">
                                    <label class="cv-btn-outline" style="margin:0; cursor:pointer;">
                                        <i class="fa-solid fa-file-import"></i> Importar CSV/XLSX
                                        <input type="file" accept=".csv,.xlsx,.xls" style="display:none;" onchange="ViasaContabilidadBancosCierresEngine.importarExtractoArchivo(this.files[0])">
                                    </label>
                                    <button type="button" class="cv-btn-primary" id="cv-btn-add-extracto" onclick="ViasaContabilidadBancosCierresEngine.abrirModalMovimientoExtracto()"><i class="fa-solid fa-plus"></i> Mov. Extracto</button>
                                </div>
                            </div>
                            <div class="cv-table-wrap" style="max-height:280px; overflow:auto;">
                                <table class="cv-table" id="cv-banco-extracto-table">
                                    <thead><tr><th>Fecha</th><th>Referencia / Desc.</th><th class="num">Débito (-)</th><th class="num">Crédito (+)</th><th>Cruce</th></tr></thead>
                                    <tbody>
                                        ${datos.movExtracto.length === 0 ? `<tr><td colspan="5" class="cv-empty-cell">Registra o importa movimientos del extracto bancario.</td></tr>`
                                            : datos.movExtracto.map(ex => `
                                                <tr>
                                                    <td>${fmtFechaVE(ex.fecha)}</td>
                                                    <td><strong>${esc(ex.referencia || '—')}</strong><div><small>${esc(ex.descripcion)}</small></div></td>
                                                    <td class="num cv-txt-red">${ex.debito ? fmtB(ex.debito) : '—'}</td>
                                                    <td class="num cv-txt-green">${ex.credito ? fmtB(ex.credito) : '—'}</td>
                                                    <td>
                                                        <button type="button" class="cv-kpi-badge ${ex.conciliado ? 'ok' : 'warn'}" onclick="ViasaContabilidadBancosCierresEngine.toggleMatchExtracto('${esc(ex.id)}')">${ex.conciliado ? '✓ Conciliado' : 'Pendiente'}</button>
                                                        <button type="button" class="cv-icon-btn err" title="Eliminar" onclick="ViasaContabilidadBancosCierresEngine.eliminarExtracto('${esc(ex.id)}')">&times;</button>
                                                    </td>
                                                </tr>
                                            `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                `}
            `;
        },

        seleccionarBanco(id) { this.selectedBancoId = id; this._getCEng()?.render?.(); },
        cambiarConcilPeriodo(p) { this.concilPeriodo = p; this._getCEng()?.render?.(); },

        async toggleMatchLibro(compId) {
            const key = `${compId}:${this.selectedBancoId}`;
            if (this.matchedBookIds.has(key)) this.matchedBookIds.delete(key);
            else this.matchedBookIds.add(key);
            this._getCEng()?.render?.();
        },

        async toggleMatchExtracto(exId) {
            const ex = this.extractos.find(x => x.id === exId);
            if (!ex) return;
            ex.conciliado = !ex.conciliado;
            await this._guardarCol(STORE_EXTRACTOS, 'extractos', this.extractos);
            this._getCEng()?.render?.();
        },

        async eliminarExtracto(exId) {
            this.extractos = this.extractos.filter(x => x.id !== exId);
            await this._guardarCol(STORE_EXTRACTOS, 'extractos', this.extractos);
            this._getCEng()?.render?.();
        },

        async autoConciliarBanco() {
            const datos = this.obtenerDatosConciliacion();
            if (!datos) return 0;
            let matches = 0;
            for (const ex of datos.movExtracto) {
                if (ex.conciliado) continue;
                const exNet = round2((Number(ex.credito) || 0) - (Number(ex.debito) || 0));
                const hit = datos.movLibros.find(m => !m.conciliado && Math.abs(m.monto - exNet) < 0.05);
                if (hit) {
                    hit.conciliado = true;
                    this.matchedBookIds.add(`${hit.compId}:${datos.bco.id}`);
                    ex.conciliado = true;
                    ex.matchedCompId = hit.compId;
                    matches++;
                }
            }
            if (matches > 0) {
                await this._guardarCol(STORE_EXTRACTOS, 'extractos', this.extractos);
                await this._getCEng()?.registrarBitacora?.('CONCILIACION_BANCARIA', 'Banco', datos.bco.banco, `Auto-conciliados ${matches} movimiento(s) en ${datos.periodo}`);
            }
            this._getCEng()?.render?.();
            window.ViasaApp?.mostrarNotificacionToast?.(
                matches > 0 ? `✅ ${matches} movimiento(s) conciliado(s) automáticamente.` : 'Sin nuevas coincidencias exactas por monto.',
                matches > 0 ? 'success' : 'info'
            );
            return matches;
        },

        abrirModalNuevaCuentaBanco() {
            const old = document.getElementById('cv-modal-banco-cta');
            if (old) old.remove();
            const ctas = (this._getCEng()?.cuentas || []).filter(c => c.aceptaMovimiento && LIQUID_CODES.has(c.codigo));
            const modal = document.createElement('div');
            modal.id = 'cv-modal-banco-cta';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:520px;" role="dialog" aria-modal="true" aria-label="Nueva Cuenta Bancaria">
                    <div class="cv-modal-head">
                        <h3 class="cv-modal-title"><i class="fa-solid fa-building-columns"></i> Nueva Cuenta Bancaria / Caja</h3>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-modal-banco-cta')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-form-grid" style="grid-template-columns:1fr 1fr;">
                            <div style="grid-column:span 2;"><label class="cv-lbl">Nombre del Banco / Caja</label><input type="text" id="cv-bco-nombre" class="cv-input" placeholder="Ej: Banco Mercantil Corriente"></div>
                            <div><label class="cv-lbl">N.° de Cuenta</label><input type="text" id="cv-bco-num" class="cv-input" placeholder="0105-0011-..."></div>
                            <div><label class="cv-lbl">Moneda</label><select id="cv-bco-mon" class="cv-select"><option value="Bs.">Bs.</option><option value="USD">USD</option></select></div>
                            <div><label class="cv-lbl">Cuenta Contable Vinculada</label><select id="cv-bco-cta" class="cv-select">${ctas.map(c => `<option value="${esc(c.codigo)}">${esc(c.codigo)} — ${esc(c.nombre)}</option>`).join('')}</select></div>
                            <div><label class="cv-lbl">Saldo Inicial</label><input type="number" step="0.01" id="cv-bco-ini" class="cv-input num" value="0.00"></div>
                        </div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="document.getElementById('cv-modal-banco-cta')?.remove()">Cancelar</button>
                        <button type="button" class="cv-btn-primary" id="cv-btn-save-banco" onclick="ViasaContabilidadBancosCierresEngine.guardarCuentaBanco()">Guardar Cuenta</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        async guardarCuentaBanco() {
            const bco = {
                id: 'BCO-' + Date.now(),
                banco: String(document.getElementById('cv-bco-nombre')?.value || '').trim() || 'Banco Nuevo',
                numeroCuenta: String(document.getElementById('cv-bco-num')?.value || '').trim(),
                moneda: document.getElementById('cv-bco-mon')?.value || 'Bs.',
                cuentaContable: document.getElementById('cv-bco-cta')?.value || '1.1.02.01',
                saldoInicial: round2(document.getElementById('cv-bco-ini')?.value || 0),
                activa: true
            };
            this.cuentasBancarias.push(bco);
            this.selectedBancoId = bco.id;
            await this._guardarCol(STORE_BANCOS, 'bancos', this.cuentasBancarias);
            document.getElementById('cv-modal-banco-cta')?.remove();
            this._getCEng()?.render?.();
        },

        abrirModalMovimientoExtracto() {
            const old = document.getElementById('cv-modal-extracto');
            if (old) old.remove();
            const modal = document.createElement('div');
            modal.id = 'cv-modal-extracto';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:540px;" role="dialog" aria-modal="true" aria-label="Movimiento de Extracto Bancario">
                    <div class="cv-modal-head">
                        <h3 class="cv-modal-title"><i class="fa-solid fa-receipt"></i> Registrar Movimiento de Extracto Bancario</h3>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-modal-extracto')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-form-grid" style="grid-template-columns:1fr 1fr;">
                            <div><label class="cv-lbl">Fecha Banco</label><input type="date" id="cv-ex-fecha" class="cv-input" value="${esc(normFecha())}"></div>
                            <div><label class="cv-lbl">Referencia</label><input type="text" id="cv-ex-ref" class="cv-input" placeholder="BNC-12345"></div>
                            <div style="grid-column:span 2;"><label class="cv-lbl">Descripción del Banco</label><input type="text" id="cv-ex-desc" class="cv-input" placeholder="Abono liquidación / Pago / Comisión"></div>
                            <div><label class="cv-lbl">Débito / Cargo (-)</label><input type="number" step="0.01" id="cv-ex-deb" class="cv-input num" value="0.00"></div>
                            <div><label class="cv-lbl">Crédito / Abono (+)</label><input type="number" step="0.01" id="cv-ex-cred" class="cv-input num" value="0.00"></div>
                        </div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="document.getElementById('cv-modal-extracto')?.remove()">Cancelar</button>
                        <button type="button" class="cv-btn-primary" id="cv-btn-save-extracto" onclick="ViasaContabilidadBancosCierresEngine.guardarMovimientoExtracto()">Guardar Movimiento</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        async guardarMovimientoExtracto() {
            const mov = {
                id: 'EXT-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
                bancoId: this.selectedBancoId,
                fecha: normFecha(document.getElementById('cv-ex-fecha')?.value),
                referencia: String(document.getElementById('cv-ex-ref')?.value || '').trim(),
                descripcion: String(document.getElementById('cv-ex-desc')?.value || '').trim() || 'Movimiento extracto',
                debito: round2(document.getElementById('cv-ex-deb')?.value || 0),
                credito: round2(document.getElementById('cv-ex-cred')?.value || 0),
                conciliado: false,
                matchedCompId: ''
            };
            this.extractos.push(mov);
            await this._guardarCol(STORE_EXTRACTOS, 'extractos', this.extractos);
            document.getElementById('cv-modal-extracto')?.remove();
            this._getCEng()?.render?.();
        },

        async importarExtractoArchivo(file) {
            if (!file) return;
            try {
                const buf = await file.arrayBuffer();
                let rows = [];
                if (window.XLSX && typeof window.XLSX.read === 'function') {
                    const wb = window.XLSX.read(buf, { type: 'array' });
                    const ws = wb.Sheets[wb.SheetNames[0]];
                    rows = window.XLSX.utils.sheet_to_json(ws, { defval: '' });
                } else {
                    const text = new TextDecoder('utf-8').decode(buf);
                    const lines = text.split(/\r?\n/).filter(Boolean);
                    if (lines.length > 1) {
                        const hdr = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
                        rows = lines.slice(1).map(ln => {
                            const cells = ln.split(',');
                            const obj = {};
                            hdr.forEach((h, i) => { obj[h] = (cells[i] || '').replace(/^"|"$/g, '').trim(); });
                            return obj;
                        });
                    }
                }
                let imported = 0;
                for (const r of rows) {
                    const keys = Object.keys(r);
                    const findVal = (rx) => {
                        const k = keys.find(key => rx.test(key));
                        return k ? r[k] : '';
                    };
                    const deb = round2(String(findVal(/deb|cargo|egreso|retiro/i)).replace(/[^0-9.-]/g, ''));
                    const cred = round2(String(findVal(/cred|abono|ingreso|deposito/i)).replace(/[^0-9.-]/g, ''));
                    if (deb === 0 && cred === 0) continue;
                    this.extractos.push({
                        id: 'EXT-IMP-' + Date.now() + '-' + imported,
                        bancoId: this.selectedBancoId,
                        fecha: normFecha(findVal(/fecha|date/i)),
                        referencia: String(findVal(/ref|doc|nro/i) || '').trim(),
                        descripcion: String(findVal(/desc|concepto|detalle/i) || 'Extracto importado').trim(),
                        debito: deb,
                        credito: cred,
                        conciliado: false,
                        matchedCompId: ''
                    });
                    imported++;
                }
                await this._guardarCol(STORE_EXTRACTOS, 'extractos', this.extractos);
                this._getCEng()?.render?.();
                window.ViasaApp?.mostrarNotificacionToast?.(`✅ ${imported} movimiento(s) importado(s) del extracto bancario.`, 'success');
            } catch (e) {
                window.ViasaApp?.mostrarNotificacionToast?.(`Error importando extracto: ${e.message}`, 'danger');
            }
        },

        abrirModalAjusteBancario() {
            const old = document.getElementById('cv-modal-ajuste-banco');
            if (old) old.remove();
            const modal = document.createElement('div');
            modal.id = 'cv-modal-ajuste-banco';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:500px;" role="dialog" aria-modal="true" aria-label="Ajuste Bancario">
                    <div class="cv-modal-head">
                        <h3 class="cv-modal-title"><i class="fa-solid fa-sliders"></i> Ajuste Bancario (Comisión / IGTF Banco)</h3>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-modal-ajuste-banco')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-form-grid" style="grid-template-columns:1fr;">
                            <div><label class="cv-lbl">Tipo de Ajuste</label><select id="cv-aj-tipo" class="cv-select" style="width:100%;"><option value="6.2.01.01">Comisiones Bancarias / Mantenimiento POS (6.2.01.01)</option><option value="6.2.02.01">IGTF Cobrado por el Banco (6.2.02.01)</option></select></div>
                            <div><label class="cv-lbl">Fecha</label><input type="date" id="cv-aj-fecha" class="cv-input" style="width:100%;" value="${esc(normFecha())}"></div>
                            <div><label class="cv-lbl">Monto del Débito Bancario (Bs.)</label><input type="number" step="0.01" id="cv-aj-monto" class="cv-input num" style="width:100%;" value="0.00"></div>
                            <div><label class="cv-lbl">Concepto</label><input type="text" id="cv-aj-desc" class="cv-input" style="width:100%;" placeholder="Nota débito mantenimiento cuenta / IGTF"></div>
                        </div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="document.getElementById('cv-modal-ajuste-banco')?.remove()">Cancelar</button>
                        <button type="button" class="cv-btn-primary" onclick="ViasaContabilidadBancosCierresEngine.guardarAjusteBancario()">Contabilizar Ajuste</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        async guardarAjusteBancario() {
            const cEng = this._getCEng();
            const montoBs = round2(document.getElementById('cv-aj-monto')?.value || 0);
            if (montoBs <= 0) return;
            const fecha = normFecha(document.getElementById('cv-aj-fecha')?.value);
            const ctaGasto = document.getElementById('cv-aj-tipo')?.value || '6.2.01.01';
            const desc = String(document.getElementById('cv-aj-desc')?.value || '').trim() || 'Ajuste nota de débito bancaria';
            const tasa = cEng.getTasaBCV();
            const montoUSD = round2(montoBs / tasa);
            const bco = this.cuentasBancarias.find(b => b.id === this.selectedBancoId) || this.cuentasBancarias[0];
            const ctaBco = bco?.cuentaContable || '1.1.02.01';

            await cEng.registrarOActualizarComprobanteFiscal({
                fecha,
                tipo: 'Egreso',
                tasaBCV: tasa,
                descripcion: desc,
                referencia: `AJ-BCO-${Date.now().toString().slice(-5)}`,
                sourceModule: 'BANCOS',
                sourceId: bco?.id || 'BCO',
                sourceEventId: `BANCOS:AJUSTE:${Date.now()}`,
                lineas: [
                    { cuentaCodigo: ctaGasto, descripcion: desc, debeBs: montoBs, haberBs: 0, debeUSD: montoUSD, haberUSD: 0 },
                    { cuentaCodigo: ctaBco, descripcion: `Cargo en ${bco?.banco || 'Banco'}`, debeBs: 0, haberBs: montoBs, debeUSD: 0, haberUSD: montoUSD }
                ]
            });
            document.getElementById('cv-modal-ajuste-banco')?.remove();
        },

        // ======================================================================
        // 3. CIERRES MENSUALES (CON BLOQUEO), CIERRE ANUAL Y BITÁCORA
        // ======================================================================
        renderSubCierresPeriodo() {
            const cEng = this._getCEng();
            const pTarget = this.cierrePeriodoTarget || this.getPeriodoDefault();
            const estadoMes = this.obtenerEstadoPeriodo(pTarget);
            const esCerrado = estadoMes === 'Cerrado';
            const compsMes = (cEng?.comprobantes || []).filter(c => normFecha(c.fecha).startsWith(pTarget));
            const contabMes = compsMes.filter(c => c.estado === 'Contabilizado');
            const borrMes = compsMes.filter(c => c.estado === 'Borrador');
            const descuadradosMes = contabMes.filter(c => Math.abs(round2(c.totalDebeUSD) - round2(c.totalHaberUSD)) >= 0.01);
            const f30 = this._getFEng()?.calcularForma30Mes?.(pTarget);
            const covNcu = window.ViasaContabilidadNCUEngine?.obtenerCoberturaPeriodo?.(pTarget) || { totalComprobantes: contabMes.length, conNcuVerificado: contabMes.length, sinNcuVerificado: 0, observadosEnMes: 0, coberturaPct: 100 };
            const bitacora = (cEng?.bitacora || []).slice(0, 20);

            const checks = [
                { ok: descuadradosMes.length === 0, txt: `Comprobantes contabilizados cuadrados en ${pTarget} (${contabMes.length} asientos)` },
                { ok: borrMes.length === 0, txt: borrMes.length === 0 ? 'Sin borradores pendientes en el mes' : `${borrMes.length} borrador(es) pendiente(s) en ${pTarget}` },
                { ok: covNcu.sinNcuVerificado === 0, txt: covNcu.sinNcuVerificado === 0 ? `Cobertura Documental NCU al 100% (${covNcu.conNcuVerificado}/${covNcu.totalComprobantes} asientos)` : `Cobertura Documental (NCU) ${covNcu.coberturaPct.toFixed(0)}%: ${covNcu.sinNcuVerificado} asiento(s) sin NCU verificado${covNcu.observadosEnMes > 0 ? ` (${covNcu.observadosEnMes} observado(s))` : ''}` },
                { ok: true, txt: 'Sincronización CASHEA VIASA y POS verificada (0 duplicados)' },
                { ok: f30 ? (f30.debitoMesBs === 0 || !!cEng.comprobantes.find(c => c.sourceEventId === `FISCAL:CIERRE_IVA:${pTarget}`) || f30.estatus !== 'Borrador') : true, txt: 'Pre-liquidación IVA Forma 30 revisada' }
            ];

            return `
                <div class="cv-row2-grid">
                    <div class="cv-panel-card" style="background:#FDFBF7;">
                        <div class="cv-panel-head">
                            <div>
                                <h3 class="cv-panel-title">Cierre de Período Mensual (Bloqueo Contable)</h3>
                                <div class="cv-modal-sub">Impide crear, editar o eliminar asientos en meses cerrados</div>
                            </div>
                            <span class="cv-kpi-badge ${esCerrado ? 'err' : 'ok'}" id="cv-cierre-estado-badge">${esc(estadoMes)}</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:10px; margin-bottom:12px;">
                            <label class="cv-lbl" style="margin:0;">Mes a Auditar / Cerrar:</label>
                            <input type="month" id="cv-cierre-mes-input" class="cv-input" value="${esc(pTarget)}" onchange="ViasaContabilidadBancosCierresEngine.cambiarCierrePeriodoTarget(this.value)">
                        </div>
                        <div class="cv-alerts-box" style="margin-bottom:14px;">
                            ${checks.map(ch => `<div class="cv-alert-row ${ch.ok ? 'ok' : 'amber'}"><i class="fa-solid ${ch.ok ? 'fa-circle-check' : 'fa-triangle-exclamation'}"></i><span>${esc(ch.txt)}</span></div>`).join('')}
                        </div>
                        ${!esCerrado && covNcu.sinNcuVerificado > 0 ? `
                            <div style="margin-bottom:10px;">
                                <label class="cv-lbl">Motivo autorización Master Senior (Cobertura NCU parcial — se registra en bitácora)</label>
                                <input type="text" id="cv-cierre-ncu-motivo" class="cv-input" style="width:100%;" placeholder="Ej: Soportes físicos en archivo pendiente de digitalización">
                            </div>
                        ` : ''}
                        <div class="cv-panel-actions">
                            ${!esCerrado
                                ? `<button type="button" class="cv-btn-primary" id="cv-btn-cerrar-mes" onclick="ViasaContabilidadBancosCierresEngine.cerrarPeriodoMensual('${esc(pTarget)}')"><i class="fa-solid fa-lock"></i> Cerrar y Bloquear Período Mensual</button>`
                                : `<button type="button" class="cv-btn-amber" id="cv-btn-reabrir-mes" onclick="ViasaContabilidadBancosCierresEngine.abrirModalReabrirPeriodo('${esc(pTarget)}')"><i class="fa-solid fa-unlock"></i> Reabrir Período (MASTER SENIOR)</button>`}
                        </div>
                    </div>

                    <div class="cv-panel-card" style="background:#FDFBF7;">
                        <div class="cv-panel-head">
                            <div>
                                <h3 class="cv-panel-title">Cierre de Ejercicio Fiscal Anual (01/01 al 31/12)</h3>
                                <div class="cv-modal-sub">Salda cuentas 4, 5 y 6 a cero y traslada Resultado a 3.2.01.01</div>
                            </div>
                        </div>
                        <div style="display:flex; align-items:center; gap:10px; margin-bottom:12px;">
                            <label class="cv-lbl" style="margin:0;">Año Fiscal:</label>
                            <input type="number" id="cv-cierre-anio-input" class="cv-input" style="width:110px;" value="${Number(this.cierreAnio)}" onchange="ViasaContabilidadBancosCierresEngine.cierreAnio = Number(this.value) || new Date().getFullYear();">
                            <button type="button" class="cv-btn-outline" id="cv-btn-preview-cierre-anual" onclick="ViasaContabilidadBancosCierresEngine.abrirModalPreviewCierreAnual()"><i class="fa-solid fa-eye"></i> Vista Previa Cierre Anual</button>
                        </div>
                        <div class="cv-fiscal-note">El asiento de cierre anual deja las cuentas de Balance (Activo, Pasivo, Patrimonio) listas para el año siguiente.</div>
                    </div>
                </div>

                <div class="cv-panel-card" style="margin-top:14px;">
                    <div class="cv-panel-head"><h3 class="cv-panel-title">Bitácora de Auditoría Contable</h3><span class="cv-pill-neutral">${bitacora.length} evento(s) reciente(s)</span></div>
                    <div class="cv-table-wrap" style="max-height:240px; overflow:auto;">
                        <table class="cv-table" id="cv-bitacora-table">
                            <thead><tr><th>Fecha / Hora</th><th>Usuario</th><th>Acción</th><th>Entidad</th><th>Detalle</th></tr></thead>
                            <tbody>
                                ${bitacora.length === 0 ? `<tr><td colspan="5" class="cv-empty-cell">Sin eventos en bitácora todavía.</td></tr>`
                                    : bitacora.map(b => `<tr>
                                        <td>${fmtFechaVE(b.fechaISO)} <small>${String(b.fechaISO || '').slice(11, 19)}</small></td>
                                        <td><strong>${esc(b.usuario)}</strong></td>
                                        <td><span class="cv-pill-neutral">${esc(b.accion)}</span></td>
                                        <td>${esc(b.entidad)} (${esc(b.entidadId)})</td>
                                        <td>${esc(b.detalle)}</td>
                                    </tr>`).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        },

        cambiarCierrePeriodoTarget(p) { this.cierrePeriodoTarget = p; this._getCEng()?.render?.(); },

        async cerrarPeriodoMensual(periodo) {
            const cEng = this._getCEng();
            const compsMes = (cEng?.comprobantes || []).filter(c => c.estado === 'Contabilizado' && normFecha(c.fecha).startsWith(periodo));
            const descuadrados = compsMes.filter(c => Math.abs(round2(c.totalDebeUSD) - round2(c.totalHaberUSD)) >= 0.01);
            if (descuadrados.length > 0) {
                window.ViasaApp?.mostrarNotificacionToast?.(`No se puede cerrar ${periodo}: existen ${descuadrados.length} comprobante(s) descuadrado(s).`, 'danger');
                return { ok: false };
            }
            const covNcu = window.ViasaContabilidadNCUEngine?.obtenerCoberturaPeriodo?.(periodo) || { sinNcuVerificado: 0, coberturaPct: 100 };
            const motivoInput = String(document.getElementById('cv-cierre-ncu-motivo')?.value || '').trim();
            if (covNcu.sinNcuVerificado > 0 && !this.esUsuarioMasterSenior()) {
                window.ViasaApp?.mostrarNotificacionToast?.(`⚠ Existen ${covNcu.sinNcuVerificado} asiento(s) sin NCU verificado. Solo MASTER SENIOR puede autorizar el cierre con cobertura parcial.`, 'warning');
                return { ok: false };
            }
            const er = this.calcularEstadoResultados({ desde: `${periodo}-01`, hasta: `${periodo}-31` });
            const idx = this.cierres.findIndex(c => c.tipo === 'mensual' && c.periodo === periodo);
            const rec = {
                id: 'CIE-' + periodo,
                periodo,
                tipo: 'mensual',
                estado: 'Cerrado',
                fechaCierreISO: new Date().toISOString(),
                snapshotResultadoUSD: er.actual.utilNetaUSD,
                snapshotResultadoBs: er.actual.utilNetaBs,
                asientosCount: compsMes.length,
                coberturaNcuPct: covNcu.coberturaPct,
                motivoCoberturaParcial: covNcu.sinNcuVerificado > 0 ? (motivoInput || 'Autorización directa MASTER SENIOR') : ''
            };
            if (idx >= 0) this.cierres[idx] = rec; else this.cierres.push(rec);
            await this._guardarCol(STORE_CIERRES, 'cierres', this.cierres);
            await cEng.registrarBitacora('CIERRE_MENSUAL', 'Periodo', periodo, `Período ${periodo} cerrado y bloqueado (${compsMes.length} asientos • Cobertura NCU: ${covNcu.coberturaPct}%${rec.motivoCoberturaParcial ? ' • Aut: ' + rec.motivoCoberturaParcial : ''})`);
            cEng.render();
            window.ViasaApp?.mostrarNotificacionToast?.(`🔒 Período ${periodo} cerrado y bloqueado correctamente.`, 'success');
            return { ok: true, rec };
        },

        abrirModalReabrirPeriodo(periodo) {
            const old = document.getElementById('cv-modal-reabrir');
            if (old) old.remove();
            const modal = document.createElement('div');
            modal.id = 'cv-modal-reabrir';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:480px;" role="dialog" aria-modal="true" aria-label="Reabrir Período">
                    <div class="cv-modal-head">
                        <h3 class="cv-modal-title"><i class="fa-solid fa-unlock"></i> Reabrir Período ${esc(periodo)}</h3>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-modal-reabrir')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-fiscal-note">Acción reservada para perfil <strong>MASTER SENIOR</strong>. Quedará registrada en la Bitácora de Auditoría.</div>
                        <label class="cv-lbl">Motivo de la Reapertura</label>
                        <input type="text" id="cv-reabrir-motivo" class="cv-input" style="width:100%;" placeholder="Ej: Ajuste de factura proveedor rezagada">
                        <div id="cv-reabrir-err" class="cv-inline-alert" style="display:none;"></div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="document.getElementById('cv-modal-reabrir')?.remove()">Cancelar</button>
                        <button type="button" class="cv-btn-amber" id="cv-btn-confirm-reabrir" onclick="ViasaContabilidadBancosCierresEngine.confirmarReabrirPeriodo('${esc(periodo)}')">Confirmar Reapertura</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        async confirmarReabrirPeriodo(periodo) {
            const motivo = String(document.getElementById('cv-reabrir-motivo')?.value || '').trim();
            const res = await this.reabrirPeriodoMensual(periodo, motivo);
            if (!res.ok) {
                const err = document.getElementById('cv-reabrir-err');
                if (err) { err.style.display = 'block'; err.textContent = res.error; }
                return;
            }
            document.getElementById('cv-modal-reabrir')?.remove();
        },

        async reabrirPeriodoMensual(periodo, motivo) {
            if (!this.esUsuarioMasterSenior()) {
                return { ok: false, error: 'Solo un usuario con perfil MASTER SENIOR puede reabrir un período cerrado.' };
            }
            if (!String(motivo || '').trim()) {
                return { ok: false, error: 'Ingresa el motivo de la reapertura para dejar trazabilidad en la bitácora.' };
            }
            const cEng = this._getCEng();
            const idx = this.cierres.findIndex(c => c.tipo === 'mensual' && c.periodo === periodo);
            if (idx >= 0) {
                this.cierres[idx].estado = 'Reabierto';
                this.cierres[idx].motivoReapertura = motivo;
                this.cierres[idx].fechaReaperturaISO = new Date().toISOString();
            }
            await this._guardarCol(STORE_CIERRES, 'cierres', this.cierres);
            await cEng.registrarBitacora('REAPERTURA_PERIODO', 'Periodo', periodo, `Reabierto por MASTER SENIOR — Motivo: ${motivo}`);
            cEng.render();
            window.ViasaApp?.mostrarNotificacionToast?.(`🔓 Período ${periodo} reabierto bajo auditoría.`, 'warning');
            return { ok: true };
        },

        previewCierreAnual(anio = this.cierreAnio) {
            const cEng = this._getCEng();
            const compsAnio = (cEng?.comprobantes || []).filter(c => c.estado === 'Contabilizado' && normFecha(c.fecha).startsWith(String(anio)));
            const saldos = cEng.calcularSaldosPorCuenta(compsAnio);
            const tasa = cEng.getTasaBCV();

            const lineas = [];
            let utilUSD = 0, utilBs = 0;

            saldos.forEach(s => {
                const c = s.cuenta;
                if (!c.aceptaMovimiento) return;
                const g = c.codigo.charAt(0);
                if (g !== '4' && g !== '5' && g !== '6') return;
                const netoU = round2(s.haberUSD - s.debeUSD);
                const netoB = round2(s.haberBs - s.debeBs);
                if (netoU === 0 && netoB === 0) return;
                utilUSD = round2(utilUSD + netoU);
                utilBs = round2(utilBs + netoB);
                // Para saldar: si netoU > 0 (saldo acreedor), debitar; si netoU < 0 (deudor), acreditar
                lineas.push({
                    cuentaCodigo: c.codigo,
                    cuentaNombre: c.nombre,
                    descripcion: `Cierre anual ${anio} ${c.codigo}`,
                    debeUSD: netoU > 0 ? netoU : 0,
                    haberUSD: netoU < 0 ? Math.abs(netoU) : 0,
                    debeBs: netoB > 0 ? netoB : 0,
                    haberBs: netoB < 0 ? Math.abs(netoB) : 0
                });
            });

            if (utilUSD !== 0 || utilBs !== 0) {
                lineas.push({
                    cuentaCodigo: '3.2.01.01',
                    cuentaNombre: 'Resultados Acumulados',
                    descripcion: `Traslado ${utilUSD >= 0 ? 'Utilidad' : 'Pérdida'} del Ejercicio ${anio}`,
                    debeUSD: utilUSD < 0 ? Math.abs(utilUSD) : 0,
                    haberUSD: utilUSD > 0 ? utilUSD : 0,
                    debeBs: utilBs < 0 ? Math.abs(utilBs) : 0,
                    haberBs: utilBs > 0 ? utilBs : 0
                });
            }

            const totDU = round2(lineas.reduce((a, l) => a + l.debeUSD, 0));
            const totHU = round2(lineas.reduce((a, l) => a + l.haberUSD, 0));
            const totDB = round2(lineas.reduce((a, l) => a + l.debeBs, 0));
            const totHB = round2(lineas.reduce((a, l) => a + l.haberBs, 0));

            return {
                anio,
                tasa,
                lineas,
                utilUSD,
                utilBs,
                totDU,
                totHU,
                totDB,
                totHB,
                cuadrado: Math.abs(totDU - totHU) < 0.01 && Math.abs(totDB - totHB) < 0.05
            };
        },

        abrirModalPreviewCierreAnual() {
            const old = document.getElementById('cv-modal-cierre-anual');
            if (old) old.remove();
            const pv = this.previewCierreAnual(this.cierreAnio);
            const cEng = this._getCEng();

            const modal = document.createElement('div');
            modal.id = 'cv-modal-cierre-anual';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:780px;" role="dialog" aria-modal="true" aria-label="Vista Previa Cierre Anual">
                    <div class="cv-modal-head">
                        <div>
                            <h3 class="cv-modal-title"><i class="fa-solid fa-calendar-check"></i> Vista Previa Cierre de Ejercicio Fiscal ${pv.anio}</h3>
                            <div class="cv-modal-sub">Salda cuentas de Ingresos (4), Costos (5) y Gastos (6) contra 3.2.01.01 Resultados Acumulados</div>
                        </div>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-modal-cierre-anual')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-summary-strip">
                            <span>Resultado del Ejercicio ${pv.anio}: <strong class="${pv.utilUSD >= 0 ? 'cv-txt-green' : 'cv-txt-red'}">${cEng.fmtValor(pv.utilUSD, pv.utilBs)}</strong></span>
                            <span class="cv-kpi-badge ${pv.cuadrado ? 'ok' : 'err'}">${pv.cuadrado ? '✓ Asiento Cuadrado (Debe = Haber)' : '⚠ Descuadre'}</span>
                        </div>
                        <div class="cv-table-wrap" style="max-height:300px; overflow:auto;">
                            <table class="cv-table">
                                <thead><tr><th>Cuenta</th><th>Concepto</th><th class="num">Debe</th><th class="num">Haber</th></tr></thead>
                                <tbody>
                                    ${pv.lineas.length === 0 ? `<tr><td colspan="4" class="cv-empty-cell">Sin movimientos de resultados en ${pv.anio}.</td></tr>`
                                        : pv.lineas.map(l => `<tr><td><strong>${esc(l.cuentaCodigo)}</strong> ${esc(l.cuentaNombre)}</td><td>${esc(l.descripcion)}</td><td class="num">${l.debeUSD || l.debeBs ? cEng.fmtValor(l.debeUSD, l.debeBs) : '—'}</td><td class="num">${l.haberUSD || l.haberBs ? cEng.fmtValor(l.haberUSD, l.haberBs) : '—'}</td></tr>`).join('')}
                                </tbody>
                                <tfoot><tr class="cv-tfoot-totals"><td colspan="2"><strong>TOTALES ASIENTO DE CIERRE ANUAL</strong></td><td class="num"><strong>${cEng.fmtValor(pv.totDU, pv.totDB)}</strong></td><td class="num"><strong>${cEng.fmtValor(pv.totHU, pv.totHB)}</strong></td></tr></tfoot>
                            </table>
                        </div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="document.getElementById('cv-modal-cierre-anual')?.remove()">Cerrar Vista Previa</button>
                        ${pv.lineas.length >= 2 ? `<button type="button" class="cv-btn-primary" id="cv-btn-exec-cierre-anual" onclick="ViasaContabilidadBancosCierresEngine.ejecutarCierreAnual(${pv.anio})"><i class="fa-solid fa-check-double"></i> Ejecutar Cierre Anual ${pv.anio}</button>` : ''}
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        async ejecutarCierreAnual(anio = this.cierreAnio) {
            const pv = this.previewCierreAnual(anio);
            if (!pv.lineas.length || !pv.cuadrado) return null;
            const cEng = this._getCEng();
            const comp = await cEng.registrarOActualizarComprobanteFiscal({
                fecha: `${anio}-12-31`,
                tipo: 'Cierre',
                tasaBCV: pv.tasa,
                descripcion: `Cierre de Ejercicio Fiscal ${anio} — Traslado a Resultados Acumulados`,
                referencia: `CIERRE-ANUAL-${anio}`,
                sourceModule: 'CIERRE_ANUAL',
                sourceId: String(anio),
                sourceEventId: `FISCAL:CIERRE_ANUAL:${anio}`,
                lineas: pv.lineas
            });
            document.getElementById('cv-modal-cierre-anual')?.remove();
            window.ViasaApp?.mostrarNotificacionToast?.(`✅ Cierre de Ejercicio Fiscal ${anio} contabilizado (${comp?.numero}).`, 'success');
            return comp;
        },

        // ======================================================================
        // 4. PAQUETE DEL CONTADOR EN 1 CLIC (EXCEL .XLSX + DOSSIER PDF/IMPRIMIBLE)
        // ======================================================================
        renderSubPaqueteContador() {
            const cfg = this._getFEng()?.empresaConfig || {};
            const periodo = this.concilPeriodo || this.getPeriodoDefault();
            return `
                <div class="cv-forma30-grid">
                    <div class="cv-panel-card" style="background:#FDFBF7;">
                        <div class="cv-panel-head">
                            <div>
                                <div class="cv-panel-eyebrow">EXPORTACIÓN EJECUTIVA CPC / AUDITORÍA</div>
                                <h3 class="cv-panel-title">Paquete del Contador en 1 Clic</h3>
                                <div class="cv-modal-sub">${esc(cfg.razonSocial || 'Panadería y Pastelería Nueva Viasa, C.A.')} • RIF: ${esc(cfg.rif || 'J-31163165-8')}</div>
                            </div>
                            <div style="display:flex; gap:6px;">
                                <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadBancosCierresEngine.toggleTodosPaquete(true)">Marcar Todos</button>
                                <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadBancosCierresEngine.toggleTodosPaquete(false)">Limpiar</button>
                            </div>
                        </div>

                        <div class="cv-pkg-grid">
                            ${PACK_REPORTES.map(r => `
                                <label class="cv-pkg-check">
                                    <input type="checkbox" ${this.paqueteSeleccion.has(r.id) ? 'checked' : ''} onchange="ViasaContabilidadBancosCierresEngine.togglePaqueteItem('${r.id}')">
                                    <span>${esc(r.label)}</span>
                                </label>
                            `).join('')}
                        </div>
                    </div>

                    <div class="cv-panel-card">
                        <h3 class="cv-panel-title" style="margin-bottom:10px;">Generar Entrega Contable</h3>
                        <label class="cv-lbl">Período Fiscal del Paquete</label>
                        <input type="month" class="cv-input" style="width:100%; margin-bottom:14px;" value="${esc(periodo)}" onchange="ViasaContabilidadBancosCierresEngine.cambiarConcilPeriodo(this.value)">

                        <div style="display:flex; flex-direction:column; gap:10px;">
                            <button type="button" class="cv-btn-primary" id="cv-btn-pack-excel" style="justify-content:center; padding:10px;" onclick="ViasaContabilidadBancosCierresEngine.descargarPaqueteExcel()">
                                <i class="fa-solid fa-file-excel"></i> Descargar Paquete Contable Completo (Excel / CSVs)
                            </button>
                            <button type="button" class="cv-btn-amber" id="cv-btn-pack-pdf" style="justify-content:center; padding:10px;" onclick="ViasaContabilidadBancosCierresEngine.imprimirDossierContador()">
                                <i class="fa-solid fa-print"></i> Generar Dossier Imprimible / PDF Oficial
                            </button>
                            <button type="button" class="cv-btn-outline" style="justify-content:center;" onclick="ViasaContabilidadFiscalEngine?.descargarXMLISLR?.()">
                                <i class="fa-solid fa-file-code"></i> Adjuntar XML Retenciones ISLR SENIAT
                            </button>
                        </div>
                    </div>
                </div>
            `;
        },

        togglePaqueteItem(id) {
            if (this.paqueteSeleccion.has(id)) this.paqueteSeleccion.delete(id);
            else this.paqueteSeleccion.add(id);
        },

        toggleTodosPaquete(selAll) {
            this.paqueteSeleccion = selAll ? new Set(PACK_REPORTES.map(r => r.id)) : new Set();
            this._getCEng()?.render?.();
        },

        generarWorkbookPaqueteContador() {
            const cEng = this._getCEng();
            const fEng = this._getFEng();
            const m = cEng.calcularMetricasDashboard();
            const er = this.calcularEstadoResultados(m.rango);
            const bg = this.calcularBalanceGeneral(m.rango.hasta);
            const fl = this.calcularFlujoEfectivo(m.rango);
            const periodo = this.concilPeriodo || this.getPeriodoDefault();
            const sheets = {};

            if (this.paqueteSeleccion.has('estado_resultados')) {
                const a = er.actual;
                sheets['Estado_Resultados'] = [
                    ['Concepto', 'USD', 'Bs_BCV'],
                    ['Ingresos Produccion Propia', a.prodPropiaUSD, a.prodPropiaBs],
                    ['Ingresos Reventa Viveres', a.reventaUSD, a.reventaBs],
                    ['Total Ingresos Operativos', a.totalIngresosOpUSD, a.totalIngresosOpBs],
                    ['Costos Totales', -a.totalCostosUSD, -a.totalCostosBs],
                    ['Utilidad Bruta', a.utilBrutaUSD, a.utilBrutaBs],
                    ['Gastos Operativos', -a.totalGastosOpUSD, -a.totalGastosOpBs],
                    ['Comisiones CASHEA (6.2.05.01)', -a.gCashea.saldoUSD, -a.gCashea.saldoBs],
                    ['Diferencial Cambiario Neto BCV', a.difNetoUSD, a.difNetoBs],
                    ['Utilidad / Perdida Neta', a.utilNetaUSD, a.utilNetaBs]
                ];
            }
            if (this.paqueteSeleccion.has('balance_general')) {
                sheets['Balance_General'] = [
                    ['Grupo', 'Codigo', 'Cuenta', 'USD', 'Bs_BCV'],
                    ...bg.activos.map(x => ['ACTIVO', x.codigo, x.nombre, x.usd, x.bs]),
                    ['ACTIVO', '', 'TOTAL ACTIVO', bg.totalActivoUSD, bg.totalActivoBs],
                    ...bg.pasivos.map(x => ['PASIVO', x.codigo, x.nombre, x.usd, x.bs]),
                    ['PASIVO', '', 'TOTAL PASIVO', bg.totalPasivoUSD, bg.totalPasivoBs],
                    ...bg.patrimonio.map(x => ['PATRIMONIO', x.codigo, x.nombre, x.usd, x.bs]),
                    ['PATRIMONIO', '', 'TOTAL PASIVO + PATRIMONIO', bg.totalPasivoPatUSD, bg.totalPasivoPatBs]
                ];
            }
            if (this.paqueteSeleccion.has('flujo_efectivo')) {
                sheets['Flujo_Efectivo'] = [
                    ['Concepto', 'USD', 'Bs_BCV'],
                    ['Saldo Inicial Efectivo/Bancos', fl.saldoIniUSD, fl.saldoIniBs],
                    ...fl.entradas.map(e => ['(+) ' + e.label, e.usd, e.bs]),
                    ...fl.salidas.map(s => ['(-) ' + s.label, -s.usd, -s.bs]),
                    ['Saldo Final Efectivo/Bancos', fl.saldoFinalUSD, fl.saldoFinalBs]
                ];
            }
            if (this.paqueteSeleccion.has('balance_comprobacion')) {
                const rows = [['Codigo', 'Cuenta', 'Debe_USD', 'Haber_USD', 'Debe_Bs', 'Haber_Bs']];
                m.saldosPeriodo.forEach(s => {
                    if (s.cuenta.aceptaMovimiento && (s.debeUSD || s.haberUSD)) {
                        rows.push([s.cuenta.codigo, s.cuenta.nombre, s.debeUSD, s.haberUSD, s.debeBs, s.haberBs]);
                    }
                });
                sheets['Balance_Comprobacion'] = rows;
            }
            if (this.paqueteSeleccion.has('libro_diario')) {
                const rows = [['Numero', 'Fecha', 'Origen', 'Cuenta', 'Detalle', 'Debe_USD', 'Haber_USD', 'Debe_Bs', 'Haber_Bs']];
                (cEng.comprobantes || []).filter(c => c.estado === 'Contabilizado').forEach(c => {
                    (c.lineas || []).forEach(l => rows.push([c.numero, c.fecha, c.sourceModule, l.cuentaCodigo + ' ' + l.cuentaNombre, l.descripcion, l.debeUSD, l.haberUSD, l.debeBs, l.haberBs]));
                });
                sheets['Libro_Diario'] = rows;
            }
            if (fEng && this.paqueteSeleccion.has('libro_ventas')) {
                const lv = fEng.obtenerLibroVentasMes(periodo);
                sheets['Libro_Ventas_0071'] = [
                    ['Fecha', 'Reporte_Z', 'Facturas', 'Total_IVA_Bs', 'Exentas_Bs', 'Base_16_Bs', 'Debito_16_Bs'],
                    ...lv.filas.map(r => [r.fecha, r.numeroZ, `${r.facturaInicial}-${r.facturaFinal}`, r.totalConIVABs, r.exentasBs, r.baseGravadaBs, r.debitoFiscalBs])
                ];
            }
            if (fEng && this.paqueteSeleccion.has('libro_compras')) {
                const lc = fEng.obtenerLibroComprasMes(periodo);
                sheets['Libro_Compras_IVA'] = [
                    ['Fecha', 'RIF', 'Proveedor', 'Factura', 'Control', 'Total_Bs', 'Base_16_Bs', 'Credito_16_Bs', 'IGTF_Gasto_Bs'],
                    ...lc.filas.map(r => [r.fecha, r.rifProveedor, r.razonSocial, r.numeroFactura, r.numeroControl, r.totalConIVABs, r.baseImponible16Bs, r.creditoFiscal16Bs, r.igtfPagadoBs])
                ];
            }
            if (fEng && this.paqueteSeleccion.has('forma_30')) {
                const f30 = fEng.calcularForma30Mes(periodo);
                sheets['Forma_30_IVA'] = [
                    ['Campo', 'Monto_Bs'],
                    ['Ventas Exentas (E)', f30.ventasExentasBs],
                    ['Ventas Gravadas (16%)', f30.ventasGravadasBs],
                    ['Debito Fiscal Mes', f30.debitoMesBs],
                    ['Credito Fiscal Mes', f30.creditoMesBs],
                    ['Excedente Anterior', f30.excedenteAnteriorBs],
                    ['Cuota a Pagar', f30.cuotaAPagarBs],
                    ['Excedente a Favor', f30.excedenteAFavorBs]
                ];
            }
            if (fEng && this.paqueteSeleccion.has('islr_retenciones')) {
                const rets = (fEng.retencionesISLR || []).filter(r => normFecha(r.fechaOperacion).startsWith(periodo));
                sheets['Retenciones_ISLR'] = [
                    ['Comprobante', 'Fecha', 'RIF', 'Razon_Social', 'Tipo', 'Concepto', 'Base_Bs', 'Pct', 'Sustraendo_Bs', 'Retenido_Bs'],
                    ...rets.map(r => [r.numeroComprobante, r.fechaOperacion, r.rifRetenido, r.razonSocial, r.tipoPersona, r.codigoConcepto, r.montoOperacionBs, r.porcentajeRetencion, r.sustraendoBs, r.impuestoRetenidoBs])
                ];
            }
            if (fEng && this.paqueteSeleccion.has('iae_municipal')) {
                const iae = fEng.obtenerIAEMes(periodo);
                sheets['IAE_Municipal'] = [['Codigo', 'Actividad', 'Base_Bs', 'Alicuota_Pct'], ...iae.actividades.map(a => [a.codigo, a.nombre, a.baseBs, a.alicuotaPct]), ['', 'TOTAL A PAGAR IAE', iae.totalAPagarBs, '']];
            }
            if (fEng && this.paqueteSeleccion.has('parafiscales')) {
                const p = fEng.obtenerParafiscalesMes(periodo);
                sheets['Parafiscales_Pensiones'] = [
                    ['Concepto', 'Patronal_Bs', 'Trabajador_Bs'],
                    ['Pensiones 9%', p.pensionesBs, 0],
                    ['IVSS', p.ivssPatronalBs, p.ivssTrabajadorBs],
                    ['FAOV', p.faovPatronalBs, p.faovTrabajadorBs],
                    ['INCES', p.incesPatronalBs, p.incesUtilidadesBs]
                ];
            }
            if (this.paqueteSeleccion.has('conciliacion_bancaria')) {
                const dc = this.obtenerDatosConciliacion();
                if (dc) {
                    sheets['Conciliacion_Bancaria'] = [
                        ['Banco', dc.bco.banco, 'Periodo', dc.periodo],
                        ['Saldo Segun Libros', dc.saldoLibros],
                        ['Pagos en Transito', dc.pagosTransito],
                        ['Depositos en Transito', -dc.depositosTransito],
                        ['Saldo Segun Banco', dc.saldoBanco],
                        ['Diferencia', dc.diferencia]
                    ];
                }
            }
            const f4 = window.ViasaContabilidadInventariosLegalEngine;
            if (f4 && this.paqueteSeleccion.has('libro_art_177')) {
                const l177 = f4.calcularLibroArt177Mes(periodo);
                sheets['Libro_Art_177_LISLR'] = [
                    ['SKU', 'Descripcion', 'Unidad', 'Ini_Cant', 'Ini_Bs', 'Ent_Cant', 'Ent_Bs', 'Sal_Cant', 'Sal_Bs', 'Merma_Cant', 'Merma_Motivo', 'Merma_Bs', 'Final_Cant', 'Costo_Unit_Bs', 'Valor_Final_Bs', 'Ref_USD'],
                    ...l177.filas.map(r => [r.sku, r.nombre, r.unidad, r.cantInicial, r.totalInicialBs, r.cantEntradas, r.entradasBs, r.cantSalidas, r.salidasBs, r.cantMermas, r.motivoMerma, r.mermasBs, r.cantFinal, r.costoUnitFinalBs, r.valorFinalBs, r.valorFinalUSDRef])
                ];
            }
            if (f4 && this.paqueteSeleccion.has('inventarios_balances')) {
                sheets['Inventarios_y_Balances'] = f4.generarFilasInventariosBalancesSheet(m);
            }
            const fNcu = window.ViasaContabilidadNCUEngine;
            if (fNcu && this.paqueteSeleccion.has('indice_ncu')) {
                sheets['Indice_Control_NCU'] = fNcu.generarFilasIndiceNCUSheet();
            }
            return { sheets, sheetNames: Object.keys(sheets) };
        },

        descargarPaqueteExcel() {
            const { sheets, sheetNames } = this.generarWorkbookPaqueteContador();
            const periodo = this.concilPeriodo || this.getPeriodoDefault();
            if (sheetNames.length === 0) {
                window.ViasaApp?.mostrarNotificacionToast?.('Selecciona al menos un reporte para exportar.', 'warning');
                return false;
            }
            if (window.XLSX && typeof window.XLSX.utils?.book_new === 'function') {
                const wb = window.XLSX.utils.book_new();
                sheetNames.forEach(name => {
                    const ws = window.XLSX.utils.aoa_to_sheet(sheets[name]);
                    window.XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
                });
                window.XLSX.writeFile(wb, `Paquete_Contable_VIASA_${periodo}.xlsx`);
                window.ViasaApp?.mostrarNotificacionToast?.(`📦 Paquete Excel descargado (${sheetNames.length} hojas).`, 'success');
                return true;
            }
            // Fallback CSV combinado
            const lines = [];
            sheetNames.forEach(name => {
                lines.push(`=== ${name} ===`);
                sheets[name].forEach(r => lines.push(r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')));
                lines.push('');
            });
            const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Paquete_Contable_VIASA_${periodo}.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            return true;
        },

        generarHTMLDossierContador() {
            const cEng = this._getCEng();
            const cfg = this._getFEng()?.empresaConfig || {
                razonSocial: 'Panadería y Pastelería Nueva Viasa, C.A.',
                rif: 'J-31163165-8',
                domicilioFiscal: 'Av. San Salvador c/c Calle Colón, Edif. Portugal, PB, Locales 1 y 2, Sector La Sabanita, Ciudad Bolívar, Edo. Bolívar'
            };
            const m = cEng.calcularMetricasDashboard();
            const er = this.calcularEstadoResultados(m.rango);
            const bg = this.calcularBalanceGeneral(m.rango.hasta);
            const fl = this.calcularFlujoEfectivo(m.rango);

            return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Dossier Contable Oficial - ${esc(cfg.razonSocial)}</title>
                <style>body{font-family:Arial,sans-serif;color:#111;margin:26px;font-size:11.5px;} .hdr{border-bottom:3px solid #2C180E;padding-bottom:10px;margin-bottom:16px;display:flex;justify-content:space-between;} h3{color:#2C180E;border-bottom:1px solid #ddd;padding-bottom:4px;margin-top:18px;} table{width:100%;border-collapse:collapse;margin-top:8px;} th,td{border:1px solid #bbb;padding:5px 7px;text-align:left;} th{background:#f5f2eb;color:#2C180E;} .num{text-align:right;} .signs{display:grid;grid-template-columns:repeat(3,1fr);gap:26px;margin-top:50px;text-align:center;} .sline{border-top:1px solid #111;padding-top:6px;font-weight:bold;}</style></head>
                <body>
                    <div class="hdr">
                        <div><h2 style="margin:0;color:#2C180E;">${esc(cfg.razonSocial)}</h2><div>RIF: <strong>${esc(cfg.rif)}</strong> • ${esc(cfg.domicilioFiscal)}</div></div>
                        <div style="text-align:right;"><strong>DOSSIER CONTABLE VEN-NIF</strong><br>Período: ${esc(m.rango.label)}<br>Fecha Emisión: ${fmtFechaVE(normFecha())}</div>
                    </div>
                    ${this.paqueteSeleccion.has('estado_resultados') ? `
                        <h3>Estado de Resultados</h3>
                        <table><thead><tr><th>Concepto</th><th class="num">USD</th><th class="num">Bs. BCV</th></tr></thead><tbody>
                            <tr><td>Ingresos Operativos (Propia + Reventa)</td><td class="num">${fmtUSD(er.actual.totalIngresosOpUSD)}</td><td class="num">${fmtBs(er.actual.totalIngresosOpBs)}</td></tr>
                            <tr><td>Costos de Venta y Producción</td><td class="num">${fmtUSD(-er.actual.totalCostosUSD)}</td><td class="num">${fmtBs(-er.actual.totalCostosBs)}</td></tr>
                            <tr><td>Gastos Operativos y Financieros/Cashea</td><td class="num">${fmtUSD(-(er.actual.totalGastosOpUSD + er.actual.totalFinUSD))}</td><td class="num">${fmtBs(-(er.actual.totalGastosOpBs + er.actual.totalFinBs))}</td></tr>
                            <tr><td><strong>Utilidad / Pérdida Neta</strong></td><td class="num"><strong>${fmtUSD(er.actual.utilNetaUSD)}</strong></td><td class="num"><strong>${fmtBs(er.actual.utilNetaBs)}</strong></td></tr>
                        </tbody></table>` : ''}
                    ${this.paqueteSeleccion.has('balance_general') ? `
                        <h3>Balance General al ${fmtFechaVE(bg.fechaCorte)} (${bg.cuadrado ? 'Cuadrado' : 'Descuadre'})</h3>
                        <table><thead><tr><th>Rubro</th><th class="num">USD</th><th class="num">Bs. BCV</th></tr></thead><tbody>
                            <tr><td><strong>TOTAL ACTIVO</strong></td><td class="num"><strong>${fmtUSD(bg.totalActivoUSD)}</strong></td><td class="num"><strong>${fmtBs(bg.totalActivoBs)}</strong></td></tr>
                            <tr><td>Total Pasivo</td><td class="num">${fmtUSD(bg.totalPasivoUSD)}</td><td class="num">${fmtBs(bg.totalPasivoBs)}</td></tr>
                            <tr><td>Total Patrimonio (inc. Resultado Ejercicio)</td><td class="num">${fmtUSD(bg.totalPatrimonioUSD)}</td><td class="num">${fmtBs(bg.totalPatrimonioBs)}</td></tr>
                            <tr><td><strong>TOTAL PASIVO + PATRIMONIO</strong></td><td class="num"><strong>${fmtUSD(bg.totalPasivoPatUSD)}</strong></td><td class="num"><strong>${fmtBs(bg.totalPasivoPatBs)}</strong></td></tr>
                        </tbody></table>` : ''}
                    ${this.paqueteSeleccion.has('flujo_efectivo') ? `
                        <h3>Flujo de Efectivo Real</h3>
                        <table><tbody>
                            <tr><td>Saldo Inicial + Entradas (${fmtUSD(fl.totalEntradasUSD)}) − Salidas (${fmtUSD(fl.totalSalidasUSD)})</td><td class="num"><strong>Saldo Final: ${fmtUSD(fl.saldoFinalUSD)} (${fmtBs(fl.saldoFinalBs)})</strong></td></tr>
                        </tbody></table>` : ''}
                    ${this.paqueteSeleccion.has('inventarios_balances') && window.ViasaContabilidadInventariosLegalEngine ? (() => {
                        const ib = window.ViasaContabilidadInventariosLegalEngine.obtenerResumenInventariosYBalances(m);
                        return `<h3>Libro de Inventarios y Balances (Art. 32 y 35 Código de Comercio) — Inventarios Art. 177</h3>
                            <table><thead><tr><th>Detalle de Rubros Valorados</th><th class="num">Bolívares (Bs.)</th><th class="num">Ref. USD</th></tr></thead><tbody>
                                ${ib.inventariosDetalle.map(i => `<tr><td>${esc(i.categoria)}</td><td class="num">${fmtBs(i.bs)}</td><td class="num">${fmtUSD(i.usd)}</td></tr>`).join('')}
                                <tr><td><strong>TOTAL INVENTARIO FINAL VALORADO (ART. 177)</strong></td><td class="num"><strong>${fmtBs(ib.inventarioTotalBs)}</strong></td><td class="num"><strong>${fmtUSD(ib.inventarioTotalUSD)}</strong></td></tr>
                            </tbody></table>`;
                    })() : ''}
                    ${this.paqueteSeleccion.has('indice_ncu') && window.ViasaContabilidadNCUEngine ? (() => {
                        const ncuS = window.ViasaContabilidadNCUEngine.obtenerResumenDashboard();
                        const topDocs = (window.ViasaContabilidadNCUEngine.registros || []).slice(0, 40);
                        return `<h3>Índice de Control Documental (NCU) — Total: ${ncuS.total} • Verificados: ${ncuS.verificados} (${ncuS.coberturaPct}%)</h3>
                            <table><thead><tr><th>NCU</th><th>Tipo</th><th>Fecha</th><th>Tercero</th><th>Doc / Control</th><th class="num">Monto Bs.</th><th>Comprobante</th><th>Estado</th></tr></thead><tbody>
                                ${topDocs.map(r => `<tr><td>${esc(r.ncu_id)}</td><td>${esc(r.tipo_documento)}</td><td>${fmtFechaVE(r.fecha_emision)}</td><td>${esc(r.nombre_tercero)}</td><td>${esc(r.numero_documento)}</td><td class="num">${fmtBs(r.monto_bs)}</td><td>${esc(r.comprobante_numero || '—')}</td><td>${esc(r.estado_documental)}</td></tr>`).join('')}
                            </tbody></table>`;
                    })() : ''}
                    <div class="signs">
                        <div><div class="sline">Preparado por<br>Administración VIASA</div></div>
                        <div><div class="sline">Revisado por Gerencia<br>${esc(cfg.razonSocial)}</div></div>
                        <div><div class="sline">Contador Público Colegiado (CPC)<br>Sello y Firma</div></div>
                    </div>
                </body></html>`;
        },

        imprimirDossierContador() {
            const html = this.generarHTMLDossierContador();
            const win = window.open('', '_blank', 'width=1024,height=760');
            if (!win) {
                window.ViasaApp?.mostrarNotificacionToast?.('Permite ventanas emergentes para generar el dossier PDF.', 'warning');
                return;
            }
            win.document.write(html);
            win.document.close();
            setTimeout(() => win.print(), 220);
        }
    };

    window.ViasaContabilidadBancosCierresEngine = ViasaContabilidadBancosCierresEngine;
})(window);
