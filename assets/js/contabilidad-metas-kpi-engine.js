/**
 * ==============================================================================
 * VIASA SYSTEM V1.5 - CONTABILIDAD VIASA • PESTAÑA "METAS Y KPIs"
 * Panadería y Pastelería Nueva Viasa, C.A. • RIF: J-31163165-8
 * ==============================================================================
 * Reemplaza al antiguo módulo independiente "Tablas KPI Mensuales" (ya retirado del
 * menú lateral) y lo consolida dentro de CONTABILIDAD VIASA:
 *
 *  - Calendario mensual con mapa de calor diario.
 *  - Metas vs. Reales: las cifras monetarias provienen EXCLUSIVAMENTE del motor
 *    contable (ViasaContabilidadViasaEngine.calcularMetricasDashboard), que ya
 *    consolida POS, CASHEA VIASA, compras y comprobantes. Este módulo NO recalcula
 *    ingresos, egresos ni márgenes por su cuenta.
 *  - Métricas operativas no contables (POS, producción, agenda, stock, personal).
 *  - Objetivos y notas por mes y por día.
 *  - Archivo histórico migrado de "Tablas KPI Mensuales" (registros manuales).
 *
 * MIGRACIÓN IDEMPOTENTE (migrarDesdeKpiLegacy):
 *  - Lee las claves legadas de localStorage (no las borra: quedan como respaldo).
 *  - Fusiona por id: ejecutarla N veces produce el mismo resultado (0 duplicados).
 *  - Guarda una copia cruda única (respaldoLegacy) la primera vez que encuentra datos.
 *
 * COMPATIBILIDAD: expone un shim mínimo window.ViasaKpiFinancieroEngine para que
 * cualquier llamada legada (HTML en caché, accesos directos) redirija a esta
 * pestaña en vez de producir errores de consola o vistas en blanco.
 * ==============================================================================
 */
