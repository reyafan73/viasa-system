/**
 * ==============================================================================
 * CENTRO KPI FINANCIERO - INGRESOS, EGRESOS Y BALANCE MENSUAL (VIASA V1.5)
 * Panadería y Pastelería Nueva Viasa, C.A. • RIF: J-31163165-8
 * ==============================================================================
 * Arquitectura Ejecutiva para Gerencia y Dueños:
 *  - Pestaña 1: Tabla KPI de Ingresos y Ventas (6 fuentes clasificadas + POS/Cashea)
 *  - Pestaña 2: Tabla KPI de Egresos y Gastos (8 categorías deductivas de panadería)
 *  - Pestaña 3: Confrontación Diaria (Día 01 al 30/31) y Archivo Histórico Multi-Mes
 *  - CALENDARIO FINANCIERO CON MAPA DE CALOR (HEATMAP), QUINCENAS Y RESUMEN DIARIO
 *  - Doble Modo en Tablas: Resumen Diario (Drill-Down) vs Movimientos Detallados
 *  - Micro-Filtros en Vivo y Paginación Inteligente para Alto Volumen
 *  - Exportación 1-Click (.XLSX multi-hoja, .CSV UTF-8 BOM, CONTABILIDAD VIASA TXT, SAINT, PROFIT PLUS, Impresión)
 */