(function (window) {
    'use strict';

    const STORE_METAS = 'contabilidad_metas_kpi';
    const LS_METAS = 'viasa_contabilidad_v1_metas_kpi';
    const DOC_ID = 'metas-kpi-principal';
    const MIGRACION_VERSION = 1;

    const LEGACY_KEYS = {
        ingresos: 'viasa_kpi_v1_5_ingresos_manuales',
        egresos: 'viasa_kpi_v1_5_egresos_manuales',
        mes: 'viasa_kpi_v1_5_mes_activo',
        // Claves defensivas: versiones anteriores del módulo pudieron guardar metas/objetivos/notas.
        metas: 'viasa_kpi_v1_5_metas',
        objetivos: 'viasa_kpi_v1_5_objetivos',
        notas: 'viasa_kpi_v1_5_notas'
    };

    const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

    const CATEGORIAS_LEGADAS = {
        mostrador: 'Mostrador / Caja Detal',
        cafetin: 'Cafetín Viasa',
        pasteleria: 'Pastelería y Encargos',
        mayor_b2b: 'Ventas al Mayor B2B',
        cashea: 'Cashea Viasa',
        otros_ingresos: 'Otros Ingresos Operativos',
        materia_prima: 'Materia Prima e Insumos',
        reventa_charcuteria: 'Reventa y Charcutería',
        empaques: 'Empaques y Desechables',
        transporte: 'Transporte y Logística',
        servicios: 'Servicios Públicos',
        impuestos: 'Impuestos y Tasas',
        nomina: 'Nómina y Beneficios',
        mantenimiento_admin: 'Mantenimiento y Administración'
    };

    // Definición de metas. "contable" = valor real tomado del motor contable; el resto son operativas.
    const METAS_DEF = [
        { id: 'ingresosUSD', label: 'Ingresos del mes', tipo: 'min', unidad: 'usd', fuente: 'Contable', ayuda: 'Cuentas 4.x: POS, CASHEA y comprobantes' },
        { id: 'egresosUSD', label: 'Costos y gastos (tope)', tipo: 'max', unidad: 'usd', fuente: 'Contable', ayuda: 'Cuentas 5.x y 6.x del período' },
        { id: 'resultadoUSD', label: 'Resultado neto', tipo: 'min', unidad: 'usd', fuente: 'Contable', ayuda: 'Ingresos − (Costos + Gastos)' },
        { id: 'margenPct', label: 'Margen neto (%)', tipo: 'min', unidad: 'pct', fuente: 'Contable', ayuda: 'Resultado neto / Ingresos' },
        { id: 'casheaRecuperacionPct', label: 'Recuperación CASHEA (%)', tipo: 'min', unidad: 'pct', fuente: 'CASHEA', ayuda: 'Cobrado + liquidado vs. vendido' },
        { id: 'transaccionesPOS', label: 'Transacciones POS', tipo: 'min', unidad: 'num', fuente: 'POS', ayuda: 'Tickets emitidos en el mes' }
    ];

    // ------------------------------------------------------------------ utilidades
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

    function pad(n) { return String(n).padStart(2, '0'); }

    function localDateISO(d = new Date()) {
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }

    function mesActual() { return localDateISO().slice(0, 7); }

    function normalizeFecha(f) {
        if (!f) return '';
        const s = String(f).trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
        const d = new Date(s);
        return Number.isNaN(d.getTime()) ? '' : localDateISO(d);
    }

    function diasEnMes(mes) {
        const [y, m] = String(mes).split('-').map(Number);
        return new Date(y, m, 0).getDate();
    }

    function nombreMes(mes) {
        const [y, m] = String(mes).split('-').map(Number);
        return `${MESES[(m || 1) - 1] || mes} ${y || ''}`.trim();
    }

    function desplazarMes(mes, delta) {
        const [y, m] = String(mes).split('-').map(Number);
        const d = new Date(y, (m - 1) + delta, 1);
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    }

    function esMesValido(mes) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(mes || '')); }

    function fmtUSD(n) {
        const v = round2(n);
        return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtUSDCompacto(n) {
        const v = Math.abs(round2(n));
        if (v >= 10000) return `$${(v / 1000).toFixed(0)}k`;
        if (v >= 1000) return `$${(v / 1000).toFixed(1)}k`;
        return `$${v.toFixed(0)}`;
    }

    function fmtNum(n) { return round2(n).toLocaleString('es-VE', { maximumFractionDigits: 2 }); }

    function fmtFechaVE(iso) {
        const p = String(iso || '').split('-');
        return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : (iso || '--');
    }

    function mesDeFecha(f) { return normalizeFecha(f).slice(0, 7); }

    function uid(prefix) {
        return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    }

    function huella(r) {
        return [r.fecha, r.hora, r.categoriaId, r.concepto, r.montoUSD].map(x => String(x == null ? '' : x)).join('|')
            .split('').reduce((h, ch) => ((h << 5) - h + ch.charCodeAt(0)) | 0, 0).toString(36);
    }

    function docVacio() {
        const ahora = new Date().toISOString();
        return {
            id: DOC_ID,
            version: 1,
            creadoEn: ahora,
            actualizadoEn: ahora,
            metas: {},
            objetivos: {},
            notas: {},
            historico: { ingresos: [], egresos: [] },
            migracion: { version: 0, primeraEjecucion: null, ultimaEjecucion: null, ultimoResultado: null, mesActivoLegacy: null, respaldoLegacy: null }
        };
    }

    function normalizarDoc(raw) {
        const base = docVacio();
        if (!raw || typeof raw !== 'object') return base;
        const d = { ...base, ...raw, id: DOC_ID };
        d.metas = (raw.metas && typeof raw.metas === 'object') ? raw.metas : {};
        d.objetivos = (raw.objetivos && typeof raw.objetivos === 'object') ? raw.objetivos : {};
        d.notas = (raw.notas && typeof raw.notas === 'object') ? raw.notas : {};
        d.historico = {
            ingresos: Array.isArray(raw.historico?.ingresos) ? raw.historico.ingresos : [],
            egresos: Array.isArray(raw.historico?.egresos) ? raw.historico.egresos : []
        };
        d.migracion = { ...base.migracion, ...(raw.migracion || {}) };
        return d;
    }

    // ------------------------------------------------------------------ motor
    const ViasaContabilidadMetasKpiEngine = {
        initialized: false,
        _initPromise: null,
        doc: docVacio(),
        mes: mesActual(),
        diaSel: null,
        historicoTodosLosMeses: false,
        _ops: { ventas: [], produccion: [], materia: [], pedidos: [], agenda: [], empleados: [], hidratadoEn: 0 },
        _hidratando: false,

        METAS_DEF,

        // ------------------------------------------------------------ ciclo de vida
        init() {
            if (this._initPromise) return this._initPromise;
            this._initPromise = (async () => {
                await this.cargarDesdeStorage();
                this.migrarDesdeKpiLegacy();
                this.initialized = true;
            })().catch((e) => {
                console.warn('[Metas y KPIs] Inicialización no bloqueante:', e);
                this.initialized = true;
            });
            return this._initPromise;
        },

        async cargarDesdeStorage() {
            let ls = null;
            let db = null;
            try {
                const raw = localStorage.getItem(LS_METAS);
                if (raw) ls = JSON.parse(raw);
            } catch (_) { ls = null; }
            try {
                if (window.ViasaStorage && typeof window.ViasaStorage.obtenerColeccion === 'function') {
                    if (window.ViasaStorage.initPromise) await window.ViasaStorage.initPromise.catch(() => {});
                    const col = await window.ViasaStorage.obtenerColeccion(STORE_METAS);
                    if (Array.isArray(col) && col.length > 0) db = col.find(x => x && x.id === DOC_ID) || col[0];
                }
            } catch (_) { db = null; }

            const candidatos = [ls, db].filter(x => x && typeof x === 'object');
            candidatos.sort((a, b) => String(b.actualizadoEn || '').localeCompare(String(a.actualizadoEn || '')));
            this.doc = normalizarDoc(candidatos[0] || null);
        },

        async recargarDesdeStorage({ renderIfActive = false } = {}) {
            await this.cargarDesdeStorage();
            this.migrarDesdeKpiLegacy();
            if (renderIfActive) this._refrescar();
        },

        async persistir() {
            this.doc.actualizadoEn = new Date().toISOString();
            try { localStorage.setItem(LS_METAS, JSON.stringify(this.doc)); } catch (_) {}
            if (window.ViasaStorage && typeof window.ViasaStorage.guardarColeccion === 'function') {
                try { await window.ViasaStorage.guardarColeccion(STORE_METAS, [this.doc]); } catch (_) {}
            }
        },

        // Compatibilidad con el guardado global (global-save-engine.js)
        guardarEstado() {
            try { localStorage.setItem(LS_METAS, JSON.stringify(this.doc)); } catch (_) {}
            return this.persistir();
        },

        // ------------------------------------------------------------ migración idempotente
        migrarDesdeKpiLegacy() {
            const doc = this.doc;
            const mig = doc.migracion;
            const iso = new Date().toISOString();
            const leer = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
            const parse = (raw) => { try { return raw == null ? null : JSON.parse(raw); } catch (_) { return null; } };

            const crudo = {
                ingresos: leer(LEGACY_KEYS.ingresos),
                egresos: leer(LEGACY_KEYS.egresos),
                mes: leer(LEGACY_KEYS.mes),
                metas: leer(LEGACY_KEYS.metas),
                objetivos: leer(LEGACY_KEYS.objetivos),
                notas: leer(LEGACY_KEYS.notas)
            };
            const hayLegado = Object.values(crudo).some(v => v !== null);
            const resultado = { ingresosNuevos: 0, egresosNuevos: 0, metasNuevas: 0, objetivosNuevos: 0, notasNuevas: 0 };
            let cambios = false;

            if (hayLegado && !mig.respaldoLegacy) {
                mig.respaldoLegacy = { capturadoEn: iso, ...crudo };
                cambios = true;
            }

            const fusionarRegistros = (tipo, raw) => {
                const arr = parse(raw);
                if (!Array.isArray(arr)) return 0;
                const destino = doc.historico[tipo];
                const ids = new Set(destino.map(r => r.id));
                let nuevos = 0;
                arr.forEach((r) => {
                    if (!r || typeof r !== 'object') return;
                    const base = {
                        ...r,
                        fecha: normalizeFecha(r.fecha) || localDateISO(),
                        hora: r.hora || '12:00',
                        categoriaId: r.categoriaId || (tipo === 'ingresos' ? 'mostrador' : 'materia_prima'),
                        concepto: r.concepto || (tipo === 'ingresos' ? 'Ingreso operativo' : 'Egreso operativo'),
                        metodoPago: r.metodoPago || '',
                        montoUSD: round2(r.montoUSD)
                    };
                    const id = r.id ? String(r.id) : `LEG-${tipo === 'ingresos' ? 'ING' : 'EGR'}-${huella(base)}`;
                    if (ids.has(id)) return;
                    ids.add(id);
                    destino.push({
                        ...base,
                        id,
                        origenOriginal: r.origen || 'MANUAL',
                        origen: 'KPI_LEGACY',
                        demo: /-SEED-/i.test(id),
                        migradoEn: iso
                    });
                    nuevos++;
                });
                return nuevos;
            };

            resultado.ingresosNuevos = fusionarRegistros('ingresos', crudo.ingresos);
            resultado.egresosNuevos = fusionarRegistros('egresos', crudo.egresos);

            // Metas / objetivos / notas (solo si alguna versión previa las guardó). Nunca sobrescribe lo ya existente.
            const metasLeg = parse(crudo.metas);
            if (metasLeg && typeof metasLeg === 'object' && !Array.isArray(metasLeg)) {
                Object.keys(metasLeg).forEach((mes) => {
                    if (!esMesValido(mes) || !metasLeg[mes] || typeof metasLeg[mes] !== 'object') return;
                    if (!doc.metas[mes]) {
                        doc.metas[mes] = { ...metasLeg[mes], actualizadoEn: iso, origen: 'KPI_LEGACY' };
                        resultado.metasNuevas++;
                    }
                });
            }
            const objLeg = parse(crudo.objetivos);
            if (objLeg && typeof objLeg === 'object' && !Array.isArray(objLeg)) {
                Object.keys(objLeg).forEach((mes) => {
                    if (!esMesValido(mes) || !Array.isArray(objLeg[mes])) return;
                    const lista = doc.objetivos[mes] = doc.objetivos[mes] || [];
                    const existentes = new Set(lista.map(o => String(o.texto).trim().toLowerCase()));
                    objLeg[mes].forEach((o) => {
                        const texto = String(typeof o === 'string' ? o : (o && (o.texto || o.titulo || o.objetivo)) || '').trim();
                        if (!texto || existentes.has(texto.toLowerCase())) return;
                        existentes.add(texto.toLowerCase());
                        lista.push({ id: uid('OBJ'), texto, hecho: !!(o && o.hecho), origen: 'KPI_LEGACY' });
                        resultado.objetivosNuevos++;
                    });
                });
            }
            const notasLeg = parse(crudo.notas);
            if (notasLeg && typeof notasLeg === 'object' && !Array.isArray(notasLeg)) {
                Object.keys(notasLeg).forEach((k) => {
                    const texto = String(typeof notasLeg[k] === 'string' ? notasLeg[k] : (notasLeg[k] && notasLeg[k].texto) || '').trim();
                    if (!texto || (!esMesValido(k) && !/^\d{4}-\d{2}-\d{2}$/.test(k))) return;
                    if (!doc.notas[k]) {
                        doc.notas[k] = { texto, actualizadoEn: iso, origen: 'KPI_LEGACY' };
                        resultado.notasNuevas++;
                    }
                });
            }

            if (crudo.mes && esMesValido(crudo.mes) && mig.mesActivoLegacy !== crudo.mes) {
                mig.mesActivoLegacy = crudo.mes;
                cambios = true;
            }

            const huboNuevos = Object.values(resultado).some(n => n > 0);
            if (huboNuevos || cambios) {
                mig.version = MIGRACION_VERSION;
                mig.primeraEjecucion = mig.primeraEjecucion || iso;
                mig.ultimaEjecucion = iso;
                mig.ultimoResultado = resultado;
                mig.totales = { ingresos: doc.historico.ingresos.length, egresos: doc.historico.egresos.length };
                this.persistir();
            }
            return { ...resultado, totales: { ingresos: doc.historico.ingresos.length, egresos: doc.historico.egresos.length } };
        },

        // ------------------------------------------------------------ navegación
        abrir({ mes = null, dia = null } = {}) {
            if (mes && esMesValido(mes)) this.mes = mes;
            this.diaSel = dia || null;
            if (window.ViasaApp && typeof window.ViasaApp.switchView === 'function') {
                window.ViasaApp.switchView('metas-kpis');
            }
        },

        cambiarMes(delta) {
            this.mes = desplazarMes(this.mes, delta);
            this.diaSel = null;
            this._refrescar();
        },

        irAHoy() {
            this.mes = mesActual();
            this.diaSel = localDateISO();
            this._refrescar();
        },

        seleccionarMes(valor) {
            if (!esMesValido(valor)) return;
            this.mes = valor;
            this.diaSel = null;
            this._refrescar();
        },

        seleccionarDia(fecha) {
            this.diaSel = this.diaSel === fecha ? null : fecha;
            this._refrescar();
        },

        alternarHistoricoCompleto() {
            this.historicoTodosLosMeses = !this.historicoTodosLosMeses;
            this._refrescar();
        },

        _refrescar() {
            const eng = window.ViasaContabilidadViasaEngine;
            const body = document.getElementById('cv-tab-body');
            if (eng && eng.activeTab === 'metas_kpis' && body) {
                body.innerHTML = this.renderTab();
                if (typeof eng._bindChartTooltips === 'function') eng._bindChartTooltips(document.getElementById('contabilidad-content') || body);
            } else if (eng && typeof eng.render === 'function') {
                eng.render();
            }
        },

        // ------------------------------------------------------------ datos operativos (no contables)
        _fuenteMemoria() {
            return {
                ventas: window.ViasaDatabase?.ventas,
                produccion: window.ViasaApp?.ordenesProduccion,
                materia: window.ViasaApp?.materiaPrima,
                pedidos: window.ViasaApp?.pedidosEspeciales,
                agenda: window.ViasaAgendaEngine?.compromisos,
                empleados: window.ViasaApp?.empleados
            };
        },

        _hidratarOperativos() {
            if (this._hidratando || !window.ViasaStorage?.obtenerColeccion) return;
            if (Date.now() - this._ops.hidratadoEn < 30000) return;
            this._hidratando = true;
            const colecciones = {
                ventas: 'ventas', produccion: 'ordenes_produccion', materia: 'materia_prima',
                pedidos: 'pedidos_especiales', agenda: 'agenda_operaciones', empleados: 'empleados'
            };
            Promise.all(Object.keys(colecciones).map(async (k) => {
                try {
                    const col = await window.ViasaStorage.obtenerColeccion(colecciones[k]);
                    if (Array.isArray(col)) this._ops[k] = col;
                } catch (_) { /* colección opcional */ }
            })).then(() => {
                this._ops.hidratadoEn = Date.now();
                this._hidratando = false;
                const eng = window.ViasaContabilidadViasaEngine;
                if (eng && eng.activeTab === 'metas_kpis') this._refrescar();
            }).catch(() => { this._hidratando = false; });
        },

        _lista(nombre) {
            const mem = this._fuenteMemoria()[nombre];
            if (Array.isArray(mem) && mem.length > 0) return mem;
            return Array.isArray(this._ops[nombre]) ? this._ops[nombre] : [];
        },

        calcularOperativos(mes) {
            const delMes = (f) => mesDeFecha(f) === mes;
            const ventas = this._lista('ventas').filter(v => v && delMes(v.fecha) && String(v.estado || '').toLowerCase() !== 'anulada');
            const ventasPorDia = {};
            let unidades = 0;
            ventas.forEach((v) => {
                const f = normalizeFecha(v.fecha);
                ventasPorDia[f] = (ventasPorDia[f] || 0) + 1;
                (Array.isArray(v.items) ? v.items : []).forEach((it) => { unidades += Number(it && it.cantidad) || 0; });
            });

            const prod = this._lista('produccion').filter(o => o && delMes(o.fecha || o.fechaInicio || o.createdAt));
            const prodCompletadas = prod.filter(o => /complet|finaliz|hornead/.test(String(o.estado || '').toLowerCase())).length;
            const prodUnidades = prod.reduce((a, o) => a + (Number(o.cantidadProducida || o.cantidad || o.unidades || o.rendimientoEstimado) || 0), 0);

            const agenda = this._lista('agenda').filter(c => c && delMes(c.fecha) && String(c.estado || '').toLowerCase() !== 'cancelado');
            const agendaOk = agenda.filter(c => String(c.estado || '').toLowerCase() === 'completado').length;

            const pedidos = this._lista('pedidos').filter(p => p && delMes(p.fechaEntrega || p.fecha) && String(p.estado || '').toLowerCase() !== 'cancelado');
            const pedidosOk = pedidos.filter(p => /entregado|completado/.test(String(p.estado || '').toLowerCase())).length;

            const materia = this._lista('materia');
            const stockAlerta = materia.filter(m => m && Number(m.stockActual || 0) <= Number(m.stockMinimo || 0)).length;

            const empleados = this._lista('empleados');
            const activos = empleados.filter(e => e && String(e.estado || 'Activo').toLowerCase() !== 'inactivo').length;

            return {
                pos: { transacciones: ventas.length, unidades, porDia: ventasPorDia },
                produccion: { lotes: prod.length, completados: prodCompletadas, unidades: prodUnidades },
                agenda: { total: agenda.length, completados: agendaOk },
                pedidos: { total: pedidos.length, entregados: pedidosOk },
                stock: { alertas: stockAlerta, total: materia.length },
                personal: { activos }
            };
        },

        // ------------------------------------------------------------ datos contables (única fuente: motor contable)
        calcularContable(mes) {
            const eng = window.ViasaContabilidadViasaEngine;
            if (!eng || typeof eng.calcularMetricasDashboard !== 'function') return null;
            const rango = { desde: `${mes}-01`, hasta: `${mes}-${pad(diasEnMes(mes))}`, label: nombreMes(mes) };
            try {
                const m = eng.calcularMetricasDashboard(rango);
                const diario = {};
                (m.serieDiariaCompleta || []).forEach((d) => { diario[d.fecha] = d; });
                const comps = {};
                (eng.comprobantes || []).forEach((c) => {
                    if (!c || c.estado !== 'Contabilizado') return;
                    const f = normalizeFecha(c.fecha);
                    if (f.slice(0, 7) !== mes) return;
                    const bucket = comps[f] = comps[f] || { total: 0, porOrigen: {} };
                    bucket.total++;
                    const o = c.sourceModule || 'MANUAL';
                    bucket.porOrigen[o] = (bucket.porOrigen[o] || 0) + 1;
                });
                return { m, diario, comps };
            } catch (e) {
                console.warn('[Metas y KPIs] No se pudo leer el motor contable:', e);
                return null;
            }
        },

        // ------------------------------------------------------------ metas
        _contextoTemporal(mes) {
            const hoy = localDateISO();
            const actual = hoy.slice(0, 7);
            const dias = diasEnMes(mes);
            if (mes === actual) {
                const dia = Number(hoy.slice(8, 10));
                return { estado: 'actual', dias, diaActual: dia, fraccion: dia / dias };
            }
            return { estado: mes < actual ? 'pasado' : 'futuro', dias, diaActual: mes < actual ? dias : 0, fraccion: mes < actual ? 1 : 0 };
        },

        _realDe(def, contable, ops) {
            if (!contable) return null;
            const m = contable.m;
            switch (def.id) {
                case 'ingresosUSD': return m.ingresosUSD;
                case 'egresosUSD': return m.egresosTotalesUSD;
                case 'resultadoUSD': return m.resultadoNetoUSD;
                case 'margenPct': return m.margenNetoPct;
                case 'casheaRecuperacionPct': return m.cashea ? m.cashea.recuperacionPct : null;
                case 'transaccionesPOS': return ops.pos.transacciones;
                default: return null;
            }
        },

        evaluarMeta(def, real, meta, ctx) {
            const tieneMeta = meta !== null && meta !== undefined && meta !== '' && Number.isFinite(Number(meta));
            if (!tieneMeta) return { sinMeta: true, cls: 'neutral', estado: 'Sin meta definida', pct: null, proyeccion: null };
            const metaN = Number(meta);
            const r = Number(real) || 0;
            const pct = metaN !== 0 ? (r / metaN) * 100 : null;
            let proyeccion = null;
            if ((def.unidad === 'usd' || def.unidad === 'num') && ctx.estado === 'actual' && ctx.diaActual > 0) {
                proyeccion = (r / ctx.diaActual) * ctx.dias;
            }

            if (ctx.estado === 'futuro') return { cls: 'neutral', estado: 'Mes por iniciar', pct, proyeccion: null };

            if (def.tipo === 'max') {
                if (ctx.estado === 'pasado') return r <= metaN ? { cls: 'ok', estado: 'Dentro del tope', pct, proyeccion } : { cls: 'err', estado: 'Tope excedido', pct, proyeccion };
                if (r > metaN) return { cls: 'err', estado: 'Tope excedido', pct, proyeccion };
                if (r <= metaN * ctx.fraccion) return { cls: 'ok', estado: 'Dentro del ritmo', pct, proyeccion };
                return { cls: 'warn', estado: 'Sobre el ritmo', pct, proyeccion };
            }

            if (r >= metaN && (metaN > 0 || r >= 0)) return { cls: 'ok', estado: 'Meta lograda', pct, proyeccion };
            if (ctx.estado === 'pasado') return { cls: 'err', estado: 'No alcanzada', pct, proyeccion };
            if (def.unidad === 'pct') return { cls: 'warn', estado: 'En curso', pct, proyeccion };
            const esperado = metaN * ctx.fraccion;
            if (r >= esperado) return { cls: 'ok', estado: 'En ritmo', pct, proyeccion };
            if (r >= esperado * 0.75) return { cls: 'warn', estado: 'Bajo el ritmo', pct, proyeccion };
            return { cls: 'err', estado: 'Muy bajo el ritmo', pct, proyeccion };
        },

        _fmtMetaValor(def, v) {
            if (v === null || v === undefined || v === '') return '—';
            if (def.unidad === 'usd') return fmtUSD(v);
            if (def.unidad === 'pct') return `${round2(v).toFixed(1)}%`;
            return fmtNum(v);
        },

        // ------------------------------------------------------------ edición de metas / objetivos / notas
        abrirModalMetas() {
            const prev = document.getElementById('cv-mk-modal');
            if (prev) prev.remove();
            const metas = this.doc.metas[this.mes] || {};
            const modal = document.createElement('div');
            modal.id = 'cv-mk-modal';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card cv-mk-modal-card" role="dialog" aria-modal="true" aria-label="Definir metas del mes">
                    <div class="cv-modal-head">
                        <div>
                            <h3 class="cv-modal-title"><i class="fa-solid fa-bullseye"></i> Metas de ${esc(nombreMes(this.mes))}</h3>
                            <div class="cv-modal-sub">Deja un campo vacío para no fijar meta. Los valores reales se leen del motor contable.</div>
                        </div>
                        <button type="button" class="cv-modal-close" aria-label="Cerrar" onclick="ViasaContabilidadMetasKpiEngine.cerrarModalMetas()">×</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-mk-form-grid">
                            ${METAS_DEF.map(def => `
                                <div class="cv-mk-field">
                                    <label class="cv-lbl" for="cv-mk-f-${def.id}">${esc(def.label)} <span class="cv-origin-tag">${esc(def.fuente)}</span></label>
                                    <input type="number" step="${def.unidad === 'num' ? '1' : '0.01'}" min="${def.id === 'resultadoUSD' ? '' : '0'}" ${def.unidad === 'pct' ? 'max="100"' : ''}
                                        class="cv-input num" id="cv-mk-f-${def.id}" value="${metas[def.id] !== undefined && metas[def.id] !== null ? esc(metas[def.id]) : ''}" placeholder="${def.unidad === 'usd' ? 'USD' : (def.unidad === 'pct' ? '%' : 'Cantidad')}">
                                    <small class="cv-mk-hint">${esc(def.ayuda)}</small>
                                </div>
                            `).join('')}
                        </div>
                        <div class="cv-inline-alert" id="cv-mk-modal-error" style="display:none;"></div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadMetasKpiEngine.copiarMetasMesAnterior()"><i class="fa-solid fa-copy"></i> Copiar del mes anterior</button>
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadMetasKpiEngine.cerrarModalMetas()">Cancelar</button>
                        <button type="button" class="cv-btn-primary" onclick="ViasaContabilidadMetasKpiEngine.guardarMetas()"><i class="fa-solid fa-floppy-disk"></i> Guardar metas</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
            modal.addEventListener('click', (ev) => { if (ev.target === modal) this.cerrarModalMetas(); });
        },

        cerrarModalMetas() {
            const m = document.getElementById('cv-mk-modal');
            if (m) m.remove();
        },

        copiarMetasMesAnterior() {
            const prev = this.doc.metas[desplazarMes(this.mes, -1)];
            if (!prev) {
                const err = document.getElementById('cv-mk-modal-error');
                if (err) { err.textContent = 'El mes anterior no tiene metas definidas.'; err.style.display = 'block'; }
                return;
            }
            METAS_DEF.forEach((def) => {
                const el = document.getElementById(`cv-mk-f-${def.id}`);
                if (el) el.value = prev[def.id] !== undefined && prev[def.id] !== null ? prev[def.id] : '';
            });
        },

        async guardarMetas() {
            const nuevas = {};
            let error = '';
            METAS_DEF.forEach((def) => {
                const el = document.getElementById(`cv-mk-f-${def.id}`);
                const raw = el ? String(el.value).trim() : '';
                if (raw === '') return;
                const n = Number(raw);
                if (!Number.isFinite(n)) { error = `Valor inválido en "${def.label}".`; return; }
                if (def.id !== 'resultadoUSD' && n < 0) { error = `"${def.label}" no puede ser negativa.`; return; }
                if (def.unidad === 'pct' && n > 100) { error = `"${def.label}" no puede superar 100%.`; return; }
                nuevas[def.id] = def.unidad === 'num' ? Math.round(n) : round2(n);
            });
            if (error) {
                const err = document.getElementById('cv-mk-modal-error');
                if (err) { err.textContent = error; err.style.display = 'block'; }
                return;
            }
            if (Object.keys(nuevas).length === 0) delete this.doc.metas[this.mes];
            else this.doc.metas[this.mes] = { ...nuevas, actualizadoEn: new Date().toISOString() };
            await this.persistir();
            this.cerrarModalMetas();
            this._refrescar();
            window.ViasaApp?.mostrarNotificacionToast?.(`✅ Metas de ${nombreMes(this.mes)} guardadas.`, 'success');
        },

        async agregarObjetivo() {
            const input = document.getElementById('cv-mk-obj-input');
            const texto = input ? String(input.value).trim() : '';
            if (!texto) return;
            const lista = this.doc.objetivos[this.mes] = this.doc.objetivos[this.mes] || [];
            lista.push({ id: uid('OBJ'), texto: texto.slice(0, 200), hecho: false });
            await this.persistir();
            this._refrescar();
            const nuevo = document.getElementById('cv-mk-obj-input');
            if (nuevo) nuevo.focus();
        },

        async alternarObjetivo(id) {
            const o = (this.doc.objetivos[this.mes] || []).find(x => x.id === id);
            if (!o) return;
            o.hecho = !o.hecho;
            await this.persistir();
            this._refrescar();
        },

        async eliminarObjetivo(id) {
            this.doc.objetivos[this.mes] = (this.doc.objetivos[this.mes] || []).filter(x => x.id !== id);
            await this.persistir();
            this._refrescar();
        },

        async guardarNota(clave, elementId) {
            const el = document.getElementById(elementId);
            const texto = el ? String(el.value).trim() : '';
            if (texto) this.doc.notas[clave] = { texto: texto.slice(0, 2000), actualizadoEn: new Date().toISOString() };
            else delete this.doc.notas[clave];
            await this.persistir();
            this._refrescar();
            window.ViasaApp?.mostrarNotificacionToast?.('📝 Nota guardada.', 'success');
        },

        verComprobantesDelDia(fecha) {
            const eng = window.ViasaContabilidadViasaEngine;
            if (!eng) return;
            eng.periodoMode = 'personalizado';
            eng.periodoDesde = fecha;
            eng.periodoHasta = fecha;
            eng.filtrosComp.texto = '';
            eng.filtrosComp.tipo = 'TODOS';
            eng.filtrosComp.origen = 'TODOS';
            eng.filtrosComp.estado = 'TODOS';
            eng.cambiarTab('comprobantes');
        },

        // ------------------------------------------------------------ render de la pestaña
        renderTab() {
            if (!this.initialized) {
                this.init().then(() => this._refrescar());
                return `<div class="cv-panel-card"><div class="cv-empty-box">Cargando Metas y KPIs...</div></div>`;
            }
            const eng = window.ViasaContabilidadViasaEngine;
            this._hidratarOperativos();

            const mes = this.mes;
            const ctx = this._contextoTemporal(mes);
            const contable = this.calcularContable(mes);
            const ops = this.calcularOperativos(mes);
            const metas = this.doc.metas[mes] || null;

            const evaluaciones = METAS_DEF.map((def) => {
                const real = this._realDe(def, contable, ops);
                const meta = metas ? metas[def.id] : null;
                return { def, real, meta, ev: this.evaluarMeta(def, real, meta, ctx) };
            });

            return `
                ${this._renderBarra(mes, metas)}
                ${contable ? '' : `<div class="cv-fiscal-note">El motor contable aún no está disponible; las cifras monetarias se mostrarán cuando termine de cargar.</div>`}
                ${this._renderMetas(evaluaciones, ctx, metas, eng)}
                <section class="cv-mk-layout">
                    ${this._renderCalendario(mes, ctx, contable, ops, metas)}
                    ${this._renderDetalleDia(mes, ctx, contable, ops, metas, eng)}
                </section>
                ${this._renderOperativos(ops, contable)}
                <section class="cv-row2-grid">
                    ${this._renderObjetivos(mes)}
                    ${this._renderNotaMes(mes)}
                </section>
                ${this._renderHistorico(mes)}
            `;
        },

        _renderBarra(mes, metas) {
            const hoyMes = mes === mesActual();
            return `
                <div class="cv-mk-toolbar">
                    <div class="cv-mk-toolbar-left">
                        <div class="cv-mk-monthnav" role="group" aria-label="Selector de mes">
                            <button type="button" class="cv-icon-btn" aria-label="Mes anterior" onclick="ViasaContabilidadMetasKpiEngine.cambiarMes(-1)"><i class="fa-solid fa-chevron-left"></i></button>
                            <strong>${esc(nombreMes(mes))}</strong>
                            <button type="button" class="cv-icon-btn" aria-label="Mes siguiente" onclick="ViasaContabilidadMetasKpiEngine.cambiarMes(1)"><i class="fa-solid fa-chevron-right"></i></button>
                            <input type="month" class="cv-input-sm" value="${esc(mes)}" aria-label="Elegir mes" onchange="ViasaContabilidadMetasKpiEngine.seleccionarMes(this.value)">
                        </div>
                        ${hoyMes ? '' : `<button type="button" class="cv-btn-outline" onclick="ViasaContabilidadMetasKpiEngine.irAHoy()"><i class="fa-solid fa-calendar-day"></i> Hoy</button>`}
                        <span class="cv-pill-neutral" title="Esta pestaña usa su propio selector de mes; el período del encabezado no la afecta.">Mes independiente del período superior</span>
                    </div>
                    <div class="cv-toolbar-actions">
                        <button type="button" class="cv-btn-primary" onclick="ViasaContabilidadMetasKpiEngine.abrirModalMetas()"><i class="fa-solid fa-bullseye"></i> ${metas ? 'Editar metas' : 'Definir metas'}</button>
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadMetasKpiEngine.exportar()"><i class="fa-solid fa-file-excel"></i> Exportar</button>
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadMetasKpiEngine.imprimir()"><i class="fa-solid fa-print"></i> Imprimir</button>
                    </div>
                </div>`;
        },

        _renderMetas(evaluaciones, ctx, metas, eng) {
            const fmtReal = (def, real) => {
                if (real === null || real === undefined) return { primary: '—', secondary: '' };
                if (def.unidad === 'usd' && eng && typeof eng.fmtValorSplit === 'function') return eng.fmtValorSplit(real);
                return { primary: this._fmtMetaValor(def, real), secondary: '' };
            };
            const sinMetas = !metas;
            return `
                <section class="cv-panel-card cv-mk-metas-panel" aria-label="Metas contra reales">
                    <div class="cv-panel-head">
                        <div>
                            <div class="cv-panel-eyebrow"><span class="cv-dot-live"></span> METAS VS. REALES • ALIMENTADO POR MOTOR CONTABLE, POS Y CASHEA VIASA</div>
                            <h3 class="cv-panel-title">Cumplimiento de ${esc(nombreMes(this.mes))}</h3>
                        </div>
                        ${ctx.estado === 'actual' ? `<span class="cv-pill-neutral">Día ${ctx.diaActual} de ${ctx.dias} • ${Math.round(ctx.fraccion * 100)}% del mes</span>` : `<span class="cv-pill-neutral">${ctx.estado === 'pasado' ? 'Mes cerrado' : 'Mes futuro'}</span>`}
                    </div>
                    ${sinMetas ? `<div class="cv-fiscal-note">No hay metas definidas para este mes. Pulsa <strong>Definir metas</strong> para comparar contra los valores reales.</div>` : ''}
                    <div class="cv-mk-goal-grid">
                        ${evaluaciones.map(({ def, real, meta, ev }) => {
                            const r = fmtReal(def, real);
                            const ancho = ev.pct === null || ev.pct === undefined ? 0 : Math.max(0, Math.min(100, ev.pct));
                            return `
                                <article class="cv-mk-goal ${ev.cls}">
                                    <div class="cv-kpi-top">
                                        <span class="cv-kpi-label">${esc(def.label)}</span>
                                        <span class="cv-origin-tag">${esc(def.fuente)}</span>
                                    </div>
                                    <div class="cv-kpi-val">${r.primary}</div>
                                    ${r.secondary ? `<div class="cv-kpi-sub">${r.secondary}</div>` : ''}
                                    <div class="cv-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(ancho)}" aria-label="Avance ${esc(def.label)}">
                                        <div class="cv-mk-fill ${ev.cls}" style="width:${ancho}%"></div>
                                    </div>
                                    <div class="cv-mk-goal-foot">
                                        <span>Meta: <strong>${esc(this._fmtMetaValor(def, meta))}</strong>${ev.pct !== null && ev.pct !== undefined ? ` • ${Math.round(ev.pct)}%` : ''}</span>
                                        <span class="cv-kpi-badge ${ev.cls === 'neutral' ? 'neutral' : ev.cls}">${esc(ev.estado)}</span>
                                    </div>
                                    ${ev.proyeccion !== null && ev.proyeccion !== undefined ? `<div class="cv-kpi-foot">Proyección al cierre: <strong>${esc(this._fmtMetaValor(def, ev.proyeccion))}</strong></div>` : ''}
                                </article>`;
                        }).join('')}
                    </div>
                </section>`;
        },

        _renderCalendario(mes, ctx, contable, ops, metas) {
            const dias = ctx.dias;
            const [y, m] = mes.split('-').map(Number);
            const primerDow = (new Date(y, m - 1, 1).getDay() + 6) % 7; // 0 = lunes
            const hoy = localDateISO();
            const diario = contable ? contable.diario : {};
            const maxIng = Math.max(1, ...Object.values(diario).map(d => d.ingresosUSD || 0));
            const metaDiaria = metas && Number(metas.ingresosUSD) > 0 ? Number(metas.ingresosUSD) / dias : null;

            const celdas = [];
            for (let i = 0; i < primerDow; i++) celdas.push('<div class="cv-mk-day vacio" aria-hidden="true"></div>');
            for (let d = 1; d <= dias; d++) {
                const f = `${mes}-${pad(d)}`;
                const dato = diario[f];
                const ing = dato ? dato.ingresosUSD : 0;
                const neto = dato ? dato.netoUSD : 0;
                const calor = ing > 0 ? (0.10 + 0.42 * (ing / maxIng)) : 0;
                const tono = !dato ? '' : (neto > 0 ? 'pos' : (neto < 0 ? 'neg' : ''));
                const cumple = metaDiaria !== null && dato ? ing >= metaDiaria : null;
                const nota = !!this.doc.notas[f];
                const tx = ops.pos.porDia[f] || 0;
                const etiqueta = `${d} de ${nombreMes(mes)}: ingresos ${fmtUSD(ing)}, neto ${fmtUSD(neto)}${tx ? `, ${tx} transacciones POS` : ''}${nota ? ', con nota' : ''}`;
                celdas.push(`
                    <button type="button" class="cv-mk-day ${tono} ${f === hoy ? 'hoy' : ''} ${f === this.diaSel ? 'sel' : ''}"
                        style="${calor ? `background:rgba(200,138,43,${calor.toFixed(2)});` : ''}"
                        aria-label="${esc(etiqueta)}" aria-pressed="${f === this.diaSel ? 'true' : 'false'}"
                        onclick="ViasaContabilidadMetasKpiEngine.seleccionarDia('${f}')">
                        <span class="cv-mk-day-top"><b>${d}</b>${nota ? '<i class="fa-solid fa-note-sticky" title="Con nota"></i>' : ''}${cumple === true ? '<i class="fa-solid fa-check cv-mk-ok" title="Alcanzó la meta diaria"></i>' : ''}</span>
                        <span class="cv-mk-day-val">${ing > 0 ? fmtUSDCompacto(ing) : '·'}</span>
                        <span class="cv-mk-day-sub">${tx ? `${tx} tx` : '&nbsp;'}</span>
                    </button>`);
            }

            return `
                <div class="cv-panel-card cv-mk-cal-card">
                    <div class="cv-panel-head">
                        <div>
                            <div class="cv-panel-eyebrow">CALENDARIO MENSUAL</div>
                            <h3 class="cv-panel-title"><i class="fa-solid fa-calendar-days"></i> Ingresos por día • ${esc(nombreMes(mes))}</h3>
                        </div>
                        <span class="cv-pill-neutral">${metaDiaria !== null ? `Meta diaria ${fmtUSD(metaDiaria)}` : 'Sin meta diaria'}</span>
                    </div>
                    <div class="cv-mk-cal" role="grid" aria-label="Calendario de ${esc(nombreMes(mes))}">
                        ${DIAS_CORTOS.map(n => `<div class="cv-mk-dow" role="columnheader">${n}</div>`).join('')}
                        ${celdas.join('')}
                    </div>
                    <div class="cv-mk-legend">
                        <span><i class="cv-mk-sw heat"></i> Más ingresos = más intenso</span>
                        <span><i class="cv-mk-sw pos"></i> Neto positivo</span>
                        <span><i class="cv-mk-sw neg"></i> Neto negativo</span>
                        <span><i class="fa-solid fa-check cv-mk-ok"></i> Meta diaria</span>
                    </div>
                </div>`;
        },

        _renderDetalleDia(mes, ctx, contable, ops, metas, eng) {
            const f = this.diaSel && this.diaSel.startsWith(mes) ? this.diaSel : null;
            if (!f) {
                const m = contable ? contable.m : null;
                const mejor = contable ? Object.values(contable.diario).sort((a, b) => b.ingresosUSD - a.ingresosUSD)[0] : null;
                return `
                    <div class="cv-panel-card cv-mk-detail-card">
                        <div class="cv-panel-head"><div><div class="cv-panel-eyebrow">RESUMEN DEL MES</div><h3 class="cv-panel-title">Selecciona un día</h3></div></div>
                        <div class="cv-mk-detail-list">
                            <div class="cv-mk-row"><span>Días con movimiento</span><strong>${contable ? Object.keys(contable.diario).length : 0} de ${ctx.dias}</strong></div>
                            <div class="cv-mk-row"><span>Mejor día de ingresos</span><strong>${mejor ? `${fmtFechaVE(mejor.fecha)} • ${fmtUSD(mejor.ingresosUSD)}` : '—'}</strong></div>
                            <div class="cv-mk-row"><span>Comprobantes contabilizados</span><strong>${m ? m.submodulos.contabilizadosPeriodoCount : 0}</strong></div>
                            <div class="cv-mk-row"><span>Borradores pendientes</span><strong>${m ? m.submodulos.borradoresCount : 0}</strong></div>
                            <div class="cv-mk-row"><span>POS/CASHEA sin contabilizar</span><strong>${m ? (m.submodulos.ventasSinContab + m.submodulos.casheaSinContab) : 0}</strong></div>
                        </div>
                        <div class="cv-fiscal-note">Haz clic en un día del calendario para ver su detalle, agregar una nota o ir a sus comprobantes.</div>
                    </div>`;
            }
            const d = contable && contable.diario[f] ? contable.diario[f] : { ingresosUSD: 0, egresosUSD: 0, netoUSD: 0 };
            const c = contable && contable.comps[f] ? contable.comps[f] : { total: 0, porOrigen: {} };
            const tx = ops.pos.porDia[f] || 0;
            const metaDiaria = metas && Number(metas.ingresosUSD) > 0 ? Number(metas.ingresosUSD) / ctx.dias : null;
            const nota = this.doc.notas[f] ? this.doc.notas[f].texto : '';
            const fv = (usd) => (eng && eng.fmtValor ? eng.fmtValor(usd) : fmtUSD(usd));
            const origenes = Object.keys(c.porOrigen).map(o => `<span class="cv-origin-tag">${esc(o)}: ${c.porOrigen[o]}</span>`).join(' ');
            return `
                <div class="cv-panel-card cv-mk-detail-card">
                    <div class="cv-panel-head">
                        <div><div class="cv-panel-eyebrow">DETALLE DEL DÍA</div><h3 class="cv-panel-title">${esc(fmtFechaVE(f))}</h3></div>
                        <button type="button" class="cv-icon-btn" aria-label="Cerrar detalle" onclick="ViasaContabilidadMetasKpiEngine.seleccionarDia('${f}')"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <div class="cv-mk-detail-list">
                        <div class="cv-mk-row"><span>Ingresos (contable)</span><strong class="cv-txt-green">${fv(d.ingresosUSD)}</strong></div>
                        <div class="cv-mk-row"><span>Costos y gastos (contable)</span><strong class="cv-txt-red">${fv(d.egresosUSD)}</strong></div>
                        <div class="cv-mk-row"><span>Neto del día</span><strong class="${d.netoUSD >= 0 ? 'cv-txt-green' : 'cv-txt-red'}">${fv(d.netoUSD)}</strong></div>
                        <div class="cv-mk-row"><span>Meta diaria de ingresos</span><strong>${metaDiaria !== null ? `${fmtUSD(metaDiaria)} • ${d.ingresosUSD >= metaDiaria ? 'lograda' : `${Math.round((d.ingresosUSD / metaDiaria) * 100)}%`}` : '—'}</strong></div>
                        <div class="cv-mk-row"><span>Transacciones POS</span><strong>${tx}</strong></div>
                        <div class="cv-mk-row"><span>Comprobantes contabilizados</span><strong>${c.total}</strong></div>
                        ${origenes ? `<div class="cv-mk-row"><span>Por origen</span><span>${origenes}</span></div>` : ''}
                    </div>
                    <label class="cv-lbl" for="cv-mk-nota-dia">Nota del día</label>
                    <textarea id="cv-mk-nota-dia" class="cv-input cv-mk-textarea" maxlength="2000" placeholder="Ej.: feriado, corte de luz, promoción...">${esc(nota)}</textarea>
                    <div class="cv-panel-actions">
                        <button type="button" class="cv-btn-primary" onclick="ViasaContabilidadMetasKpiEngine.guardarNota('${f}', 'cv-mk-nota-dia')"><i class="fa-solid fa-floppy-disk"></i> Guardar nota</button>
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadMetasKpiEngine.verComprobantesDelDia('${f}')"><i class="fa-solid fa-file-invoice"></i> Ver comprobantes del día</button>
                    </div>
                </div>`;
        },

        _renderOperativos(ops, contable) {
            const pct = (a, b) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—');
            const csh = contable && contable.m.cashea ? contable.m.cashea : null;
            const box = (label, valor, detalle, cls = '') => `
                <div class="cv-metric-box ${cls}">
                    <span>${esc(label)}</span>
                    <strong>${valor}</strong>
                    ${detalle ? `<small class="cv-mk-hint">${detalle}</small>` : ''}
                </div>`;
            return `
                <section class="cv-panel-card cv-mk-ops" aria-label="Métricas operativas">
                    <div class="cv-panel-head">
                        <div>
                            <div class="cv-panel-eyebrow">OPERACIÓN • SIN CIFRAS CONTABLES</div>
                            <h3 class="cv-panel-title"><i class="fa-solid fa-gauge-high"></i> Métricas operativas del mes</h3>
                        </div>
                        <span class="cv-pill-neutral">POS • Producción • Agenda • Stock • Personal</span>
                    </div>
                    <div class="cv-mk-ops-grid">
                        ${box('Transacciones POS', fmtNum(ops.pos.transacciones), `${fmtNum(ops.pos.unidades)} unidades vendidas`)}
                        ${box('Lotes de producción', fmtNum(ops.produccion.lotes), `${ops.produccion.completados} completados • ${fmtNum(ops.produccion.unidades)} uds`)}
                        ${box('Agenda cumplida', pct(ops.agenda.completados, ops.agenda.total), `${ops.agenda.completados} de ${ops.agenda.total} compromisos`, ops.agenda.total > 0 && ops.agenda.completados / ops.agenda.total < 0.5 ? 'warn' : 'ok')}
                        ${box('Pedidos entregados', pct(ops.pedidos.entregados, ops.pedidos.total), `${ops.pedidos.entregados} de ${ops.pedidos.total} pedidos especiales`)}
                        ${box('Insumos en alerta', fmtNum(ops.stock.alertas), `de ${ops.stock.total} insumos con stock mínimo`, ops.stock.alertas > 0 ? 'warn' : 'ok')}
                        ${box('Personal activo', fmtNum(ops.personal.activos), 'Empleados en estado activo')}
                        ${box('CASHEA en tránsito', csh ? fmtNum(csh.enTransitoCount) : '—', csh ? `${csh.liquidadasCount} liquidadas en el mes` : '', csh && csh.vencidasCount > 0 ? 'err' : '')}
                        ${box('CASHEA vencidas', csh ? fmtNum(csh.vencidasCount) : '—', 'Más de 5 días en tránsito', csh && csh.vencidasCount > 0 ? 'err' : 'ok')}
                    </div>
                </section>`;
        },

        _renderObjetivos(mes) {
            const lista = this.doc.objetivos[mes] || [];
            const hechos = lista.filter(o => o.hecho).length;
            return `
                <div class="cv-panel-card">
                    <div class="cv-panel-head">
                        <div><div class="cv-panel-eyebrow">OBJETIVOS</div><h3 class="cv-panel-title"><i class="fa-solid fa-list-check"></i> Objetivos de ${esc(nombreMes(mes))}</h3></div>
                        <span class="cv-pill-neutral">${hechos}/${lista.length} cumplidos</span>
                    </div>
                    <ul class="cv-mk-obj-list">
                        ${lista.length === 0 ? '<li class="cv-empty-box">Sin objetivos para este mes.</li>' : lista.map(o => `
                            <li class="${o.hecho ? 'hecho' : ''}">
                                <label><input type="checkbox" ${o.hecho ? 'checked' : ''} onchange="ViasaContabilidadMetasKpiEngine.alternarObjetivo('${esc(o.id)}')"> <span>${esc(o.texto)}</span></label>
                                <button type="button" class="cv-icon-btn err" aria-label="Eliminar objetivo" onclick="ViasaContabilidadMetasKpiEngine.eliminarObjetivo('${esc(o.id)}')"><i class="fa-solid fa-trash"></i></button>
                            </li>`).join('')}
                    </ul>
                    <div class="cv-mk-obj-add">
                        <input type="text" id="cv-mk-obj-input" class="cv-input" maxlength="200" placeholder="Nuevo objetivo del mes..." aria-label="Nuevo objetivo"
                            onkeydown="if(event.key==='Enter'){event.preventDefault();ViasaContabilidadMetasKpiEngine.agregarObjetivo();}">
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadMetasKpiEngine.agregarObjetivo()"><i class="fa-solid fa-plus"></i> Agregar</button>
                    </div>
                </div>`;
        },

        _renderNotaMes(mes) {
            const nota = this.doc.notas[mes] ? this.doc.notas[mes].texto : '';
            return `
                <div class="cv-panel-card">
                    <div class="cv-panel-head">
                        <div><div class="cv-panel-eyebrow">NOTAS</div><h3 class="cv-panel-title"><i class="fa-solid fa-note-sticky"></i> Notas de ${esc(nombreMes(mes))}</h3></div>
                    </div>
                    <textarea id="cv-mk-nota-mes" class="cv-input cv-mk-textarea" maxlength="2000" placeholder="Observaciones generales del mes, decisiones, acuerdos...">${esc(nota)}</textarea>
                    <div class="cv-panel-actions">
                        <button type="button" class="cv-btn-primary" onclick="ViasaContabilidadMetasKpiEngine.guardarNota('${esc(mes)}', 'cv-mk-nota-mes')"><i class="fa-solid fa-floppy-disk"></i> Guardar nota</button>
                    </div>
                </div>`;
        },

        _resumenHistorico() {
            const porMes = {};
            const acumular = (tipo, lista) => lista.forEach((r) => {
                const k = mesDeFecha(r.fecha) || 'sin-fecha';
                const b = porMes[k] = porMes[k] || { ingresos: 0, egresos: 0, nIng: 0, nEgr: 0 };
                if (tipo === 'ingresos') { b.ingresos = round2(b.ingresos + r.montoUSD); b.nIng++; }
                else { b.egresos = round2(b.egresos + r.montoUSD); b.nEgr++; }
            });
            acumular('ingresos', this.doc.historico.ingresos);
            acumular('egresos', this.doc.historico.egresos);
            return porMes;
        },

        _renderHistorico(mes) {
            const h = this.doc.historico;
            const total = h.ingresos.length + h.egresos.length;
            if (total === 0) {
                return `
                    <section class="cv-panel-card cv-mk-hist">
                        <div class="cv-panel-head"><div><div class="cv-panel-eyebrow">ARCHIVO HISTÓRICO</div><h3 class="cv-panel-title"><i class="fa-solid fa-box-archive"></i> Registros migrados de "Tablas KPI Mensuales"</h3></div></div>
                        <div class="cv-empty-box">No hay registros históricos migrados. La migración revisa automáticamente el almacenamiento local en cada carga.</div>
                    </section>`;
            }
            const resumen = this._resumenHistorico();
            const meses = Object.keys(resumen).sort().reverse();
            const filtrar = (lista) => (this.historicoTodosLosMeses ? lista : lista.filter(r => mesDeFecha(r.fecha) === mes));
            const filas = [
                ...filtrar(h.ingresos).map(r => ({ ...r, _tipo: 'Ingreso' })),
                ...filtrar(h.egresos).map(r => ({ ...r, _tipo: 'Egreso' }))
            ].sort((a, b) => String(b.fecha + (b.hora || '')).localeCompare(String(a.fecha + (a.hora || ''))));
            const mig = this.doc.migracion;

            return `
                <section class="cv-panel-card cv-mk-hist">
                    <div class="cv-panel-head">
                        <div>
                            <div class="cv-panel-eyebrow">ARCHIVO HISTÓRICO • SOLO CONSULTA</div>
                            <h3 class="cv-panel-title"><i class="fa-solid fa-box-archive"></i> Registros migrados de "Tablas KPI Mensuales"</h3>
                        </div>
                        <span class="cv-pill-ok"><i class="fa-solid fa-circle-check"></i> ${h.ingresos.length} ingresos • ${h.egresos.length} egresos migrados</span>
                    </div>
                    <div class="cv-fiscal-note">Son registros manuales del módulo anterior, conservados íntegros. <strong>No se suman a las cifras contables</strong>: la contabilidad se alimenta solo de comprobantes, POS y CASHEA VIASA.${mig.ultimaEjecucion ? ` Última migración: ${esc(new Date(mig.ultimaEjecucion).toLocaleString('es-VE'))}.` : ''}</div>

                    <div class="cv-table-wrap cv-mk-resumen-wrap">
                        <table class="cv-table" aria-label="Resumen mensual del archivo">
                            <thead><tr><th>Mes</th><th class="num">Ingresos (USD)</th><th class="num">Egresos (USD)</th><th class="num">Neto (USD)</th><th class="num">Registros</th><th></th></tr></thead>
                            <tbody>
                                ${meses.map(k => {
                                    const b = resumen[k];
                                    const neto = round2(b.ingresos - b.egresos);
                                    return `<tr class="${k === mes ? 'cv-row-warn' : ''}">
                                        <td><strong>${k === 'sin-fecha' ? 'Sin fecha' : esc(nombreMes(k))}</strong></td>
                                        <td class="num">${fmtUSD(b.ingresos)}</td>
                                        <td class="num">${fmtUSD(b.egresos)}</td>
                                        <td class="num ${neto >= 0 ? 'cv-txt-green' : 'cv-txt-red'}">${fmtUSD(neto)}</td>
                                        <td class="num">${b.nIng + b.nEgr}</td>
                                        <td>${k !== 'sin-fecha' && k !== mes ? `<button type="button" class="cv-icon-btn" onclick="ViasaContabilidadMetasKpiEngine.seleccionarMes('${k}')">Ver mes</button>` : ''}</td>
                                    </tr>`;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>

                    <div class="cv-toolbar cv-mk-hist-bar">
                        <strong class="cv-mk-hint-strong">${this.historicoTodosLosMeses ? 'Todos los meses' : esc(nombreMes(mes))} • ${filas.length} registro(s)</strong>
                        <button type="button" class="cv-btn-outline" onclick="ViasaContabilidadMetasKpiEngine.alternarHistoricoCompleto()">${this.historicoTodosLosMeses ? 'Ver solo este mes' : 'Ver todos los meses'}</button>
                    </div>
                    <div class="cv-table-wrap">
                        <table class="cv-table" aria-label="Registros históricos migrados">
                            <thead><tr><th>Fecha</th><th>Tipo</th><th>Categoría</th><th>Concepto</th><th>Método</th><th class="num">Monto (USD)</th></tr></thead>
                            <tbody>
                                ${filas.length === 0 ? '<tr><td colspan="6" class="cv-empty-cell">Sin registros migrados para este mes.</td></tr>' : filas.map(r => `
                                    <tr>
                                        <td>${esc(fmtFechaVE(r.fecha))} <small class="cv-desc-ref">${esc(r.hora || '')}</small></td>
                                        <td><span class="cv-kpi-badge ${r._tipo === 'Ingreso' ? 'ok' : 'err'}">${r._tipo}</span></td>
                                        <td>${esc(CATEGORIAS_LEGADAS[r.categoriaId] || r.categoriaId || '—')}</td>
                                        <td>${esc(r.concepto)} ${r.demo ? '<span class="cv-origin-tag" title="Registro de ejemplo que el módulo anterior sembraba al iniciar">Ejemplo inicial</span>' : ''}</td>
                                        <td>${esc(r.metodoPago || '—')}</td>
                                        <td class="num">${fmtUSD(r.montoUSD)}</td>
                                    </tr>`).join('')}
                            </tbody>
                        </table>
                    </div>
                </section>`;
        },

        // ------------------------------------------------------------ exportación / impresión
        _paqueteExportacion() {
            const mes = this.mes;
            const ctx = this._contextoTemporal(mes);
            const contable = this.calcularContable(mes);
            const ops = this.calcularOperativos(mes);
            const metas = this.doc.metas[mes] || {};
            const metasFilas = METAS_DEF.map((def) => {
                const real = this._realDe(def, contable, ops);
                const ev = this.evaluarMeta(def, real, metas[def.id], ctx);
                return [def.label, def.fuente, metas[def.id] === undefined ? '' : metas[def.id], real === null ? '' : round2(real), ev.pct === null || ev.pct === undefined ? '' : round2(ev.pct), ev.estado];
            });
            const diario = [];
            for (let d = 1; d <= ctx.dias; d++) {
                const f = `${mes}-${pad(d)}`;
                const x = contable && contable.diario[f] ? contable.diario[f] : { ingresosUSD: 0, egresosUSD: 0, netoUSD: 0 };
                const c = contable && contable.comps[f] ? contable.comps[f].total : 0;
                diario.push([f, round2(x.ingresosUSD), round2(x.egresosUSD), round2(x.netoUSD), c, ops.pos.porDia[f] || 0, this.doc.notas[f] ? this.doc.notas[f].texto : '']);
            }
            const objetivos = (this.doc.objetivos[mes] || []).map(o => [o.texto, o.hecho ? 'Cumplido' : 'Pendiente']);
            const historico = [
                ...this.doc.historico.ingresos.map(r => ['Ingreso', r.fecha, r.hora, r.categoriaId, r.concepto, r.metodoPago, r.montoUSD]),
                ...this.doc.historico.egresos.map(r => ['Egreso', r.fecha, r.hora, r.categoriaId, r.concepto, r.metodoPago, r.montoUSD])
            ];
            return { mes, metasFilas, diario, objetivos, historico, notaMes: this.doc.notas[mes] ? this.doc.notas[mes].texto : '' };
        },

        exportar() {
            const p = this._paqueteExportacion();
            const eng = window.ViasaContabilidadViasaEngine;
            const hMetas = ['Indicador', 'Fuente', 'Meta', 'Real', 'Cumplimiento_%', 'Estado'];
            const hDiario = ['Fecha', 'Ingresos_USD', 'Egresos_USD', 'Neto_USD', 'Comprobantes', 'Transacciones_POS', 'Nota'];
            if (window.XLSX && window.XLSX.utils) {
                try {
                    const wb = window.XLSX.utils.book_new();
                    const add = (nombre, headers, filas) => window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet([headers, ...filas]), nombre);
                    add('Metas vs Reales', hMetas, p.metasFilas);
                    add('Calendario diario', hDiario, p.diario);
                    add('Objetivos', ['Objetivo', 'Estado'], p.objetivos.length ? p.objetivos : [['', '']]);
                    add('Historico migrado', ['Tipo', 'Fecha', 'Hora', 'Categoria', 'Concepto', 'Metodo', 'Monto_USD'], p.historico.length ? p.historico : [['', '', '', '', '', '', '']]);
                    window.XLSX.writeFile(wb, `CONTABILIDAD_VIASA_Metas_KPIs_${p.mes}.xlsx`);
                    return;
                } catch (e) {
                    console.warn('[Metas y KPIs] Exportación XLSX no disponible, se usará CSV:', e);
                }
            }
            if (eng && typeof eng._descargarCSV === 'function') {
                eng._descargarCSV(`CONTABILIDAD_VIASA_Metas_KPIs_${p.mes}.csv`, hDiario, p.diario);
            }
        },

        imprimir() {
            const p = this._paqueteExportacion();
            const tabla = (headers, filas) => `<table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${filas.map(f => `<tr>${f.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
            const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Metas y KPIs ${esc(nombreMes(p.mes))}</title>
                <style>body{font-family:Arial,sans-serif;color:#111;margin:24px}h1{font-size:18px;margin:0}h2{font-size:14px;margin:18px 0 6px;color:#2C180E}
                table{border-collapse:collapse;width:100%;font-size:11px}th,td{border:1px solid #D9CEB8;padding:4px 6px;text-align:left}th{background:#F5F2EB}
                .sub{font-size:11px;color:#5A4A3A;margin-bottom:10px}</style></head><body>
                <h1>CONTABILIDAD VIASA — Metas y KPIs</h1>
                <div class="sub">Panadería y Pastelería Nueva Viasa, C.A. • RIF J-31163165-8 • ${esc(nombreMes(p.mes))}</div>
                <h2>Metas vs. Reales</h2>${tabla(['Indicador', 'Fuente', 'Meta', 'Real', 'Cumplimiento %', 'Estado'], p.metasFilas)}
                <h2>Calendario diario (USD)</h2>${tabla(['Fecha', 'Ingresos', 'Egresos', 'Neto', 'Comprobantes', 'Transacciones POS', 'Nota'], p.diario)}
                ${p.objetivos.length ? `<h2>Objetivos</h2>${tabla(['Objetivo', 'Estado'], p.objetivos)}` : ''}
                ${p.notaMes ? `<h2>Notas del mes</h2><p>${esc(p.notaMes)}</p>` : ''}
                </body></html>`;
            const frame = document.createElement('iframe');
            frame.setAttribute('aria-hidden', 'true');
            frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
            document.body.appendChild(frame);
            const doc = frame.contentWindow.document;
            doc.open();
            doc.write(html);
            doc.close();
            setTimeout(() => {
                try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (_) { /* impresión cancelada */ }
                setTimeout(() => frame.remove(), 1500);
            }, 250);
        }
    };

    window.ViasaContabilidadMetasKpiEngine = ViasaContabilidadMetasKpiEngine;

    // ------------------------------------------------------------------ shim de compatibilidad
    // Cualquier llamada legada a ViasaKpiFinancieroEngine (HTML en caché del service worker,
    // accesos directos o extensiones) se redirige a CONTABILIDAD VIASA → Metas y KPIs.
    window.ViasaKpiFinancieroEngine = {
        _redirigido: true,
        initialized: true,
        init() {},
        guardarEstado() { return ViasaContabilidadMetasKpiEngine.guardarEstado(); },
        render() {
            if (window.ViasaApp && window.ViasaApp.currentView === 'kpi-financiero') ViasaContabilidadMetasKpiEngine.abrir();
        },
        abrirEnTab() { ViasaContabilidadMetasKpiEngine.abrir(); },
        cambiarTab() { ViasaContabilidadMetasKpiEngine.abrir(); },
        actualizarTriadaDashboard() { return Promise.resolve(); }
    };
})(window);