(function (window) {
    'use strict';

    const STORAGE_ING_KEY = 'viasa_kpi_v1_5_ingresos_manuales';
    const STORAGE_EGR_KEY = 'viasa_kpi_v1_5_egresos_manuales';
    const STORAGE_MES_KEY = 'viasa_kpi_v1_5_mes_activo';

    const CATEGORIAS_INGRESO = [
        { id: 'mostrador', label: 'Mostrador / Caja Detal (Panadería y Víveres)', icon: 'fa-store', color: '#C88A2B' },
        { id: 'cafetin', label: 'Cafetín Viasa (Consumo en Barra)', icon: 'fa-mug-hot', color: '#EA580C' },
        { id: 'pasteleria', label: 'Pastelería y Encargos Especiales (Tortas/Eventos)', icon: 'fa-cake-candles', color: '#DB2777' },
        { id: 'mayor_b2b', label: 'Ventas al Mayor y Despachos B2B', icon: 'fa-truck-fast', color: '#2563EB' },
        { id: 'cashea', label: 'Cashea Viasa (Iniciales Cobradas + Liquidaciones)', icon: 'fa-credit-card', color: '#CA8A04' },
        { id: 'otros_ingresos', label: 'Otros Ingresos Operativos (Delivery, Subproductos, Abonos)', icon: 'fa-hand-holding-dollar', color: '#15803D' }
    ];

    const CATEGORIAS_EGRESO = [
        { id: 'materia_prima', label: 'Materia Prima e Insumos (Harina, Levadura, Azúcar, Grasas, Huevos)', icon: 'fa-wheat-awn', color: '#B45309' },
        { id: 'reventa_charcuteria', label: 'Mercancía de Reventa y Charcutería (Embutidos, Quesos, Bebidas)', icon: 'fa-cheese', color: '#DC2626' },
        { id: 'empaques', label: 'Empaques, Bolsas y Desechables', icon: 'fa-box-open', color: '#7C3AED' },
        { id: 'transporte', label: 'Transporte, Combustible y Logística de Reparto', icon: 'fa-gas-pump', color: '#0284C7' },
        { id: 'servicios', label: 'Servicios Públicos (Electricidad CORPOELEC, Gas Industrial, Agua, Internet)', icon: 'fa-bolt', color: '#0D9488' },
        { id: 'impuestos', label: 'Impuestos Municipales (Alcaldía, Aseo Urbano, Bomberos) y SENIAT / LOTTT', icon: 'fa-landmark', color: '#991B1B' },
        { id: 'nomina', label: 'Nómina, Cesta Ticket y Bonos del Personal', icon: 'fa-users', color: '#1D4ED8' },
        { id: 'mantenimiento_admin', label: 'Mantenimiento de Maquinaria, Limpieza Sanitaria y Gastos Administrativos', icon: 'fa-screwdriver-wrench', color: '#57534E' }
    ];

    const METODOS_PAGO = [
        'Punto de Venta (Bs.)',
        'Pago Móvil (Bs.)',
        'Efectivo Divisas ($ USD)',
        'Efectivo Bolívares (Bs.)',
        'Transferencia Bancaria',
        'Zelle ($ USD)',
        'Cashea Viasa'
    ];

    const MESES_NOMBRE = [
        'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];
    const MESES_NOMBRE_COMPLETO = MESES_NOMBRE;

    const MESES_NOMBRE_CORTO = [
        'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
        'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'
    ];

    const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

    // ==========================================================================
    // MAPEO CONTABLE AUTOMÁTICO VEN-NIF (CONTABILIDAD VIASA / SAINT / PROFIT PLUS)
    // ==========================================================================
    const MAPA_CUENTAS_VEN_NIF = {
        ingresos: {
            mostrador: { codigo: '4.1.01.01', nombre: 'Ventas Mostrador / Caja Detal', codSaint: 'ING-MOST', centroCosto: 'CC-VENTAS-DETAL' },
            cafetin: { codigo: '4.1.01.02', nombre: 'Ventas Cafetín Viasa', codSaint: 'ING-CAFE', centroCosto: 'CC-CAFETIN' },
            pasteleria: { codigo: '4.1.01.02', nombre: 'Ventas Pastelería y Encargos', codSaint: 'ING-PAST', centroCosto: 'CC-PASTELERIA' },
            mayor_b2b: { codigo: '4.1.01.03', nombre: 'Ventas al Mayor y Despachos B2B', codSaint: 'ING-MAYOR', centroCosto: 'CC-MAYOR-B2B' },
            cashea: { codigo: '4.1.01.04', nombre: 'Ventas Cashea Viasa (Financiado)', codSaint: 'ING-CASH', centroCosto: 'CC-CASHEA' },
            otros_ingresos: { codigo: '4.1.01.05', nombre: 'Otros Ingresos Operativos', codSaint: 'ING-OTRO', centroCosto: 'CC-OTROS-ING' }
        },
        egresos: {
            materia_prima: { codigo: '5.1.01.01', nombre: 'Costo Materia Prima e Insumos', codSaint: 'EGR-MPRIM', centroCosto: 'CC-PRODUCCION' },
            reventa_charcuteria: { codigo: '5.1.02.01', nombre: 'Mercancía de Reventa y Charcutería', codSaint: 'EGR-REVEN', centroCosto: 'CC-REVENTA' },
            empaques: { codigo: '5.1.03.01', nombre: 'Empaques, Bolsas y Desechables', codSaint: 'EGR-EMPAQ', centroCosto: 'CC-EMPAQUES' },
            nomina: { codigo: '6.1.01.01', nombre: 'Nómina, Cesta Ticket y Beneficios LOTTT', codSaint: 'EGR-NOMIN', centroCosto: 'CC-RRHH' },
            servicios: { codigo: '6.1.02.01', nombre: 'Servicios Públicos (Electricidad/Gas/Agua)', codSaint: 'EGR-SERV', centroCosto: 'CC-SERVICIOS' },
            impuestos: { codigo: '6.1.03.01', nombre: 'Impuestos Municipales y SENIAT', codSaint: 'EGR-IMPU', centroCosto: 'CC-FISCAL' },
            transporte: { codigo: '6.1.04.01', nombre: 'Transporte, Combustible y Logística', codSaint: 'EGR-TRANS', centroCosto: 'CC-LOGISTICA' },
            mantenimiento_admin: { codigo: '6.1.05.01', nombre: 'Mantenimiento, Limpieza y Administración', codSaint: 'EGR-MANT', centroCosto: 'CC-ADMIN' }
        },
        contrapartida: {
            caja_banco: { codigo: '1.1.01.01', nombre: 'Caja Principal y Bancos Nacionales', codSaint: 'BANCO-PPAL' },
            cuentas_por_cobrar: { codigo: '1.1.02.01', nombre: 'Cuentas por Cobrar Comerciales', codSaint: 'CXC-CLI' },
            cuentas_por_pagar: { codigo: '2.1.01.01', nombre: 'Cuentas por Pagar Proveedores', codSaint: 'CXP-PROV' }
        }
    };

    function getCuentaVenNif(tipo, categoriaId) {
        if (tipo === 'ingreso') {
            return MAPA_CUENTAS_VEN_NIF.ingresos[categoriaId] || {
                codigo: '4.1.01.99',
                nombre: 'Otros Ingresos Operacionales',
                codSaint: 'ING-GEN',
                centroCosto: 'CC-GENERAL'
            };
        }
        return MAPA_CUENTAS_VEN_NIF.egresos[categoriaId] || {
            codigo: '6.1.09.99',
            nombre: 'Otros Egresos Operacionales',
            codSaint: 'EGR-GEN',
            centroCosto: 'CC-GENERAL'
        };
    }

    function r2(n) {
        if (!isFinite(n)) return 0;
        return Math.round((n + Number.EPSILON) * 100) / 100;
    }

    // ==========================================================================
    // HELPER DETERMINISTA DE FECHA LOCAL (VENEZUELA UTC-4 - CERO REGRESIÓN UTC)
    // ==========================================================================
    function parseFechaLocalYYYYMMDD(fechaStr) {
        if (!fechaStr) return null;
        const str = String(fechaStr).trim().slice(0, 10);
        const m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        if (!m) return null;
        const anio = parseInt(m[1], 10);
        const mes = parseInt(m[2], 10);
        const dia = parseInt(m[3], 10);
        if (mes < 1 || mes > 12) return null;
        const maxDia = new Date(anio, mes, 0).getDate();
        if (dia < 1 || dia > maxDia) return null;
        const mesPad = String(mes).padStart(2, '0');
        const diaPad = String(dia).padStart(2, '0');
        return {
            anio,
            mes,
            dia,
            mesCod: `${anio}-${mesPad}`,
            fechaNorm: `${anio}-${mesPad}-${diaPad}`
        };
    }

    function getLocalDateStr(d = new Date()) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function getMonthStr(d = new Date()) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    }

    function fmtUSD(val) {
        return `$${r2(val).toFixed(2)}`;
    }

    function fmtBs(val) {
        return `Bs. ${r2(val).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }

    function fmtFechaVE(dateStr) {
        const pf = parseFechaLocalYYYYMMDD(dateStr);
        if (!pf) return dateStr || '--/--/----';
        return `${String(pf.dia).padStart(2, '0')}/${String(pf.mes).padStart(2, '0')}/${pf.anio}`;
    }

    function nombreMes(mesCod) {
        const p = String(mesCod || getMonthStr()).split('-');
        if (p.length !== 2) return mesCod;
        const idx = parseInt(p[1], 10) - 1;
        return `${MESES_NOMBRE[idx] || p[1]} ${p[0]}`;
    }

    function nombreMesCorto(mesCod) {
        const p = String(mesCod || getMonthStr()).split('-');
        if (p.length !== 2) return mesCod;
        const idx = parseInt(p[1], 10) - 1;
        return `${MESES_NOMBRE_CORTO[idx] || p[1]} ${p[0]}`;
    }

    function diasEnMes(mesCod) {
        const p = String(mesCod || getMonthStr()).split('-');
        const y = parseInt(p[0], 10) || 2026;
        const m = parseInt(p[1], 10) || 11;
        return new Date(y, m, 0).getDate();
    }

    function diaSemanaDeFecha(dateStr) {
        const pf = parseFechaLocalYYYYMMDD(dateStr);
        if (!pf) return '';
        const dt = new Date(pf.anio, pf.mes - 1, pf.dia, 12, 0, 0);
        return DIAS_SEMANA[dt.getDay()] || '';
    }

    function diaSemanaLunesIndex(anio, mes, dia) {
        const dt = new Date(anio, mes - 1, dia, 12, 0, 0);
        const sundayZero = dt.getDay(); // 0 = Domingo, 1 = Lunes...
        return (sundayZero + 6) % 7; // 0 = Lunes, 6 = Domingo
    }

    function escHtml(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function slugMesArchivo(mesCod) {
        const p = String(mesCod || getMonthStr()).split('-');
        const idx = (parseInt(p[1], 10) || 1) - 1;
        const nom = MESES_NOMBRE[idx] || 'Mes';
        return `${nom}_${p[0]}`;
    }

    function buildSeedIngresos() {
        const hoy = getLocalDateStr();
        const mesActual = hoy.slice(0, 7);
        const dtPrev = new Date();
        dtPrev.setMonth(dtPrev.getMonth() - 1);
        const mesAnterior = getMonthStr(dtPrev);

        const mkDay = (ym, d) => `${ym}-${String(d).padStart(2, '0')}`;
        const diaHoy = parseInt(hoy.slice(8, 10), 10);
        const dAyer = Math.max(1, diaHoy - 1);
        const dAnte = Math.max(1, diaHoy - 2);

        return [
            {
                id: 'ING-SEED-01',
                fecha: hoy,
                hora: '08:15',
                categoriaId: 'mostrador',
                concepto: 'Venta Mostrador Turno Mañana (Pan Canilla, Campesino y Víveres)',
                metodoPago: 'Punto de Venta (Bs.)',
                montoUSD: 148.50,
                origen: 'MANUAL'
            },
            {
                id: 'ING-SEED-02',
                fecha: hoy,
                hora: '10:30',
                categoriaId: 'cafetin',
                concepto: 'Consumo Cafetín Viasa (Desayunos, Café, Empanadas y Cachitos)',
                metodoPago: 'Pago Móvil (Bs.)',
                montoUSD: 64.25,
                origen: 'MANUAL'
            },
            {
                id: 'ING-SEED-03',
                fecha: mkDay(mesActual, dAyer),
                hora: '16:40',
                categoriaId: 'mayor_b2b',
                concepto: 'Despacho Mayorista — Inversiones El Trébol, C.A. (80 Paq. Pan)',
                metodoPago: 'Transferencia Bancaria',
                montoUSD: 320.00,
                origen: 'MANUAL'
            },
            {
                id: 'ING-SEED-04',
                fecha: mkDay(mesActual, dAyer),
                hora: '12:15',
                categoriaId: 'pasteleria',
                concepto: 'Encargo Especial 2x Tortas 3 Leches + Bandejas de Dulces Finos',
                metodoPago: 'Efectivo Divisas ($ USD)',
                montoUSD: 135.00,
                origen: 'MANUAL'
            },
            {
                id: 'ING-SEED-05',
                fecha: mkDay(mesActual, dAnte),
                hora: '18:00',
                categoriaId: 'mostrador',
                concepto: 'Cierre Consolidado Mostrador Detal y Charcutería',
                metodoPago: 'Punto de Venta (Bs.)',
                montoUSD: 412.80,
                origen: 'MANUAL'
            },
            {
                id: 'ING-SEED-06',
                fecha: mkDay(mesAnterior, 15),
                hora: '18:30',
                categoriaId: 'mostrador',
                concepto: 'Consolidado Ventas Mostrador Quincena Anterior',
                metodoPago: 'Punto de Venta (Bs.)',
                montoUSD: 1280.00,
                origen: 'MANUAL'
            },
            {
                id: 'ING-SEED-07',
                fecha: mkDay(mesAnterior, 24),
                hora: '17:00',
                categoriaId: 'mayor_b2b',
                concepto: 'Despachos Corporativos y Panadería B2B Mes Anterior',
                metodoPago: 'Transferencia Bancaria',
                montoUSD: 890.00,
                origen: 'MANUAL'
            }
        ];
    }

    function buildSeedEgresos() {
        const hoy = getLocalDateStr();
        const mesActual = hoy.slice(0, 7);
        const dtPrev = new Date();
        dtPrev.setMonth(dtPrev.getMonth() - 1);
        const mesAnterior = getMonthStr(dtPrev);

        const mkDay = (ym, d) => `${ym}-${String(d).padStart(2, '0')}`;
        const diaHoy = parseInt(hoy.slice(8, 10), 10);
        const dAyer = Math.max(1, diaHoy - 1);
        const dAnte = Math.max(1, diaHoy - 2);

        return [
            {
                id: 'EGR-SEED-01',
                fecha: hoy,
                hora: '07:45',
                categoriaId: 'materia_prima',
                concepto: 'Compra 2 Sacos Harina Panadera 000 + Cartones de Huevos Frescos',
                metodoPago: 'Transferencia Bancaria',
                montoUSD: 94.00,
                origen: 'MANUAL'
            },
            {
                id: 'EGR-SEED-02',
                fecha: hoy,
                hora: '11:20',
                categoriaId: 'empaques',
                concepto: 'Bolsas de Papel Kraft Microperforadas para Pan Canilla y Servilletas',
                metodoPago: 'Pago Móvil (Bs.)',
                montoUSD: 28.50,
                origen: 'MANUAL'
            },
            {
                id: 'EGR-SEED-03',
                fecha: mkDay(mesActual, dAyer),
                hora: '09:00',
                categoriaId: 'reventa_charcuteria',
                concepto: 'Queso Paisa, Jamón de Pierna Plumrose y Refrescos para Barra',
                metodoPago: 'Punto de Venta (Bs.)',
                montoUSD: 185.00,
                origen: 'MANUAL'
            },
            {
                id: 'EGR-SEED-04',
                fecha: mkDay(mesActual, dAyer),
                hora: '14:30',
                categoriaId: 'transporte',
                concepto: 'Recarga Combustible Gasolina Camioneta Reparto Pan al Mayor',
                metodoPago: 'Efectivo Divisas ($ USD)',
                montoUSD: 40.00,
                origen: 'MANUAL'
            },
            {
                id: 'EGR-SEED-05',
                fecha: mkDay(mesActual, dAnte),
                hora: '10:00',
                categoriaId: 'servicios',
                concepto: 'Pago Servicio Eléctrico Industrial CORPOELEC y Recarga de Bombonas de Gas',
                metodoPago: 'Transferencia Bancaria',
                montoUSD: 165.20,
                origen: 'MANUAL'
            },
            {
                id: 'EGR-SEED-06',
                fecha: mkDay(mesAnterior, 15),
                hora: '16:00',
                categoriaId: 'nomina',
                concepto: 'Pago Nómina 1ra Quincena Maestros Panaderos y Despachadores',
                metodoPago: 'Transferencia Bancaria',
                montoUSD: 750.00,
                origen: 'MANUAL'
            },
            {
                id: 'EGR-SEED-07',
                fecha: mkDay(mesAnterior, 20),
                hora: '11:15',
                categoriaId: 'materia_prima',
                concepto: 'Pedido Especial Azúcar Refinada, Manteca Vegetal y Levadura Seca',
                metodoPago: 'Transferencia Bancaria',
                montoUSD: 520.00,
                origen: 'MANUAL'
            }
        ];
    }

    // ==========================================================================
    // OBJETO MOTOR PRINCIPAL: VIASA KPI FINANCIERO ENGINE V1.5 (CALENDARIO HEATMAP)
    // ==========================================================================
    const ViasaKpiFinancieroEngine = {
        initialized: false,
        _docClickBound: false,
        activeTab: 'tab1_ingresos',
        openDropdown: null,
        mesSeleccionado: getMonthStr(),
        ingresosManuales: [],
        egresosManuales: [],

        // Estado de selección de bloques para exportación/impresión
        kpiSeleccion: {
            resumenDia: true,
            acumuladoMes: true,
            categorias: true,
            tablaMovimientos: true,
            confrontacionDiaria: true
        },

        // ======================================================================
        // TAREA 1: ESTADO TEMPORAL UNIFICADO (CENTRO KPI FINANCIERO)
        // ======================================================================
        popoverAbierto: false,
        popoverNivel: 'dias', // 'dias' | 'meses' | 'anios'
        popoverAnioNav: 2026,
        popoverMesNav: 11,
        popoverDecadaNav: 2020,
        _previewDefaultHTML: '',
        _listenersAttached: false,

        temporalState: {
            anio: 2026,
            mes: 11,
            modo: 'mes', // 'mes' | 'q1' | 'q2' | 'dia'
            diaSeleccionado: null, // null | number
            vistaTabla: 'resumen_diario', // 'resumen_diario' | 'detallada'
            paginaActual: 1,
            filasPorPagina: 50,
            calendarioPlegado: false,
            mostrarDiasCero: false,
            filtrosDetalle: {
                canal: '',
                metodoPago: '',
                busqueda: ''
            }
        },

        parseFechaLocalYYYYMMDD,
        CATEGORIAS_INGRESO,
        CATEGORIAS_EGRESO,
        MAPA_CUENTAS_VEN_NIF,

        getTasaBCV() {
            return Number(window.ViasaApp?.tasaBCV) || 915.75;
        },

        init() {
            if (this.initialized) return;
            this.cargarEstado();
            if (typeof document !== 'undefined' && !this._docClickBound) {
                this._docClickBound = true;
                document.addEventListener('click', (e) => {
                    if (!this.openDropdown) return;
                    if (!e.target?.closest?.('.kf-dropdown')) {
                        this.cerrarDropdowns();
                    }
                });
            }
            this.initialized = true;
        },

        getBloquesActivosDeTab(tabId) {
            const tab = tabId || this.activeTab;
            if (tab === 'tab1_ingresos' || tab === 'tab2_egresos') {
                return ['resumenDia', 'acumuladoMes', 'categorias', 'tablaMovimientos'];
            }
            return ['acumuladoMes', 'confrontacionDiaria'];
        },

        toggleKpiSeleccion(key) {
            if (!(key in this.kpiSeleccion)) return;
            this.kpiSeleccion[key] = !this.kpiSeleccion[key];
            this.render();
        },

        toggleTodosKpis(checked) {
            const val = !!checked;
            Object.keys(this.kpiSeleccion).forEach(k => {
                this.kpiSeleccion[k] = val;
            });
            this.render();
        },

        toggleDropdown(menuId, event) {
            if (event && typeof event.stopPropagation === 'function') {
                event.stopPropagation();
            }
            const next = this.openDropdown === menuId ? null : menuId;
            this.openDropdown = next;
            if (typeof document !== 'undefined') {
                document.querySelectorAll('.kf-dropdown-menu').forEach(el => {
                    el.classList.toggle('open', el.dataset.menu === next);
                });
            }
        },

        cerrarDropdowns() {
            this.openDropdown = null;
            if (typeof document !== 'undefined') {
                document.querySelectorAll('.kf-dropdown-menu').forEach(el => el.classList.remove('open'));
            }
        },

        cargarEstado() {
            try {
                const mesSaved = localStorage.getItem(STORAGE_MES_KEY);
                if (mesSaved && /^\d{4}-\d{2}$/.test(mesSaved)) {
                    this.mesSeleccionado = mesSaved;
                } else {
                    this.mesSeleccionado = getMonthStr();
                }
            } catch (e) {
                this.mesSeleccionado = getMonthStr();
            }

            const p = this.mesSeleccionado.split('-');
            this.temporalState.anio = parseInt(p[0], 10) || 2026;
            this.temporalState.mes = parseInt(p[1], 10) || 11;

            try {
                const rawIng = localStorage.getItem(STORAGE_ING_KEY);
                if (rawIng) {
                    const arr = JSON.parse(rawIng);
                    if (Array.isArray(arr)) this.ingresosManuales = arr;
                } else {
                    this.ingresosManuales = buildSeedIngresos();
                    localStorage.setItem(STORAGE_ING_KEY, JSON.stringify(this.ingresosManuales));
                }
            } catch (e) {
                this.ingresosManuales = buildSeedIngresos();
            }

            try {
                const rawEgr = localStorage.getItem(STORAGE_EGR_KEY);
                if (rawEgr) {
                    const arr = JSON.parse(rawEgr);
                    if (Array.isArray(arr)) this.egresosManuales = arr;
                } else {
                    this.egresosManuales = buildSeedEgresos();
                    localStorage.setItem(STORAGE_EGR_KEY, JSON.stringify(this.egresosManuales));
                }
            } catch (e) {
                this.egresosManuales = buildSeedEgresos();
            }
        },

        guardarEstado() {
            try {
                localStorage.setItem(STORAGE_MES_KEY, this.mesSeleccionado);
                localStorage.setItem(STORAGE_ING_KEY, JSON.stringify(this.ingresosManuales || []));
                localStorage.setItem(STORAGE_EGR_KEY, JSON.stringify(this.egresosManuales || []));
            } catch (e) {
                console.warn('[ViasaKpiFinancieroEngine] Error guardando estado en localStorage', e);
            }
        },

        // ======================================================================
        // CONTROLADORES TEMPORALES (CALENDARIO, QUINCENAS, DRILL-DOWN)
        // ======================================================================

        // ======================================================================
        // TAREA 1, 2, 3 Y 4: BOTÓN MAESTRO DE PERÍODO Y POPOVER FLOTANTE (ESTILO WINDOWS)
        // ======================================================================
        navegarMesOffset(delta) {
            let y = this.temporalState.anio;
            let m = this.temporalState.mes + delta;
            while (m < 1) { m += 12; y--; }
            while (m > 12) { m -= 12; y++; }
            this.popoverAnioNav = y;
            this.popoverMesNav = m;
            this.popoverDecadaNav = Math.floor(y / 10) * 10;
            const nuevoMes = `${y}-${String(m).padStart(2, '0')}`;
            this.cambiarMes(nuevoMes);
        },

        limpiarFiltroPeriodo(event) {
            if (event) {
                event.stopPropagation();
                if (typeof event.preventDefault === 'function') event.preventDefault();
            }
            this.seleccionarModoTemporal('mes', null);
        },

        posicionarPopover() {
            if (typeof document === 'undefined') return;
            const pop = document.getElementById('viasa-kpi-calendar-popover');
            const trigger = document.getElementById('kf-period-master-trigger') || document.querySelector('.kf-period-master-wrap');
            if (!pop || !trigger) return;

            const rect = trigger.getBoundingClientRect();
            const popWidth = 328;
            const top = rect.bottom + 6;
            let left = rect.right - popWidth;

            if (left < 10) left = 10;
            if (typeof window !== 'undefined' && window.innerWidth) {
                if (left + popWidth > window.innerWidth - 10) {
                    left = window.innerWidth - popWidth - 10;
                }
            }

            pop.style.position = 'fixed';
            pop.style.zIndex = '99999';
            pop.style.width = `${popWidth}px`;
            pop.style.top = `${Math.round(top)}px`;
            pop.style.left = `${Math.round(left)}px`;
            pop.style.display = 'block';
        },

        toggleCalendarioPopover(event) {
            if (event) {
                event.stopPropagation();
                if (typeof event.preventDefault === 'function') event.preventDefault();
            }
            this.popoverAbierto = !this.popoverAbierto;
            if (this.popoverAbierto) {
                this.popoverNivel = 'dias';
                this.popoverAnioNav = this.temporalState.anio;
                this.popoverMesNav = this.temporalState.mes;
                this.popoverDecadaNav = Math.floor(this.temporalState.anio / 10) * 10;
            }
            this.render();
        },

        cerrarCalendarioPopover() {
            this.popoverAbierto = false;
            if (typeof document === 'undefined') return;
            const pop = document.getElementById('viasa-kpi-calendar-popover');
            if (pop) {
                pop.classList.remove('open');
                pop.style.display = 'none';
            }
        },

        _montarPopoverPortal(mensual, diasMap, tasa, rangoInfo, ingRango, egrRango) {
            if (typeof document === 'undefined') return;

            let pop = document.getElementById('viasa-kpi-calendar-popover');
            if (!pop) {
                pop = document.createElement('div');
                pop.id = 'viasa-kpi-calendar-popover';
                pop.className = 'kf-popover-container';
                pop.style.display = 'none';
                pop.addEventListener('click', (e) => e.stopPropagation());
                document.body.appendChild(pop);
            }

            pop.innerHTML = this.renderPopoverContenidoHTML(mensual, diasMap, tasa, rangoInfo, ingRango, egrRango);
            this._previewDefaultHTML = this.generarPreviewHTML(rangoInfo, ingRango, egrRango, tasa);

            if (this.popoverAbierto) {
                pop.classList.add('open');
                this.posicionarPopover();
            } else {
                pop.classList.remove('open');
                pop.style.display = 'none';
            }

            this._adjuntarListenersPopover();
        },

        _adjuntarListenersPopover() {
            if (this._listenersAttached || typeof document === 'undefined') return;
            this._listenersAttached = true;

            const onKeyEscape = (e) => {
                if (e.key === 'Escape' && this.popoverAbierto) {
                    this.cerrarCalendarioPopover();
                }
            };
            if (typeof document.addEventListener === 'function') {
                document.addEventListener('keydown', onKeyEscape);
            }
            if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
                window.addEventListener('keydown', onKeyEscape);
            }

            const onClickOutside = (e) => {
                if (!this.popoverAbierto) return;
                const pop = document.getElementById('viasa-kpi-calendar-popover');
                const trigger = document.getElementById('kf-period-master-trigger');
                const wrap = document.querySelector('.kf-period-master-wrap');
                if (pop && !pop.contains(e.target) && (!trigger || !trigger.contains(e.target)) && (!wrap || !wrap.contains(e.target))) {
                    this.cerrarCalendarioPopover();
                }
            };
            if (typeof document.addEventListener === 'function') {
                document.addEventListener('click', onClickOutside);
            }

            if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
                window.addEventListener('resize', () => {
                    if (this.popoverAbierto) {
                        this.posicionarPopover();
                    }
                });
                window.addEventListener('scroll', () => {
                    if (this.popoverAbierto) {
                        this.posicionarPopover();
                    }
                }, true);
            }
        },

        cambiarNivelPopover(nuevoNivel) {
            if (['dias', 'meses', 'anios'].includes(nuevoNivel)) {
                this.popoverNivel = nuevoNivel;
                return this.render();
            }
        },

        navegarPopoverMes(delta) {
            let m = this.popoverMesNav + delta;
            let y = this.popoverAnioNav;
            while (m < 1) { m += 12; y--; }
            while (m > 12) { m -= 12; y++; }
            this.popoverMesNav = m;
            this.popoverAnioNav = y;
            this.popoverDecadaNav = Math.floor(y / 10) * 10;
            this.render();
        },

        navegarPopoverAnio(delta) {
            this.popoverAnioNav += delta;
            this.popoverDecadaNav = Math.floor(this.popoverAnioNav / 10) * 10;
            this.render();
        },

        navegarPopoverDecada(delta) {
            this.popoverDecadaNav = (this.popoverDecadaNav || Math.floor(this.popoverAnioNav / 10) * 10) + delta;
            this.render();
        },

        seleccionarMesPopover(mesNum) {
            const m = parseInt(mesNum, 10);
            this.popoverMesNav = m;
            this.temporalState.mes = m;
            this.temporalState.anio = this.popoverAnioNav;
            this.mesSeleccionado = `${this.popoverAnioNav}-${String(m).padStart(2, '0')}`;
            this.temporalState.modo = 'mes';
            this.temporalState.diaSeleccionado = null;
            this.temporalState.paginaActual = 1;
            this.popoverNivel = 'dias'; // Pasa automáticamente a 'dias' dentro del mismo panel
            this.guardarEstado();
            this.actualizarTriadaDashboard();
            this.render();
        },

        seleccionarAnioPopover(anioNum) {
            const y = parseInt(anioNum, 10);
            this.popoverAnioNav = y;
            this.popoverNivel = 'meses'; // Pasa automáticamente a 'meses'
            this.render();
        },

        seleccionarDiaPopover(anio, mes, dia) {
            const d = parseInt(dia, 10);
            const m = parseInt(mes, 10);
            const y = parseInt(anio, 10);

            const nuevoMes = `${y}-${String(m).padStart(2, '0')}`;
            this.mesSeleccionado = nuevoMes;
            this.temporalState.anio = y;
            this.temporalState.mes = m;

            if (this.temporalState.modo === 'dia' && this.temporalState.diaSeleccionado === d) {
                // Segundo clic sobre el mismo día: vuelve a Todo el Mes
                this.temporalState.modo = 'mes';
                this.temporalState.diaSeleccionado = null;
                this.temporalState.vistaTabla = 'resumen_diario';
            } else {
                this.temporalState.modo = 'dia';
                this.temporalState.diaSeleccionado = d;
                this.temporalState.vistaTabla = 'detallada';
            }
            this.temporalState.paginaActual = 1;
            this.guardarEstado();
            this.actualizarTriadaDashboard();
            this.cerrarCalendarioPopover();
            this.render();
        },

        seleccionarDiaOtroMes(anio, mes, dia) {
            this.seleccionarDiaPopover(anio, mes, dia);
        },

        seleccionarAtajoHoy() {
            const hoy = getLocalDateStr();
            const pf = parseFechaLocalYYYYMMDD(hoy);
            if (!pf) return;
            this.mesSeleccionado = pf.mesCod;
            this.temporalState.anio = pf.anio;
            this.temporalState.mes = pf.mes;
            this.temporalState.modo = 'dia';
            this.temporalState.diaSeleccionado = pf.dia;
            this.temporalState.vistaTabla = 'detallada';
            this.temporalState.paginaActual = 1;
            this.guardarEstado();
            this.actualizarTriadaDashboard();
            this.cerrarCalendarioPopover();
            this.render();
        },

        seleccionarAtajoQuincena(q) {
            this.temporalState.modo = q;
            this.temporalState.diaSeleccionado = null;
            this.temporalState.vistaTabla = 'detallada';
            this.temporalState.paginaActual = 1;
            this.guardarEstado();
            this.actualizarTriadaDashboard();
            this.cerrarCalendarioPopover();
            this.render();
        },

        seleccionarAtajoMes() {
            this.temporalState.modo = 'mes';
            this.temporalState.diaSeleccionado = null;
            this.temporalState.vistaTabla = 'resumen_diario';
            this.temporalState.paginaActual = 1;
            this.guardarEstado();
            this.actualizarTriadaDashboard();
            this.cerrarCalendarioPopover();
            this.render();
        },

        obtenerMetricasDia(anio, mes, dia) {
            const fechaPrefix = `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
            const tasa = this.getTasaBCV();
            let ingUSD = 0;
            let egrUSD = 0;
            let opsCount = 0;

            (this.ingresosManuales || []).forEach(it => {
                if (it && it.fecha === fechaPrefix) {
                    ingUSD += (Number(it.montoUSD) || 0);
                    opsCount++;
                }
            });
            (this.egresosManuales || []).forEach(it => {
                if (it && it.fecha === fechaPrefix) {
                    egrUSD += (Number(it.montoUSD) || 0);
                    opsCount++;
                }
            });

            if (typeof window !== 'undefined' && Array.isArray(window.ViasaDatabase?.ventas)) {
                window.ViasaDatabase.ventas.forEach(v => {
                    const pf = parseFechaLocalYYYYMMDD(v?.fecha);
                    if (pf && pf.fechaNorm === fechaPrefix) {
                        ingUSD += (Number(v.totalUSD) || 0);
                        opsCount++;
                    }
                });
            }

            ingUSD = r2(ingUSD);
            egrUSD = r2(egrUSD);
            const netoUSD = r2(ingUSD - egrUSD);
            return { ingUSD, egrUSD, netoUSD, opsCount, ingBs: r2(ingUSD * tasa), egrBs: r2(egrUSD * tasa) };
        },

        mesTieneOperaciones(anio, mes) {
            const prefix = `${anio}-${String(mes).padStart(2, '0')}`;
            if ((this.ingresosManuales || []).some(it => it && it.fecha && String(it.fecha).startsWith(prefix))) return true;
            if ((this.egresosManuales || []).some(it => it && it.fecha && String(it.fecha).startsWith(prefix))) return true;
            if (typeof window !== 'undefined' && Array.isArray(window.ViasaDatabase?.ventas)) {
                return window.ViasaDatabase.ventas.some(v => v && v.fecha && String(v.fecha).startsWith(prefix));
            }
            return false;
        },

        anioTieneOperaciones(anio) {
            const prefix = `${anio}-`;
            if ((this.ingresosManuales || []).some(it => it && it.fecha && String(it.fecha).startsWith(prefix))) return true;
            if ((this.egresosManuales || []).some(it => it && it.fecha && String(it.fecha).startsWith(prefix))) return true;
            if (typeof window !== 'undefined' && Array.isArray(window.ViasaDatabase?.ventas)) {
                return window.ViasaDatabase.ventas.some(v => v && v.fecha && String(v.fecha).startsWith(prefix));
            }
            return false;
        },

        hoverDiaPopover(anio, mes, dia) {
            if (typeof document === 'undefined') return;
            const bar = document.getElementById('kf-pop-preview-bar');
            if (!bar) return;
            const dMetricas = this.obtenerMetricasDia(anio, mes, dia);
            const tasa = this.getTasaBCV();
            const fechaObj = new Date(anio, mes - 1, dia);
            const diasNombres = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
            const diaNom = diasNombres[fechaObj.getDay()] || 'Día';
            const mesNom = MESES_NOMBRE_CORTO[mes - 1] || '';

            let linea2 = '';
            if (this.activeTab === 'tab1_ingresos') {
                linea2 = `Ingresos: ${fmtUSD(dMetricas.ingUSD)} &bull; ${fmtBs(dMetricas.ingBs)}`;
            } else if (this.activeTab === 'tab2_egresos') {
                linea2 = `Egresos: ${fmtUSD(dMetricas.egrUSD)} &bull; ${fmtBs(dMetricas.egrBs)}`;
            } else {
                const neto = dMetricas.netoUSD;
                linea2 = `Ing: ${fmtUSD(dMetricas.ingUSD)} &bull; Egr: ${fmtUSD(dMetricas.egrUSD)} &bull; Neto: <strong style="color:${neto >= 0 ? '#2ECC71' : '#E86A58'};">${neto >= 0 ? '+' : ''}${fmtUSD(neto)}</strong>`;
            }

            bar.innerHTML = `
                <div class="kf-pop-prev-line1">
                    <span>${diaNom} ${dia} ${mesNom} ${anio}</span>
                    <span class="kf-pop-prev-badge">${dMetricas.opsCount} ops</span>
                </div>
                <div class="kf-pop-prev-line2">${linea2}</div>
            `;
        },

        leaveDiaPopover() {
            if (typeof document === 'undefined') return;
            const bar = document.getElementById('kf-pop-preview-bar');
            if (!bar || !this._previewDefaultHTML) return;
            bar.innerHTML = this._previewDefaultHTML;
        },

        generarPreviewHTML(rangoInfo, ingRango, egrRango, tasa) {
            const ingUSD = r2((ingRango || []).reduce((a, x) => a + x.montoUSD, 0));
            const egrUSD = r2((egrRango || []).reduce((a, x) => a + x.montoUSD, 0));
            const netoUSD = r2(ingUSD - egrUSD);
            const totalOps = (ingRango ? ingRango.length : 0) + (egrRango ? egrRango.length : 0);

            let linea2 = '';
            if (this.activeTab === 'tab1_ingresos') {
                linea2 = `Ingresos: ${fmtUSD(ingUSD)} &bull; ${fmtBs(ingUSD * tasa)}`;
            } else if (this.activeTab === 'tab2_egresos') {
                linea2 = `Egresos: ${fmtUSD(egrUSD)} &bull; ${fmtBs(egrUSD * tasa)}`;
            } else {
                linea2 = `Ing: ${fmtUSD(ingUSD)} &bull; Egr: ${fmtUSD(egrUSD)} &bull; Neto: <strong style="color:${netoUSD >= 0 ? '#2ECC71' : '#E86A58'};">${netoUSD >= 0 ? '+' : ''}${fmtUSD(netoUSD)}</strong>`;
            }

            return `
                <div class="kf-pop-prev-line1">
                    <span>${escHtml(rangoInfo.etiqueta)}</span>
                    <span class="kf-pop-prev-badge">${totalOps} ops</span>
                </div>
                <div class="kf-pop-prev-line2">${linea2}</div>
            `;
        },

        renderPopoverCalendarioFlotante(mensual, diasMap, tasa, rangoInfo, ingRango, egrRango) {
            const contenido = this.renderPopoverContenidoHTML(mensual, diasMap, tasa, rangoInfo, ingRango, egrRango);
            return `
                <div id="viasa-kpi-calendar-popover" class="kf-popover-container ${this.popoverAbierto ? 'open' : ''}" style="${this.popoverAbierto ? 'display:block;' : 'display:none;'}">
                    ${contenido}
                </div>
            `;
        },

        renderPopoverContenidoHTML(mensual, diasMap, tasa, rangoInfo, ingRango, egrRango) {
            const hoy = getLocalDateStr();
            const pfHoy = parseFechaLocalYYYYMMDD(hoy) || { anio: 2026, mes: 11, dia: 18 };
            const hoyDia = pfHoy.dia;
            const hoyMes = pfHoy.mes;
            const hoyAnio = pfHoy.anio;

            const anioNav = this.popoverAnioNav || this.temporalState.anio;
            const mesNav = this.popoverMesNav || this.temporalState.mes;
            const nombreMesLargo = MESES_NOMBRE_COMPLETO[mesNav - 1] || 'Mes';
            const decadaInicio = this.popoverDecadaNav || Math.floor(anioNav / 10) * 10;
            const decadaFin = decadaInicio + 11;

            // 1. Cabecera del popover
            let headerTituloHTML = '';
            let headerNavBtnsHTML = '';

            if (this.popoverNivel === 'dias') {
                headerTituloHTML = `
                    <button type="button" class="kf-pop-hdr-title" onclick="ViasaKpiFinancieroEngine.cambiarNivelPopover('meses')" title="Ver meses de ${anioNav}">
                        <span>${nombreMesLargo} de ${anioNav}</span>
                        <i class="fa-solid fa-chevron-down kf-pop-hdr-arrow"></i>
                    </button>
                `;
                headerNavBtnsHTML = `
                    <button type="button" class="kf-pop-nav-arrow" onclick="ViasaKpiFinancieroEngine.navegarPopoverMes(-1)" title="Mes anterior">▲</button>
                    <button type="button" class="kf-pop-nav-arrow" onclick="ViasaKpiFinancieroEngine.navegarPopoverMes(1)" title="Mes siguiente">▼</button>
                `;
            } else if (this.popoverNivel === 'meses') {
                headerTituloHTML = `
                    <button type="button" class="kf-pop-hdr-title" onclick="ViasaKpiFinancieroEngine.cambiarNivelPopover('anios')" title="Ver años (${decadaInicio} – ${decadaFin})">
                        <span>${anioNav}</span>
                        <i class="fa-solid fa-chevron-down kf-pop-hdr-arrow"></i>
                    </button>
                `;
                headerNavBtnsHTML = `
                    <button type="button" class="kf-pop-nav-arrow" onclick="ViasaKpiFinancieroEngine.navegarPopoverAnio(-1)" title="Año anterior">▲</button>
                    <button type="button" class="kf-pop-nav-arrow" onclick="ViasaKpiFinancieroEngine.navegarPopoverAnio(1)" title="Año siguiente">▼</button>
                `;
            } else {
                headerTituloHTML = `
                    <div class="kf-pop-hdr-title no-click">
                        <span>${decadaInicio} – ${decadaFin}</span>
                    </div>
                `;
                headerNavBtnsHTML = `
                    <button type="button" class="kf-pop-nav-arrow" onclick="ViasaKpiFinancieroEngine.navegarPopoverDecada(-12)" title="Década anterior">▲</button>
                    <button type="button" class="kf-pop-nav-arrow" onclick="ViasaKpiFinancieroEngine.navegarPopoverDecada(12)" title="Década siguiente">▼</button>
                `;
            }

            // 2. Cuerpo según el nivel
            let cuerpoNivelHTML = '';

            if (this.popoverNivel === 'dias') {
                const primerDiaSemana = new Date(anioNav, mesNav - 1, 1).getDay(); // 0 = Domingo
                const diasMesActual = new Date(anioNav, mesNav, 0).getDate();
                const diasMesPrevio = new Date(anioNav, mesNav - 1, 0).getDate();

                let prevMes = mesNav - 1;
                let prevAnio = anioNav;
                if (prevMes < 1) { prevMes = 12; prevAnio--; }

                let nextMes = mesNav + 1;
                let nextAnio = anioNav;
                if (nextMes > 12) { nextMes = 1; nextAnio++; }

                let celdasHTML = '';

                // Celdas del mes anterior
                for (let i = primerDiaSemana - 1; i >= 0; i--) {
                    const diaNum = diasMesPrevio - i;
                    celdasHTML += `
                        <button type="button" class="kf-pop-day dimmed" onclick="ViasaKpiFinancieroEngine.seleccionarDiaOtroMes(${prevAnio}, ${prevMes}, ${diaNum})" title="${diaNum} ${MESES_NOMBRE_CORTO[prevMes-1]} ${prevAnio}">
                            <span class="kf-pop-day-num">${diaNum}</span>
                            <div class="kf-pop-dots"></div>
                        </button>
                    `;
                }

                // Celdas del mes actual
                for (let d = 1; d <= diasMesActual; d++) {
                    const esHoy = (d === hoyDia && mesNav === hoyMes && anioNav === hoyAnio);
                    const isSelected = (this.temporalState.modo === 'dia' && this.temporalState.diaSeleccionado === d && mesNav === this.temporalState.mes && anioNav === this.temporalState.anio);
                    const isInQ1 = (this.temporalState.modo === 'q1' && d <= 15 && mesNav === this.temporalState.mes && anioNav === this.temporalState.anio);
                    const isInQ2 = (this.temporalState.modo === 'q2' && d >= 16 && mesNav === this.temporalState.mes && anioNav === this.temporalState.anio);

                    const dMetricas = (mesNav === this.temporalState.mes && anioNav === this.temporalState.anio && diasMap)
                        ? {
                            ingUSD: diasMap.get(d)?.ingresosUSD || 0,
                            egrUSD: diasMap.get(d)?.egresosUSD || 0,
                            netoUSD: r2((diasMap.get(d)?.ingresosUSD || 0) - (diasMap.get(d)?.egresosUSD || 0)),
                            opsCount: diasMap.get(d)?.opsTotal || 0
                          }
                        : this.obtenerMetricasDia(anioNav, mesNav, d);

                    let dotsHTML = '';
                    if (dMetricas.opsCount > 0) {
                        if (this.activeTab === 'tab1_ingresos') {
                            const nDots = dMetricas.opsCount >= 3 || dMetricas.ingUSD > 500 ? 3 : (dMetricas.opsCount >= 2 || dMetricas.ingUSD > 150 ? 2 : 1);
                            dotsHTML = `<div class="kf-pop-dots">${'<span class="kf-pop-dot green"></span>'.repeat(nDots)}</div>`;
                        } else if (this.activeTab === 'tab2_egresos') {
                            const nDots = dMetricas.opsCount >= 3 || dMetricas.egrUSD > 300 ? 3 : (dMetricas.opsCount >= 2 || dMetricas.egrUSD > 100 ? 2 : 1);
                            dotsHTML = `<div class="kf-pop-dots">${'<span class="kf-pop-dot red"></span>'.repeat(nDots)}</div>`;
                        } else {
                            let colorCls = 'gold';
                            if (dMetricas.netoUSD > 0) colorCls = 'green';
                            else if (dMetricas.netoUSD < 0) colorCls = 'red';
                            dotsHTML = `<div class="kf-pop-dots"><span class="kf-pop-dot ${colorCls}"></span></div>`;
                        }
                    } else {
                        dotsHTML = '<div class="kf-pop-dots"></div>';
                    }

                    const clsHoy = esHoy ? 'hoy' : '';
                    const clsActive = isSelected ? 'active' : '';
                    const clsQ = (isInQ1 || isInQ2) ? 'in-q' : '';
                    const clsNoOps = dMetricas.opsCount === 0 ? 'no-ops' : '';

                    celdasHTML += `
                        <button type="button" class="kf-pop-day ${clsHoy} ${clsActive} ${clsQ} ${clsNoOps}"
                             onmouseenter="ViasaKpiFinancieroEngine.hoverDiaPopover(${anioNav}, ${mesNav}, ${d})"
                             onmouseleave="ViasaKpiFinancieroEngine.leaveDiaPopover()"
                             onclick="ViasaKpiFinancieroEngine.seleccionarDiaPopover(${anioNav}, ${mesNav}, ${d})"
                             title="Día ${d} de ${nombreMesLargo} ${anioNav}">
                            <span class="kf-pop-day-num">${d}</span>
                            ${dotsHTML}
                        </button>
                    `;
                }

                // Celdas del mes siguiente hasta 42
                const celdasUsadas = primerDiaSemana + diasMesActual;
                const celdasRestantes = 42 - celdasUsadas;
                for (let d = 1; d <= celdasRestantes; d++) {
                    celdasHTML += `
                        <button type="button" class="kf-pop-day dimmed" onclick="ViasaKpiFinancieroEngine.seleccionarDiaOtroMes(${nextAnio}, ${nextMes}, ${d})" title="${d} ${MESES_NOMBRE_CORTO[nextMes-1]} ${nextAnio}">
                            <span class="kf-pop-day-num">${d}</span>
                            <div class="kf-pop-dots"></div>
                        </button>
                    `;
                }

                cuerpoNivelHTML = `
                    <div class="kf-pop-weekdays">
                        <span>Do</span><span>Lu</span><span>Ma</span><span>Mi</span><span>Ju</span><span>Vi</span><span>Sa</span>
                    </div>
                    <div class="kf-pop-days-grid">
                        ${celdasHTML}
                    </div>
                `;
            } else if (this.popoverNivel === 'meses') {
                let mesesHTML = '';
                for (let m = 1; m <= 12; m++) {
                    const tieneDatos = this.mesTieneOperaciones(anioNav, m);
                    const esActivo = (m === mesNav && anioNav === this.temporalState.anio);
                    mesesHTML += `
                        <button type="button" class="kf-pop-cell-3x4 ${esActivo ? 'active' : ''}" onclick="ViasaKpiFinancieroEngine.seleccionarMesPopover(${m})">
                            <span>${MESES_NOMBRE_CORTO[m - 1]}</span>
                            <div class="kf-pop-dots">${tieneDatos ? '<span class="kf-pop-dot gold"></span>' : ''}</div>
                        </button>
                    `;
                }
                cuerpoNivelHTML = `<div class="kf-pop-grid-3x4">${mesesHTML}</div>`;
            } else {
                let aniosHTML = '';
                for (let y = decadaInicio; y <= decadaFin; y++) {
                    const tieneDatos = this.anioTieneOperaciones(y);
                    const esActivo = (y === anioNav);
                    aniosHTML += `
                        <button type="button" class="kf-pop-cell-3x4 ${esActivo ? 'active' : ''}" onclick="ViasaKpiFinancieroEngine.seleccionarAnioPopover(${y})">
                            <span>${y}</span>
                            <div class="kf-pop-dots">${tieneDatos ? '<span class="kf-pop-dot gold"></span>' : ''}</div>
                        </button>
                    `;
                }
                cuerpoNivelHTML = `<div class="kf-pop-grid-3x4">${aniosHTML}</div>`;
            }

            this._previewDefaultHTML = this.generarPreviewHTML(rangoInfo, ingRango, egrRango, tasa);

            return `
                <div class="kf-pop-hdr">
                    ${headerTituloHTML}
                    <div class="kf-pop-hdr-nav">
                        ${headerNavBtnsHTML}
                    </div>
                </div>

                <div class="kf-pop-body">
                    ${cuerpoNivelHTML}
                </div>

                <div class="kf-pop-footer">
                    <div class="kf-pop-preview-bar" id="kf-pop-preview-bar">
                        ${this._previewDefaultHTML}
                    </div>
                    <div class="kf-pop-shortcuts">
                        <button type="button" class="kf-pop-shortcut-pill ${(this.temporalState.modo === 'dia' && this.temporalState.diaSeleccionado === hoyDia && this.mesSeleccionado === `${hoyAnio}-${String(hoyMes).padStart(2,'0')}`) ? 'active' : ''}" onclick="ViasaKpiFinancieroEngine.seleccionarAtajoHoy()" title="Ir al día de hoy">Hoy</button>
                        <button type="button" class="kf-pop-shortcut-pill ${this.temporalState.modo === 'q1' ? 'active' : ''}" onclick="ViasaKpiFinancieroEngine.seleccionarAtajoQuincena('q1')" title="1ra Quincena (1–15)">1ra Q (1–15)</button>
                        <button type="button" class="kf-pop-shortcut-pill ${this.temporalState.modo === 'q2' ? 'active' : ''}" onclick="ViasaKpiFinancieroEngine.seleccionarAtajoQuincena('q2')" title="2da Quincena (16–fin)">2da Q (16–fin)</button>
                        <button type="button" class="kf-pop-shortcut-pill ${this.temporalState.modo === 'mes' ? 'active' : ''}" onclick="ViasaKpiFinancieroEngine.seleccionarAtajoMes()" title="Ver mes completo">Todo el Mes</button>
                    </div>
                </div>
            `;
        },

        seleccionarModoTemporal(modo, dia = null) {
            this.temporalState.modo = modo;
            this.temporalState.diaSeleccionado = (modo === 'dia' && dia) ? parseInt(dia, 10) : null;
            this.temporalState.vistaTabla = (modo === 'mes') ? 'resumen_diario' : 'detallada';
            this.temporalState.paginaActual = 1;
            this.render();
        },

        seleccionarDiaCalendario(diaNum) {
            const d = parseInt(diaNum, 10);
            if (this.temporalState.modo === 'dia' && this.temporalState.diaSeleccionado === d) {
                // Segundo clic sobre el mismo día: vuelve limpiamente a Todo el Mes
                this.seleccionarModoTemporal('mes', null);
            } else {
                this.seleccionarModoTemporal('dia', d);
            }
        },

        seleccionarHoy() {
            const pf = parseFechaLocalYYYYMMDD(getLocalDateStr());
            if (!pf) return;
            if (this.mesSeleccionado !== pf.mesCod) {
                this.mesSeleccionado = pf.mesCod;
                this.temporalState.anio = pf.anio;
                this.temporalState.mes = pf.mes;
                this.guardarEstado();
            }
            this.seleccionarModoTemporal('dia', pf.dia);
        },

        toggleCalendarioPlegado() {
            this.temporalState.calendarioPlegado = !this.temporalState.calendarioPlegado;
            this.render();
        },

        cambiarVistaTabla(vista) {
            if (vista !== 'resumen_diario' && vista !== 'detallada') return;
            this.temporalState.vistaTabla = vista;
            this.temporalState.paginaActual = 1;
            this.render();
        },

        cambiarPagina(delta) {
            this.temporalState.paginaActual = Math.max(1, this.temporalState.paginaActual + delta);
            this.render();
        },

        setPagina(num) {
            this.temporalState.paginaActual = Math.max(1, parseInt(num, 10) || 1);
            this.render();
        },

        toggleMostrarTodasFilas() {
            this.temporalState.filasPorPagina = (this.temporalState.filasPorPagina > 50) ? 50 : 999999;
            this.temporalState.paginaActual = 1;
            this.render();
        },

        toggleMostrarDiasCero() {
            this.temporalState.mostrarDiasCero = !this.temporalState.mostrarDiasCero;
            this.render();
        },

        actualizarFiltroDetalle(campo, valor) {
            if (!this.temporalState.filtrosDetalle) {
                this.temporalState.filtrosDetalle = { canal: '', metodoPago: '', busqueda: '' };
            }
            this.temporalState.filtrosDetalle[campo] = valor ?? '';
            this.temporalState.paginaActual = 1;
            this.render();
        },

        limpiarFiltrosDetalle() {
            this.temporalState.filtrosDetalle = { canal: '', metodoPago: '', busqueda: '' };
            this.temporalState.paginaActual = 1;
            this.render();
        },

        navegarMesCalendario(deltaMeses) {
            let y = this.temporalState.anio;
            let m = this.temporalState.mes + deltaMeses;
            while (m < 1) { m += 12; y--; }
            while (m > 12) { m -= 12; y++; }
            const nuevoMes = `${y}-${String(m).padStart(2, '0')}`;
            this.cambiarMes(nuevoMes);
        },

        cambiarAnioCalendario(nuevoAnio) {
            const y = parseInt(nuevoAnio, 10);
            if (!y || y < 2020 || y > 2035) return;
            const nuevoMes = `${y}-${String(this.temporalState.mes).padStart(2, '0')}`;
            this.cambiarMes(nuevoMes);
        },

        cambiarMes(nuevoMes) {
            if (!nuevoMes || !/^\d{4}-\d{2}$/.test(nuevoMes)) return;
            this.mesSeleccionado = nuevoMes;
            const p = nuevoMes.split('-');
            this.temporalState.anio = parseInt(p[0], 10);
            this.temporalState.mes = parseInt(p[1], 10);
            this.temporalState.modo = 'mes';
            this.temporalState.diaSeleccionado = null;
            this.temporalState.paginaActual = 1;
            this.temporalState.filtrosDetalle = { canal: '', metodoPago: '', busqueda: '' };
            this.temporalState.vistaTabla = 'resumen_diario';
            this.guardarEstado();
            this.actualizarTriadaDashboard();
            this.render();
        },

        cambiarTab(tabId) {
            if (!['tab1_ingresos', 'tab2_egresos', 'tab3_confrontacion'].includes(tabId)) return;
            this.activeTab = tabId;
            // Persistencia: temporalState se mantiene intacto entre pestañas
            this.render();
        },

        abrirEnTab(tabId) {
            this.activeTab = tabId;
            if (window.ViasaApp && typeof window.ViasaApp.switchView === 'function') {
                window.ViasaApp.switchView('kpi-financiero');
            } else {
                this.render();
            }
        },

        inferirCategoriaIngreso(venta) {
            const txt = [
                venta?.origen,
                venta?.clienteNombre,
                venta?.canal,
                (venta?.items || []).map(i => i?.nombre).join(' ')
            ].filter(Boolean).join(' ').toLowerCase();

            if (txt.includes('cafetin') || txt.includes('café') || txt.includes('empanada') || txt.includes('barra')) return 'cafetin';
            if (txt.includes('torta') || txt.includes('pastel') || txt.includes('dulce') || txt.includes('encargo')) return 'pasteleria';
            if (txt.includes('mayor') || txt.includes('b2b') || txt.includes('despacho') || txt.includes('distrib')) return 'mayor_b2b';
            if (txt.includes('cashea') || txt.includes('cuota') || txt.includes('inicial cashea')) return 'cashea';
            if (txt.includes('delivery') || txt.includes('flete') || txt.includes('subproducto') || txt.includes('chatarra')) return 'otros_ingresos';
            return 'mostrador';
        },

        inferirCategoriaEgreso(texto) {
            const txt = String(texto || '').toLowerCase();
            if (txt.includes('harina') || txt.includes('levadura') || txt.includes('azucar') || txt.includes('azúcar') || txt.includes('huevo') || txt.includes('manteca') || txt.includes('margarina')) return 'materia_prima';
            if (txt.includes('jamon') || txt.includes('jamón') || txt.includes('queso') || txt.includes('refresco') || txt.includes('charcut') || txt.includes('salchich')) return 'reventa_charcuteria';
            if (txt.includes('bolsa') || txt.includes('empaque') || txt.includes('vaso') || txt.includes('caja torta') || txt.includes('servilleta')) return 'empaques';
            if (txt.includes('sueldo') || txt.includes('nomina') || txt.includes('nómina') || txt.includes('quincena') || txt.includes('cesta ticket') || txt.includes('bono') || txt.includes('lottt')) return 'nomina';
            if (txt.includes('corpoelec') || txt.includes('luz') || txt.includes('electric') || txt.includes('gas') || txt.includes('agua') || txt.includes('internet') || txt.includes('cantv')) return 'servicios';
            if (txt.includes('alcaldia') || txt.includes('alcaldía') || txt.includes('seniat') || txt.includes('islr') || txt.includes('iva') || txt.includes('retencion') || txt.includes('impuesto') || txt.includes('patente')) return 'impuestos';
            if (txt.includes('gasolina') || txt.includes('gasoil') || txt.includes('combustible') || txt.includes('flete') || txt.includes('reparto') || txt.includes('caucho') || txt.includes('camioneta')) return 'transporte';
            return 'mantenimiento_admin';
        },

        async obtenerIngresosConsolidados() {
            this.init();
            const tasa = this.getTasaBCV();
            const lista = [];
            const seen = new Set();

            // 1. Ingresos Manuales / Extraordinarios
            (this.ingresosManuales || []).forEach(ing => {
                if (!ing) return;
                const key = `MAN-${ing.id}`;
                if (seen.has(key)) return;
                seen.add(key);
                const pf = parseFechaLocalYYYYMMDD(ing.fecha);
                lista.push({
                    id: ing.id,
                    fecha: pf ? pf.fechaNorm : getLocalDateStr(),
                    hora: ing.hora || '12:00',
                    categoriaId: ing.categoriaId || 'mostrador',
                    concepto: ing.concepto || 'Ingreso Operativo',
                    metodoPago: ing.metodoPago || 'Punto de Venta (Bs.)',
                    montoUSD: r2(ing.montoUSD),
                    montoBs: r2((Number(ing.montoUSD) || 0) * tasa),
                    origen: 'MANUAL',
                    eliminable: true
                });
            });

            // 2. Ventas POS desde ViasaStorage / ViasaDatabase
            let ventasPOS = [];
            try {
                if (window.ViasaStorage?.obtenerColeccion) {
                    const col = await window.ViasaStorage.obtenerColeccion('ventas');
                    if (Array.isArray(col)) ventasPOS = col;
                }
            } catch (e) {}
            if (ventasPOS.length === 0 && Array.isArray(window.ViasaDatabase?.ventas)) {
                ventasPOS = window.ViasaDatabase.ventas;
            }

            const facturasVistas = new Set();
            ventasPOS.forEach((v, idx) => {
                if (!v) return;
                const facKey = v.numeroFactura || v.id || `pos-${idx}`;
                if (facturasVistas.has(facKey)) return;
                facturasVistas.add(facKey);

                const pf = parseFechaLocalYYYYMMDD(v.fecha);
                const fStr = pf ? pf.fechaNorm : getLocalDateStr();
                const horaStr = v.fecha && String(v.fecha).includes('T') ? String(v.fecha).slice(11, 16) : '12:00';
                const metodos = (v.pagos || []).map(p => p?.nombre || p?.metodoId || 'POS').join(' + ') || 'Punto de Venta (Bs.)';
                const itemsTxt = (v.items || []).map(it => `${it?.cantidad || 1}x ${it?.nombre || 'Producto'}`).join(', ');
                const monto = r2(v.totalUSD);
                if (monto <= 0) return;

                lista.push({
                    id: `POS-${facKey}`,
                    fecha: fStr,
                    hora: horaStr,
                    categoriaId: this.inferirCategoriaIngreso(v),
                    concepto: itemsTxt ? `Venta POS: ${itemsTxt}` : (v.clienteNombre ? `Venta POS a ${v.clienteNombre}` : 'Venta POS Mostrador'),
                    metodoPago: metodos,
                    montoUSD: monto,
                    montoBs: r2(v.totalBs || monto * tasa),
                    origen: 'POS_SISTEMA',
                    eliminable: false
                });
            });

            // 3. Iniciales Cashea
            try {
                if (window.ViasaCasheaEngine && typeof window.ViasaCasheaEngine.obtenerOperaciones === 'function') {
                    const ops = window.ViasaCasheaEngine.obtenerOperaciones() || [];
                    ops.forEach(op => {
                        if (!op || op.tipo !== 'cobro_inicial' || !(op.montoUSD > 0)) return;
                        const pf = parseFechaLocalYYYYMMDD(op.fecha);
                        lista.push({
                            id: `CASH-${op.id || Math.random()}`,
                            fecha: pf ? pf.fechaNorm : getLocalDateStr(),
                            hora: op.hora || '12:00',
                            categoriaId: 'cashea',
                            concepto: `Inicial Cashea: ${op.clienteNombre || 'Cliente'} (${op.numeroCuotas || 3} cuotas)`,
                            metodoPago: 'Cashea Viasa',
                            montoUSD: r2(op.montoUSD),
                            montoBs: r2(op.montoBs || op.montoUSD * tasa),
                            origen: 'CASHEA',
                            eliminable: false
                        });
                    });
                }
            } catch (e) {}

            return lista.sort((a, b) => {
                const fa = a.fecha + (a.hora || '00:00');
                const fb = b.fecha + (b.hora || '00:00');
                return fb.localeCompare(fa);
            });
        },

        async obtenerEgresosConsolidados() {
            this.init();
            const tasa = this.getTasaBCV();
            const lista = [];
            const seen = new Set();

            // 1. Egresos Manuales
            (this.egresosManuales || []).forEach(eg => {
                if (!eg) return;
                const key = `MAN-${eg.id}`;
                if (seen.has(key)) return;
                seen.add(key);
                const pf = parseFechaLocalYYYYMMDD(eg.fecha);
                lista.push({
                    id: eg.id,
                    fecha: pf ? pf.fechaNorm : getLocalDateStr(),
                    hora: eg.hora || '12:00',
                    categoriaId: eg.categoriaId || 'materia_prima',
                    concepto: eg.concepto || 'Egreso Operativo',
                    metodoPago: eg.metodoPago || 'Transferencia Bancaria',
                    montoUSD: r2(eg.montoUSD),
                    montoBs: r2((Number(eg.montoUSD) || 0) * tasa),
                    origen: 'MANUAL',
                    eliminable: true
                });
            });

            // 2. Compras y Asientos de Egresos
            let compras = [];
            let asientos = [];
            try {
                if (window.ViasaStorage?.obtenerColeccion) {
                    const [cCol, aCol] = await Promise.all([
                        window.ViasaStorage.obtenerColeccion('compras'),
                        window.ViasaStorage.obtenerColeccion('asientosContables')
                    ]);
                    if (Array.isArray(cCol)) compras = cCol;
                    if (Array.isArray(aCol)) asientos = aCol;
                }
            } catch (e) {}

            compras.forEach(c => {
                if (!c || !(c.totalUSD > 0)) return;
                const key = `COM-${c.id || c.numeroFactura}`;
                if (seen.has(key)) return;
                seen.add(key);
                const pf = parseFechaLocalYYYYMMDD(c.fecha);
                lista.push({
                    id: key,
                    fecha: pf ? pf.fechaNorm : getLocalDateStr(),
                    hora: '10:00',
                    categoriaId: this.inferirCategoriaEgreso(c.proveedorNombre + ' ' + (c.items || []).map(i => i.nombre).join(' ')),
                    concepto: `Compra Fac #${c.numeroFactura || c.id} — ${c.proveedorNombre || 'Proveedor'}`,
                    metodoPago: c.metodoPago || 'Transferencia Bancaria',
                    montoUSD: r2(c.totalUSD),
                    montoBs: r2(c.totalBs || c.totalUSD * tasa),
                    origen: 'COMPRAS',
                    eliminable: false
                });
            });

            asientos.forEach(a => {
                if (!a) return;
                const esEgreso = a.tipo === 'egreso' || a.tipo === 'gasto' || (a.modulo && a.modulo.toLowerCase().includes('egreso'));
                if (!esEgreso || !(a.montoUSD > 0)) return;
                const key = `ASI-${a.id}`;
                if (seen.has(key)) return;
                seen.add(key);
                const pf = parseFechaLocalYYYYMMDD(a.fecha);
                lista.push({
                    id: key,
                    fecha: pf ? pf.fechaNorm : getLocalDateStr(),
                    hora: '14:00',
                    categoriaId: a.categoriaId || this.inferirCategoriaEgreso(a.descripcion || a.concepto),
                    concepto: a.descripcion || a.concepto || 'Asiento de Egreso Contable',
                    metodoPago: a.metodoPago || 'Transferencia Bancaria',
                    montoUSD: r2(a.montoUSD),
                    montoBs: r2(a.montoBs || a.montoUSD * tasa),
                    origen: 'CONTABILIDAD',
                    eliminable: false
                });
            });

            return lista.sort((a, b) => {
                const fa = a.fecha + (a.hora || '00:00');
                const fb = b.fecha + (b.hora || '00:00');
                return fb.localeCompare(fa);
            });
        },

        async obtenerResumenHoy() {
            const hoy = getLocalDateStr();
            const tasa = this.getTasaBCV();
            const [allIng, allEgr] = await Promise.all([
                this.obtenerIngresosConsolidados(),
                this.obtenerEgresosConsolidados()
            ]);
            const ingHoy = allIng.filter(i => i.fecha === hoy);
            const egrHoy = allEgr.filter(e => e.fecha === hoy);
            const totalIngUSD = r2(ingHoy.reduce((a, x) => a + x.montoUSD, 0));
            const totalEgrUSD = r2(egrHoy.reduce((a, x) => a + x.montoUSD, 0));
            const netoUSD = r2(totalIngUSD - totalEgrUSD);

            return {
                hoy,
                tasa,
                ingresosUSD: totalIngUSD,
                ingresosBs: r2(totalIngUSD * tasa),
                egresosUSD: totalEgrUSD,
                egresosBs: r2(totalEgrUSD * tasa),
                netoUSD,
                netoBs: r2(netoUSD * tasa),
                estado: netoUSD > 0 ? 'superavit' : (netoUSD < 0 ? 'deficit' : 'neutro')
            };
        },

        async actualizarTriadaDashboard() {
            try {
                const res = await this.obtenerResumenHoy();
                const elIngUsd = document.getElementById('dash-triad-ing-usd');
                const elIngBs = document.getElementById('dash-triad-ing-bs');
                const elEgrUsd = document.getElementById('dash-triad-egr-usd');
                const elEgrBs = document.getElementById('dash-triad-egr-bs');
                const elBalUsd = document.getElementById('dash-triad-bal-usd');
                const elBalBs = document.getElementById('dash-triad-bal-bs');
                const elBalTag = document.getElementById('dash-triad-bal-tag');

                if (elIngUsd) elIngUsd.textContent = fmtUSD(res.ingresosUSD);
                if (elIngBs) elIngBs.textContent = fmtBs(res.ingresosBs);
                if (elEgrUsd) elEgrUsd.textContent = fmtUSD(res.egresosUSD);
                if (elEgrBs) elEgrBs.textContent = fmtBs(res.egresosBs);
                if (elBalUsd) {
                    const signo = res.netoUSD > 0 ? '+' : (res.netoUSD < 0 ? '-' : '');
                    elBalUsd.textContent = `${signo}${fmtUSD(Math.abs(res.netoUSD))}`;
                    elBalUsd.style.color = res.netoUSD > 0 ? '#15803D' : (res.netoUSD < 0 ? '#B91C1C' : '#5C4D44');
                }
                if (elBalBs) {
                    const signoBs = res.netoBs > 0 ? '+' : (res.netoBs < 0 ? '-' : '');
                    elBalBs.textContent = `${signoBs}${fmtBs(Math.abs(res.netoBs))}`;
                }
                if (elBalTag) {
                    if (res.estado === 'superavit') {
                        elBalTag.textContent = 'Superávit en Caja';
                        elBalTag.style.background = '#DCFCE7';
                        elBalTag.style.color = '#15803D';
                    } else if (res.estado === 'deficit') {
                        elBalTag.textContent = 'Déficit del Día';
                        elBalTag.style.background = '#FEE2E2';
                        elBalTag.style.color = '#B91C1C';
                    } else {
                        elBalTag.textContent = 'Equilibrio Diario';
                        elBalTag.style.background = '#F3EDE2';
                        elBalTag.style.color = '#5C4D44';
                    }
                }
            } catch (e) {
                console.warn('[ViasaKpiFinancieroEngine] Error actualizando tríada', e);
            }
        },

        // ======================================================================
        // MODALES RÁPIDOS (+ INGRESO / + EGRESO)
        // ======================================================================
        abrirModalRegistro(tipo, registroId = '') {
            const esIngreso = tipo === 'ingreso';
            const list = esIngreso ? (this.ingresosManuales || []) : (this.egresosManuales || []);
            const regEditar = registroId ? list.find(r => r.id === registroId) : null;
            const isEdit = !!regEditar;

            const prev = document.getElementById('modal-kpi-registro');
            if (prev) prev.remove();

            const hoy = getLocalDateStr();
            const ahora = new Date();
            const horaAct = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
            const cats = esIngreso ? CATEGORIAS_INGRESO : CATEGORIAS_EGRESO;

            const modal = document.createElement('div');
            modal.id = 'modal-kpi-registro';
            modal.style.cssText = 'position:fixed; inset:0; z-index:9999; background:rgba(15, 23, 42, 0.72); backdrop-filter:blur(6px); display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
            modal.onclick = (e) => { if (e.target === modal) modal.remove(); };

            const title = isEdit 
                ? (esIngreso ? '✏️ Modificar Ingreso / Venta' : '✏️ Modificar Egreso / Gasto')
                : (esIngreso ? '💰 Registrar Ingreso / Venta Extraordinaria' : '📉 Registrar Egreso / Gasto Operativo');

            modal.innerHTML = `
                <div style="width:100%; max-width:560px; max-height:90vh; background:#FFFFFF; border:1.5px solid #D6C5A9; border-radius:16px; box-shadow:0 24px 60px rgba(0,0,0,0.4); display:flex; flex-direction:column; overflow:hidden; color:#2C1A12;">
                    <div style="background:#FAF7F2; border-bottom:1.5px solid #E2D9C8; padding:15px 20px; display:flex; align-items:center; justify-content:space-between; flex-shrink:0;">
                        <div>
                            <h3 style="margin:0; font-size:15.5px; font-weight:900; color:#2C1A12;">${title}</h3>
                            <div style="font-size:11px; color:#5C4D44; font-weight:600; margin-top:2px;">Se recalcula de inmediato el Calendario Diario y el Centro KPI Mensual</div>
                        </div>
                        <button type="button" onclick="document.getElementById('modal-kpi-registro')?.remove()" style="width:32px; height:32px; border-radius:8px; background:#EFE6D8; border:1px solid #C8B89E; color:#2C1A12; font-size:18px; font-weight:900; cursor:pointer;">&times;</button>
                    </div>

                    <form onsubmit="ViasaKpiFinancieroEngine.guardarRegistroModal(event, '${tipo}', '${registroId || ''}')" style="display:flex; flex-direction:column; flex:1 1 auto; min-height:0; overflow:hidden;" novalidate>
                        <div style="flex:1 1 auto; overflow-y:auto; padding:18px 20px; display:flex; flex-direction:column; gap:12px;">
                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                                <div>
                                    <label style="font-size:11.5px; font-weight:800; color:#2C1A12; display:block; margin-bottom:4px;">Fecha del Movimiento:</label>
                                    <input type="date" id="kpi-reg-fecha" value="${isEdit ? regEditar.fecha : hoy}" style="width:100%; padding:8px 10px; border:1.5px solid #C8B89E; border-radius:8px; font-size:13px; color:#2C1A12; background:#FFFFFF;">
                                </div>
                                <div>
                                    <label style="font-size:11.5px; font-weight:800; color:#2C1A12; display:block; margin-bottom:4px;">Hora:</label>
                                    <input type="time" id="kpi-reg-hora" value="${isEdit ? (regEditar.hora || horaAct) : horaAct}" style="width:100%; padding:8px 10px; border:1.5px solid #C8B89E; border-radius:8px; font-size:13px; color:#2C1A12; background:#FFFFFF;">
                                </div>
                            </div>

                            <div>
                                <label style="font-size:11.5px; font-weight:800; color:#2C1A12; display:block; margin-bottom:4px;">${esIngreso ? 'Fuente / Categoría de Ingreso:' : 'Categoría de Egreso / Gasto:'}</label>
                                <select id="kpi-reg-cat" style="width:100%; padding:9px 10px; border:1.5px solid #C8B89E; border-radius:8px; font-size:12.5px; font-weight:700; color:#2C1A12; background:#FFFFFF;">
                                    ${cats.map(c => `<option value="${c.id}" ${isEdit && regEditar.categoriaId === c.id ? 'selected' : ''}>${c.label}</option>`).join('')}
                                </select>
                            </div>

                            <div>
                                <label style="font-size:11.5px; font-weight:800; color:#2C1A12; display:block; margin-bottom:4px;">Concepto / Descripción Clara:</label>
                                <input type="text" id="kpi-reg-concepto" value="${isEdit ? escHtml(regEditar.concepto) : ''}" placeholder="${esIngreso ? 'Ej: Encargo Torta Especial o Despacho Panadería' : 'Ej: Pago 5 Sacos Harina MONACA / Factura CORPOELEC'}" style="width:100%; padding:9px 10px; border:1.5px solid #C8B89E; border-radius:8px; font-size:13px; color:#2C1A12; background:#FFFFFF;">
                            </div>

                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                                <div>
                                    <label style="font-size:11.5px; font-weight:800; color:#2C1A12; display:block; margin-bottom:4px;">Monto ($ USD):</label>
                                    <input type="number" step="0.01" min="0.01" id="kpi-reg-monto" value="${isEdit ? regEditar.montoUSD : ''}" placeholder="0.00" style="width:100%; padding:9px 10px; border:2px solid ${esIngreso ? '#15803D' : '#B91C1C'}; border-radius:8px; font-size:15px; font-weight:900; color:#2C1A12; background:#FFFFFF;">
                                </div>
                                <div>
                                    <label style="font-size:11.5px; font-weight:800; color:#2C1A12; display:block; margin-bottom:4px;">Método de Pago:</label>
                                    <select id="kpi-reg-metodo" style="width:100%; padding:9px 10px; border:1.5px solid #C8B89E; border-radius:8px; font-size:12.5px; font-weight:700; color:#2C1A12; background:#FFFFFF;">
                                        ${METODOS_PAGO.map(m => `<option value="${m}" ${isEdit && regEditar.metodoPago === m ? 'selected' : ''}>${m}</option>`).join('')}
                                    </select>
                                </div>
                            </div>
                        </div>

                        <div style="background:#FAF7F2; border-top:1.5px solid #E2D9C8; padding:14px 20px; display:flex; justify-content:flex-end; align-items:center; gap:14px; flex-shrink:0;">
                            <button type="button" onclick="document.getElementById('modal-kpi-registro')?.remove()" style="position:static !important; background:#F3EDE2; color:#2C1A12; border:1.5px solid #C8B89E; border-radius:8px; padding:9px 18px; font-size:13px; font-weight:800; cursor:pointer;">Cancelar</button>
                            <button type="submit" style="position:static !important; background:${esIngreso ? '#15803D' : '#B91C1C'}; color:#FFFFFF; border:none; border-radius:8px; padding:10px 20px; font-size:13px; font-weight:900; cursor:pointer;">
                                ${isEdit ? '💾 Guardar Cambios' : (esIngreso ? '✅ Guardar Ingreso' : '✅ Guardar Egreso')}
                            </button>
                        </div>
                    </form>
                </div>
            `;

            document.body.appendChild(modal);
            setTimeout(() => document.getElementById('kpi-reg-concepto')?.focus(), 60);
        },

        async guardarRegistroModal(event, tipo, registroId = '') {
            event.preventDefault();
            const G = window.ViasaFormGuard || { EMPTY_RECORD_MSG: 'Ingresa al menos un dato para guardar el registro', safeNum: (v, d = 0) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d), hasAnyValue: (...a) => a.some(x => String(x || '').trim() !== '') };
            const rawFecha = document.getElementById('kpi-reg-fecha')?.value || '';
            const rawHora = document.getElementById('kpi-reg-hora')?.value || '';
            const pf = parseFechaLocalYYYYMMDD(rawFecha || getLocalDateStr()) || { fechaNorm: rawFecha || getLocalDateStr(), anio: 2026, mes: 11, dia: 1, mesCod: '2026-11' };
            const fecha = rawFecha ? pf.fechaNorm : getLocalDateStr();
            const hora = rawHora || '12:00';
            const categoriaId = document.getElementById('kpi-reg-cat')?.value || '';
            const concepto = String(document.getElementById('kpi-reg-concepto')?.value || '').trim();
            const rawMonto = document.getElementById('kpi-reg-monto')?.value;
            const montoUSD = r2(Math.max(0, G.safeNum(rawMonto, 0)));
            const metodoPago = document.getElementById('kpi-reg-metodo')?.value || 'Punto de Venta (Bs.)';

            const isEdit = !!registroId;
            if (!isEdit && !G.hasAnyValue(concepto, montoUSD, rawFecha ? rawFecha : '')) {
                if (window.ViasaApp?.mostrarNotificacionToast) window.ViasaApp.mostrarNotificacionToast(G.EMPTY_RECORD_MSG, 'warning');
                else alert(G.EMPTY_RECORD_MSG);
                return;
            }

            if (isEdit) {
                const list = tipo === 'ingreso' ? this.ingresosManuales : this.egresosManuales;
                const idx = list.findIndex(r => r.id === registroId);
                if (idx !== -1) {
                    list[idx].fecha = fecha;
                    list[idx].hora = hora;
                    list[idx].categoriaId = categoriaId;
                    list[idx].concepto = concepto;
                    list[idx].montoUSD = montoUSD;
                    list[idx].metodoPago = metodoPago;
                }
            } else {
                const item = {
                    id: `${tipo === 'ingreso' ? 'ING' : 'EGR'}-${Date.now()}`,
                    fecha,
                    hora,
                    categoriaId,
                    concepto,
                    metodoPago,
                    montoUSD,
                    origen: 'MANUAL'
                };

                if (tipo === 'ingreso') {
                    this.ingresosManuales.unshift(item);
                } else {
                    this.egresosManuales.unshift(item);
                }
            }

            this.mesSeleccionado = pf.mesCod;
            this.temporalState.anio = pf.anio;
            this.temporalState.mes = pf.mes;
            this.temporalState.modo = 'dia';
            this.temporalState.diaSeleccionado = pf.dia;
            this.temporalState.vistaTabla = 'detallada';

            this.guardarEstado();
            document.getElementById('modal-kpi-registro')?.remove();

            if (window.ViasaAudio?.playCashChime) window.ViasaAudio.playCashChime();
            window.ViasaApp?.mostrarNotificacionToast?.(
                `✅ ${tipo === 'ingreso' ? 'Ingreso' : 'Egreso'} de ${fmtUSD(montoUSD)} ${isEdit ? 'actualizado' : 'registrado'} en ${nombreMes(this.mesSeleccionado)}.`,
                'success'
            );

            await this.actualizarTriadaDashboard();
            await this.render();
        },

        async eliminarRegistroManual(tipo, id) {
            if (!window.confirm('¿Deseas eliminar este registro manual de la Tabla KPI?')) return;
            if (tipo === 'ingreso') {
                this.ingresosManuales = this.ingresosManuales.filter(x => x.id !== id);
            } else {
                this.egresosManuales = this.egresosManuales.filter(x => x.id !== id);
            }
            this.guardarEstado();
            await this.actualizarTriadaDashboard();
            await this.render();
        },

        // ======================================================================
        // CONSTRUCCIÓN O(N) DE CONFRONTACIÓN DIARIA (DÍA 01 AL 30/31)
        // ======================================================================
        construirTablaMensual(mesCod, ingresosMes, egresosMes, diasMap) {
            const numDias = diasEnMes(mesCod);
            const tasa = this.getTasaBCV();
            const hoy = getLocalDateStr();
            const filas = [];
            let acumuladoUSD = 0;

            for (let d = 1; d <= numDias; d++) {
                const fecha = `${mesCod}-${String(d).padStart(2, '0')}`;
                const dObj = diasMap ? diasMap.get(d) : null;
                const ingDia = dObj ? dObj.ingresosUSD : r2(ingresosMes.filter(i => i.fecha === fecha).reduce((a, x) => a + x.montoUSD, 0));
                const egrDia = dObj ? dObj.egresosUSD : r2(egresosMes.filter(e => e.fecha === fecha).reduce((a, x) => a + x.montoUSD, 0));
                const opsIngDia = dObj ? dObj.opsIngresos : ingresosMes.filter(i => i.fecha === fecha).length;
                const opsEgrDia = dObj ? dObj.opsEgresos : egresosMes.filter(e => e.fecha === fecha).length;
                const opsTotalDia = dObj ? dObj.opsTotal : (opsIngDia + opsEgrDia);

                const netoDia = r2(ingDia - egrDia);
                acumuladoUSD = r2(acumuladoUSD + netoDia);
                const margenDia = ingDia > 0 ? r2((netoDia / ingDia) * 100) : (egrDia > 0 ? -100 : 0);

                filas.push({
                    diaNum: d,
                    fecha,
                    diaSemana: diaSemanaDeFecha(fecha),
                    esHoy: fecha === hoy,
                    opsIngresos: opsIngDia,
                    opsEgresos: opsEgrDia,
                    opsTotal: opsTotalDia,
                    ingresosUSD: ingDia,
                    ingresosBs: r2(ingDia * tasa),
                    egresosUSD: egrDia,
                    egresosBs: r2(egrDia * tasa),
                    netoUSD: netoDia,
                    netoBs: r2(netoDia * tasa),
                    margenPct: margenDia,
                    acumuladoUSD,
                    acumuladoBs: r2(acumuladoUSD * tasa),
                    tieneMovimientos: opsTotalDia > 0 || ingDia > 0 || egrDia > 0
                });
            }

            const totalIngMesUSD = r2(ingresosMes.reduce((a, x) => a + x.montoUSD, 0));
            const totalEgrMesUSD = r2(egresosMes.reduce((a, x) => a + x.montoUSD, 0));
            const netoMesUSD = r2(totalIngMesUSD - totalEgrMesUSD);
            const rentabilidadMesPct = totalIngMesUSD > 0 ? r2((netoMesUSD / totalIngMesUSD) * 100) : 0;

            return {
                mesCod,
                mesNombre: nombreMes(mesCod),
                tasa,
                filas,
                totalIngMesUSD,
                totalIngMesBs: r2(totalIngMesUSD * tasa),
                totalEgrMesUSD,
                totalEgrMesBs: r2(totalEgrMesUSD * tasa),
                netoMesUSD,
                netoMesBs: r2(netoMesUSD * tasa),
                rentabilidadMesPct
            };
        },

        // ======================================================================
        // TAREA 1: BARRA / PÍLDORA DE CONTEXTO TEMPORAL
        // ======================================================================
        renderBarraContextoTemporal(rangoInfo) {
            if (this.temporalState.modo === 'mes') return '';
            return `
                <div class="kf-context-bar">
                    <div class="kf-context-info">
                        <i class="fa-solid fa-thumbtack" style="color:#C88A2B; font-size:14px;"></i>
                        <span><strong>Viendo:</strong> ${rangoInfo.etiquetaConteo}</span>
                    </div>
                    <button type="button" class="kf-context-reset-btn" onclick="ViasaKpiFinancieroEngine.seleccionarModoTemporal('mes')" title="Restablecer vista a todo el mes">
                        <i class="fa-solid fa-xmark"></i> Volver a todo el mes
                    </button>
                </div>
            `;
        },

        // ======================================================================
        // TAREA 2: WIDGET DE CALENDARIO FINANCIERO CON MAPA DE CALOR Y QUINCENAS
        // ======================================================================
        renderWidgetCalendario(mensual, diasMap, maxIngresoDiaUSD, maxEgresoDiaUSD) {
            const hoy = getLocalDateStr();
            const numDias = mensual.filas.length;
            const anio = this.temporalState.anio;
            const mes = this.temporalState.mes;

            // Etiqueta del botón de alternar
            let etiquetaBoton = 'Mes Completo';
            if (this.temporalState.modo === 'dia' && this.temporalState.diaSeleccionado) {
                etiquetaBoton = `Día ${this.temporalState.diaSeleccionado} ${MESES_NOMBRE_CORTO[mes - 1]}`;
            } else if (this.temporalState.modo === 'q1') {
                etiquetaBoton = '1ra Quincena (1–15)';
            } else if (this.temporalState.modo === 'q2') {
                etiquetaBoton = `2da Quincena (16–${numDias})`;
            }

            // Opciones de año
            const anioActual = new Date().getFullYear();
            const aniosLista = [anioActual - 2, anioActual - 1, anioActual, anioActual + 1];
            if (!aniosLista.includes(anio)) aniosLista.push(anio);
            aniosLista.sort((a, b) => b - a);

            // Leyenda contextual por pestaña
            let leyendaHTML = '';
            if (this.activeTab === 'tab1_ingresos') {
                leyendaHTML = `
                    <div class="kf-cal-leg-item"><span class="kf-cal-leg-swatch" style="background:rgba(16,185,129,0.12); border:1px solid rgba(16,185,129,0.3);"></span> Facturación Baja</div>
                    <div class="kf-cal-leg-item"><span class="kf-cal-leg-swatch" style="background:rgba(16,185,129,0.35); border:1px solid #10b981;"></span> Facturación Media</div>
                    <div class="kf-cal-leg-item"><span class="kf-cal-leg-swatch" style="background:#15803D; border:1px solid #047857;"></span> Venta Pico</div>
                `;
            } else if (this.activeTab === 'tab2_egresos') {
                leyendaHTML = `
                    <div class="kf-cal-leg-item"><span class="kf-cal-leg-swatch" style="background:rgba(220,38,38,0.12); border:1px solid rgba(220,38,38,0.3);"></span> Gasto Moderado</div>
                    <div class="kf-cal-leg-item"><span class="kf-cal-leg-swatch" style="background:rgba(220,38,38,0.35); border:1px solid #ef4444;"></span> Gasto Medio</div>
                    <div class="kf-cal-leg-item"><span class="kf-cal-leg-swatch" style="background:#B91C1C; border:1px solid #991B1B;"></span> Salida Fuerte</div>
                `;
            } else {
                leyendaHTML = `
                    <div class="kf-cal-leg-item"><span class="kf-cal-leg-swatch" style="background:rgba(16,185,129,0.25); border:1px solid #10b981;"></span> Superávit (+)</div>
                    <div class="kf-cal-leg-item"><span class="kf-cal-leg-swatch" style="background:rgba(239,68,68,0.25); border:1px solid #ef4444;"></span> Déficit (-)</div>
                    <div class="kf-cal-leg-item"><span class="kf-cal-leg-swatch" style="background:#F3EDE2; border:1px solid #D6C5A9;"></span> Neutro / Sin Ops</div>
                `;
            }

            // Días de la cuadrícula
            const offsetLunes = diaSemanaLunesIndex(anio, mes, 1);
            let celdasHTML = '';

            // Celdas de desplazamiento antes del día 1
            for (let off = 0; off < offsetLunes; off++) {
                celdasHTML += '<div class="kf-cal-day empty"></div>';
            }

            // Celdas reales del mes
            for (let d = 1; d <= numDias; d++) {
                const dObj = diasMap ? diasMap.get(d) : null;
                const fechaStr = `${mensual.mesCod}-${String(d).padStart(2, '0')}`;
                const esHoy = (fechaStr === hoy);
                const isSelected = (this.temporalState.modo === 'dia' && this.temporalState.diaSeleccionado === d);
                const isInQ1 = (this.temporalState.modo === 'q1' && d <= 15);
                const isInQ2 = (this.temporalState.modo === 'q2' && d >= 16);
                const inActiveRange = isSelected || isInQ1 || isInQ2;

                const ingD = dObj ? dObj.ingresosUSD : 0;
                const egrD = dObj ? dObj.egresosUSD : 0;
                const netoD = r2(ingD - egrD);
                const ops = dObj ? dObj.opsTotal : 0;
                const tieneMovs = (ops > 0 || ingD > 0 || egrD > 0);

                let bgStyle = '';
                let borderStyle = '';
                let textMontoColor = '#2C1A12';
                let montoDisplay = '$0.00';

                if (this.activeTab === 'tab1_ingresos') {
                    montoDisplay = fmtUSD(ingD);
                    if (ingD > 0 && maxIngresoDiaUSD > 0) {
                        const ratio = Math.min(1, ingD / maxIngresoDiaUSD);
                        const alpha = 0.08 + (ratio * 0.42);
                        bgStyle = `background: rgba(16, 185, 129, ${alpha.toFixed(2)}) !important;`;
                        textMontoColor = ratio > 0.65 ? '#065F46' : '#047857';
                    }
                } else if (this.activeTab === 'tab2_egresos') {
                    montoDisplay = fmtUSD(egrD);
                    if (egrD > 0 && maxEgresoDiaUSD > 0) {
                        const ratio = Math.min(1, egrD / maxEgresoDiaUSD);
                        const alpha = 0.08 + (ratio * 0.42);
                        bgStyle = `background: rgba(220, 38, 38, ${alpha.toFixed(2)}) !important;`;
                        textMontoColor = ratio > 0.65 ? '#991B1B' : '#B91C1C';
                    }
                } else {
                    // Balance y confrontación
                    if (!tieneMovs) {
                        montoDisplay = '$0.00';
                    } else if (netoD > 0) {
                        montoDisplay = `+${fmtUSD(netoD)}`;
                        bgStyle = 'background: rgba(16, 185, 129, 0.20) !important;';
                        borderStyle = 'border-color: #86EFAC !important;';
                        textMontoColor = '#15803D';
                    } else if (netoD < 0) {
                        montoDisplay = `-${fmtUSD(Math.abs(netoD))}`;
                        bgStyle = 'background: rgba(239, 68, 68, 0.20) !important;';
                        borderStyle = 'border-color: #FCA5A5 !important;';
                        textMontoColor = '#B91C1C';
                    } else {
                        montoDisplay = '$0.00';
                        bgStyle = 'background: #FAF7F2 !important;';
                    }
                }

                const clsHoy = esHoy ? 'hoy' : '';
                const clsActive = isSelected ? 'active' : '';
                const clsDimmed = !tieneMovs ? 'dimmed' : '';
                const clsRange = inActiveRange ? 'in-range' : '';

                celdasHTML += `
                    <div class="kf-cal-day ${clsHoy} ${clsActive} ${clsDimmed} ${clsRange}" 
                         style="${bgStyle} ${borderStyle}"
                         onclick="ViasaKpiFinancieroEngine.seleccionarDiaCalendario(${d})"
                         title="Día ${d} de ${mensual.mesNombre}: ${montoDisplay} (${ops} operaciones). Clic para auditar">
                        <div class="kf-cal-day-top">
                            <span class="kf-cal-day-num">${d}</span>
                            ${esHoy ? '<span class="kf-cal-hoy-dot" title="Hoy"></span>' : ''}
                        </div>
                        <div class="kf-cal-day-usd" style="color:${textMontoColor};">
                            ${montoDisplay}
                        </div>
                        <div class="kf-cal-day-ops" style="background:${tieneMovs ? '#F3EDE2' : 'transparent'}; color:${tieneMovs ? '#5C4D44' : '#9C8E84'};">
                            ${tieneMovs ? `${ops} ops` : '—'}
                        </div>
                    </div>
                `;
            }

            return `
                <!-- BOTÓN PLEGABLE DEL CALENDARIO -->
                <div class="kf-cal-toggle-bar">
                    <button type="button" class="kf-cal-toggle-btn ${this.temporalState.calendarioPlegado ? 'folded' : 'unfolded'}" onclick="ViasaKpiFinancieroEngine.toggleCalendarioPlegado()">
                        <span class="kf-cal-toggle-title">
                            <i class="fa-solid fa-calendar-days" style="color:#C88A2B;"></i> 
                            <strong>Calendario Financiero Diario</strong> &bull; ${mensual.mesNombre}
                        </span>
                        <span class="kf-cal-toggle-pill ${this.temporalState.modo !== 'mes' ? 'active-filter' : ''}">
                            ${etiquetaBoton}
                        </span>
                        <i class="fa-solid ${this.temporalState.calendarioPlegado ? 'fa-chevron-down' : 'fa-chevron-up'}"></i>
                    </button>
                </div>

                <!-- CONTENEDOR DESPLEGABLE DEL CALENDARIO -->
                ${!this.temporalState.calendarioPlegado ? `
                    <div class="kf-cal-card">
                        <div class="kf-cal-hdr">
                            <!-- NAVEGACIÓN RÁPIDA -->
                            <div class="kf-cal-nav">
                                <button type="button" class="kf-cal-nav-btn" onclick="ViasaKpiFinancieroEngine.navegarMesCalendario(-1)" title="Mes anterior">
                                    <i class="fa-solid fa-chevron-left"></i>
                                </button>
                                <span class="kf-cal-current-label">${mensual.mesNombre}</span>
                                <button type="button" class="kf-cal-nav-btn" onclick="ViasaKpiFinancieroEngine.navegarMesCalendario(1)" title="Mes siguiente">
                                    <i class="fa-solid fa-chevron-right"></i>
                                </button>
                                <select class="kf-cal-year-select" onchange="ViasaKpiFinancieroEngine.cambiarAnioCalendario(this.value)">
                                    ${aniosLista.map(y => `<option value="${y}" ${y === anio ? 'selected' : ''}>${y}</option>`).join('')}
                                </select>
                            </div>

                            <!-- 4 BOTONES TIPO PÍLDORA DE ATAJO CONTABLE -->
                            <div class="kf-cal-shortcuts">
                                <button type="button" class="kf-cal-pill-btn ${(this.temporalState.modo === 'dia' && this.temporalState.diaSeleccionado === parseInt(hoy.slice(8,10),10) && this.mesSeleccionado === hoy.slice(0,7)) ? 'active' : ''}" 
                                        onclick="ViasaKpiFinancieroEngine.seleccionarHoy()" title="Saltar al día actual">
                                    <i class="fa-solid fa-crosshairs"></i> Hoy
                                </button>
                                <button type="button" class="kf-cal-pill-btn ${this.temporalState.modo === 'q1' ? 'active' : ''}" 
                                        onclick="ViasaKpiFinancieroEngine.seleccionarModoTemporal('q1')">
                                    1ra Quincena (1–15)
                                </button>
                                <button type="button" class="kf-cal-pill-btn ${this.temporalState.modo === 'q2' ? 'active' : ''}" 
                                        onclick="ViasaKpiFinancieroEngine.seleccionarModoTemporal('q2')">
                                    2da Quincena (16–fin)
                                </button>
                                <button type="button" class="kf-cal-pill-btn ${this.temporalState.modo === 'mes' ? 'active' : ''}" 
                                        onclick="ViasaKpiFinancieroEngine.seleccionarModoTemporal('mes')">
                                    Todo el Mes
                                </button>
                            </div>

                            <!-- LEYENDA ADAPTADA -->
                            <div class="kf-cal-legend">
                                ${leyendaHTML}
                            </div>
                        </div>

                        <!-- CUADRÍCULA LUN A DOM -->
                        <div class="kf-cal-grid-wrap">
                            <div class="kf-cal-weekdays">
                                <span>Lun</span><span>Mar</span><span>Mié</span><span>Jue</span><span>Vie</span><span>Sáb</span><span>Dom</span>
                            </div>
                            <div class="kf-cal-days-grid">
                                ${celdasHTML}
                            </div>
                        </div>
                    </div>
                ` : ''}
            `;
        },

        renderBarraExportacionImpresion(mensual, rangoInfo) {
            const bloquesTab = this.getBloquesActivosDeTab(this.activeTab);
            const seleccionadosTab = bloquesTab.filter(k => this.kpiSeleccion[k]).length;
            const todosActivos = bloquesTab.every(k => this.kpiSeleccion[k]);
            const etiquetasModulo = {
                tab1_ingresos: 'Ingresos y Ventas',
                tab2_egresos: 'Egresos y Gastos',
                tab3_confrontacion: 'Balance Neto y Confrontación'
            };
            const labelMod = etiquetasModulo[this.activeTab] || 'Financiero';
            const etiquetaRango = rangoInfo?.etiqueta || mensual.mesNombre;

            return `
                <div class="kf-export-toolbar">
                    <div class="kf-export-left">
                        <label class="kf-master-check" title="Marcar o desmarcar todos los bloques de esta pestaña">
                            <input type="checkbox" ${todosActivos ? 'checked' : ''} onchange="ViasaKpiFinancieroEngine.toggleTodosKpis(this.checked)">
                            <span><strong>Seleccionar Todos</strong></span>
                        </label>
                        <span class="kf-sel-counter">${seleccionadosTab} de ${bloquesTab.length} bloques listos (${escHtml(etiquetaRango)})</span>
                    </div>

                    <div class="kf-export-actions">
                        <!-- Botón principal 1-Click con Dropdown -->
                        <div class="kf-dropdown" data-dropdown="export-menu">
                            <button type="button" class="kf-btn-gold kf-drop-trigger" onclick="ViasaKpiFinancieroEngine.toggleDropdown('export-menu', event)">
                                <i class="fa-solid fa-cloud-arrow-down"></i> Exportar Selección <i class="fa-solid fa-caret-down"></i>
                            </button>
                            <div class="kf-dropdown-menu kf-dropdown-menu-wide ${this.openDropdown === 'export-menu' ? 'open' : ''}" data-menu="export-menu">
                                <div class="kf-drop-head">Formatos Gerenciales y Auditados (VEN-NIF)</div>
                                <button type="button" class="kf-drop-item" onclick="ViasaKpiFinancieroEngine.exportarFormato('excel')">
                                    <span class="kf-drop-icon green"><i class="fa-solid fa-file-excel"></i></span>
                                    <div>
                                        <strong>Microsoft Excel (.XLSX)</strong>
                                        <small>Multi-hoja con fórmulas, VEN-NIF y formato contable</small>
                                    </div>
                                </button>
                                <button type="button" class="kf-drop-item" onclick="ViasaKpiFinancieroEngine.exportarFormato('csv')">
                                    <span class="kf-drop-icon dark"><i class="fa-solid fa-file-csv"></i></span>
                                    <div>
                                        <strong>CSV Universal (UTF-8 con BOM)</strong>
                                        <small>Compatible con Excel en español, PowerBI y Python</small>
                                    </div>
                                </button>
                                <button type="button" class="kf-drop-item" onclick="ViasaKpiFinancieroEngine.exportarFormato('pdf')">
                                    <span class="kf-drop-icon red"><i class="fa-solid fa-file-pdf"></i></span>
                                    <div>
                                        <strong>Reporte PDF Corporativo</strong>
                                        <small>Listo para archivo físico o envío a directiva</small>
                                    </div>
                                </button>

                                <div class="kf-drop-divider"></div>
                                <div class="kf-drop-head">Compatibilidad Sistemas Contables Venezuela</div>
                                <button type="button" class="kf-drop-item" onclick="ViasaKpiFinancieroEngine.exportarFormato('viasa_txt')">
                                    <span class="kf-drop-icon blue"><i class="fa-solid fa-building-columns"></i></span>
                                    <div>
                                        <strong>CONTABILIDAD VIASA (.TXT VEN-NIF)</strong>
                                        <small>Estructura de comprobantes con cuentas VEN-NIF</small>
                                    </div>
                                </button>
                                <button type="button" class="kf-drop-item" onclick="ViasaKpiFinancieroEngine.exportarFormato('saint')">
                                    <span class="kf-drop-icon purple"><i class="fa-solid fa-server"></i></span>
                                    <div>
                                        <strong>SAINT Enterprise (.TXT)</strong>
                                        <small>Líneas de asiento y centros de costo de panadería</small>
                                    </div>
                                </button>
                                <button type="button" class="kf-drop-item" onclick="ViasaKpiFinancieroEngine.exportarFormato('profit')">
                                    <span class="kf-drop-icon orange"><i class="fa-solid fa-chart-line"></i></span>
                                    <div>
                                        <strong>Profit Plus (.CSV)</strong>
                                        <small>Campos estándar para importador de transacciones</small>
                                    </div>
                                </button>
                                <button type="button" class="kf-drop-item" onclick="ViasaKpiFinancieroEngine.exportarFormato('json')">
                                    <span class="kf-drop-icon gray"><i class="fa-solid fa-code"></i></span>
                                    <div>
                                        <strong>JSON Auditado (Backup V1.5)</strong>
                                        <small>Datos puros con hash y metadatos de sincronización</small>
                                    </div>
                                </button>
                            </div>
                        </div>

                        <!-- Dropdown de Impresión Ejecutiva -->
                        <div class="kf-dropdown" data-dropdown="print-menu">
                            <button type="button" class="kf-btn-dark kf-drop-trigger" onclick="ViasaKpiFinancieroEngine.toggleDropdown('print-menu', event)">
                                <i class="fa-solid fa-print"></i> Imprimir Reporte <i class="fa-solid fa-caret-down"></i>
                            </button>
                            <div class="kf-dropdown-menu ${this.openDropdown === 'print-menu' ? 'open' : ''}" data-menu="print-menu">
                                <button type="button" class="kf-drop-item" onclick="ViasaKpiFinancieroEngine.imprimirKpis('seleccion')">
                                    <span class="kf-drop-icon green"><i class="fa-solid fa-check-double"></i></span>
                                    <div>
                                        <strong>Imprimir Solo Bloques Marcados</strong>
                                        <small>Excluye lo que esté desmarcado (${seleccionadosTab} seleccionados)</small>
                                    </div>
                                </button>
                                <button type="button" class="kf-drop-item" onclick="ViasaKpiFinancieroEngine.imprimirKpis('completo')">
                                    <span class="kf-drop-icon gold"><i class="fa-solid fa-file-lines"></i></span>
                                    <div>
                                        <strong>Imprimir Reporte Completo</strong>
                                        <small>Incluye todos los KPIs, gráficos y movimientos</small>
                                    </div>
                                </button>
                            </div>
                        </div>

                        <!-- Atajos Rápidos 1-Click -->
                        <div class="kf-quick-formats">
                            <button type="button" class="kf-qfmt-btn q-xls" onclick="ViasaKpiFinancieroEngine.exportarFormato('excel')" title="Descarga rápida a Excel (.xlsx)">
                                <i class="fa-solid fa-file-excel"></i> .XLSX
                            </button>
                            <button type="button" class="kf-qfmt-btn q-pdf" onclick="ViasaKpiFinancieroEngine.exportarFormato('pdf')" title="Descarga rápida a PDF">
                                <i class="fa-solid fa-file-pdf"></i> .PDF
                            </button>
                            <button type="button" class="kf-qfmt-btn q-erp" onclick="ViasaKpiFinancieroEngine.exportarFormato('viasa_txt')" title="Exportar comprobantes VEN-NIF (.TXT)">
                                <i class="fa-solid fa-database"></i> ERP
                            </button>
                        </div>
                    </div>
                </div>
            `;
        },

        renderKpiCheck(key, label) {
            const checked = !!this.kpiSeleccion[key];
            return `
                <label class="kf-kpi-check-label" title="Marcar o desmarcar este bloque para Imprimir / Exportar Selección">
                    <input type="checkbox" ${checked ? 'checked' : ''} onchange="ViasaKpiFinancieroEngine.toggleKpiSeleccion('${key}')">
                    <span>${escHtml(label)}</span>
                </label>
            `;
        },

        // ======================================================================
        // TAREA 3 Y 4: PESTAÑA 1 - INGRESOS Y VENTAS (REACTIVIDAD Y DOBLE MODO)
        // ======================================================================
        renderTab1Ingresos(ingHoy, ingMes, ingRango, mensual, diasMap, rangoInfo) {
            const totalHoyUSD = r2(ingHoy.reduce((a, x) => a + x.montoUSD, 0));
            const totalMesUSD = mensual.totalIngMesUSD;
            const totalRangoUSD = rangoInfo.totalUSD;
            const totalRangoBs = rangoInfo.totalBs;
            const pctMes = rangoInfo.pctMes;

            // Recálculo reactivo de categorías según el rango activo (día, quincena o mes)
            const targetList = (this.temporalState.modo === 'mes') ? ingMes : ingRango;
            const targetTotal = (this.temporalState.modo === 'mes') ? totalMesUSD : totalRangoUSD;

            const resumenCats = CATEGORIAS_INGRESO.map(cat => {
                const sub = targetList.filter(i => i.categoriaId === cat.id);
                const sumUSD = r2(sub.reduce((a, x) => a + x.montoUSD, 0));
                const pct = targetTotal > 0 ? r2((sumUSD / targetTotal) * 100) : 0;
                const cta = getCuentaVenNif('ingreso', cat.id);
                return { ...cat, codigoVenNif: cta.codigo, count: sub.length, sumUSD, pct };
            }).sort((a, b) => b.sumUSD - a.sumUSD);

            const catLabel = (id) => (CATEGORIAS_INGRESO.find(c => c.id === id)?.label || id);

            // Título de la tarjeta izquierda
            let tituloTarjetaIzq = `Ingresos de Hoy (${fmtFechaVE(getLocalDateStr())})`;
            let subtextoIzq = `${fmtBs(totalHoyUSD * mensual.tasa)} • ${ingHoy.length} movimientos hoy`;
            let montoIzqUSD = totalHoyUSD;

            if (this.temporalState.modo === 'dia' && this.temporalState.diaSeleccionado) {
                tituloTarjetaIzq = `Ingresos del Día (${rangoInfo.fechaNorm ? fmtFechaVE(rangoInfo.fechaNorm) : `Día ${this.temporalState.diaSeleccionado}`})`;
                montoIzqUSD = totalRangoUSD;
                subtextoIzq = `${fmtBs(totalRangoBs)} • ${ingRango.length} ops • ${pctMes.toFixed(1)}% del total mensual`;
            } else if (this.temporalState.modo === 'q1') {
                tituloTarjetaIzq = `Ingresos 1ra Quincena (01–15 ${nombreMesCorto(mensual.mesCod)})`;
                montoIzqUSD = totalRangoUSD;
                subtextoIzq = `${fmtBs(totalRangoBs)} • ${ingRango.length} ops • ${pctMes.toFixed(1)}% del total mensual`;
            } else if (this.temporalState.modo === 'q2') {
                tituloTarjetaIzq = `Ingresos 2da Quincena (16–${mensual.filas.length} ${nombreMesCorto(mensual.mesCod)})`;
                montoIzqUSD = totalRangoUSD;
                subtextoIzq = `${fmtBs(totalRangoBs)} • ${ingRango.length} ops • ${pctMes.toFixed(1)}% del total mensual`;
            }

            // Aplicación de micro-filtros sobre ingRango
            const filtros = this.temporalState.filtrosDetalle || { canal: '', metodoPago: '', busqueda: '' };
            let filtrados = ingRango;
            if (filtros.canal) {
                filtrados = filtrados.filter(i => i.categoriaId === filtros.canal);
            }
            if (filtros.metodoPago) {
                filtrados = filtrados.filter(i => i.metodoPago === filtros.metodoPago);
            }
            if (filtros.busqueda) {
                const q = filtros.busqueda.toLowerCase();
                filtrados = filtrados.filter(i => 
                    (i.concepto && i.concepto.toLowerCase().includes(q)) ||
                    (i.id && i.id.toLowerCase().includes(q)) ||
                    (i.categoriaId && i.categoriaId.toLowerCase().includes(q)) ||
                    (i.metodoPago && i.metodoPago.toLowerCase().includes(q)) ||
                    String(i.montoUSD).includes(q)
                );
            }

            // Paginación
            const totalFilas = filtrados.length;
            const filasPorPag = this.temporalState.filasPorPagina || 50;
            const totalPaginas = Math.ceil(totalFilas / filasPorPag) || 1;
            const pagActual = Math.min(this.temporalState.paginaActual || 1, totalPaginas);
            const desdeIdx = (pagActual - 1) * filasPorPag;
            const hastaIdx = Math.min(desdeIdx + filasPorPag, totalFilas);
            const filasPagina = filtrados.slice(desdeIdx, hastaIdx);

            return `
                <!-- 3 TARJETAS KPI RESUMEN SUPERIORES -->
                <div class="kf-summary-3">
                    <div class="kf-sum-card green ${this.kpiSeleccion.resumenDia ? '' : 'kf-kpi-unselected'}">
                        <div class="kf-sum-top-row">
                            <span>${escHtml(tituloTarjetaIzq)}</span>
                            ${this.renderKpiCheck('resumenDia', 'KPI Rango Activo')}
                        </div>
                        <strong>${fmtUSD(montoIzqUSD)}</strong>
                        <small>${subtextoIzq}</small>
                    </div>
                    <div class="kf-sum-card gold ${this.kpiSeleccion.acumuladoMes ? '' : 'kf-kpi-unselected'}">
                        <div class="kf-sum-top-row">
                            <span>Total Ingresos Acumulados — ${mensual.mesNombre}</span>
                            ${this.renderKpiCheck('acumuladoMes', 'KPI Acumulado del Mes')}
                        </div>
                        <strong>${fmtUSD(totalMesUSD)}</strong>
                        <small>${fmtBs(mensual.totalIngMesBs)} • ${ingMes.length} registros en el mes</small>
                    </div>
                    <div class="kf-sum-card action">
                        <span>Acción Rápida de Registro</span>
                        <button type="button" class="kf-btn-green" style="width:100%; justify-content:center; padding:10px 14px;" onclick="ViasaKpiFinancieroEngine.abrirModalRegistro('ingreso')">
                            <i class="fa-solid fa-circle-plus"></i> + Registrar Ingreso / Venta Extraordinaria
                        </button>
                        <small>POS, Cafetín, Encargos y Cashea sincronizan automáticamente</small>
                    </div>
                </div>

                <!-- PARTICIPACIÓN POR FUENTE DE INGRESO (VEN-NIF) -->
                <div class="kf-card ${this.kpiSeleccion.categorias ? '' : 'kf-kpi-unselected'}" style="margin-bottom:16px;">
                    <div class="kf-card-hdr">
                        <h3 class="kf-card-title">
                            <i class="fa-solid fa-chart-pie" style="color:#15803D;"></i> 
                            Distribución de Ingresos por Fuente — ${escHtml(rangoInfo.etiqueta)}
                        </h3>
                        ${this.renderKpiCheck('categorias', 'KPI Desglose por Categorías')}
                    </div>
                    <div class="kf-cat-grid">
                        ${resumenCats.map(c => `
                            <div class="kf-cat-item">
                                <div class="kf-cat-top">
                                    <span><i class="fa-solid ${c.icon}" style="color:${c.color};"></i> <strong>${escHtml(c.label)}</strong> <code class="kf-ven-code">${c.codigoVenNif}</code></span>
                                    <strong>${fmtUSD(c.sumUSD)} <span style="color:#15803D;">(${c.pct.toFixed(1)}%)</span></strong>
                                </div>
                                <div class="kf-cat-track"><div class="kf-cat-fill" style="width:${Math.max(c.sumUSD > 0 ? 4 : 0, c.pct)}%; background:${c.color};"></div></div>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <!-- SECCIÓN INFERIOR: TABLA DE DOBLE MODO (RESUMEN POR DÍA VS MOVIMIENTOS DETALLADOS) -->
                <div class="kf-card ${this.kpiSeleccion.tablaMovimientos ? '' : 'kf-kpi-unselected'}">
                    <div class="kf-card-hdr">
                        <div>
                            <h3 class="kf-card-title"><i class="fa-solid fa-list" style="color:#C88A2B;"></i> Ingresos y Ventas — ${escHtml(rangoInfo.etiqueta)}</h3>
                            <div style="font-size:11.5px; color:#5C4D44; margin-top:2px;">Auditoría contable y control de canales de venta</div>
                        </div>
                        <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
                            <div class="kf-table-switch-wrap">
                                <button type="button" class="kf-tbl-switch-btn ${this.temporalState.vistaTabla === 'resumen_diario' ? 'active' : ''}" 
                                        onclick="ViasaKpiFinancieroEngine.cambiarVistaTabla('resumen_diario')">
                                    <i class="fa-solid fa-chart-column"></i> 📊 Resumen por Día
                                </button>
                                <button type="button" class="kf-tbl-switch-btn ${this.temporalState.vistaTabla === 'detallada' ? 'active' : ''}" 
                                        onclick="ViasaKpiFinancieroEngine.cambiarVistaTabla('detallada')">
                                    <i class="fa-solid fa-list-check"></i> 📋 Movimientos Detallados (${filtrados.length})
                                </button>
                            </div>
                            ${this.renderKpiCheck('tablaMovimientos', 'Tabla en Exportación')}
                        </div>
                    </div>

                    ${this.temporalState.vistaTabla === 'resumen_diario' ? `
                        <!-- MODO 1: RESUMEN POR DÍA (DÍA 1 AL 31) CON DRILL-DOWN -->
                        <div style="padding:10px 16px; background:#FAF7F2; border-bottom:1px solid #E2D9C8; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                            <span style="font-size:12px; font-weight:700; color:#5C4D44;">Haz clic en cualquier día o en "Ver día →" para ver todos sus movimientos individuales.</span>
                            <label class="kf-mini-check">
                                <input type="checkbox" ${this.temporalState.mostrarDiasCero ? 'checked' : ''} onchange="ViasaKpiFinancieroEngine.toggleMostrarDiasCero()">
                                <span>Mostrar días sin movimientos ($0.00)</span>
                            </label>
                        </div>
                        <div class="kf-table-wrap">
                            <table class="kf-table">
                                <thead>
                                    <tr>
                                        <th>Fecha / Día</th>
                                        <th class="num">Operaciones</th>
                                        <th class="num">Total Ingresos USD</th>
                                        <th class="num">Total Bs. BCV</th>
                                        <th class="num">% del Mes</th>
                                        <th style="text-align:center; width:110px;">Acción</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${mensual.filas.filter(f => this.temporalState.mostrarDiasCero || f.tieneMovimientos).map(f => {
                                        const pct = totalMesUSD > 0 ? ((f.ingresosUSD / totalMesUSD) * 100).toFixed(1) : '0.0';
                                        return `
                                            <tr class="${f.esHoy ? 'kf-row-hoy' : ''} ${!f.tieneMovimientos ? 'kf-row-empty' : ''}" 
                                                style="cursor:pointer;" 
                                                onclick="ViasaKpiFinancieroEngine.seleccionarDiaCalendario(${f.diaNum})">
                                                <td style="white-space:nowrap;">
                                                    <strong>${fmtFechaVE(f.fecha)}</strong>
                                                    <span style="color:#5C4D44; font-weight:600; margin-left:6px;">${f.diaSemana}</span>
                                                    ${f.esHoy ? '<span class="kf-hoy-badge">HOY</span>' : ''}
                                                </td>
                                                <td class="num"><strong>${f.opsIngresos}</strong> ops</td>
                                                <td class="num" style="color:${f.ingresosUSD > 0 ? '#15803D' : '#8A7E77'}; font-weight:900;">${fmtUSD(f.ingresosUSD)}</td>
                                                <td class="num">${fmtBs(f.ingresosBs)}</td>
                                                <td class="num" style="font-weight:800; color:#15803D;">${pct}%</td>
                                                <td style="text-align:center;">
                                                    <button type="button" class="kf-drill-btn" onclick="event.stopPropagation(); ViasaKpiFinancieroEngine.seleccionarDiaCalendario(${f.diaNum})">
                                                        Ver día <i class="fa-solid fa-arrow-right"></i>
                                                    </button>
                                                </td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>
                    ` : `
                        <!-- MODO 2: MOVIMIENTOS DETALLADOS CON MICRO-FILTROS Y PAGINACIÓN -->
                        <div class="kf-micro-filter-bar">
                            <div class="kf-mf-group">
                                <label><i class="fa-solid fa-filter"></i> Canal / Fuente:</label>
                                <select class="kf-mf-select" onchange="ViasaKpiFinancieroEngine.actualizarFiltroDetalle('canal', this.value)">
                                    <option value="">-- Todos los Canales (${ingRango.length}) --</option>
                                    ${CATEGORIAS_INGRESO.map(c => `<option value="${c.id}" ${filtros.canal === c.id ? 'selected' : ''}>${c.label}</option>`).join('')}
                                </select>
                            </div>
                            <div class="kf-mf-group">
                                <label><i class="fa-solid fa-wallet"></i> Método de Pago:</label>
                                <select class="kf-mf-select" onchange="ViasaKpiFinancieroEngine.actualizarFiltroDetalle('metodoPago', this.value)">
                                    <option value="">-- Todos los Métodos --</option>
                                    ${METODOS_PAGO.map(m => `<option value="${m}" ${filtros.metodoPago === m ? 'selected' : ''}>${m}</option>`).join('')}
                                </select>
                            </div>
                            <div class="kf-mf-group search">
                                <label><i class="fa-solid fa-magnifying-glass"></i> Buscar:</label>
                                <input type="text" class="kf-mf-input" placeholder="Buscar por concepto, factura, monto..." 
                                       value="${escHtml(filtros.busqueda)}" 
                                       oninput="ViasaKpiFinancieroEngine.actualizarFiltroDetalle('busqueda', this.value)" />
                            </div>
                            ${(filtros.canal || filtros.metodoPago || filtros.busqueda) ? `
                                <button type="button" class="kf-mf-clear-btn" onclick="ViasaKpiFinancieroEngine.limpiarFiltrosDetalle()" title="Limpiar filtros">
                                    <i class="fa-solid fa-rotate-left"></i> Limpiar
                                </button>
                            ` : ''}
                        </div>

                        <div class="kf-table-wrap">
                            <table class="kf-table">
                                <thead>
                                    <tr>
                                        <th>Fecha / Hora</th>
                                        <th>Canal / Fuente</th>
                                        <th>Cuenta VEN-NIF</th>
                                        <th>Concepto</th>
                                        <th>Método de Pago</th>
                                        <th class="num">Monto USD</th>
                                        <th class="num">Monto Bs. BCV</th>
                                        <th style="width:50px;"></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${filasPagina.length === 0 ? `
                                        <tr><td colspan="8" style="text-align:center; padding:24px; color:#5C4D44; font-weight:700;">No hay movimientos de ingresos para el rango y filtros seleccionados.</td></tr>
                                    ` : filasPagina.map(row => {
                                        const cta = getCuentaVenNif('ingreso', row.categoriaId);
                                        return `
                                            <tr>
                                                <td style="white-space:nowrap;"><strong>${fmtFechaVE(row.fecha)}</strong><br><small style="color:#6B5B50;">${escHtml(row.hora)}</small></td>
                                                <td><span class="kf-cat-pill ing">${escHtml(catLabel(row.categoriaId))}</span></td>
                                                <td><code class="kf-ven-code">${cta.codigo}</code></td>
                                                <td><strong>${escHtml(row.concepto)}</strong></td>
                                                <td><small>${escHtml(row.metodoPago)}</small></td>
                                                <td class="num" style="color:#15803D; font-weight:900;">${fmtUSD(row.montoUSD)}</td>
                                                <td class="num">${fmtBs(row.montoBs)}</td>
                                                <td style="text-align:center;">
                                                    ${row.eliminable ? `
                                                        <div style="display:flex; gap:6px; justify-content:center; align-items:center;">
                                                            <button type="button" onclick="ViasaKpiFinancieroEngine.abrirModalRegistro('ingreso','${row.id}')" title="Modificar registro" style="background:none; border:none; color:#4338CA; cursor:pointer; font-size:12px;"><i class="fa-solid fa-pen-to-square"></i></button>
                                                            <button type="button" onclick="ViasaKpiFinancieroEngine.eliminarRegistroManual('ingreso','${row.id}')" title="Eliminar registro" style="background:none; border:none; color:#B91C1C; cursor:pointer; font-size:12px;"><i class="fa-solid fa-trash-can"></i></button>
                                                        </div>
                                                    ` : `<span title="Sincronizado desde ${row.origen}" style="font-size:10px; color:#6B5B50;">Auto</span>`}
                                                </td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>

                        <!-- BARRA DE PAGINACIÓN -->
                        <div class="kf-pagination-bar">
                            <div class="kf-pag-info">
                                Mostrando <strong>${totalFilas > 0 ? desdeIdx + 1 : 0}–${hastaIdx}</strong> de <strong>${totalFilas}</strong> movimientos (${escHtml(rangoInfo.etiqueta)})
                            </div>
                            <div class="kf-pag-controls">
                                <button type="button" class="kf-pag-btn" ${pagActual <= 1 ? 'disabled' : ''} onclick="ViasaKpiFinancieroEngine.cambiarPagina(-1)">
                                    <i class="fa-solid fa-chevron-left"></i> Anterior
                                </button>
                                <span class="kf-pag-page">Página ${pagActual} de ${totalPaginas}</span>
                                <button type="button" class="kf-pag-btn" ${pagActual >= totalPaginas ? 'disabled' : ''} onclick="ViasaKpiFinancieroEngine.cambiarPagina(1)">
                                    Siguiente <i class="fa-solid fa-chevron-right"></i>
                                </button>
                                <button type="button" class="kf-pag-all-btn ${filasPorPag > 50 ? 'active' : ''}" onclick="ViasaKpiFinancieroEngine.toggleMostrarTodasFilas()">
                                    ${filasPorPag > 50 ? 'Paginar (50)' : 'Ver Todos'}
                                </button>
                            </div>
                        </div>
                    `}
                </div>
            `;
        },

        // ======================================================================
        // TAREA 3 Y 4: PESTAÑA 2 - EGRESOS Y GASTOS (REACTIVIDAD Y DOBLE MODO)
        // ======================================================================
        renderTab2Egresos(egrHoy, egrMes, egrRango, mensual, diasMap, rangoInfo) {
            const totalHoyUSD = r2(egrHoy.reduce((a, x) => a + x.montoUSD, 0));
            const totalMesUSD = mensual.totalEgrMesUSD;
            const totalRangoUSD = rangoInfo.totalUSD;
            const totalRangoBs = rangoInfo.totalBs;
            const pctMes = rangoInfo.pctMes;

            // Recálculo reactivo de categorías según el rango activo
            const targetList = (this.temporalState.modo === 'mes') ? egrMes : egrRango;
            const targetTotal = (this.temporalState.modo === 'mes') ? totalMesUSD : totalRangoUSD;

            const resumenCats = CATEGORIAS_EGRESO.map(cat => {
                const sub = targetList.filter(e => e.categoriaId === cat.id);
                const sumUSD = r2(sub.reduce((a, x) => a + x.montoUSD, 0));
                const pct = targetTotal > 0 ? r2((sumUSD / targetTotal) * 100) : 0;
                const cta = getCuentaVenNif('egreso', cat.id);
                return { ...cat, codigoVenNif: cta.codigo, count: sub.length, sumUSD, pct };
            }).sort((a, b) => b.sumUSD - a.sumUSD);

            const catLabel = (id) => (CATEGORIAS_EGRESO.find(c => c.id === id)?.label || id);

            // Título de la tarjeta izquierda
            let tituloTarjetaIzq = `Egresos de Hoy (${fmtFechaVE(getLocalDateStr())})`;
            let subtextoIzq = `${fmtBs(totalHoyUSD * mensual.tasa)} • ${egrHoy.length} gastos hoy`;
            let montoIzqUSD = totalHoyUSD;

            if (this.temporalState.modo === 'dia' && this.temporalState.diaSeleccionado) {
                tituloTarjetaIzq = `Egresos del Día (${rangoInfo.fechaNorm ? fmtFechaVE(rangoInfo.fechaNorm) : `Día ${this.temporalState.diaSeleccionado}`})`;
                montoIzqUSD = totalRangoUSD;
                subtextoIzq = `${fmtBs(totalRangoBs)} • ${egrRango.length} ops • ${pctMes.toFixed(1)}% del total mensual`;
            } else if (this.temporalState.modo === 'q1') {
                tituloTarjetaIzq = `Egresos 1ra Quincena (01–15 ${nombreMesCorto(mensual.mesCod)})`;
                montoIzqUSD = totalRangoUSD;
                subtextoIzq = `${fmtBs(totalRangoBs)} • ${egrRango.length} ops • ${pctMes.toFixed(1)}% del total mensual`;
            } else if (this.temporalState.modo === 'q2') {
                tituloTarjetaIzq = `Egresos 2da Quincena (16–${mensual.filas.length} ${nombreMesCorto(mensual.mesCod)})`;
                montoIzqUSD = totalRangoUSD;
                subtextoIzq = `${fmtBs(totalRangoBs)} • ${egrRango.length} ops • ${pctMes.toFixed(1)}% del total mensual`;
            }

            // Aplicación de micro-filtros sobre egrRango
            const filtros = this.temporalState.filtrosDetalle || { canal: '', metodoPago: '', busqueda: '' };
            let filtrados = egrRango;
            if (filtros.canal) {
                filtrados = filtrados.filter(e => e.categoriaId === filtros.canal);
            }
            if (filtros.metodoPago) {
                filtrados = filtrados.filter(e => e.metodoPago === filtros.metodoPago);
            }
            if (filtros.busqueda) {
                const q = filtros.busqueda.toLowerCase();
                filtrados = filtrados.filter(e => 
                    (e.concepto && e.concepto.toLowerCase().includes(q)) ||
                    (e.id && e.id.toLowerCase().includes(q)) ||
                    (e.categoriaId && e.categoriaId.toLowerCase().includes(q)) ||
                    (e.metodoPago && e.metodoPago.toLowerCase().includes(q)) ||
                    String(e.montoUSD).includes(q)
                );
            }

            // Paginación
            const totalFilas = filtrados.length;
            const filasPorPag = this.temporalState.filasPorPagina || 50;
            const totalPaginas = Math.ceil(totalFilas / filasPorPag) || 1;
            const pagActual = Math.min(this.temporalState.paginaActual || 1, totalPaginas);
            const desdeIdx = (pagActual - 1) * filasPorPag;
            const hastaIdx = Math.min(desdeIdx + filasPorPag, totalFilas);
            const filasPagina = filtrados.slice(desdeIdx, hastaIdx);

            return `
                <!-- 3 TARJETAS KPI RESUMEN SUPERIORES -->
                <div class="kf-summary-3">
                    <div class="kf-sum-card red ${this.kpiSeleccion.resumenDia ? '' : 'kf-kpi-unselected'}">
                        <div class="kf-sum-top-row">
                            <span>${escHtml(tituloTarjetaIzq)}</span>
                            ${this.renderKpiCheck('resumenDia', 'KPI Rango Activo')}
                        </div>
                        <strong>${fmtUSD(montoIzqUSD)}</strong>
                        <small>${subtextoIzq}</small>
                    </div>
                    <div class="kf-sum-card amber ${this.kpiSeleccion.acumuladoMes ? '' : 'kf-kpi-unselected'}">
                        <div class="kf-sum-top-row">
                            <span>Total Egresos Acumulados — ${mensual.mesNombre}</span>
                            ${this.renderKpiCheck('acumuladoMes', 'KPI Acumulado del Mes')}
                        </div>
                        <strong>${fmtUSD(totalMesUSD)}</strong>
                        <small>${fmtBs(mensual.totalEgrMesBs)} • ${egrMes.length} salidas en el mes</small>
                    </div>
                    <div class="kf-sum-card action">
                        <span>Acción Rápida de Registro</span>
                        <button type="button" class="kf-btn-red" style="width:100%; justify-content:center; padding:10px 14px;" onclick="ViasaKpiFinancieroEngine.abrirModalRegistro('egreso')">
                            <i class="fa-solid fa-circle-minus"></i> + Registrar Egreso / Gasto
                        </button>
                        <small>Compras, Caja Chica y Servicios en un solo lugar</small>
                    </div>
                </div>

                <!-- PARTICIPACIÓN POR CATEGORÍA DE EGRESO (VEN-NIF) -->
                <div class="kf-card ${this.kpiSeleccion.categorias ? '' : 'kf-kpi-unselected'}" style="margin-bottom:16px;">
                    <div class="kf-card-hdr">
                        <h3 class="kf-card-title">
                            <i class="fa-solid fa-chart-pie" style="color:#B91C1C;"></i> 
                            Distribución de Egresos por Categoría — ${escHtml(rangoInfo.etiqueta)}
                        </h3>
                        ${this.renderKpiCheck('categorias', 'KPI Desglose por Categorías')}
                    </div>
                    <div class="kf-cat-grid">
                        ${resumenCats.map(c => `
                            <div class="kf-cat-item">
                                <div class="kf-cat-top">
                                    <span><i class="fa-solid ${c.icon}" style="color:${c.color};"></i> <strong>${escHtml(c.label)}</strong> <code class="kf-ven-code">${c.codigoVenNif}</code></span>
                                    <strong>${fmtUSD(c.sumUSD)} <span style="color:#B91C1C;">(${c.pct.toFixed(1)}%)</span></strong>
                                </div>
                                <div class="kf-cat-track"><div class="kf-cat-fill" style="width:${Math.max(c.sumUSD > 0 ? 4 : 0, c.pct)}%; background:${c.color};"></div></div>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <!-- SECCIÓN INFERIOR: TABLA DE DOBLE MODO (RESUMEN POR DÍA VS MOVIMIENTOS DETALLADOS) -->
                <div class="kf-card ${this.kpiSeleccion.tablaMovimientos ? '' : 'kf-kpi-unselected'}">
                    <div class="kf-card-hdr">
                        <div>
                            <h3 class="kf-card-title"><i class="fa-solid fa-list" style="color:#C88A2B;"></i> Egresos y Gastos — ${escHtml(rangoInfo.etiqueta)}</h3>
                            <div style="font-size:11.5px; color:#5C4D44; margin-top:2px;">Control detallado de salidas y partidas contables</div>
                        </div>
                        <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
                            <div class="kf-table-switch-wrap">
                                <button type="button" class="kf-tbl-switch-btn ${this.temporalState.vistaTabla === 'resumen_diario' ? 'active' : ''}" 
                                        onclick="ViasaKpiFinancieroEngine.cambiarVistaTabla('resumen_diario')">
                                    <i class="fa-solid fa-chart-column"></i> 📊 Resumen por Día
                                </button>
                                <button type="button" class="kf-tbl-switch-btn ${this.temporalState.vistaTabla === 'detallada' ? 'active' : ''}" 
                                        onclick="ViasaKpiFinancieroEngine.cambiarVistaTabla('detallada')">
                                    <i class="fa-solid fa-list-check"></i> 📋 Movimientos Detallados (${filtrados.length})
                                </button>
                            </div>
                            ${this.renderKpiCheck('tablaMovimientos', 'Tabla en Exportación')}
                        </div>
                    </div>

                    ${this.temporalState.vistaTabla === 'resumen_diario' ? `
                        <!-- MODO 1: RESUMEN POR DÍA (DÍA 1 AL 31) CON DRILL-DOWN -->
                        <div style="padding:10px 16px; background:#FAF7F2; border-bottom:1px solid #E2D9C8; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                            <span style="font-size:12px; font-weight:700; color:#5C4D44;">Haz clic en cualquier día o en "Ver día →" para ver todos sus egresos individuales.</span>
                            <label class="kf-mini-check">
                                <input type="checkbox" ${this.temporalState.mostrarDiasCero ? 'checked' : ''} onchange="ViasaKpiFinancieroEngine.toggleMostrarDiasCero()">
                                <span>Mostrar días sin movimientos ($0.00)</span>
                            </label>
                        </div>
                        <div class="kf-table-wrap">
                            <table class="kf-table">
                                <thead>
                                    <tr>
                                        <th>Fecha / Día</th>
                                        <th class="num">Operaciones</th>
                                        <th class="num">Total Egresos USD</th>
                                        <th class="num">Total Bs. BCV</th>
                                        <th class="num">% del Mes</th>
                                        <th style="text-align:center; width:110px;">Acción</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${mensual.filas.filter(f => this.temporalState.mostrarDiasCero || f.tieneMovimientos).map(f => {
                                        const pct = totalMesUSD > 0 ? ((f.egresosUSD / totalMesUSD) * 100).toFixed(1) : '0.0';
                                        return `
                                            <tr class="${f.esHoy ? 'kf-row-hoy' : ''} ${!f.tieneMovimientos ? 'kf-row-empty' : ''}" 
                                                style="cursor:pointer;" 
                                                onclick="ViasaKpiFinancieroEngine.seleccionarDiaCalendario(${f.diaNum})">
                                                <td style="white-space:nowrap;">
                                                    <strong>${fmtFechaVE(f.fecha)}</strong>
                                                    <span style="color:#5C4D44; font-weight:600; margin-left:6px;">${f.diaSemana}</span>
                                                    ${f.esHoy ? '<span class="kf-hoy-badge">HOY</span>' : ''}
                                                </td>
                                                <td class="num"><strong>${f.opsEgresos}</strong> ops</td>
                                                <td class="num" style="color:${f.egresosUSD > 0 ? '#B91C1C' : '#8A7E77'}; font-weight:900;">${fmtUSD(f.egresosUSD)}</td>
                                                <td class="num">${fmtBs(f.egresosBs)}</td>
                                                <td class="num" style="font-weight:800; color:#B91C1C;">${pct}%</td>
                                                <td style="text-align:center;">
                                                    <button type="button" class="kf-drill-btn" onclick="event.stopPropagation(); ViasaKpiFinancieroEngine.seleccionarDiaCalendario(${f.diaNum})">
                                                        Ver día <i class="fa-solid fa-arrow-right"></i>
                                                    </button>
                                                </td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>
                    ` : `
                        <!-- MODO 2: MOVIMIENTOS DETALLADOS CON MICRO-FILTROS Y PAGINACIÓN -->
                        <div class="kf-micro-filter-bar">
                            <div class="kf-mf-group">
                                <label><i class="fa-solid fa-filter"></i> Categoría de Egreso:</label>
                                <select class="kf-mf-select" onchange="ViasaKpiFinancieroEngine.actualizarFiltroDetalle('canal', this.value)">
                                    <option value="">-- Todas las Categorías (${egrRango.length}) --</option>
                                    ${CATEGORIAS_EGRESO.map(c => `<option value="${c.id}" ${filtros.canal === c.id ? 'selected' : ''}>${c.label}</option>`).join('')}
                                </select>
                            </div>
                            <div class="kf-mf-group">
                                <label><i class="fa-solid fa-wallet"></i> Método de Pago:</label>
                                <select class="kf-mf-select" onchange="ViasaKpiFinancieroEngine.actualizarFiltroDetalle('metodoPago', this.value)">
                                    <option value="">-- Todos los Métodos --</option>
                                    ${METODOS_PAGO.map(m => `<option value="${m}" ${filtros.metodoPago === m ? 'selected' : ''}>${m}</option>`).join('')}
                                </select>
                            </div>
                            <div class="kf-mf-group search">
                                <label><i class="fa-solid fa-magnifying-glass"></i> Buscar:</label>
                                <input type="text" class="kf-mf-input" placeholder="Buscar por concepto, proveedor, monto..." 
                                       value="${escHtml(filtros.busqueda)}" 
                                       oninput="ViasaKpiFinancieroEngine.actualizarFiltroDetalle('busqueda', this.value)" />
                            </div>
                            ${(filtros.canal || filtros.metodoPago || filtros.busqueda) ? `
                                <button type="button" class="kf-mf-clear-btn" onclick="ViasaKpiFinancieroEngine.limpiarFiltrosDetalle()" title="Limpiar filtros">
                                    <i class="fa-solid fa-rotate-left"></i> Limpiar
                                </button>
                            ` : ''}
                        </div>

                        <div class="kf-table-wrap">
                            <table class="kf-table">
                                <thead>
                                    <tr>
                                        <th>Fecha / Hora</th>
                                        <th>Categoría</th>
                                        <th>Cuenta VEN-NIF</th>
                                        <th>Concepto</th>
                                        <th>Método de Pago</th>
                                        <th class="num">Monto USD</th>
                                        <th class="num">Monto Bs. BCV</th>
                                        <th style="width:50px;"></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${filasPagina.length === 0 ? `
                                        <tr><td colspan="8" style="text-align:center; padding:24px; color:#5C4D44; font-weight:700;">No hay movimientos de egresos para el rango y filtros seleccionados.</td></tr>
                                    ` : filasPagina.map(row => {
                                        const cta = getCuentaVenNif('egreso', row.categoriaId);
                                        return `
                                            <tr>
                                                <td style="white-space:nowrap;"><strong>${fmtFechaVE(row.fecha)}</strong><br><small style="color:#6B5B50;">${escHtml(row.hora)}</small></td>
                                                <td><span class="kf-cat-pill egr">${escHtml(catLabel(row.categoriaId))}</span></td>
                                                <td><code class="kf-ven-code">${cta.codigo}</code></td>
                                                <td><strong>${escHtml(row.concepto)}</strong></td>
                                                <td><small>${escHtml(row.metodoPago)}</small></td>
                                                <td class="num" style="color:#B91C1C; font-weight:900;">${fmtUSD(row.montoUSD)}</td>
                                                <td class="num">${fmtBs(row.montoBs)}</td>
                                                <td style="text-align:center;">
                                                    ${row.eliminable ? `
                                                        <div style="display:flex; gap:6px; justify-content:center; align-items:center;">
                                                            <button type="button" onclick="ViasaKpiFinancieroEngine.abrirModalRegistro('egreso','${row.id}')" title="Modificar registro" style="background:none; border:none; color:#4338CA; cursor:pointer; font-size:12px;"><i class="fa-solid fa-pen-to-square"></i></button>
                                                            <button type="button" onclick="ViasaKpiFinancieroEngine.eliminarRegistroManual('egreso','${row.id}')" title="Eliminar registro" style="background:none; border:none; color:#B91C1C; cursor:pointer; font-size:12px;"><i class="fa-solid fa-trash-can"></i></button>
                                                        </div>
                                                    ` : `<span title="Sincronizado desde ${row.origen}" style="font-size:10px; color:#6B5B50;">Auto</span>`}
                                                </td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>

                        <!-- BARRA DE PAGINACIÓN -->
                        <div class="kf-pagination-bar">
                            <div class="kf-pag-info">
                                Mostrando <strong>${totalFilas > 0 ? desdeIdx + 1 : 0}–${hastaIdx}</strong> de <strong>${totalFilas}</strong> salidas (${escHtml(rangoInfo.etiqueta)})
                            </div>
                            <div class="kf-pag-controls">
                                <button type="button" class="kf-pag-btn" ${pagActual <= 1 ? 'disabled' : ''} onclick="ViasaKpiFinancieroEngine.cambiarPagina(-1)">
                                    <i class="fa-solid fa-chevron-left"></i> Anterior
                                </button>
                                <span class="kf-pag-page">Página ${pagActual} de ${totalPaginas}</span>
                                <button type="button" class="kf-pag-btn" ${pagActual >= totalPaginas ? 'disabled' : ''} onclick="ViasaKpiFinancieroEngine.cambiarPagina(1)">
                                    Siguiente <i class="fa-solid fa-chevron-right"></i>
                                </button>
                                <button type="button" class="kf-pag-all-btn ${filasPorPag > 50 ? 'active' : ''}" onclick="ViasaKpiFinancieroEngine.toggleMostrarTodasFilas()">
                                    ${filasPorPag > 50 ? 'Paginar (50)' : 'Ver Todos'}
                                </button>
                            </div>
                        </div>
                    `}
                </div>
            `;
        },

        // ======================================================================
        // TAREA 3 Y 4: PESTAÑA 3 - BALANCE NETO Y CONFRONTACIÓN MENSUAL / DIARIA
        // ======================================================================
        renderTab3Confrontacion(mensual, diasMap, rangoInfo, ingRango, egrRango) {
            const esRangoEspecifico = (this.temporalState.modo !== 'mes');
            const totalIngUSD = esRangoEspecifico ? rangoInfo.ingresosUSD : mensual.totalIngMesUSD;
            const totalIngBs = esRangoEspecifico ? rangoInfo.ingresosBs : mensual.totalIngMesBs;
            const totalEgrUSD = esRangoEspecifico ? rangoInfo.egresosUSD : mensual.totalEgrMesUSD;
            const totalEgrBs = esRangoEspecifico ? rangoInfo.egresosBs : mensual.totalEgrMesBs;
            const netoUSD = r2(totalIngUSD - totalEgrUSD);
            const netoBs = r2(netoUSD * mensual.tasa);
            const rentabilidadPct = totalIngUSD > 0 ? r2((netoUSD / totalIngUSD) * 100) : (totalEgrUSD > 0 ? -100 : 0);
            const netoPositivo = netoUSD >= 0;

            // Título de la sección
            const tituloSeccion = esRangoEspecifico 
                ? `Cierre y Confrontación — ${rangoInfo.etiqueta}` 
                : `KPI Acumulado del Mes — ${mensual.mesNombre}`;

            // Lista consolidada de movimientos de ingresos y egresos para la vista detallada
            const todosMovimientosRango = [
                ...ingRango.map(i => ({ ...i, _tipo: 'ingreso' })),
                ...egrRango.map(e => ({ ...e, _tipo: 'egreso' }))
            ].sort((a, b) => {
                const fa = a.fecha + (a.hora || '00:00');
                const fb = b.fecha + (b.hora || '00:00');
                return fb.localeCompare(fa);
            });

            // Aplicación de micro-filtros sobre la lista consolidada
            const filtros = this.temporalState.filtrosDetalle || { canal: '', metodoPago: '', busqueda: '' };
            let filtrados = todosMovimientosRango;
            if (filtros.canal) {
                if (filtros.canal === 'solo_ingresos') {
                    filtrados = filtrados.filter(m => m._tipo === 'ingreso');
                } else if (filtros.canal === 'solo_egresos') {
                    filtrados = filtrados.filter(m => m._tipo === 'egreso');
                } else {
                    filtrados = filtrados.filter(m => m.categoriaId === filtros.canal);
                }
            }
            if (filtros.metodoPago) {
                filtrados = filtrados.filter(m => m.metodoPago === filtros.metodoPago);
            }
            if (filtros.busqueda) {
                const q = filtros.busqueda.toLowerCase();
                filtrados = filtrados.filter(m => 
                    (m.concepto && m.concepto.toLowerCase().includes(q)) ||
                    (m.id && m.id.toLowerCase().includes(q)) ||
                    (m.categoriaId && m.categoriaId.toLowerCase().includes(q)) ||
                    (m.metodoPago && m.metodoPago.toLowerCase().includes(q)) ||
                    String(m.montoUSD).includes(q)
                );
            }

            // Paginación
            const totalFilas = filtrados.length;
            const filasPorPag = this.temporalState.filasPorPagina || 50;
            const totalPaginas = Math.ceil(totalFilas / filasPorPag) || 1;
            const pagActual = Math.min(this.temporalState.paginaActual || 1, totalPaginas);
            const desdeIdx = (pagActual - 1) * filasPorPag;
            const hastaIdx = Math.min(desdeIdx + filasPorPag, totalFilas);
            const filasPagina = filtrados.slice(desdeIdx, hastaIdx);

            return `
                <!-- 3 TARJETAS RESUMEN DE CONFRONTACIÓN (MES O DÍA/QUINCENA) -->
                <div class="kf-block-header-strip">
                    <span class="kf-strip-title">${escHtml(tituloSeccion)}</span>
                    ${this.renderKpiCheck('acumuladoMes', 'KPI Confrontación / Balance')}
                </div>
                <div class="kf-summary-3 ${this.kpiSeleccion.acumuladoMes ? '' : 'kf-kpi-unselected'}">
                    <div class="kf-sum-card green">
                        <span>1. Total Ingresos (${escHtml(rangoInfo.etiqueta)})</span>
                        <strong>${fmtUSD(totalIngUSD)}</strong>
                        <small>${fmtBs(totalIngBs)} • ${ingRango.length} movimientos</small>
                    </div>
                    <div class="kf-sum-card red">
                        <span>2. Total Egresos (${escHtml(rangoInfo.etiqueta)})</span>
                        <strong>${fmtUSD(totalEgrUSD)}</strong>
                        <small>${fmtBs(totalEgrBs)} • ${egrRango.length} salidas</small>
                    </div>
                    <div class="kf-sum-card ${netoPositivo ? 'net-ok' : 'net-bad'}">
                        <span>3. Saldo / Balance Neto (${escHtml(rangoInfo.etiqueta)})</span>
                        <strong>${netoPositivo ? '+' : '-'}${fmtUSD(Math.abs(netoUSD))}</strong>
                        <small>${fmtBs(netoBs)} • Margen: <strong>${rentabilidadPct.toFixed(1)}%</strong>${esRangoEspecifico ? ` (${mensual.totalIngMesUSD > 0 ? ((netoUSD / mensual.totalIngMesUSD) * 100).toFixed(1) : 0}% del mes)` : ''}</small>
                    </div>
                </div>

                <!-- TABLA DE DOBLE MODO: CONFRONTACIÓN DÍA POR DÍA VS AUDITORÍA DETALLADA -->
                <div class="kf-card ${this.kpiSeleccion.confrontacionDiaria ? '' : 'kf-kpi-unselected'}">
                    <div class="kf-card-hdr">
                        <div>
                            <h3 class="kf-card-title"><i class="fa-solid fa-scale-balanced" style="color:#C88A2B;"></i> Confrontación Diaria y Auditoría — ${escHtml(rangoInfo.etiqueta)}</h3>
                            <div style="font-size:11.5px; color:#5C4D44; margin-top:2px;">Control exacto día tras día de cuánto entró, cuánto se gastó y cuánto quedó libre en caja</div>
                        </div>
                        <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
                            <div class="kf-table-switch-wrap">
                                <button type="button" class="kf-tbl-switch-btn ${this.temporalState.vistaTabla === 'resumen_diario' ? 'active' : ''}" 
                                        onclick="ViasaKpiFinancieroEngine.cambiarVistaTabla('resumen_diario')">
                                    <i class="fa-solid fa-chart-column"></i> 📊 Resumen por Día
                                </button>
                                <button type="button" class="kf-tbl-switch-btn ${this.temporalState.vistaTabla === 'detallada' ? 'active' : ''}" 
                                        onclick="ViasaKpiFinancieroEngine.cambiarVistaTabla('detallada')">
                                    <i class="fa-solid fa-list-check"></i> 📋 Confrontación Detallada (${filtrados.length})
                                </button>
                            </div>
                            ${this.renderKpiCheck('confrontacionDiaria', 'KPI Confrontación en Exportación')}
                        </div>
                    </div>

                    ${this.temporalState.vistaTabla === 'resumen_diario' ? `
                        <!-- MODO 1: TABLA DÍA POR DÍA (DÍA 1 AL 31) CON DRILL-DOWN -->
                        <div style="padding:10px 16px; background:#FAF7F2; border-bottom:1px solid #E2D9C8; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                            <span style="font-size:12px; font-weight:700; color:#5C4D44;">Haz clic en cualquier día o en "Ver día →" para ver la confrontación detallada de esa fecha.</span>
                            <label class="kf-mini-check">
                                <input type="checkbox" ${this.temporalState.mostrarDiasCero ? 'checked' : ''} onchange="ViasaKpiFinancieroEngine.toggleMostrarDiasCero()">
                                <span>Mostrar días sin movimientos ($0.00)</span>
                            </label>
                        </div>
                        <div class="kf-table-wrap">
                            <table class="kf-table">
                                <thead>
                                    <tr>
                                        <th>Fecha / Día</th>
                                        <th class="num">Ingresos ($ / Bs)</th>
                                        <th class="num">Egresos ($ / Bs)</th>
                                        <th class="num">Saldo Neto (Libre)</th>
                                        <th class="num">Margen %</th>
                                        <th class="num">Acumulado Mes</th>
                                        <th style="text-align:center; width:110px;">Acción</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${mensual.filas.filter(f => this.temporalState.mostrarDiasCero || f.tieneMovimientos).map(f => {
                                        const netoCls = f.netoUSD > 0 ? 'kf-net-pos' : (f.netoUSD < 0 ? 'kf-net-neg' : 'kf-net-zero');
                                        const signo = f.netoUSD > 0 ? '+' : (f.netoUSD < 0 ? '-' : '');
                                        const acumSigno = f.acumuladoUSD > 0 ? '+' : (f.acumuladoUSD < 0 ? '-' : '');
                                        return `
                                            <tr class="${f.esHoy ? 'kf-row-hoy' : ''} ${!f.tieneMovimientos ? 'kf-row-empty' : ''}" 
                                                style="cursor:pointer;" 
                                                onclick="ViasaKpiFinancieroEngine.seleccionarDiaCalendario(${f.diaNum})">
                                                <td style="white-space:nowrap;">
                                                    <strong>${fmtFechaVE(f.fecha)}</strong>
                                                    <span style="color:#5C4D44; font-weight:600; margin-left:6px;">${f.diaSemana}</span>
                                                    ${f.esHoy ? '<span class="kf-hoy-badge">HOY</span>' : ''}
                                                </td>
                                                <td class="num">
                                                    <strong style="color:${f.ingresosUSD > 0 ? '#15803D' : '#8A7E77'};">${fmtUSD(f.ingresosUSD)}</strong><br>
                                                    <small style="color:#6B5B50;">${fmtBs(f.ingresosBs)}</small>
                                                </td>
                                                <td class="num">
                                                    <strong style="color:${f.egresosUSD > 0 ? '#B91C1C' : '#8A7E77'};">${fmtUSD(f.egresosUSD)}</strong><br>
                                                    <small style="color:#6B5B50;">${fmtBs(f.egresosBs)}</small>
                                                </td>
                                                <td class="num">
                                                    <span class="kf-net-pill ${netoCls}">${signo}${fmtUSD(Math.abs(f.netoUSD))}</span><br>
                                                    <small style="color:#5C4D44;">${fmtBs(f.netoBs)}</small>
                                                </td>
                                                <td class="num" style="font-weight:800; color:${f.margenPct > 0 ? '#15803D' : (f.margenPct < 0 ? '#B91C1C' : '#6B5B50')};">
                                                    ${f.tieneMovimientos ? f.margenPct.toFixed(1) + '%' : '—'}
                                                </td>
                                                <td class="num">
                                                    <strong>${acumSigno}${fmtUSD(Math.abs(f.acumuladoUSD))}</strong><br>
                                                    <small style="color:#6B5B50;">${fmtBs(f.acumuladoBs)}</small>
                                                </td>
                                                <td style="text-align:center;">
                                                    <button type="button" class="kf-drill-btn" onclick="event.stopPropagation(); ViasaKpiFinancieroEngine.seleccionarDiaCalendario(${f.diaNum})">
                                                        Ver día <i class="fa-solid fa-arrow-right"></i>
                                                    </button>
                                                </td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>
                    ` : `
                        <!-- MODO 2: CONFRONTACIÓN DETALLADA (INGRESOS VS EGRESOS) CON FILTROS Y PAGINACIÓN -->
                        <div class="kf-micro-filter-bar">
                            <div class="kf-mf-group">
                                <label><i class="fa-solid fa-filter"></i> Tipo / Canal:</label>
                                <select class="kf-mf-select" onchange="ViasaKpiFinancieroEngine.actualizarFiltroDetalle('canal', this.value)">
                                    <option value="">-- Todos los Movimientos (${todosMovimientosRango.length}) --</option>
                                    <option value="solo_ingresos" ${filtros.canal === 'solo_ingresos' ? 'selected' : ''}>💰 Solo Ingresos (${ingRango.length})</option>
                                    <option value="solo_egresos" ${filtros.canal === 'solo_egresos' ? 'selected' : ''}>📉 Solo Egresos (${egrRango.length})</option>
                                </select>
                            </div>
                            <div class="kf-mf-group">
                                <label><i class="fa-solid fa-wallet"></i> Método de Pago:</label>
                                <select class="kf-mf-select" onchange="ViasaKpiFinancieroEngine.actualizarFiltroDetalle('metodoPago', this.value)">
                                    <option value="">-- Todos los Métodos --</option>
                                    ${METODOS_PAGO.map(m => `<option value="${m}" ${filtros.metodoPago === m ? 'selected' : ''}>${m}</option>`).join('')}
                                </select>
                            </div>
                            <div class="kf-mf-group search">
                                <label><i class="fa-solid fa-magnifying-glass"></i> Buscar:</label>
                                <input type="text" class="kf-mf-input" placeholder="Buscar por concepto, categoría, monto..." 
                                       value="${escHtml(filtros.busqueda)}" 
                                       oninput="ViasaKpiFinancieroEngine.actualizarFiltroDetalle('busqueda', this.value)" />
                            </div>
                            ${(filtros.canal || filtros.metodoPago || filtros.busqueda) ? `
                                <button type="button" class="kf-mf-clear-btn" onclick="ViasaKpiFinancieroEngine.limpiarFiltrosDetalle()" title="Limpiar filtros">
                                    <i class="fa-solid fa-rotate-left"></i> Limpiar
                                </button>
                            ` : ''}
                        </div>

                        <div class="kf-table-wrap">
                            <table class="kf-table">
                                <thead>
                                    <tr>
                                        <th>Fecha / Hora</th>
                                        <th>Tipo</th>
                                        <th>Categoría VEN-NIF</th>
                                        <th>Concepto</th>
                                        <th>Método de Pago</th>
                                        <th class="num">Monto USD</th>
                                        <th class="num">Monto Bs. BCV</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${filasPagina.length === 0 ? `
                                        <tr><td colspan="7" style="text-align:center; padding:24px; color:#5C4D44; font-weight:700;">No hay movimientos para el rango y filtros seleccionados.</td></tr>
                                    ` : filasPagina.map(row => {
                                        const esIng = row._tipo === 'ingreso';
                                        const cta = getCuentaVenNif(row._tipo, row.categoriaId);
                                        return `
                                            <tr>
                                                <td style="white-space:nowrap;"><strong>${fmtFechaVE(row.fecha)}</strong><br><small style="color:#6B5B50;">${escHtml(row.hora)}</small></td>
                                                <td><span class="kf-cat-pill ${esIng ? 'ing' : 'egr'}">${esIng ? 'Ingreso' : 'Egreso'}</span></td>
                                                <td><code class="kf-ven-code">${cta.codigo}</code> <small style="color:#5C4D44;">${escHtml(cta.nombre)}</small></td>
                                                <td><strong>${escHtml(row.concepto)}</strong></td>
                                                <td><small>${escHtml(row.metodoPago)}</small></td>
                                                <td class="num" style="color:${esIng ? '#15803D' : '#B91C1C'}; font-weight:900;">${esIng ? '+' : '-'}${fmtUSD(row.montoUSD)}</td>
                                                <td class="num">${fmtBs(row.montoBs)}</td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>

                        <!-- BARRA DE PAGINACIÓN -->
                        <div class="kf-pagination-bar">
                            <div class="kf-pag-info">
                                Mostrando <strong>${totalFilas > 0 ? desdeIdx + 1 : 0}–${hastaIdx}</strong> de <strong>${totalFilas}</strong> movimientos (${escHtml(rangoInfo.etiqueta)})
                            </div>
                            <div class="kf-pag-controls">
                                <button type="button" class="kf-pag-btn" ${pagActual <= 1 ? 'disabled' : ''} onclick="ViasaKpiFinancieroEngine.cambiarPagina(-1)">
                                    <i class="fa-solid fa-chevron-left"></i> Anterior
                                </button>
                                <span class="kf-pag-page">Página ${pagActual} de ${totalPaginas}</span>
                                <button type="button" class="kf-pag-btn" ${pagActual >= totalPaginas ? 'disabled' : ''} onclick="ViasaKpiFinancieroEngine.cambiarPagina(1)">
                                    Siguiente <i class="fa-solid fa-chevron-right"></i>
                                </button>
                                <button type="button" class="kf-pag-all-btn ${filasPorPag > 50 ? 'active' : ''}" onclick="ViasaKpiFinancieroEngine.toggleMostrarTodasFilas()">
                                    ${filasPorPag > 50 ? 'Paginar (50)' : 'Ver Todos'}
                                </button>
                            </div>
                        </div>
                    `}
                </div>
            `;
        },

        // ======================================================================
        // RENDERIZADOR PRINCIPAL DEL SUBMÓDULO (3 PESTAÑAS + CALENDARIO + DOBLE MODO)
        // ======================================================================
        async render() {
            this.init();
            if (typeof document === 'undefined') return;
            const root = document.getElementById('kpi-financiero-root');
            if (!root) return;

            const hoy = getLocalDateStr();
            const mes = this.mesSeleccionado || getMonthStr();
            const tasa = this.getTasaBCV();

            const [allIng, allEgr] = await Promise.all([
                this.obtenerIngresosConsolidados(),
                this.obtenerEgresosConsolidados()
            ]);

            // Meses disponibles en archivo histórico + meses recientes
            const mesesSet = new Set([getMonthStr(), mes]);
            const dt = new Date();
            for (let k = 1; k <= 5; k++) {
                const dTmp = new Date(dt.getFullYear(), dt.getMonth() - k, 1);
                mesesSet.add(getMonthStr(dTmp));
            }
            allIng.forEach(i => { if (i.fecha) mesesSet.add(i.fecha.slice(0, 7)); });
            allEgr.forEach(e => { if (e.fecha) mesesSet.add(e.fecha.slice(0, 7)); });
            const mesesLista = Array.from(mesesSet).sort((a, b) => b.localeCompare(a));

            const ingMes = allIng.filter(i => i.fecha.startsWith(mes));
            const egrMes = allEgr.filter(e => e.fecha.startsWith(mes));
            const ingHoy = allIng.filter(i => i.fecha === hoy);
            const egrHoy = allEgr.filter(e => e.fecha === hoy);

            // Tarea 2: Pre-agrupación O(N) en memoria por día (1..31) para máximo rendimiento
            const numDias = diasEnMes(mes);
            const diasMap = new Map();
            for (let d = 1; d <= numDias; d++) {
                diasMap.set(d, {
                    diaNum: d,
                    fecha: `${mes}-${String(d).padStart(2, '0')}`,
                    ingresosUSD: 0,
                    egresosUSD: 0,
                    opsIngresos: 0,
                    opsEgresos: 0,
                    opsTotal: 0
                });
            }

            let maxIngresoDiaUSD = 0;
            let maxEgresoDiaUSD = 0;

            for (let i = 0; i < ingMes.length; i++) {
                const it = ingMes[i];
                const pf = parseFechaLocalYYYYMMDD(it.fecha);
                if (pf && pf.mesCod === mes) {
                    const dObj = diasMap.get(pf.dia);
                    if (dObj) {
                        dObj.ingresosUSD = r2(dObj.ingresosUSD + (it.montoUSD || 0));
                        dObj.opsIngresos++;
                        dObj.opsTotal++;
                        if (dObj.ingresosUSD > maxIngresoDiaUSD) maxIngresoDiaUSD = dObj.ingresosUSD;
                    }
                }
            }

            for (let i = 0; i < egrMes.length; i++) {
                const it = egrMes[i];
                const pf = parseFechaLocalYYYYMMDD(it.fecha);
                if (pf && pf.mesCod === mes) {
                    const dObj = diasMap.get(pf.dia);
                    if (dObj) {
                        dObj.egresosUSD = r2(dObj.egresosUSD + (it.montoUSD || 0));
                        dObj.opsEgresos++;
                        dObj.opsTotal++;
                        if (dObj.egresosUSD > maxEgresoDiaUSD) maxEgresoDiaUSD = dObj.egresosUSD;
                    }
                }
            }

            const mensual = this.construirTablaMensual(mes, ingMes, egrMes, diasMap);

            // Filtrado de movimientos según el estado temporal activo (mes, q1, q2 o dia)
            let ingRango = ingMes;
            let egrRango = egrMes;
            let etiquetaRango = mensual.mesNombre;
            let fechaNorm = null;

            if (this.temporalState.modo === 'dia' && this.temporalState.diaSeleccionado) {
                const dSel = this.temporalState.diaSeleccionado;
                fechaNorm = `${mes}-${String(dSel).padStart(2, '0')}`;
                ingRango = ingMes.filter(i => parseFechaLocalYYYYMMDD(i.fecha)?.dia === dSel);
                egrRango = egrMes.filter(e => parseFechaLocalYYYYMMDD(e.fecha)?.dia === dSel);
                etiquetaRango = fmtFechaVE(fechaNorm);
            } else if (this.temporalState.modo === 'q1') {
                ingRango = ingMes.filter(i => {
                    const d = parseFechaLocalYYYYMMDD(i.fecha)?.dia;
                    return d >= 1 && d <= 15;
                });
                egrRango = egrMes.filter(e => {
                    const d = parseFechaLocalYYYYMMDD(e.fecha)?.dia;
                    return d >= 1 && d <= 15;
                });
                etiquetaRango = `1ra Quincena (01–15 ${nombreMesCorto(mes)})`;
            } else if (this.temporalState.modo === 'q2') {
                ingRango = ingMes.filter(i => {
                    const d = parseFechaLocalYYYYMMDD(i.fecha)?.dia;
                    return d >= 16;
                });
                egrRango = egrMes.filter(e => {
                    const d = parseFechaLocalYYYYMMDD(e.fecha)?.dia;
                    return d >= 16;
                });
                etiquetaRango = `2da Quincena (16–${numDias} ${nombreMesCorto(mes)})`;
            }

            // Métricas agregadas del rango activo
            const totalIngRangoUSD = r2(ingRango.reduce((a, x) => a + x.montoUSD, 0));
            const totalIngRangoBs = r2(totalIngRangoUSD * tasa);
            const totalEgrRangoUSD = r2(egrRango.reduce((a, x) => a + x.montoUSD, 0));
            const totalEgrRangoBs = r2(totalEgrRangoUSD * tasa);

            const activeListCount = (this.activeTab === 'tab1_ingresos') 
                ? ingRango.length 
                : (this.activeTab === 'tab2_egresos' ? egrRango.length : (ingRango.length + egrRango.length));

            const mesCorto = MESES_NOMBRE_CORTO[this.temporalState.mes - 1] || 'Mes';
            const mesLargo = MESES_NOMBRE_COMPLETO[this.temporalState.mes - 1] || 'Mes';
            let etiquetaBotonMaestro = `${mesLargo} ${this.temporalState.anio} · Mes completo`;
            let esFiltroActivo = false;
            if (this.temporalState.modo === 'dia' && this.temporalState.diaSeleccionado) {
                esFiltroActivo = true;
                const d = this.temporalState.diaSeleccionado;
                const opsC = diasMap?.get(d)?.opsTotal || 0;
                etiquetaBotonMaestro = `${d} ${mesCorto} ${this.temporalState.anio} · ${opsC} ops`;
            } else if (this.temporalState.modo === 'q1') {
                esFiltroActivo = true;
                etiquetaBotonMaestro = `1ra Quincena ${mesCorto} ${this.temporalState.anio}`;
            } else if (this.temporalState.modo === 'q2') {
                esFiltroActivo = true;
                etiquetaBotonMaestro = `2da Quincena ${mesCorto} ${this.temporalState.anio}`;
            }

            const rangoInfo = {
                etiquetaBotonMaestro,
                esFiltroActivo,
                modo: this.temporalState.modo,
                diaSeleccionado: this.temporalState.diaSeleccionado,
                fechaNorm,
                etiqueta: etiquetaRango,
                etiquetaConteo: `${etiquetaRango} (${activeListCount} movimientos)`,
                ingresosUSD: totalIngRangoUSD,
                ingresosBs: totalIngRangoBs,
                egresosUSD: totalEgrRangoUSD,
                egresosBs: totalEgrRangoBs,
                totalUSD: (this.activeTab === 'tab1_ingresos') ? totalIngRangoUSD : totalEgrRangoUSD,
                totalBs: (this.activeTab === 'tab1_ingresos') ? totalIngRangoBs : totalEgrRangoBs,
                pctMes: (this.activeTab === 'tab1_ingresos') 
                    ? (mensual.totalIngMesUSD > 0 ? (totalIngRangoUSD / mensual.totalIngMesUSD) * 100 : 0)
                    : (mensual.totalEgrMesUSD > 0 ? (totalEgrRangoUSD / mensual.totalEgrMesUSD) * 100 : 0)
            };

            let bodyHtml = '';
            if (this.activeTab === 'tab1_ingresos') {
                bodyHtml = this.renderTab1Ingresos(ingHoy, ingMes, ingRango, mensual, diasMap, rangoInfo);
            } else if (this.activeTab === 'tab2_egresos') {
                bodyHtml = this.renderTab2Egresos(egrHoy, egrMes, egrRango, mensual, diasMap, rangoInfo);
            } else {
                bodyHtml = this.renderTab3Confrontacion(mensual, diasMap, rangoInfo, ingRango, egrRango);
            }

            root.innerHTML = `
                <div class="kf-module-wrap">
                    <!-- CABECERA EJECUTIVA -->
                    <div class="kf-exec-header">
                        <div class="kf-hdr-left">
                            <div class="kf-hdr-icon"><i class="fa-solid fa-table-columns"></i></div>
                            <div>
                                <h2 class="kf-hdr-title">Centro KPI Financiero — Ingresos, Egresos y Balance Mensual</h2>
                                <div class="kf-hdr-sub">Panadería y Pastelería Nueva Viasa, C.A. • RIF: J-31163165-8 • Tasa BCV: <strong>${fmtBs(tasa)}</strong></div>
                            </div>
                        </div>

                        <div class="kf-hdr-controls">
                            <!-- BOTÓN MAESTRO DE PERÍODO UNIFICADO -->
                            <div class="kf-period-master-wrap">
                                <button type="button" class="kf-period-nav-btn prev" onclick="ViasaKpiFinancieroEngine.navegarMesOffset(-1)" title="Mes anterior">‹</button>
                                <button type="button" class="kf-period-master-btn ${rangoInfo.esFiltroActivo ? 'active-filter' : ''}" id="kf-period-master-trigger" onclick="ViasaKpiFinancieroEngine.toggleCalendarioPopover(event)" title="Abrir calendario corporativo">
                                    <i class="fa-solid fa-calendar-days" style="color:${rangoInfo.esFiltroActivo ? '#D4AF37' : '#C88A2B'};"></i>
                                    <span id="kf-period-master-label">${rangoInfo.etiquetaBotonMaestro}</span>
                                    ${rangoInfo.esFiltroActivo ? `<span class="kf-period-clear-btn" onclick="ViasaKpiFinancieroEngine.limpiarFiltroPeriodo(event)" title="Restablecer a todo el mes">✕</span>` : `<i class="fa-solid fa-chevron-down kf-period-caret"></i>`}
                                </button>
                                <button type="button" class="kf-period-nav-btn next" onclick="ViasaKpiFinancieroEngine.navegarMesOffset(1)" title="Mes siguiente">›</button>
                            </div>

                            <button type="button" class="kf-btn-green" onclick="ViasaKpiFinancieroEngine.abrirModalRegistro('ingreso')">
                                <i class="fa-solid fa-plus"></i> Ingreso
                            </button>
                            <button type="button" class="kf-btn-red" onclick="ViasaKpiFinancieroEngine.abrirModalRegistro('egreso')">
                                <i class="fa-solid fa-minus"></i> Egreso
                            </button>
                        </div>
                    </div>

                    <!-- 3 PESTAÑAS PRINCIPALES CON CONTADORES DINÁMICOS -->
                    <div class="kf-tabs-bar">
                        <button type="button" class="kf-tab-btn ${this.activeTab === 'tab1_ingresos' ? 'active' : ''}" onclick="ViasaKpiFinancieroEngine.cambiarTab('tab1_ingresos')">
                            💰 1. Tabla KPI Ingresos y Ventas (${ingRango.length}${this.temporalState.modo !== 'mes' ? ` / ${ingMes.length}` : ''})
                        </button>
                        <button type="button" class="kf-tab-btn ${this.activeTab === 'tab2_egresos' ? 'active' : ''}" onclick="ViasaKpiFinancieroEngine.cambiarTab('tab2_egresos')">
                            📉 2. Tabla KPI Egresos y Gastos (${egrRango.length}${this.temporalState.modo !== 'mes' ? ` / ${egrMes.length}` : ''})
                        </button>
                        <button type="button" class="kf-tab-btn ${this.activeTab === 'tab3_confrontacion' ? 'active' : ''}" onclick="ViasaKpiFinancieroEngine.cambiarTab('tab3_confrontacion')">
                            ⚖️ 3. Balance Neto y Confrontación (${escHtml(rangoInfo.etiqueta)})
                        </button>
                    </div>

                    <!-- PÍLDORA / BARRA DE CONTEXTO TEMPORAL ACTIVO -->
                    

                    <!-- BARRA UNIFICADA DE EXPORTACIÓN MULTI-FORMATO E IMPRESIÓN SINCRONIZADA -->
                    ${this.renderBarraExportacionImpresion(mensual, rangoInfo)}

                    <div class="kf-tab-content">
                        ${bodyHtml}
                    </div>
                </div>
            `;

            // Montar portal del popover como hijo directo de document.body (CERO estiramiento de cabecera)
            this._montarPopoverPortal(mensual, diasMap, tasa, rangoInfo, ingRango, egrRango);
        },

        // ======================================================================
        // TAREA 5: CONSOLIDADOR DE PAQUETE DE DATOS SINCRONIZADO CON EL RANGO ACTIVO
        // ======================================================================
        async obtenerPaqueteDatosMes() {
            this.init();
            const hoy = getLocalDateStr();
            const mes = this.mesSeleccionado || getMonthStr();
            const tasa = this.getTasaBCV();

            const [allIng, allEgr] = await Promise.all([
                this.obtenerIngresosConsolidados(),
                this.obtenerEgresosConsolidados()
            ]);

            const ingMes = allIng.filter(i => i.fecha.startsWith(mes));
            const egrMes = allEgr.filter(e => e.fecha.startsWith(mes));
            const ingHoy = allIng.filter(i => i.fecha === hoy);
            const egrHoy = allEgr.filter(e => e.fecha === hoy);
            const mensual = this.construirTablaMensual(mes, ingMes, egrMes);

            // Filtrado por rango temporal activo
            let ingRango = ingMes;
            let egrRango = egrMes;
            let rangoEtiqueta = mensual.mesNombre;
            let rangoSlug = 'Mes_Completo';

            if (this.temporalState.modo === 'dia' && this.temporalState.diaSeleccionado) {
                const d = this.temporalState.diaSeleccionado;
                ingRango = ingMes.filter(i => parseFechaLocalYYYYMMDD(i.fecha)?.dia === d);
                egrRango = egrMes.filter(e => parseFechaLocalYYYYMMDD(e.fecha)?.dia === d);
                rangoEtiqueta = `Día ${String(d).padStart(2, '0')}/${String(this.temporalState.mes).padStart(2, '0')}/${this.temporalState.anio}`;
                rangoSlug = `Dia_${String(d).padStart(2, '0')}`;
            } else if (this.temporalState.modo === 'q1') {
                ingRango = ingMes.filter(i => {
                    const d = parseFechaLocalYYYYMMDD(i.fecha)?.dia;
                    return d >= 1 && d <= 15;
                });
                egrRango = egrMes.filter(e => {
                    const d = parseFechaLocalYYYYMMDD(e.fecha)?.dia;
                    return d >= 1 && d <= 15;
                });
                rangoEtiqueta = `1ra Quincena (01-15 ${nombreMesCorto(mes)})`;
                rangoSlug = '1ra_Quincena';
            } else if (this.temporalState.modo === 'q2') {
                ingRango = ingMes.filter(i => {
                    const d = parseFechaLocalYYYYMMDD(i.fecha)?.dia;
                    return d >= 16;
                });
                egrRango = egrMes.filter(e => {
                    const d = parseFechaLocalYYYYMMDD(e.fecha)?.dia;
                    return d >= 16;
                });
                rangoEtiqueta = `2da Quincena (16-${mensual.filas.length} ${nombreMesCorto(mes)})`;
                rangoSlug = '2da_Quincena';
            }

            const totalIngHoyUSD = r2(ingHoy.reduce((a, x) => a + x.montoUSD, 0));
            const totalEgrHoyUSD = r2(egrHoy.reduce((a, x) => a + x.montoUSD, 0));

            const resumenCatsIng = CATEGORIAS_INGRESO.map(cat => {
                const sub = ingRango.filter(i => i.categoriaId === cat.id);
                const sumUSD = r2(sub.reduce((a, x) => a + x.montoUSD, 0));
                const totalBase = (this.temporalState.modo === 'mes') ? mensual.totalIngMesUSD : r2(ingRango.reduce((a, x) => a + x.montoUSD, 0));
                const pct = totalBase > 0 ? r2((sumUSD / totalBase) * 100) : 0;
                const cta = getCuentaVenNif('ingreso', cat.id);
                return { ...cat, cuentaVenNif: cta.codigo, codSaint: cta.codSaint, count: sub.length, sumUSD, sumBs: r2(sumUSD * tasa), pct };
            }).sort((a, b) => b.sumUSD - a.sumUSD);

            const resumenCatsEgr = CATEGORIAS_EGRESO.map(cat => {
                const sub = egrRango.filter(e => e.categoriaId === cat.id);
                const sumUSD = r2(sub.reduce((a, x) => a + x.montoUSD, 0));
                const totalBase = (this.temporalState.modo === 'mes') ? mensual.totalEgrMesUSD : r2(egrRango.reduce((a, x) => a + x.montoUSD, 0));
                const pct = totalBase > 0 ? r2((sumUSD / totalBase) * 100) : 0;
                const cta = getCuentaVenNif('egreso', cat.id);
                return { ...cat, cuentaVenNif: cta.codigo, codSaint: cta.codSaint, count: sub.length, sumUSD, sumBs: r2(sumUSD * tasa), pct };
            }).sort((a, b) => b.sumUSD - a.sumUSD);

            const modMeta = {
                tab1_ingresos: { slug: 'Ingresos_Ventas', titulo: 'Ingresos y Ventas', tipo: 'ingreso' },
                tab2_egresos: { slug: 'Egresos_Gastos', titulo: 'Egresos y Gastos', tipo: 'egreso' },
                tab3_confrontacion: { slug: 'Balance_Neto', titulo: 'Balance Neto y Confrontación', tipo: 'balance' }
            }[this.activeTab] || { slug: 'Balance_Neto', titulo: 'Balance Neto y Confrontación', tipo: 'balance' };

            return {
                hoy,
                mes,
                mesSlug: slugMesArchivo(mes),
                rangoEtiqueta,
                rangoSlug,
                tasa,
                modMeta,
                ingMes,
                egrMes,
                ingRango,
                egrRango,
                ingHoy,
                egrHoy,
                totalIngHoyUSD,
                totalIngHoyBs: r2(totalIngHoyUSD * tasa),
                totalEgrHoyUSD,
                totalEgrHoyBs: r2(totalEgrHoyUSD * tasa),
                mensual,
                resumenCatsIng,
                resumenCatsEgr,
                sel: { ...this.kpiSeleccion }
            };
        },

        _obtenerMovimientosObjetivo(d) {
            const ingList = d.ingRango || d.ingMes || [];
            const egrList = d.egrRango || d.egrMes || [];
            if (this.activeTab === 'tab1_ingresos') {
                return ingList.map(i => ({ ...i, _tipo: 'ingreso' }));
            }
            if (this.activeTab === 'tab2_egresos') {
                return egrList.map(e => ({ ...e, _tipo: 'egreso' }));
            }
            return [
                ...ingList.map(i => ({ ...i, _tipo: 'ingreso' })),
                ...egrList.map(e => ({ ...e, _tipo: 'egreso' }))
            ].sort((a, b) => String((a?.fecha || '') + (a?.hora || '00:00')).localeCompare(String((b?.fecha || '') + (b?.hora || '00:00'))));
        },

        async exportarFormato(formato) {
            this.cerrarDropdowns();
            const fmt = String(formato || '').toLowerCase();
            const bloquesTab = this.getBloquesActivosDeTab(this.activeTab);
            const haySeleccion = bloquesTab.some(k => this.kpiSeleccion[k]);

            if (!haySeleccion) {
                window.ViasaApp?.mostrarNotificacionToast?.(
                    '⚠️ Marca al menos un bloque KPI antes de exportar la selección.',
                    'warning'
                );
                return { ok: false, reason: 'no_selection' };
            }

            const d = await this.obtenerPaqueteDatosMes();
            const etiquetaFmt = {
                excel: 'Excel (.xlsx)',
                pdf: 'PDF Corporativo (.pdf)',
                viasa_txt: 'CONTABILIDAD VIASA (.txt)',
                saint: 'SAINT (.txt)',
                profit_plus: 'PROFIT PLUS (.csv)',
                csv: 'CSV Universal (.csv)',
                json: 'Respaldo Auditado (.json)'
            }[fmt] || formato.toUpperCase();

            let resultado = null;
            if (fmt === 'excel') resultado = this._generarExcel(d);
            else if (fmt === 'pdf') resultado = this._generarPDF(d);
            else if (fmt === 'viasa_txt') resultado = this._generarTxtContableViasa(d);
            else if (fmt === 'saint') resultado = this._generarSaint(d);
            else if (fmt === 'profit_plus') resultado = this._generarProfitPlus(d);
            else if (fmt === 'csv') resultado = this._generarCSVUniversal(d);
            else if (fmt === 'json') resultado = this._generarJSONAuditado(d);
            else return { ok: false, reason: 'unknown_format' };

            window.ViasaApp?.mostrarNotificacionToast?.(
                `✅ Archivo exportado correctamente en formato ${etiquetaFmt}`,
                'success'
            );
            return resultado;
        },

        _obtenerMovimientosObjetivo(d) {
            if (this.activeTab === 'tab1_ingresos') {
                return d.ingMes.map(i => ({ ...i, _tipo: 'ingreso' }));
            }
            if (this.activeTab === 'tab2_egresos') {
                return d.egrMes.map(e => ({ ...e, _tipo: 'egreso' }));
            }
            return [
                ...d.ingMes.map(i => ({ ...i, _tipo: 'ingreso' })),
                ...d.egrMes.map(e => ({ ...e, _tipo: 'egreso' }))
            ].sort((a, b) => String((a?.fecha || '') + (a?.hora || '')).localeCompare(String((b?.fecha || '') + (b?.hora || ''))));
        },

        _generarExcel(d) {
            const filename = `VIASA_KPI_${d.modMeta.slug}_${d.mesSlug}.xlsx`;
            if (!(window.XLSX && window.XLSX.utils)) {
                return this._generarCSVUniversal(d);
            }

            const wb = window.XLSX.utils.book_new();
            const nowStr = new Date().toLocaleString('es-VE');
            const encabezadoEmpresa = [
                ['PANADERÍA Y PASTELERÍA NUEVA VIASA, C.A. • RIF: J-31163165-8'],
                [`REPORTE FINANCIERO KPI — ${d.modMeta.titulo.toUpperCase()} (${d.mensual.mesNombre})`],
                [`Tasa Oficial BCV: Bs. ${d.tasa.toFixed(2)}`, `Fecha de Emisión: ${nowStr}`, 'Estándar Contable: VEN-NIF'],
                []
            ];

            const appendAoaSheet = (name, rows, colWidths) => {
                const ws = window.XLSX.utils.aoa_to_sheet(rows);
                if (Array.isArray(colWidths)) ws['!cols'] = colWidths.map(w => ({ wch: w }));
                window.XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
            };

            // 1. Resumen KPI (Día / Mes)
            if (d.sel.resumenDia || d.sel.acumuladoMes) {
                const rowsRes = [
                    ...encabezadoEmpresa,
                    ['Indicador KPI', 'Período', 'Monto USD', 'Tasa BCV', 'Monto Bs.']
                ];
                if (this.activeTab === 'tab1_ingresos') {
                    if (d.sel.resumenDia) rowsRes.push(['Ingresos y Ventas del Día', fmtFechaVE(d.hoy), d.totalIngHoyUSD, d.tasa, d.totalIngHoyBs]);
                    if (d.sel.acumuladoMes) rowsRes.push(['Total Ingresos Acumulados del Mes', d.mensual.mesNombre, d.mensual.totalIngMesUSD, d.tasa, d.mensual.totalIngMesBs]);
                } else if (this.activeTab === 'tab2_egresos') {
                    if (d.sel.resumenDia) rowsRes.push(['Egresos y Gastos del Día', fmtFechaVE(d.hoy), d.totalEgrHoyUSD, d.tasa, d.totalEgrHoyBs]);
                    if (d.sel.acumuladoMes) rowsRes.push(['Total Egresos Acumulados del Mes', d.mensual.mesNombre, d.mensual.totalEgrMesUSD, d.tasa, d.mensual.totalEgrMesBs]);
                } else {
                    rowsRes.push(['Total Ingresos del Mes', d.mensual.mesNombre, d.mensual.totalIngMesUSD, d.tasa, d.mensual.totalIngMesBs]);
                    rowsRes.push(['Total Egresos del Mes', d.mensual.mesNombre, d.mensual.totalEgrMesUSD, d.tasa, d.mensual.totalEgrMesBs]);
                    rowsRes.push(['BALANCE NETO CONSOLIDADO (TOTALES CUADRADOS)', `${d.mensual.mesNombre} (Margen ${d.mensual.rentabilidadMesPct.toFixed(1)}%)`, d.mensual.netoMesUSD, d.tasa, d.mensual.netoMesBs]);
                }
                appendAoaSheet('Resumen_KPI', rowsRes, [44, 24, 15, 14, 18]);
            }

            // 2. Desglose por Categorías
            if (d.sel.categorias && (this.activeTab === 'tab1_ingresos' || this.activeTab === 'tab2_egresos')) {
                const cats = this.activeTab === 'tab1_ingresos' ? d.resumenCatsIng : d.resumenCatsEgr;
                const totalUSD = r2(cats.reduce((a, c) => a + c.sumUSD, 0));
                const totalBs = r2(cats.reduce((a, c) => a + c.sumBs, 0));
                const totalCnt = cats.reduce((a, c) => a + c.count, 0);
                const rowsCat = [
                    ...encabezadoEmpresa,
                    ['Categoría', 'Cuenta VEN-NIF', 'Registros', 'Monto USD', 'Tasa BCV', 'Monto Bs.', 'Participación %'],
                    ...cats.map(c => [c.label, c.cuentaVenNif, c.count, c.sumUSD, d.tasa, c.sumBs, `${c.pct.toFixed(1)}%`]),
                    ['TOTALES CUADRADOS', '—', totalCnt, totalUSD, d.tasa, totalBs, '100.0%']
                ];
                appendAoaSheet('Desglose_Categorias', rowsCat, [46, 16, 12, 14, 12, 18, 16]);
            }

            // 3. Tabla Detallada de Movimientos (Columnas separadas exactas + Totales Cuadrados)
            if (d.sel.tablaMovimientos && (this.activeTab === 'tab1_ingresos' || this.activeTab === 'tab2_egresos')) {
                const movs = this._obtenerMovimientosObjetivo(d);
                const esIng = this.activeTab === 'tab1_ingresos';
                const catMap = esIng ? CATEGORIAS_INGRESO : CATEGORIAS_EGRESO;
                const totalUSD = r2(movs.reduce((a, m) => a + m.montoUSD, 0));
                const totalBs = r2(movs.reduce((a, m) => a + m.montoBs, 0));

                const rowsMov = [
                    ...encabezadoEmpresa,
                    ['Fecha', 'Categoría', 'Concepto', 'Método/Canal', 'Monto USD', 'Tasa BCV', 'Monto Bs.'],
                    ...movs.map(m => [
                        fmtFechaVE(m.fecha),
                        catMap.find(c => c.id === m.categoriaId)?.label || m.categoriaId,
                        m.concepto,
                        m.metodoPago,
                        m.montoUSD,
                        d.tasa,
                        m.montoBs
                    ]),
                    ['TOTALES CUADRADOS', `${movs.length} registros`, 'CUADRE VERIFICADO VEN-NIF', '—', totalUSD, d.tasa, totalBs]
                ];
                appendAoaSheet(esIng ? 'Ingresos_Detalle' : 'Egresos_Detalle', rowsMov, [14, 34, 42, 24, 14, 12, 18]);
            }

            // 4. Confrontación Diaria Día 1 al 31 (Tab 3)
            if (this.activeTab === 'tab3_confrontacion' && d.sel.confrontacionDiaria) {
                const rowsDia = [
                    ...encabezadoEmpresa,
                    ['Fecha', 'Día', 'Ingresos USD', 'Ingresos Bs.', 'Egresos USD', 'Egresos Bs.', 'Balance Neto USD', 'Balance Neto Bs.', 'Margen %', 'Acumulado USD'],
                    ...d.mensual.filas.map(f => [
                        fmtFechaVE(f.fecha), f.diaSemana,
                        f.ingresosUSD, f.ingresosBs,
                        f.egresosUSD, f.egresosBs,
                        f.netoUSD, f.netoBs,
                        `${f.margenPct.toFixed(1)}%`, f.acumuladoUSD
                    ]),
                    [
                        'TOTALES CUADRADOS', d.mensual.mesNombre.toUpperCase(),
                        d.mensual.totalIngMesUSD, d.mensual.totalIngMesBs,
                        d.mensual.totalEgrMesUSD, d.mensual.totalEgrMesBs,
                        d.mensual.netoMesUSD, d.mensual.netoMesBs,
                        `${d.mensual.rentabilidadMesPct.toFixed(1)}%`, d.mensual.netoMesUSD
                    ]
                ];
                appendAoaSheet('Confrontacion_Diaria', rowsDia, [13, 13, 14, 16, 14, 16, 16, 18, 12, 16]);
            }

            window.XLSX.writeFile(wb, filename);
            return { ok: true, format: 'excel', filename, sheets: wb.SheetNames };
        },

        _generarPDF(d) {
            const filename = `VIASA_KPI_${d.modMeta.slug}_${d.mesSlug}.pdf`;
            const htmlDoc = this._construirHtmlImprimible(d, 'seleccion', filename.replace(/\.pdf$/i, ''));

            if (window.jspdf && typeof window.jspdf.jsPDF === 'function') {
                try {
                    const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
                    pdf.setFontSize(14);
                    pdf.text('PANADERIA Y PASTELERIA NUEVA VIASA, C.A.', 14, 16);
                    pdf.setFontSize(10);
                    pdf.text(`RIF: J-31163165-8 | REPORTE FINANCIERO KPI - ${d.modMeta.titulo} (${d.mensual.mesNombre})`, 14, 22);
                    pdf.text(`Tasa BCV: Bs. ${d.tasa.toFixed(2)} | Ingresos: ${fmtUSD(d.mensual.totalIngMesUSD)} | Egresos: ${fmtUSD(d.mensual.totalEgrMesUSD)} | Neto: ${fmtUSD(d.mensual.netoMesUSD)}`, 14, 29);
                    pdf.save(filename);
                    return { ok: true, format: 'pdf', filename, engine: 'jsPDF' };
                } catch (err) {
                    console.warn('[KPI PDF] Fallback a motor de impresión PDF limpio:', err);
                }
            }

            const win = typeof window.open === 'function' ? window.open('', '_blank', 'width=1024,height=800') : null;
            if (win && win.document) {
                win.document.open();
                win.document.write(htmlDoc);
                win.document.close();
                return { ok: true, format: 'pdf', filename, engine: 'print-to-pdf', htmlLength: htmlDoc.length };
            }

            // Fallback si el navegador bloquea popups: descargar versión HTML lista para Guardar como PDF
            const fallbackName = filename.replace(/\.pdf$/i, '_Imprimir_PDF.html');
            descargarBlob(htmlDoc, 'text/html;charset=utf-8;', fallbackName);
            return { ok: true, format: 'pdf', filename: fallbackName, engine: 'html-fallback', htmlLength: htmlDoc.length };
        },

        _generarTxtContableViasa(d) {
            const filename = `VIASA_${d.modMeta.slug}_${d.mesSlug}_VEN_NIF.txt`;
            const header = 'FECHA;TIPO_COMPROBANTE;CODIGO_CUENTA;DESCRIPCION;REFERENCIA;DEBE_BS;HABER_BS;MONTO_USD;TASA_BCV';
            const lineas = [header];
            const ctaCaja = MAPA_CUENTAS_VEN_NIF.contrapartida.caja_banco;
            let seq = 1;

            const agregarAsientoDoble = (fecha, tipoComp, ctaDebe, descDebe, ctaHaber, descHaber, ref, montoBs, montoUSD) => {
                const f = fmtFechaVE(fecha);
                const bs = r2(montoBs).toFixed(2);
                const usd = r2(montoUSD).toFixed(2);
                const t = r2(d.tasa).toFixed(2);
                lineas.push([f, tipoComp, ctaDebe, limpiarERP(descDebe, ';'), ref, bs, '0.00', usd, t].join(';'));
                lineas.push([f, tipoComp, ctaHaber, limpiarERP(descHaber, ';'), ref, '0.00', bs, usd, t].join(';'));
            };

            const movs = this._obtenerMovimientosObjetivo(d);
            if (this.activeTab === 'tab3_confrontacion' && d.sel.confrontacionDiaria && !d.sel.tablaMovimientos) {
                d.mensual.filas.filter(f => f.tieneMovimientos).forEach(f => {
                    if (f.ingresosUSD > 0) {
                        const ref = `KPI-ING-${String(seq++).padStart(4, '0')}`;
                        agregarAsientoDoble(f.fecha, 'ING-DIARIO', ctaCaja.codigo, `Cobro Consolidado Día ${fmtFechaVE(f.fecha)}`, '4.1.01.01', `Ingresos Consolidados Día ${fmtFechaVE(f.fecha)}`, ref, f.ingresosBs, f.ingresosUSD);
                    }
                    if (f.egresosUSD > 0) {
                        const ref = `KPI-EGR-${String(seq++).padStart(4, '0')}`;
                        agregarAsientoDoble(f.fecha, 'EGR-DIARIO', '5.1.01.01', `Egresos Consolidados Día ${fmtFechaVE(f.fecha)}`, ctaCaja.codigo, `Desembolso Caja/Banco Día ${fmtFechaVE(f.fecha)}`, ref, f.egresosBs, f.egresosUSD);
                    }
                });
            } else {
                movs.forEach(m => {
                    const cta = getCuentaVenNif(m._tipo, m.categoriaId);
                    const ref = limpiarERP(m.id || `KPI-${String(seq).padStart(4, '0')}`, ';');
                    seq++;
                    if (m._tipo === 'ingreso') {
                        agregarAsientoDoble(
                            m.fecha, 'INGRESO',
                            ctaCaja.codigo, `Caja/Banco (${m.metodoPago}) - ${m.concepto}`,
                            cta.codigo, `${cta.nombre} - ${m.concepto}`,
                            ref, m.montoBs, m.montoUSD
                        );
                    } else {
                        agregarAsientoDoble(
                            m.fecha, 'EGRESO',
                            cta.codigo, `${cta.nombre} - ${m.concepto}`,
                            ctaCaja.codigo, `Pago Caja/Banco (${m.metodoPago}) - ${m.concepto}`,
                            ref, m.montoBs, m.montoUSD
                        );
                    }
                });
            }

            const contenido = '\uFEFF' + lineas.join('\r\n') + '\r\n';
            descargarBlob(contenido, 'text/plain;charset=utf-8;', filename);
            return { ok: true, format: 'viasa_txt', filename, rows: lineas.length - 1, content: contenido };
        },

        _generarSaint(d) {
            const filename = `VIASA_${d.modMeta.slug}_${d.mesSlug}_SAINT.txt`;
            const header = 'FECHA|NRO_DOC|COD_OPERACION|CONCEPTO|MONTO_BS|MONTO_DIVISA|TASA|CENTRO_COSTO';
            const lineas = [header];
            let seq = 1;

            if (this.activeTab === 'tab3_confrontacion' && d.sel.confrontacionDiaria && !d.sel.tablaMovimientos) {
                d.mensual.filas.filter(f => f.tieneMovimientos).forEach(f => {
                    const doc = `BAL-${d.mes.replace('-', '')}-${String(f.diaNum).padStart(2, '0')}`;
                    lineas.push([
                        fmtFechaVE(f.fecha),
                        doc,
                        'BAL-NETO',
                        limpiarERP(`Balance Diario Ing:${f.ingresosUSD.toFixed(2)} Egr:${f.egresosUSD.toFixed(2)} Neto:${f.netoUSD.toFixed(2)}`, '|'),
                        r2(f.netoBs).toFixed(2),
                        r2(f.netoUSD).toFixed(2),
                        r2(d.tasa).toFixed(2),
                        'CC-TESORERIA'
                    ].join('|'));
                });
            } else {
                const movs = this._obtenerMovimientosObjetivo(d);
                movs.forEach(m => {
                    const cta = getCuentaVenNif(m._tipo, m.categoriaId);
                    const doc = limpiarERP(m.id || `DOC-${String(seq++).padStart(5, '0')}`, '|');
                    lineas.push([
                        fmtFechaVE(m.fecha),
                        doc,
                        cta.codSaint,
                        limpiarERP(`${m.concepto} [${cta.codigo}]`, '|'),
                        r2(m.montoBs).toFixed(2),
                        r2(m.montoUSD).toFixed(2),
                        r2(d.tasa).toFixed(2),
                        cta.centroCosto
                    ].join('|'));
                });
            }

            const contenido = '\uFEFF' + lineas.join('\r\n') + '\r\n';
            descargarBlob(contenido, 'text/plain;charset=utf-8;', filename);
            return { ok: true, format: 'saint', filename, rows: lineas.length - 1, content: contenido };
        },

        _generarProfitPlus(d) {
            const filename = `VIASA_${d.modMeta.slug}_${d.mesSlug}_PROFIT_PLUS.csv`;
            const header = 'Fecha_Emision,Tipo_Doc,Num_Doc,Cod_Categoria,Descripcion,Moneda,Tasa_Cambio,Monto_Base_USD,Monto_Local_BS,Sucursal';
            const lineas = [header];
            let seq = 1;

            if (this.activeTab === 'tab3_confrontacion' && d.sel.confrontacionDiaria && !d.sel.tablaMovimientos) {
                d.mensual.filas.filter(f => f.tieneMovimientos).forEach(f => {
                    lineas.push([
                        fmtFechaVE(f.fecha),
                        'BAL',
                        `PP-${d.mes.replace('-', '')}-${String(f.diaNum).padStart(2, '0')}`,
                        '1.1.01.01',
                        csvEsc(`Balance Diario ${f.diaSemana} (Ing: $${f.ingresosUSD.toFixed(2)} / Egr: $${f.egresosUSD.toFixed(2)})`),
                        'USD',
                        r2(d.tasa).toFixed(2),
                        r2(f.netoUSD).toFixed(2),
                        r2(f.netoBs).toFixed(2),
                        'SUC-01-NUEVA-VIASA'
                    ].join(','));
                });
            } else {
                const movs = this._obtenerMovimientosObjetivo(d);
                movs.forEach(m => {
                    const cta = getCuentaVenNif(m._tipo, m.categoriaId);
                    const tipoDoc = m._tipo === 'ingreso' ? 'ING' : 'EGR';
                    const numDoc = csvEsc(m.id || `PP-${String(seq++).padStart(5, '0')}`);
                    lineas.push([
                        fmtFechaVE(m.fecha),
                        tipoDoc,
                        numDoc,
                        cta.codigo,
                        csvEsc(`${m.concepto} (${m.metodoPago})`),
                        'USD',
                        r2(d.tasa).toFixed(2),
                        r2(m.montoUSD).toFixed(2),
                        r2(m.montoBs).toFixed(2),
                        'SUC-01-NUEVA-VIASA'
                    ].join(','));
                });
            }

            const contenido = '\uFEFF' + lineas.join('\r\n') + '\r\n';
            descargarBlob(contenido, 'text/csv;charset=utf-8;', filename);
            return { ok: true, format: 'profit_plus', filename, rows: lineas.length - 1, content: contenido };
        },

        _generarCSVUniversal(d) {
            const filename = `VIASA_${d.modMeta.slug}_${d.mesSlug}_UNIVERSAL.csv`;
            const lineas = [];

            if (this.activeTab === 'tab3_confrontacion') {
                lineas.push('Fecha,Dia,Ingresos_USD,Ingresos_Bs,Egresos_USD,Egresos_Bs,Saldo_Neto_USD,Saldo_Neto_Bs,Margen_Porc,Acumulado_Mes_USD');
                d.mensual.filas.forEach(f => {
                    lineas.push([
                        fmtFechaVE(f.fecha),
                        csvEsc(f.diaSemana),
                        f.ingresosUSD.toFixed(2),
                        f.ingresosBs.toFixed(2),
                        f.egresosUSD.toFixed(2),
                        f.egresosBs.toFixed(2),
                        f.netoUSD.toFixed(2),
                        f.netoBs.toFixed(2),
                        `${f.margenPct.toFixed(1)}%`,
                        f.acumuladoUSD.toFixed(2)
                    ].join(','));
                });
                lineas.push([
                    'TOTALES_CUADRADOS',
                    csvEsc(d.mensual.mesNombre),
                    d.mensual.totalIngMesUSD.toFixed(2),
                    d.mensual.totalIngMesBs.toFixed(2),
                    d.mensual.totalEgrMesUSD.toFixed(2),
                    d.mensual.totalEgrMesBs.toFixed(2),
                    d.mensual.netoMesUSD.toFixed(2),
                    d.mensual.netoMesBs.toFixed(2),
                    `${d.mensual.rentabilidadMesPct.toFixed(1)}%`,
                    d.mensual.netoMesUSD.toFixed(2)
                ].join(','));
            } else {
                const esIng = this.activeTab === 'tab1_ingresos';
                const movs = this._obtenerMovimientosObjetivo(d);
                const catMap = esIng ? CATEGORIAS_INGRESO : CATEGORIAS_EGRESO;
                lineas.push('Fecha,Categoria,Cuenta_VEN_NIF,Concepto,Metodo_Canal,Monto_USD,Tasa_BCV,Monto_Bs');
                movs.forEach(m => {
                    const cta = getCuentaVenNif(m._tipo, m.categoriaId);
                    const catNombre = catMap.find(c => c.id === m.categoriaId)?.label || m.categoriaId;
                    lineas.push([
                        fmtFechaVE(m.fecha),
                        csvEsc(catNombre),
                        cta.codigo,
                        csvEsc(m.concepto),
                        csvEsc(m.metodoPago),
                        m.montoUSD.toFixed(2),
                        d.tasa.toFixed(2),
                        m.montoBs.toFixed(2)
                    ].join(','));
                });
                const totUSD = r2(movs.reduce((a, m) => a + m.montoUSD, 0));
                const totBs = r2(movs.reduce((a, m) => a + m.montoBs, 0));
                lineas.push(['TOTALES_CUADRADOS', `${movs.length} registros`, '—', 'CUADRE VERIFICADO', '—', totUSD.toFixed(2), d.tasa.toFixed(2), totBs.toFixed(2)].join(','));
            }

            const contenido = '\uFEFF' + lineas.join('\r\n') + '\r\n';
            descargarBlob(contenido, 'text/csv;charset=utf-8;', filename);
            return { ok: true, format: 'csv', filename, rows: lineas.length - 1, content: contenido };
        },

        _generarJSONAuditado(d) {
            const filename = `VIASA_${d.modMeta.slug}_${d.mesSlug}_RESPALDO_AUDITADO.json`;
            const payload = {
                auditoria: {
                    sistema: 'VIASA System V1.5',
                    empresa: 'Panadería y Pastelería Nueva Viasa, C.A.',
                    rif: 'J-31163165-8',
                    modulo: d.modMeta.titulo,
                    tabActivo: this.activeTab,
                    mesCod: d.mes,
                    mesNombre: d.mensual.mesNombre,
                    tasaBCV: d.tasa,
                    exportadoEn: new Date().toISOString(),
                    kpisSeleccionados: d.sel
                },
                resumenFinanciero: {
                    hoy: d.sel.resumenDia ? {
                        fecha: d.hoy,
                        ingresosUSD: d.totalIngHoyUSD,
                        ingresosBs: d.totalIngHoyBs,
                        egresosUSD: d.totalEgrHoyUSD,
                        egresosBs: d.totalEgrHoyBs,
                        netoHoyUSD: r2(d.totalIngHoyUSD - d.totalEgrHoyUSD)
                    } : undefined,
                    mes: d.sel.acumuladoMes ? {
                        totalIngresosUSD: d.mensual.totalIngMesUSD,
                        totalIngresosBs: d.mensual.totalIngMesBs,
                        totalEgresosUSD: d.mensual.totalEgrMesUSD,
                        totalEgresosBs: d.mensual.totalEgrMesBs,
                        saldoNetoUSD: d.mensual.netoMesUSD,
                        saldoNetoBs: d.mensual.netoMesBs,
                        rentabilidadPct: d.mensual.rentabilidadMesPct
                    } : undefined
                },
                desgloseCategorias: d.sel.categorias ? {
                    ingresos: this.activeTab !== 'tab2_egresos' ? d.resumenCatsIng : undefined,
                    egresos: this.activeTab !== 'tab1_ingresos' ? d.resumenCatsEgr : undefined
                } : undefined,
                confrontacionDiaria: (this.activeTab === 'tab3_confrontacion' && d.sel.confrontacionDiaria) ? d.mensual.filas : undefined,
                movimientos: d.sel.tablaMovimientos ? this._obtenerMovimientosObjetivo(d).map(m => ({
                    ...m,
                    cuentaVenNif: getCuentaVenNif(m._tipo, m.categoriaId).codigo
                })) : undefined,
                planCuentasVenNif: MAPA_CUENTAS_VEN_NIF
            };

            const contenido = JSON.stringify(payload, null, 2);
            descargarBlob(contenido, 'application/json;charset=utf-8;', filename);
            return { ok: true, format: 'json', filename, content: contenido };
        },

        // ======================================================================
        // MOTOR DE IMPRESIÓN SELECTIVA Y DE INFORME EJECUTIVO COMPLETO (CARTA/A4)
        // ======================================================================
        async imprimirKpis(modo) {
            this.cerrarDropdowns();
            const esCompleto = modo === 'completo';
            if (!esCompleto) {
                const bloquesTab = this.getBloquesActivosDeTab(this.activeTab);
                if (!bloquesTab.some(k => this.kpiSeleccion[k])) {
                    window.ViasaApp?.mostrarNotificacionToast?.(
                        '⚠️ Marca al menos un bloque KPI para imprimir la selección actual.',
                        'warning'
                    );
                    return { ok: false, reason: 'no_selection' };
                }
            }

            const d = await this.obtenerPaqueteDatosMes();
            const docTitle = esCompleto
                ? `VIASA_KPI_Informe_Ejecutivo_Completo_${d.mesSlug}`
                : `VIASA_KPI_${d.modMeta.slug}_${d.mesSlug}`;
            const htmlDoc = this._construirHtmlImprimible(d, esCompleto ? 'completo' : 'seleccion', docTitle);

            const win = typeof window.open === 'function' ? window.open('', '_blank', 'width=1024,height=800') : null;
            if (!win || !win.document) {
                window.ViasaApp?.mostrarNotificacionToast?.('Permite ventanas emergentes para abrir la vista de impresión.', 'warning');
                return { ok: false, reason: 'popup_blocked', html: htmlDoc };
            }

            win.document.open();
            win.document.write(htmlDoc);
            win.document.close();
            return { ok: true, mode: esCompleto ? 'completo' : 'seleccion', title: docTitle, html: htmlDoc };
        },

        _construirHtmlImprimible(d, modo, docTitle) {
            const esCompleto = modo === 'completo';
            const sel = d.sel;
            const catIngLabel = (id) => (CATEGORIAS_INGRESO.find(c => c.id === id)?.label || id);
            const catEgrLabel = (id) => (CATEGORIAS_EGRESO.find(c => c.id === id)?.label || id);
            const fechaEmision = new Date().toLocaleString('es-VE');

            const renderBarras = (titulo, lista, colorBar) => `
                <section class="pr-section">
                    <h3 class="pr-sec-title">${escHtml(titulo)}</h3>
                    <table class="pr-table">
                        <thead>
                            <tr>
                                <th>Categoría</th>
                                <th>Cuenta VEN-NIF</th>
                                <th class="num">Registros</th>
                                <th class="num">Monto USD</th>
                                <th class="num">Monto Bs.</th>
                                <th style="width:26%;">Peso %</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${lista.map(c => `
                                <tr>
                                    <td><strong>${escHtml(c.label)}</strong></td>
                                    <td><code>${c.cuentaVenNif}</code></td>
                                    <td class="num">${c.count}</td>
                                    <td class="num"><strong>${fmtUSD(c.sumUSD)}</strong></td>
                                    <td class="num">${fmtBs(c.sumBs)}</td>
                                    <td>
                                        <div style="display:flex; align-items:center; gap:6px;">
                                            <div class="pr-bar-track"><div class="pr-bar-fill" style="width:${Math.min(100, c.pct)}%; background:${colorBar};"></div></div>
                                            <span style="font-size:10px; font-weight:800; min-width:36px; text-align:right;">${c.pct.toFixed(1)}%</span>
                                        </div>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </section>
            `;

            const renderTablaMovs = (titulo, movs, tipo) => {
                const totUSD = r2(movs.reduce((a, x) => a + x.montoUSD, 0));
                const totBs = r2(movs.reduce((a, x) => a + x.montoBs, 0));
                return `
                    <section class="pr-section">
                        <h3 class="pr-sec-title">${escHtml(titulo)} (${movs.length} registros)</h3>
                        <table class="pr-table">
                            <thead>
                                <tr>
                                    <th>Fecha</th>
                                    <th>Categoría</th>
                                    <th>VEN-NIF</th>
                                    <th>Concepto</th>
                                    <th>Método / Canal</th>
                                    <th class="num">Monto USD</th>
                                    <th class="num">Monto Bs.</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${movs.length === 0 ? `<tr><td colspan="7" style="text-align:center; padding:12px;">Sin movimientos registrados en el período.</td></tr>` : movs.map(m => {
                                    const cta = getCuentaVenNif(tipo, m.categoriaId);
                                    return `<tr>
                                        <td>${fmtFechaVE(m.fecha)}</td>
                                        <td>${escHtml(tipo === 'ingreso' ? catIngLabel(m.categoriaId) : catEgrLabel(m.categoriaId))}</td>
                                        <td><code>${cta.codigo}</code></td>
                                        <td>${escHtml(m.concepto)}</td>
                                        <td>${escHtml(m.metodoPago)}</td>
                                        <td class="num"><strong>${fmtUSD(m.montoUSD)}</strong></td>
                                        <td class="num">${fmtBs(m.montoBs)}</td>
                                    </tr>`;
                                }).join('')}
                            </tbody>
                            <tfoot>
                                <tr class="pr-total-row">
                                    <td colspan="5">TOTALES CUADRADOS — ${escHtml(titulo.toUpperCase())}</td>
                                    <td class="num">${fmtUSD(totUSD)}</td>
                                    <td class="num">${fmtBs(totBs)}</td>
                                </tr>
                            </tfoot>
                        </table>
                    </section>
                `;
            };

            const renderTablaDiaria = () => `
                <section class="pr-section">
                    <h3 class="pr-sec-title">Confrontación Diaria — ${escHtml(d.mensual.mesNombre)} (Día 01 al ${d.mensual.filas.length})</h3>
                    <table class="pr-table">
                        <thead>
                            <tr>
                                <th>Fecha / Día</th>
                                <th class="num">Ingresos ($)</th>
                                <th class="num">Ingresos (Bs.)</th>
                                <th class="num">Egresos ($)</th>
                                <th class="num">Egresos (Bs.)</th>
                                <th class="num">Saldo Neto ($)</th>
                                <th class="num">Margen %</th>
                                <th class="num">Acumulado ($)</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${d.mensual.filas.map(f => `
                                <tr>
                                    <td>${fmtFechaVE(f.fecha)} (${f.diaSemana})</td>
                                    <td class="num">${fmtUSD(f.ingresosUSD)}</td>
                                    <td class="num">${fmtBs(f.ingresosBs)}</td>
                                    <td class="num">${fmtUSD(f.egresosUSD)}</td>
                                    <td class="num">${fmtBs(f.egresosBs)}</td>
                                    <td class="num"><strong>${f.netoUSD > 0 ? '+' : ''}${fmtUSD(f.netoUSD)}</strong></td>
                                    <td class="num">${f.tieneMovimientos ? f.margenPct.toFixed(1) + '%' : '—'}</td>
                                    <td class="num">${fmtUSD(f.acumuladoUSD)}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                        <tfoot>
                            <tr class="pr-total-row">
                                <td>TOTAL CONSOLIDADO ${escHtml(d.mensual.mesNombre.toUpperCase())}</td>
                                <td class="num">${fmtUSD(d.mensual.totalIngMesUSD)}</td>
                                <td class="num">${fmtBs(d.mensual.totalIngMesBs)}</td>
                                <td class="num">${fmtUSD(d.mensual.totalEgrMesUSD)}</td>
                                <td class="num">${fmtBs(d.mensual.totalEgrMesBs)}</td>
                                <td class="num">${d.mensual.netoMesUSD >= 0 ? '+' : ''}${fmtUSD(d.mensual.netoMesUSD)}</td>
                                <td class="num">${d.mensual.rentabilidadMesPct.toFixed(1)}%</td>
                                <td class="num">${fmtUSD(d.mensual.netoMesUSD)}</td>
                            </tr>
                        </tfoot>
                    </table>
                </section>
            `;

            let seccionesHtml = '';

            if (esCompleto) {
                seccionesHtml += `
                    <div class="pr-kpi-grid">
                        <div class="pr-kpi-box">
                            <div class="pr-kpi-lbl">1. TOTAL INGRESOS DEL MES</div>
                            <div class="pr-kpi-val">${fmtUSD(d.mensual.totalIngMesUSD)}</div>
                            <div class="pr-kpi-sub">${fmtBs(d.mensual.totalIngMesBs)} • ${d.ingMes.length} registros</div>
                        </div>
                        <div class="pr-kpi-box">
                            <div class="pr-kpi-lbl">2. TOTAL EGRESOS DEL MES</div>
                            <div class="pr-kpi-val">${fmtUSD(d.mensual.totalEgrMesUSD)}</div>
                            <div class="pr-kpi-sub">${fmtBs(d.mensual.totalEgrMesBs)} • ${d.egrMes.length} salidas</div>
                        </div>
                        <div class="pr-kpi-box pr-kpi-highlight">
                            <div class="pr-kpi-lbl">3. BALANCE NETO CONSOLIDADO</div>
                            <div class="pr-kpi-val">${d.mensual.netoMesUSD >= 0 ? '+' : ''}${fmtUSD(d.mensual.netoMesUSD)}</div>
                            <div class="pr-kpi-sub">${fmtBs(d.mensual.netoMesBs)} • Rentabilidad: ${d.mensual.rentabilidadMesPct.toFixed(1)}%</div>
                        </div>
                    </div>
                `;
                seccionesHtml += renderBarras('1. KPI Ingresos — Distribución por Fuente', d.resumenCatsIng, '#111111');
                seccionesHtml += renderBarras('2. KPI Egresos — Peso Deductivo por Categoría', d.resumenCatsEgr, '#444444');
                seccionesHtml += renderTablaDiaria();
                seccionesHtml += renderTablaMovs('Detalle Auditado de Ingresos', d.ingMes, 'ingreso');
                seccionesHtml += renderTablaMovs('Detalle Auditado de Egresos', d.egrMes, 'egreso');
            } else {
                // Impresión selectiva según la pestaña activa y los checkboxes marcados
                if (this.activeTab === 'tab1_ingresos') {
                    if (sel.resumenDia || sel.acumuladoMes) {
                        seccionesHtml += `<div class="pr-kpi-grid">`;
                        if (sel.resumenDia) {
                            seccionesHtml += `<div class="pr-kpi-box"><div class="pr-kpi-lbl">INGRESOS DE HOY (${fmtFechaVE(d.hoy)})</div><div class="pr-kpi-val">${fmtUSD(d.totalIngHoyUSD)}</div><div class="pr-kpi-sub">${fmtBs(d.totalIngHoyBs)} • ${d.ingHoy.length} mov.</div></div>`;
                        }
                        if (sel.acumuladoMes) {
                            seccionesHtml += `<div class="pr-kpi-box pr-kpi-highlight"><div class="pr-kpi-lbl">ACUMULADO INGRESOS (${escHtml(d.mensual.mesNombre)})</div><div class="pr-kpi-val">${fmtUSD(d.mensual.totalIngMesUSD)}</div><div class="pr-kpi-sub">${fmtBs(d.mensual.totalIngMesBs)} • ${d.ingMes.length} mov.</div></div>`;
                        }
                        seccionesHtml += `</div>`;
                    }
                    if (sel.categorias) seccionesHtml += renderBarras('Desglose de Ingresos por Fuente', d.resumenCatsIng, '#111111');
                    if (sel.tablaMovimientos) seccionesHtml += renderTablaMovs('Tabla Detallada de Ingresos y Ventas', d.ingMes, 'ingreso');
                } else if (this.activeTab === 'tab2_egresos') {
                    if (sel.resumenDia || sel.acumuladoMes) {
                        seccionesHtml += `<div class="pr-kpi-grid">`;
                        if (sel.resumenDia) {
                            seccionesHtml += `<div class="pr-kpi-box"><div class="pr-kpi-lbl">EGRESOS DE HOY (${fmtFechaVE(d.hoy)})</div><div class="pr-kpi-val">${fmtUSD(d.totalEgrHoyUSD)}</div><div class="pr-kpi-sub">${fmtBs(d.totalEgrHoyBs)} • ${d.egrHoy.length} gastos</div></div>`;
                        }
                        if (sel.acumuladoMes) {
                            seccionesHtml += `<div class="pr-kpi-box pr-kpi-highlight"><div class="pr-kpi-lbl">ACUMULADO EGRESOS (${escHtml(d.mensual.mesNombre)})</div><div class="pr-kpi-val">${fmtUSD(d.mensual.totalEgrMesUSD)}</div><div class="pr-kpi-sub">${fmtBs(d.mensual.totalEgrMesBs)} • ${d.egrMes.length} salidas</div></div>`;
                        }
                        seccionesHtml += `</div>`;
                    }
                    if (sel.categorias) seccionesHtml += renderBarras('Desglose de Egresos por Categoría Deductiva', d.resumenCatsEgr, '#333333');
                    if (sel.tablaMovimientos) seccionesHtml += renderTablaMovs('Tabla Detallada de Egresos y Gastos', d.egrMes, 'egreso');
                } else {
                    if (sel.acumuladoMes) {
                        seccionesHtml += `
                            <div class="pr-kpi-grid">
                                <div class="pr-kpi-box"><div class="pr-kpi-lbl">TOTAL INGRESOS (${escHtml(d.mensual.mesNombre)})</div><div class="pr-kpi-val">${fmtUSD(d.mensual.totalIngMesUSD)}</div><div class="pr-kpi-sub">${fmtBs(d.mensual.totalIngMesBs)}</div></div>
                                <div class="pr-kpi-box"><div class="pr-kpi-lbl">TOTAL EGRESOS (${escHtml(d.mensual.mesNombre)})</div><div class="pr-kpi-val">${fmtUSD(d.mensual.totalEgrMesUSD)}</div><div class="pr-kpi-sub">${fmtBs(d.mensual.totalEgrMesBs)}</div></div>
                                <div class="pr-kpi-box pr-kpi-highlight"><div class="pr-kpi-lbl">BALANCE NETO DEL MES</div><div class="pr-kpi-val">${d.mensual.netoMesUSD >= 0 ? '+' : ''}${fmtUSD(d.mensual.netoMesUSD)}</div><div class="pr-kpi-sub">${fmtBs(d.mensual.netoMesBs)} • Margen ${d.mensual.rentabilidadMesPct.toFixed(1)}%</div></div>
                            </div>
                        `;
                    }
                    if (sel.confrontacionDiaria) seccionesHtml += renderTablaDiaria();
                }
            }

            return `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <title>${escHtml(docTitle)}</title>
    <style>
        @page { size: letter portrait; margin: 14mm; }
        * { box-sizing: border-box; }
        body {
            font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
            background: #FFFFFF;
            color: #111111;
            margin: 0;
            padding: 18px;
            font-size: 11px;
            line-height: 1.4;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        .pr-letterhead {
            border-bottom: 2.5px solid #111111;
            padding-bottom: 10px;
            margin-bottom: 14px;
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            gap: 12px;
        }
        .pr-lh-main { font-size: 13.5px; font-weight: 900; letter-spacing: 0.3px; color: #111111; }
        .pr-lh-sub { font-size: 11px; font-weight: 700; color: #333333; margin-top: 3px; }
        .pr-lh-meta { text-align: right; font-size: 10.5px; color: #222222; }
        .pr-kpi-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
            gap: 10px;
            margin-bottom: 14px;
            break-inside: avoid;
        }
        .pr-kpi-box {
            border: 1.5px solid #222222;
            border-radius: 6px;
            padding: 9px 11px;
            background: #FFFFFF;
        }
        .pr-kpi-highlight { background: #F5F5F5; border-width: 2px; }
        .pr-kpi-lbl { font-size: 9.5px; font-weight: 800; text-transform: uppercase; color: #333333; }
        .pr-kpi-val { font-size: 17px; font-weight: 900; color: #111111; margin: 3px 0; font-variant-numeric: tabular-nums; }
        .pr-kpi-sub { font-size: 10px; color: #333333; }
        .pr-section { margin-bottom: 16px; }
        .pr-sec-title {
            font-size: 12px;
            font-weight: 900;
            text-transform: uppercase;
            border-left: 4px solid #111111;
            padding-left: 8px;
            margin: 0 0 8px 0;
            color: #111111;
        }
        .pr-table { width: 100%; border-collapse: collapse; font-size: 10px; }
        .pr-table th, .pr-table td { border: 1px solid #333333; padding: 4px 6px; text-align: left; color: #111111; }
        .pr-table th { background: #EFEFEF; font-weight: 900; }
        .pr-table .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
        .pr-total-row td { background: #E8E8E8; font-weight: 900; border-top: 2px solid #111111; }
        .pr-bar-track { flex: 1; height: 7px; background: #E5E5E5; border: 1px solid #999999; border-radius: 3px; overflow: hidden; }
        .pr-bar-fill { height: 100%; }
        .pr-signatures {
            margin-top: 28px;
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 40px;
            break-inside: avoid;
        }
        .pr-sig-box { border-top: 1.5px solid #111111; padding-top: 6px; text-align: center; font-size: 10.5px; }
        .pr-no-print { margin-bottom: 12px; display: flex; justify-content: flex-end; gap: 8px; }
        .pr-no-print button { padding: 7px 14px; font-weight: 800; border: 1.5px solid #111111; background: #111111; color: #FFFFFF; border-radius: 6px; cursor: pointer; }
        @media print {
            body { padding: 0; }
            .pr-no-print { display: none !important; }
        }
    </style>
</head>
<body>
    <div class="pr-no-print">
        <button type="button" onclick="window.print()">🖨️ Imprimir / Guardar como PDF</button>
    </div>
    <header class="pr-letterhead">
        <div>
            <div class="pr-lh-main">PANADERÍA Y PASTELERÍA NUEVA VIASA, C.A. • RIF: J-31163165-8 • REPORTE FINANCIERO KPI</div>
            <div class="pr-lh-sub">${esCompleto ? 'INFORME EJECUTIVO COMPLETO (INGRESOS + EGRESOS + BALANCE NETO)' : `REPORTE SELECTIVO — ${escHtml(d.modMeta.titulo.toUpperCase())}`}</div>
        </div>
        <div class="pr-lh-meta">
            <div><strong>Período Auditado:</strong> ${escHtml(d.mensual.mesNombre)}</div>
            <div><strong>Tasa Oficial BCV:</strong> ${fmtBs(d.tasa)}</div>
            <div><strong>Emitido:</strong> ${escHtml(fechaEmision)}</div>
        </div>
    </header>

    ${seccionesHtml}

    <footer class="pr-signatures">
        <div class="pr-sig-box">
            <strong>Elaborado por: Administración / Contabilidad</strong><br>
            Panadería y Pastelería Nueva Viasa, C.A. • VEN-NIF
        </div>
        <div class="pr-sig-box">
            <strong>Aprobado por: Gerencia General / Dueño</strong><br>
            Firma y Sello Corporativo • RIF: J-31163165-8
        </div>
    </footer>

    <script>window.onload = function () { setTimeout(function () { window.print(); }, 180); };<\/script>
</body>
</html>`;
        },

        // Alias de retrocompatibilidad para invocaciones previas
        async exportarMesCSV() { return this.exportarFormato('csv'); },
        async exportarMesExcel() { return this.exportarFormato('excel'); },
        async imprimirReporteMensual() { return this.imprimirKpis('completo'); }
    };

    window.ViasaKpiFinancieroEngine = ViasaKpiFinancieroEngine;
})(window);
