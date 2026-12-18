/**
 * ==============================================================================
 * CASHEA VIASA - MOTOR CORPORATIVO FINANCIERO, FISCAL Y OPERATIVO (V1.5)
 * Panadería y Pastelería Nueva Viasa, C.A. • RIF: J-31163165-8
 * ==============================================================================
 * Cumplimiento Integral:
 *  1. Identidad Visual Vectorial Oficial Cashea (<CasheaLogo /> SVG 'icon' y 'full')
 *  2. Blindaje Fiscal SENIAT (100% Factura en Libro de Ventas Art. 72)
 *  3. Cuadre de Caja Mixto Cero Faltantes (Tramo 1 Inicial Mostrador + Tramo 2 CxC Cashea)
 *  4. 5 Pestañas Operativas: Flujo & Liquidez | Tráfico & Bitácora | Conciliador Anti-Fugas |
 *     Simulador Tortas/Encargos + WhatsApp | Contingencia Offline
 *  5. Cobro Integrado en POS + Widget Ejecutivo en Panel Principal
 */
(function (window) {
    'use strict';

    const STORAGE_OPS_KEY = 'viasa_cashea_v1_5_operaciones';
    const STORAGE_CFG_KEY = 'viasa_cashea_v1_5_config';

    function round2(val) {
        const n = Number(val);
        if (!isFinite(n)) return 0;
        return Math.round((n + Number.EPSILON) * 100) / 100;
    }

    function getLocalDateStr(dateObj = new Date()) {
        const y = dateObj.getFullYear();
        const m = String(dateObj.getMonth() + 1).padStart(2, '0');
        const d = String(dateObj.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function addDaysStr(baseDateStr, days) {
        try {
            const parts = String(baseDateStr || getLocalDateStr()).split('-');
            const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
            dt.setDate(dt.getDate() + Number(days || 0));
            return getLocalDateStr(dt);
        } catch (e) {
            const dt = new Date();
            dt.setDate(dt.getDate() + Number(days || 0));
            return getLocalDateStr(dt);
        }
    }

    function fmtFechaVE(dateStr) {
        if (!dateStr) return '--/--/----';
        const parts = String(dateStr).slice(0, 10).split('-');
        if (parts.length !== 3) return dateStr;
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }

    function daysDiff(dateStrA, dateStrB) {
        try {
            const a = String(dateStrA).slice(0, 10).split('-');
            const b = String(dateStrB).slice(0, 10).split('-');
            const dtA = new Date(Number(a[0]), Number(a[1]) - 1, Number(a[2]));
            const dtB = new Date(Number(b[0]), Number(b[1]) - 1, Number(b[2]));
            return Math.floor((dtB.getTime() - dtA.getTime()) / (1000 * 60 * 60 * 24));
        } catch (e) {
            return 0;
        }
    }

    function fmtUSD(val) {
        return `$${round2(val).toFixed(2)}`;
    }

    function fmtBs(val) {
        const n = round2(val);
        return `Bs. ${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }

    function escHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // ==========================================================================
    // COMPONENTE REUTILIZABLE VECTORIAL OFICIAL: <CasheaLogo />
    // ==========================================================================
    function CasheaLogo(variant = 'icon', options = {}) {
        const size = Number(options.size) || (variant === 'full' ? 32 : 24);
        const theme = options.theme || 'light'; // 'light' | 'dark' | 'yellow'

        // Anillo geométrico "C" abierto exactamente en el cuadrante superior derecho (270°)
        // Centro (50, 50), radio 27, trazo grueso 15, arco desde ángulo 0° (3 en punto)
        // en sentido horario hasta 270° (12 en punto) => abertura limpia en cuadrante sup-derecho
        const cArcPath = 'M 77 50 A 27 27 0 1 1 50 23';

        if (variant === 'full') {
            const textColor = theme === 'dark' ? '#FFFFFF' : '#111111';
            const boxStroke = theme === 'dark' ? 'rgba(255,240,0,0.45)' : '#111111';
            const fontSize = Math.round(size * 0.78);
            return `
                <span class="cashea-logo-full" style="display:inline-flex; align-items:center; gap:${Math.round(size * 0.32)}px; vertical-align:middle; line-height:1;">
                    <svg width="${size}" height="${size}" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Cashea Logo" style="flex-shrink:0; display:block;">
                        <rect x="3" y="3" width="94" height="94" rx="22" fill="#111111" stroke="${boxStroke}" stroke-width="3"/>
                        <path d="${cArcPath}" stroke="#FFFFFF" stroke-width="16" stroke-linecap="butt" fill="none"/>
                    </svg>
                    <span style="font-family:'Inter','Segoe UI',system-ui,sans-serif; font-weight:900; font-size:${fontSize}px; letter-spacing:-0.04em; color:${textColor}; line-height:1;">cashea<span style="color:${theme === 'dark' ? '#FFF000' : '#111111'};">.</span></span>
                </span>
            `;
        }

        // Variante Isotipo Oficial ('icon'): Cuadrado redondeado #FFF000, borde 1.5px #111111, C geométrica #111111
        return `
            <svg class="cashea-logo-icon" width="${size}" height="${size}" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Cashea" style="flex-shrink:0; display:inline-block; vertical-align:middle;">
                <rect x="4" y="4" width="92" height="92" rx="22" fill="#FFF000" stroke="#111111" stroke-width="6"/>
                <path d="${cArcPath}" stroke="#111111" stroke-width="16" stroke-linecap="butt" fill="none"/>
            </svg>
        `;
    }

    const INSTRUMENTOS_INICIAL = [
        { id: 'pago_pos', label: 'Punto de Venta (Bs.)' },
        { id: 'pago_movil', label: 'Pago Móvil (Bs.)' },
        { id: 'pago_efectivo_bs', label: 'Efectivo Bolívares (Bs.)' },
        { id: 'pago_efectivo_usd', label: 'Efectivo Divisas ($ USD)' },
        { id: 'pago_zelle', label: 'Zelle ($ USD)' }
    ];

    function buildSeedOperaciones(tasaBCV) {
        const hoy = getLocalDateStr();
        const hace1Dia = addDaysStr(hoy, -1);
        const hace2Dias = addDaysStr(hoy, -2);
        const hace6Dias = addDaysStr(hoy, -6);
        const hace8Dias = addDaysStr(hoy, -8);

        const mkOp = (cfg) => {
            const comPorc = cfg.comisionPorc ?? 6.0;
            const saldo = round2(cfg.totalFacturadoUSD - cfg.inicialUSD);
            const comUSD = round2(saldo * (comPorc / 100));
            const netoUSD = round2(saldo - comUSD);
            return {
                ...cfg,
                saldoFinanciadoUSD: saldo,
                comisionPorc: comPorc,
                comisionUSD: comUSD,
                netoARecibirUSD: netoUSD,
                tasaBCV: cfg.tasaBCV || tasaBCV,
                fechaEstimadaLiquidacion: cfg.fechaEstimadaLiquidacion || addDaysStr(cfg.fecha, 3)
            };
        };

        return [
            mkOp({
                id: 'CSH-OP-1001',
                numeroFactura: '0001051',
                numeroControl: '00-001051',
                fecha: hoy,
                hora: '09:15',
                fechaISO: `${hoy}T09:15:00`,
                clienteNombre: 'María Elena Rojas',
                clienteCedula: 'V-18.452.910',
                productosResumen: '1x Pieza de Jamón Ahumado Plumrose (4.5kg)',
                categoriaPrincipal: 'Charcutería',
                codigoOrdenCashea: 'CSH-849201',
                totalFacturadoUSD: 90.00,
                subtotalExentoUSD: 0.00,
                baseImponibleUSD: 77.59,
                ivaUSD: 12.41,
                inicialUSD: 36.00,
                nivelInicial: 'Nivel 3+ (40%)',
                instrumentoInicial: 'Punto de Venta (Bs.)',
                metodoInicialId: 'pago_pos',
                cajero: 'DESARROLLADOR (Master Senior)',
                estado: 'en_transito',
                fechaLiquidacionReal: null,
                referenciaBancaria: null,
                montoRealTransferidoUSD: null,
                origen: 'POS'
            }),
            mkOp({
                id: 'CSH-OP-1002',
                numeroFactura: '0001052',
                numeroControl: '00-001052',
                fecha: hoy,
                hora: '11:40',
                fechaISO: `${hoy}T11:40:00`,
                clienteNombre: 'Carlos Alberto Figueroa',
                clienteCedula: 'V-14.920.331',
                productosResumen: '1x Torta 3 Leches Especial (2kg) + 2x Pan Campesino',
                categoriaPrincipal: 'Pastelería',
                codigoOrdenCashea: 'CSH-849344',
                totalFacturadoUSD: 68.00,
                subtotalExentoUSD: 2.00,
                baseImponibleUSD: 56.90,
                ivaUSD: 9.10,
                inicialUSD: 34.00,
                nivelInicial: 'Nivel 2 (50%)',
                instrumentoInicial: 'Pago Móvil (Bs.)',
                metodoInicialId: 'pago_movil',
                cajero: 'DESARROLLADOR (Master Senior)',
                estado: 'en_transito',
                fechaLiquidacionReal: null,
                referenciaBancaria: null,
                montoRealTransferidoUSD: null,
                origen: 'POS'
            }),
            mkOp({
                id: 'CSH-OP-1003',
                numeroFactura: '0001048',
                numeroControl: '00-001048',
                fecha: hace1Dia,
                hora: '14:20',
                fechaISO: `${hace1Dia}T14:20:00`,
                clienteNombre: 'Andrea Carolina Méndez',
                clienteCedula: 'V-21.033.814',
                productosResumen: 'Combo Familiar Panadería + 1kg Queso Paisa + Café',
                categoriaPrincipal: 'Panadería',
                codigoOrdenCashea: 'CSH-847118',
                totalFacturadoUSD: 55.00,
                subtotalExentoUSD: 25.00,
                baseImponibleUSD: 25.86,
                ivaUSD: 4.14,
                inicialUSD: 22.00,
                nivelInicial: 'Nivel 3+ (40%)',
                instrumentoInicial: 'Efectivo Divisas ($ USD)',
                metodoInicialId: 'pago_efectivo_usd',
                cajero: 'Anaís Bolívar (Cajera)',
                estado: 'en_transito',
                fechaLiquidacionReal: null,
                referenciaBancaria: null,
                montoRealTransferidoUSD: null,
                origen: 'POS'
            }),
            mkOp({
                id: 'CSH-OP-1004',
                numeroFactura: '0001045',
                numeroControl: '00-001045',
                fecha: hace2Dias,
                hora: '17:05',
                fechaISO: `${hace2Dias}T17:05:00`,
                clienteNombre: 'José Gregorio Salazar',
                clienteCedula: 'V-12.774.205',
                productosResumen: 'Caja Víveres Gourmet + 2x Pan de Jamón Artesanal',
                categoriaPrincipal: 'Víveres',
                codigoOrdenCashea: 'CSH-845990',
                totalFacturadoUSD: 80.00,
                subtotalExentoUSD: 20.00,
                baseImponibleUSD: 51.72,
                ivaUSD: 8.28,
                inicialUSD: 48.00,
                nivelInicial: 'Nivel 1 (60%)',
                instrumentoInicial: 'Punto de Venta (Bs.)',
                metodoInicialId: 'pago_pos',
                cajero: 'Anaís Bolívar (Cajera)',
                estado: 'en_transito',
                fechaLiquidacionReal: null,
                referenciaBancaria: null,
                montoRealTransferidoUSD: null,
                origen: 'POS'
            }),
            mkOp({
                id: 'CSH-OP-1005',
                numeroFactura: '0001039',
                numeroControl: '00-001039',
                fecha: hace6Dias,
                hora: '16:10',
                fechaISO: `${hace6Dias}T16:10:00`,
                clienteNombre: 'Luisa Fernanda Paredes',
                clienteCedula: 'V-16.340.512',
                productosResumen: '1x Pieza Queso Amarillo Holandés + Bandeja Tequeños',
                categoriaPrincipal: 'Charcutería',
                codigoOrdenCashea: 'CSH-841022',
                totalFacturadoUSD: 74.00,
                subtotalExentoUSD: 0.00,
                baseImponibleUSD: 63.79,
                ivaUSD: 10.21,
                inicialUSD: 29.60,
                nivelInicial: 'Nivel 3+ (40%)',
                instrumentoInicial: 'Pago Móvil (Bs.)',
                metodoInicialId: 'pago_movil',
                cajero: 'DESARROLLADOR (Master Senior)',
                estado: 'en_transito', // > 5 días -> disparará alerta de Liquidación Vencida
                fechaLiquidacionReal: null,
                referenciaBancaria: null,
                montoRealTransferidoUSD: null,
                origen: 'POS'
            }),
            mkOp({
                id: 'CSH-OP-1000',
                numeroFactura: '0001031',
                numeroControl: '00-001031',
                fecha: hace8Dias,
                hora: '10:50',
                fechaISO: `${hace8Dias}T10:50:00`,
                clienteNombre: 'Rafael Antonio Guzmán',
                clienteCedula: 'V-11.204.889',
                productosResumen: '2x Tortas de Chocolate Premium + Combo Cafetín',
                categoriaPrincipal: 'Pastelería',
                codigoOrdenCashea: 'CSH-838510',
                totalFacturadoUSD: 110.00,
                subtotalExentoUSD: 0.00,
                baseImponibleUSD: 94.83,
                ivaUSD: 15.17,
                inicialUSD: 44.00,
                nivelInicial: 'Nivel 3+ (40%)',
                instrumentoInicial: 'Punto de Venta (Bs.)',
                metodoInicialId: 'pago_pos',
                cajero: 'DESARROLLADOR (Master Senior)',
                estado: 'liquidado',
                fechaLiquidacionReal: addDaysStr(hace8Dias, 3),
                referenciaBancaria: 'BNC-2026-9948120',
                montoRealTransferidoUSD: 62.04,
                origen: 'POS'
            })
        ];
    }

    const ViasaCasheaEngine = {
        initialized: false,
        operaciones: [],
        config: {
            comisionPorcentaje: 6.0,
            diasLiquidacion: 3,
            diasVencimientoAlerta: 5
        },
        activeTab: 'tab1_flujo',
        filtros: {
            desde: '',
            hasta: '',
            estado: 'todos',
            cajero: 'todos',
            busqueda: ''
        },
        seleccionConciliacion: new Set(),
        simulador: {
            producto: 'Torta de Cumpleaños Artesanal',
            precioUSD: 65.00,
            nivel: '40', // '60', '50', '40', 'custom'
            inicialCustomPorc: 20
        },

        renderLogo: CasheaLogo,

        getTasaBCV() {
            return Number(window.ViasaApp?.tasaBCV) || 915.75;
        },

        init() {
            if (this.initialized) return;
            this.cargarEstado();
            this.initialized = true;
            this.actualizarBadgesYDashboard();
            this.sincronizarConLibroVentasSENIAT();
        },

        cargarEstado() {
            try {
                const rawCfg = localStorage.getItem(STORAGE_CFG_KEY);
                if (rawCfg) {
                    const parsedCfg = JSON.parse(rawCfg);
                    this.config = { ...this.config, ...parsedCfg };
                }
            } catch (e) {}

            try {
                const rawOps = localStorage.getItem(STORAGE_OPS_KEY);
                if (rawOps) {
                    const parsedOps = JSON.parse(rawOps);
                    if (Array.isArray(parsedOps) && parsedOps.length > 0) {
                        this.operaciones = parsedOps;
                        return;
                    }
                }
            } catch (e) {}

            // Semillas realistas iniciales
            this.operaciones = buildSeedOperaciones(this.getTasaBCV());
            this.guardarEstado();
        },

        guardarEstado() {
            try {
                localStorage.setItem(STORAGE_CFG_KEY, JSON.stringify(this.config));
                localStorage.setItem(STORAGE_OPS_KEY, JSON.stringify(this.operaciones));
                if (window.ViasaStorage && typeof window.ViasaStorage.guardarColeccion === 'function') {
                    window.ViasaStorage.guardarColeccion('cashea_operaciones', this.operaciones).catch(() => {});
                }
            } catch (e) {
                console.warn('[CASHEA VIASA] Advertencia al guardar en localStorage:', e);
            }
        },

        esVencida(op) {
            if (!op || op.estado === 'liquidado') return false;
            const hoy = getLocalDateStr();
            const dias = daysDiff(op.fecha, hoy);
            return dias >= (Number(this.config.diasVencimientoAlerta) || 5);
        },

        getEstadoVisual(op) {
            if (!op) return 'en_transito';
            if (op.estado === 'liquidado') return 'liquidado';
            if (this.esVencida(op)) return 'vencida';
            return 'en_transito';
        },

        actualizarComisionGlobal(nuevoPorc) {
            const p = Math.max(0, Math.min(35, round2(nuevoPorc)));
            this.config.comisionPorcentaje = p;
            // Recalcular proyección de comisiones en órdenes aún en tránsito
            this.operaciones.forEach(op => {
                if (op.estado !== 'liquidado') {
                    op.comisionPorc = p;
                    op.comisionUSD = round2(op.saldoFinanciadoUSD * (p / 100));
                    op.netoARecibirUSD = round2(op.saldoFinanciadoUSD - op.comisionUSD);
                }
            });
            this.guardarEstado();
            this.actualizarBadgesYDashboard();
            this.render();
            if (window.ViasaApp?.mostrarNotificacionToast) {
                window.ViasaApp.mostrarNotificacionToast(`Comisión comercial Cashea actualizada a ${p.toFixed(1)}%`, 'info');
            }
        },

        // ======================================================================
        // MÉTRICAS CONSOLIDADAS (HOY, MES, GLOBAL, PRÓXIMA LIQUIDACIÓN)
        // ======================================================================
        calcularMetricas() {
            const hoy = getLocalDateStr();
            const mesPrefijo = hoy.slice(0, 7);
            const tasaBCV = this.getTasaBCV();

            const opsHoy = this.operaciones.filter(o => String(o?.fecha || '').startsWith(hoy));
            const opsMes = this.operaciones.filter(o => String(o?.fecha || '').startsWith(mesPrefijo));
            const opsTransito = this.operaciones.filter(o => o?.estado !== 'liquidado');
            const opsLiquidadas = this.operaciones.filter(o => o?.estado === 'liquidado');
            const opsVencidas = opsTransito.filter(o => this.esVencida(o));

            const sum = (arr, key) => round2(arr.reduce((acc, item) => acc + (Number(item?.[key]) || 0), 0));

            const facturadoHoyUSD = sum(opsHoy, 'totalFacturadoUSD');
            const inicialesHoyUSD = sum(opsHoy, 'inicialUSD');
            const transitoHoyUSD = sum(opsHoy, 'saldoFinanciadoUSD');

            const facturadoMesUSD = sum(opsMes, 'totalFacturadoUSD');
            const facturadoTotalUSD = sum(this.operaciones, 'totalFacturadoUSD');
            const inicialesTotalUSD = sum(this.operaciones, 'inicialUSD');
            const transitoTotalUSD = sum(opsTransito, 'saldoFinanciadoUSD');
            const transitoNetoUSD = sum(opsTransito, 'netoARecibirUSD');

            const liquidadoNetoUSD = round2(opsLiquidadas.reduce((acc, o) => acc + (Number(o?.montoRealTransferidoUSD ?? o?.netoARecibirUSD) || 0), 0));
            const comisionesTotalUSD = sum(this.operaciones, 'comisionUSD');
            const comisionesLiquidadasUSD = sum(opsLiquidadas, 'comisionUSD');

            // Próxima liquidación estimada (agrupada por fechaEstimadaLiquidacion)
            const mapaLiquidaciones = {};
            opsTransito.forEach(op => {
                const fEst = op.fechaEstimadaLiquidacion || addDaysStr(op.fecha, this.config.diasLiquidacion || 3);
                if (!mapaLiquidaciones[fEst]) {
                    mapaLiquidaciones[fEst] = {
                        fecha: fEst,
                        ops: 0,
                        brutoUSD: 0,
                        comisionUSD: 0,
                        netoUSD: 0,
                        vencida: daysDiff(fEst, hoy) > 0
                    };
                }
                mapaLiquidaciones[fEst].ops += 1;
                mapaLiquidaciones[fEst].brutoUSD = round2(mapaLiquidaciones[fEst].brutoUSD + (Number(op.saldoFinanciadoUSD) || 0));
                mapaLiquidaciones[fEst].comisionUSD = round2(mapaLiquidaciones[fEst].comisionUSD + (Number(op.comisionUSD) || 0));
                mapaLiquidaciones[fEst].netoUSD = round2(mapaLiquidaciones[fEst].netoUSD + (Number(op.netoARecibirUSD) || 0));
            });

            const calendarioLiquidaciones = Object.values(mapaLiquidaciones).sort((a, b) => a.fecha.localeCompare(b.fecha));
            const proximaLiq = calendarioLiquidaciones.find(c => c.fecha >= hoy) || calendarioLiquidaciones[0] || null;

            // Ticket Promedio Cashea vs Tradicional
            const ticketPromedioCashea = this.operaciones.length > 0
                ? round2(facturadoTotalUSD / this.operaciones.length)
                : 0;

            let ticketPromedioTradicional = 18.50;
            try {
                const ventasBase = window.ViasaDatabase?.ventas || [];
                const tradicionales = ventasBase.filter(v => !(v.pagos || []).some(p => p.metodoId === 'pago_cashea_financiado'));
                if (tradicionales.length > 0) {
                    const totTrad = tradicionales.reduce((a, v) => a + (Number(v.totalUSD) || 0), 0);
                    ticketPromedioTradicional = round2(totTrad / tradicionales.length);
                }
            } catch (e) {}

            // Mix de Categorías
            const categoriasMap = {};
            this.operaciones.forEach(op => {
                const cat = op.categoriaPrincipal || 'Panadería';
                if (!categoriasMap[cat]) categoriasMap[cat] = { categoria: cat, totalUSD: 0, ops: 0 };
                categoriasMap[cat].totalUSD = round2(categoriasMap[cat].totalUSD + (Number(op.totalFacturadoUSD) || 0));
                categoriasMap[cat].ops += 1;
            });
            const mixCategorias = Object.values(categoriasMap).sort((a, b) => b.totalUSD - a.totalUSD);

            return {
                tasaBCV,
                hoy,
                opsHoyCount: opsHoy.length,
                facturadoHoyUSD,
                facturadoHoyBs: round2(facturadoHoyUSD * tasaBCV),
                inicialesHoyUSD,
                inicialesHoyBs: round2(inicialesHoyUSD * tasaBCV),
                transitoHoyUSD,
                facturadoMesUSD,
                facturadoMesBs: round2(facturadoMesUSD * tasaBCV),
                facturadoTotalUSD,
                inicialesTotalUSD,
                transitoTotalUSD,
                transitoTotalBs: round2(transitoTotalUSD * tasaBCV),
                transitoNetoUSD,
                transitoCount: opsTransito.length,
                vencidasCount: opsVencidas.length,
                liquidadoNetoUSD,
                liquidadoNetoBs: round2(liquidadoNetoUSD * tasaBCV),
                comisionesTotalUSD,
                comisionesLiquidadasUSD,
                calendarioLiquidaciones,
                proximaLiq,
                ticketPromedioCashea,
                ticketPromedioTradicional,
                mixCategorias
            };
        },

        // ======================================================================
        // SINCRONIZACIÓN AUTOMÁTICA CON DASHBOARD, SIDEBAR, CAJA Y SENIAT
        // ======================================================================
        actualizarBadgesYDashboard() {
            const m = this.calcularMetricas();

            // 1. Badge lateral izquierdo (Operaciones En Tránsito)
            const navBadge = document.getElementById('badge-cashea-transito');
            if (navBadge) {
                navBadge.textContent = m.transitoCount > 0 ? `${m.transitoCount} Tránsito` : 'Al día';
                navBadge.title = `${m.transitoCount} operaciones Cashea en tránsito (${fmtUSD(m.transitoTotalUSD)})`;
            }

            // 2. Widget Ejecutivo Permanente en el Panel Principal ("FLUJO CASHEA VIASA")
            const elFactUsd = document.getElementById('dash-cashea-facturado-usd');
            const elFactBs = document.getElementById('dash-cashea-facturado-bs');
            const elOpsBadge = document.getElementById('dash-cashea-ops-hoy');
            const elInicialHoy = document.getElementById('dash-cashea-iniciales-hoy');
            const elTransito = document.getElementById('dash-cashea-transito');
            const elProxLiq = document.getElementById('dash-cashea-prox-liq');

            if (elFactUsd) elFactUsd.textContent = fmtUSD(m.facturadoHoyUSD);
            if (elFactBs) elFactBs.textContent = fmtBs(m.facturadoHoyBs);
            if (elOpsBadge) elOpsBadge.textContent = `${m.opsHoyCount} ${m.opsHoyCount === 1 ? 'op hoy' : 'ops hoy'}`;
            if (elInicialHoy) elInicialHoy.textContent = fmtUSD(m.inicialesHoyUSD);
            if (elTransito) elTransito.textContent = fmtUSD(m.transitoTotalUSD);
            if (elProxLiq) {
                if (m.proximaLiq) {
                    elProxLiq.textContent = `${fmtFechaVE(m.proximaLiq.fecha)} • ${fmtUSD(m.proximaLiq.netoUSD)} neto`;
                } else {
                    elProxLiq.textContent = 'Sin liquidaciones pendientes';
                }
            }
        },

        sincronizarConLibroVentasSENIAT() {
            try {
                const eng = window.ViasaContabilidadEngine;
                if (!eng) return;
                if (typeof eng.init === 'function' && !eng.initialized) eng.init();
                if (!Array.isArray(eng.libroVentas)) return;

                let added = false;
                this.operaciones.forEach(op => {
                    const lvId = `LV-CSH-${op.id}`;
                    const existe = eng.libroVentas.some(lv => lv.id === lvId || lv.numFactura === op.numeroFactura);
                    if (!existe) {
                        eng.libroVentas.unshift({
                            id: lvId,
                            fecha: op.fecha,
                            rifCedula: op.clienteCedula || 'V-00000000',
                            razonSocial: `${op.clienteNombre || 'Consumidor Final'} [CASHEA ${op.codigoOrdenCashea}]`,
                            tipoContribuyente: 'No Contribuyente / Consumidor Final',
                            numReporteZ: 'POS-CSH',
                            serialMaquinaFiscal: 'Z1B8045912',
                            numFactura: op.numeroFactura,
                            numControl: op.numeroControl,
                            notaDebitoCredito: '-',
                            tasaBCV: Number(op.tasaBCV) || this.getTasaBCV(),
                            ventasExentasUSD: round2(op.subtotalExentoUSD || 0),
                            baseImponible16USD: round2(op.baseImponibleUSD || 0),
                            baseImponible8USD: 0.00,
                            alicuotaPorc: 16,
                            ivaCausadoUSD: round2(op.ivaUSD || 0),
                            ivaRetenidoPorClienteUSD: 0.00,
                            baseIGTFDivisasUSD: op.metodoInicialId === 'pago_efectivo_usd' ? round2(op.inicialUSD) : 0.00,
                            igtfPercibidoUSD: op.metodoInicialId === 'pago_efectivo_usd' ? round2(op.inicialUSD * 0.03) : 0.00,
                            totalVentasConIVAUSD: round2(op.totalFacturadoUSD)
                        });
                        added = true;
                    }
                });
                if (added && typeof eng.guardarEstado === 'function') {
                    eng.guardarEstado();
                }
            } catch (e) {
                console.warn('[CASHEA VIASA] Advertencia sincronizando Libro de Ventas SENIAT:', e);
            }
        },

        // Resumen de Cashea para Caja y Arqueo (Blindaje Cero Falsos Faltantes)
        obtenerResumenParaCaja(fechaStr = getLocalDateStr()) {
            const opsDia = this.operaciones.filter(o => String(o?.fecha || '').startsWith(fechaStr));
            let totalFacturadoUSD = 0;
            let inicialesUSD = 0;
            let saldoFinanciadoUSD = 0;
            const inicialesPorMetodo = {
                pago_efectivo_usd: 0,
                pago_efectivo_bs: 0,
                pago_pos: 0,
                pago_movil: 0,
                pago_zelle: 0
            };

            opsDia.forEach(op => {
                totalFacturadoUSD = round2(totalFacturadoUSD + (Number(op.totalFacturadoUSD) || 0));
                inicialesUSD = round2(inicialesUSD + (Number(op.inicialUSD) || 0));
                saldoFinanciadoUSD = round2(saldoFinanciadoUSD + (Number(op.saldoFinanciadoUSD) || 0));
                const mId = op.metodoInicialId || 'pago_pos';
                if (typeof inicialesPorMetodo[mId] === 'number') {
                    inicialesPorMetodo[mId] = round2(inicialesPorMetodo[mId] + (Number(op.inicialUSD) || 0));
                }
            });

            return {
                count: opsDia.length,
                operaciones: opsDia,
                totalFacturadoUSD,
                inicialesUSD,
                saldoFinanciadoUSD,
                inicialesPorMetodo
            };
        },

        // ======================================================================
        // REGISTRO UNIFICADO (POS O CONTINGENCIA OFFLINE) -> 4 VÍAS
        // ======================================================================
        async registrarOperacionCompleta(payload) {
            const tasaBCV = this.getTasaBCV();
            const now = new Date();
            const fecha = payload.fecha || getLocalDateStr(now);
            const hora = payload.hora || `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

            const totalFacturadoUSD = round2(payload.totalFacturadoUSD);
            const inicialUSD = round2(Math.min(totalFacturadoUSD, Math.max(0, Number(payload.inicialUSD) || 0)));
            const saldoFinanciadoUSD = round2(totalFacturadoUSD - inicialUSD);
            const comPorc = round2(this.config.comisionPorcentaje ?? 6.0);
            const comisionUSD = round2(saldoFinanciadoUSD * (comPorc / 100));
            const netoARecibirUSD = round2(saldoFinanciadoUSD - comisionUSD);

            // Correlativo fiscal oficial
            let numFactura = payload.numeroFactura;
            let numControl = payload.numeroControl;
            if (!numFactura) {
                const corr = (window.ViasaStorage?.getItem ? Number(window.ViasaStorage.getItem('numero_control_correlativo', 1052)) : 1052) + 1;
                if (window.ViasaStorage?.setItem) window.ViasaStorage.setItem('numero_control_correlativo', corr);
                numFactura = String(corr).padStart(7, '0');
                numControl = `00-${String(corr).padStart(6, '0')}`;
            }

            const instObj = INSTRUMENTOS_INICIAL.find(i => i.id === payload.metodoInicialId) || INSTRUMENTOS_INICIAL[0];
            const user = window.ViasaAuth?.getCurrentUser?.() || window.ViasaApp?.currentUser;
            const cajeroNombre = payload.cajero || user?.nombreCompleto || 'Cajero Principal';

            const op = {
                id: 'CSH-' + Date.now(),
                numeroFactura: numFactura,
                numeroControl: numControl,
                fecha,
                hora,
                fechaISO: now.toISOString(),
                clienteNombre: (payload.clienteNombre || 'Consumidor Final').trim(),
                clienteCedula: (payload.clienteCedula || 'V-00000000').trim(),
                productosResumen: (payload.productosResumen || 'Consumo Mostrador Cashea').trim(),
                categoriaPrincipal: payload.categoriaPrincipal || 'Panadería',
                codigoOrdenCashea: String(payload.codigoOrdenCashea || '').trim().toUpperCase(),
                totalFacturadoUSD,
                subtotalExentoUSD: round2(payload.subtotalExentoUSD || 0),
                baseImponibleUSD: round2(payload.baseImponibleUSD || 0),
                ivaUSD: round2(payload.ivaUSD || 0),
                inicialUSD,
                nivelInicial: payload.nivelInicial || `${Math.round((inicialUSD / (totalFacturadoUSD || 1)) * 100)}% Inicial`,
                instrumentoInicial: instObj.label,
                metodoInicialId: instObj.id,
                saldoFinanciadoUSD,
                comisionPorc: comPorc,
                comisionUSD,
                netoARecibirUSD,
                tasaBCV,
                cajero: cajeroNombre,
                estado: 'en_transito',
                fechaEstimadaLiquidacion: addDaysStr(fecha, this.config.diasLiquidacion || 3),
                fechaLiquidacionReal: null,
                referenciaBancaria: null,
                montoRealTransferidoUSD: null,
                origen: payload.origen || 'POS'
            };

            // 1. Guardar en CASHEA VIASA
            this.operaciones.unshift(op);
            this.guardarEstado();

            // 2. Registrar Factura 100% Fiscal + Pago Mixto (2 Tramos) en Ventas & Caja y Arqueo
            const pagosMixtos = [];
            if (inicialUSD > 0) {
                pagosMixtos.push({
                    metodoId: instObj.id,
                    nombre: `Inicial Cashea (${instObj.label})`,
                    montoUSD: inicialUSD,
                    montoBs: round2(inicialUSD * tasaBCV),
                    referencia: `INI-${op.codigoOrdenCashea}`
                });
            }
            if (saldoFinanciadoUSD > 0) {
                pagosMixtos.push({
                    metodoId: 'pago_cashea_financiado',
                    nombre: 'Ventas Respaldadas por Cashea (Por Liquidar)',
                    montoUSD: saldoFinanciadoUSD,
                    montoBs: round2(saldoFinanciadoUSD * tasaBCV),
                    referencia: op.codigoOrdenCashea
                });
            }

            const ventaFiscal = {
                id: 'VTA-CSH-' + Date.now(),
                numeroFactura: op.numeroFactura,
                numeroControl: op.numeroControl,
                fecha: op.fechaISO,
                cliente: {
                    nombre: op.clienteNombre,
                    rif: op.clienteCedula,
                    telefono: ''
                },
                items: Array.isArray(payload.items) ? payload.items : [{
                    id: 'CSH-ITEM',
                    nombre: op.productosResumen,
                    cantidad: 1,
                    precioUSD: totalFacturadoUSD,
                    exentoIVA: op.ivaUSD === 0
                }],
                subtotalExentoUSD: op.subtotalExentoUSD,
                subtotalGravadoUSD: op.baseImponibleUSD,
                ivaUSD: op.ivaUSD,
                totalUSD: totalFacturadoUSD,
                subtotalExentoBs: round2(op.subtotalExentoUSD * tasaBCV),
                subtotalGravadoBs: round2(op.baseImponibleUSD * tasaBCV),
                ivaBs: round2(op.ivaUSD * tasaBCV),
                totalBs: round2(totalFacturadoUSD * tasaBCV),
                tasaBCV,
                pagos: pagosMixtos,
                totalPagadoUSD: totalFacturadoUSD,
                vueltoUSD: 0,
                cajero: cajeroNombre,
                esVentaCashea: true,
                codigoOrdenCashea: op.codigoOrdenCashea
            };

            try {
                if (window.ViasaStorage?.guardarRegistro) {
                    await window.ViasaStorage.guardarRegistro('ventas', ventaFiscal);
                }
                if (window.ViasaDatabase && Array.isArray(window.ViasaDatabase.ventas)) {
                    window.ViasaDatabase.ventas.push(ventaFiscal);
                }
            } catch (eVenta) {
                console.warn('[CASHEA VIASA] Advertencia guardando venta fiscal:', eVenta);
            }

            // 3. Sincronizar 100% en Libro de Ventas SENIAT
            this.sincronizarConLibroVentasSENIAT();

            // 3.5 Descontar del Stock en Piso de Ventas de Almacén e Inventarios
            try {
                if (window.ViasaAlmacenEngine && typeof window.ViasaAlmacenEngine.registrarSalidaPorVenta === 'function') {
                    const casheaItems = Array.isArray(payload.items) && payload.items.length > 0
                        ? payload.items
                        : [{ nombre: op.productosResumen, cantidad: 1 }];
                    window.ViasaAlmacenEngine.registrarSalidaPorVenta(casheaItems, 'CASHEA', op.codigoOrdenCashea);
                }
            } catch (eAlmCas) {}

            // 4. Actualizar Dashboard, Badges, Contabilidad y Módulo
            try {
                if (window.ViasaContabilidadSyncBridge && typeof window.ViasaContabilidadSyncBridge.onCasheaVenta === 'function') {
                    await window.ViasaContabilidadSyncBridge.onCasheaVenta(op);
                }
            } catch (eContabCashea) {
                console.warn('[CASHEA VIASA] Nota sincronizando con CONTABILIDAD VIASA:', eContabCashea);
            }

            this.actualizarBadgesYDashboard();
            if (window.ViasaApp?.actualizarPanelEjecutivoTiempoReal) {
                window.ViasaApp.actualizarPanelEjecutivoTiempoReal();
            }

            return { op, ventaFiscal };
        },

        // ======================================================================
        // INTEGRACIÓN CON PUNTO DE VENTA (POS) — MODAL ANTI-COLISIÓN COBRAR CASHEA
        // ======================================================================
        abrirModalCobroPOS() {
            this.init();
            const app = window.ViasaApp;
            if (!app || !Array.isArray(app.cart) || app.cart.length === 0) {
                if (app?.mostrarNotificacionToast) {
                    app.mostrarNotificacionToast('Agrega productos al carrito del POS antes de cobrar con Cashea.', 'warning');
                }
                return;
            }

            const t = app.calcularTotalesCarrito();
            const tasaBCV = this.getTasaBCV();
            const existente = document.getElementById('modal-pos-cashea-cobro');
            if (existente) existente.remove();

            const inicialDefault = round2(t.totalUSD * 0.40);
            const saldoDefault = round2(t.totalUSD - inicialDefault);

            const modal = document.createElement('div');
            modal.id = 'modal-pos-cashea-cobro';
            modal.className = 'viasa-modal active';
            modal.style.cssText = 'position:fixed; inset:0; z-index:9995; background:rgba(28, 20, 16, 0.68); backdrop-filter:blur(6px); display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';

            modal.innerHTML = `
                <div class="viasa-modal-container viasa-modal-card" style="max-width:680px; width:100%; max-height:90vh; display:flex; flex-direction:column; overflow:hidden; background:#FFFFFF; border:2px solid #111111; border-radius:16px; box-shadow:0 24px 60px rgba(0,0,0,0.45);">
                    <!-- HEADER FIJO -->
                    <div class="viasa-modal-header" style="background:#FFF000 !important; border-bottom:2px solid #111111 !important; padding:14px 22px !important; display:flex; align-items:center; justify-content:space-between; flex-shrink:0;">
                        <div style="display:flex; align-items:center; gap:12px;">
                            ${CasheaLogo('full', { size: 30, theme: 'light' })}
                            <div style="border-left:2px solid rgba(17,17,17,0.25); padding-left:12px;">
                                <div style="font-size:13.5px; font-weight:900; color:#111111; line-height:1.15;">COBRO FISCAL MIXTO EN MOSTRADOR</div>
                                <div style="font-size:11px; font-weight:700; color:#2C1A12;">Facturación 100% SENIAT + Cuadre Exacto en Caja</div>
                            </div>
                        </div>
                        <button type="button" class="viasa-modal-close" onclick="ViasaCasheaEngine.cerrarModalCobroPOS()" title="Cerrar">&times;</button>
                    </div>

                    <!-- BODY SCROLLABLE -->
                    <div class="viasa-modal-body" style="flex:1 1 auto; overflow-y:auto; padding:18px 22px; background:#FFFFFF; display:flex; flex-direction:column; gap:14px;">
                        <!-- Resumen Factura 100% -->
                        <div style="background:#FAF7F2; border:1.5px solid #E2D9C8; border-left:4px solid #C88A2B; border-radius:10px; padding:12px 16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                            <div>
                                <div style="font-size:10.5px; font-weight:800; color:#78350F; text-transform:uppercase; letter-spacing:0.6px;">TOTAL FACTURA FISCAL (100% LIBRO DE VENTAS SENIAT)</div>
                                <div style="font-size:11.5px; color:#5C4D44; font-weight:600; margin-top:2px;">
                                    ${app.cart.length} ${app.cart.length === 1 ? 'producto' : 'productos'} • Exento: ${fmtUSD(t.subtotalExentoUSD)} • IVA 16%: ${fmtUSD(t.ivaUSD)}
                                </div>
                            </div>
                            <div style="text-align:right;">
                                <div style="font-size:22px; font-weight:900; color:#2C1A12; font-variant-numeric:tabular-nums;">${fmtUSD(t.totalUSD)}</div>
                                <div style="font-size:11.5px; font-weight:700; color:#78350F;">${fmtBs(t.totalUSD * tasaBCV)}</div>
                            </div>
                        </div>

                        <!-- Datos Cliente y Código Orden Cashea -->
                        <div style="display:grid; grid-template-columns:1.2fr 0.9fr 1fr; gap:10px;">
                            <div>
                                <label style="font-size:11.5px; font-weight:800; color:#2C1A12; display:block; margin-bottom:4px;">Cliente / Razón Social:</label>
                                <input type="text" id="pos-csh-cliente" value="Consumidor Final" style="width:100%; padding:8px 10px; border:1.5px solid #C8B89E; border-radius:8px; font-size:13px; color:#2C1A12; background:#FFFFFF;">
                            </div>
                            <div>
                                <label style="font-size:11.5px; font-weight:800; color:#2C1A12; display:block; margin-bottom:4px;">Cédula / RIF:</label>
                                <input type="text" id="pos-csh-cedula" value="V-00000000" placeholder="V-18452910" style="width:100%; padding:8px 10px; border:1.5px solid #C8B89E; border-radius:8px; font-size:13px; color:#2C1A12; background:#FFFFFF;">
                            </div>
                            <div>
                                <label style="font-size:11.5px; font-weight:800; color:#B91C1C; display:block; margin-bottom:4px;">Código Orden Cashea:</label>
                                <input type="text" id="pos-csh-codigo" placeholder="Ej: CSH-904821" style="width:100%; padding:8px 10px; border:2px solid #111111; border-radius:8px; font-size:13px; font-weight:800; color:#111111; background:#FFFBEB; text-transform:uppercase;">
                            </div>
                        </div>

                        <!-- Selección Nivel / Inicial y Método de Pago Inicial -->
                        <div style="background:#FAF7F2; border:1.5px solid #E2D9C8; border-radius:10px; padding:12px 14px; display:flex; flex-direction:column; gap:10px;">
                            <div style="font-size:11.5px; font-weight:800; color:#2C1A12;">1. Nivel de Inicial del Cliente en la App Cashea:</div>
                            <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:8px;">
                                <button type="button" class="csh-lvl-btn" data-pct="60" onclick="ViasaCasheaEngine.seleccionarNivelPOS(60, ${t.totalUSD})">Nivel 1 (60%)</button>
                                <button type="button" class="csh-lvl-btn" data-pct="50" onclick="ViasaCasheaEngine.seleccionarNivelPOS(50, ${t.totalUSD})">Nivel 2 (50%)</button>
                                <button type="button" class="csh-lvl-btn active" data-pct="40" onclick="ViasaCasheaEngine.seleccionarNivelPOS(40, ${t.totalUSD})">Nivel 3+ (40%)</button>
                                <button type="button" class="csh-lvl-btn" data-pct="custom" onclick="ViasaCasheaEngine.seleccionarNivelPOS('custom', ${t.totalUSD})">Monto Exacto</button>
                            </div>
                            <div style="display:grid; grid-template-columns:1fr 1.4fr; gap:12px; margin-top:4px;">
                                <div>
                                    <label style="font-size:11.5px; font-weight:800; color:#2C1A12; display:block; margin-bottom:4px;">Inicial Cobrada Hoy ($ USD):</label>
                                    <input type="number" step="0.01" min="0" max="${t.totalUSD}" id="pos-csh-inicial-usd" value="${inicialDefault.toFixed(2)}" oninput="ViasaCasheaEngine.recalcularDesglosePOS(${t.totalUSD})" style="width:100%; padding:8px 10px; border:1.5px solid #C88A2B; border-radius:8px; font-size:14px; font-weight:900; color:#2C1A12; background:#FFFFFF;">
                                </div>
                                <div>
                                    <label style="font-size:11.5px; font-weight:800; color:#2C1A12; display:block; margin-bottom:4px;">Instrumento de Pago de la Inicial (Caja):</label>
                                    <select id="pos-csh-instrumento" style="width:100%; padding:8px 10px; border:1.5px solid #C8B89E; border-radius:8px; font-size:13px; font-weight:700; color:#2C1A12; background:#FFFFFF;">
                                        ${INSTRUMENTOS_INICIAL.map(i => `<option value="${i.id}">${i.label}</option>`).join('')}
                                    </select>
                                </div>
                            </div>
                        </div>

                        <!-- Cuadre Blindado Cero Faltantes -->
                        <div style="background:#ECFDF5; border:1.5px solid #10B981; border-radius:10px; padding:12px 14px;">
                            <div style="font-size:11px; font-weight:900; color:#047857; text-transform:uppercase; letter-spacing:0.5px; margin-bottom:8px;">
                                <i class="fa-solid fa-shield-halved"></i> Cuadre Automático en Caja (Diferencia = $0.00)
                            </div>
                            <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:10px; text-align:center;">
                                <div style="background:#FFFFFF; border:1px solid #A7F3D0; border-radius:8px; padding:8px;">
                                    <div style="font-size:10px; font-weight:800; color:#047857;">TRAMO 1: EN CAJA HOY</div>
                                    <div id="pos-csh-prev-inicial" style="font-size:16px; font-weight:900; color:#15803D; margin-top:2px;">${fmtUSD(inicialDefault)}</div>
                                    <div id="pos-csh-prev-inicial-bs" style="font-size:10px; font-weight:700; color:#5C4D44;">${fmtBs(inicialDefault * tasaBCV)}</div>
                                </div>
                                <div style="background:#FFFBEB; border:1px solid #FCD34D; border-radius:8px; padding:8px;">
                                    <div style="font-size:10px; font-weight:800; color:#78350F;">TRAMO 2: SALDO CASHEA</div>
                                    <div id="pos-csh-prev-saldo" style="font-size:16px; font-weight:900; color:#B45309; margin-top:2px;">${fmtUSD(saldoDefault)}</div>
                                    <div style="font-size:10px; font-weight:700; color:#78350F;">Por Liquidar (CxC)</div>
                                </div>
                                <div style="background:#FFFFFF; border:1px solid #111111; border-radius:8px; padding:8px;">
                                    <div style="font-size:10px; font-weight:800; color:#2C1A12;">TOTAL FISCAL 100%</div>
                                    <div style="font-size:16px; font-weight:900; color:#2C1A12; margin-top:2px;">${fmtUSD(t.totalUSD)}</div>
                                    <div style="font-size:10px; font-weight:800; color:#15803D;">Cuadre Exacto OK</div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- FOOTER FIJO ANTI-COLISIÓN -->
                    <div class="viasa-modal-footer" style="background:#FAF7F2 !important; border-top:1px solid #E2D9C8 !important; padding:14px 22px !important; display:flex !important; justify-content:flex-end !important; align-items:center !important; gap:16px !important; flex-shrink:0;">
                        <button type="button" onclick="ViasaCasheaEngine.cerrarModalCobroPOS()" style="position:static !important; background:#F3EDE2; color:#2C1A12; border:1.5px solid #C8B89E; border-radius:8px; padding:10px 20px; font-weight:800; font-size:13px; cursor:pointer;">Cancelar</button>
                        <button type="button" onclick="ViasaCasheaEngine.confirmarCobroPOS()" style="position:static !important; background:#FFF000; color:#111111; border:2px solid #111111; border-radius:8px; padding:10px 22px; font-weight:900; font-size:13.5px; cursor:pointer; display:inline-flex; align-items:center; gap:8px; box-shadow:0 3px 10px rgba(17,17,17,0.18);">
                            ${CasheaLogo('icon', { size: 18 })} Confirmar Factura y Cobro Cashea
                        </button>
                    </div>
                </div>
            `;

            document.body.appendChild(modal);
            setTimeout(() => document.getElementById('pos-csh-codigo')?.focus(), 80);
        },

        cerrarModalCobroPOS() {
            const m = document.getElementById('modal-pos-cashea-cobro');
            if (m) m.remove();
        },

        seleccionarNivelPOS(pct, totalUSD) {
            document.querySelectorAll('#modal-pos-cashea-cobro .csh-lvl-btn').forEach(btn => {
                btn.classList.toggle('active', String(btn.dataset.pct) === String(pct));
            });
            const inp = document.getElementById('pos-csh-inicial-usd');
            if (!inp) return;
            if (pct === 'custom') {
                inp.focus();
                inp.select();
                return;
            }
            const monto = round2(Number(totalUSD) * (Number(pct) / 100));
            inp.value = monto.toFixed(2);
            this.recalcularDesglosePOS(totalUSD);
        },

        recalcularDesglosePOS(totalUSD) {
            const inp = document.getElementById('pos-csh-inicial-usd');
            const ini = round2(Math.min(Number(totalUSD), Math.max(0, Number(inp?.value) || 0)));
            const saldo = round2(Number(totalUSD) - ini);
            const tasaBCV = this.getTasaBCV();

            const elIni = document.getElementById('pos-csh-prev-inicial');
            const elIniBs = document.getElementById('pos-csh-prev-inicial-bs');
            const elSaldo = document.getElementById('pos-csh-prev-saldo');
            if (elIni) elIni.textContent = fmtUSD(ini);
            if (elIniBs) elIniBs.textContent = fmtBs(ini * tasaBCV);
            if (elSaldo) elSaldo.textContent = fmtUSD(saldo);
        },

        async confirmarCobroPOS() {
            const app = window.ViasaApp;
            if (!app || !Array.isArray(app.cart) || app.cart.length === 0) return;

            const codigoEl = document.getElementById('pos-csh-codigo');
            const codigoRaw = String(codigoEl?.value || '').trim().toUpperCase();
            const codigo = codigoRaw || '';

            const t = app.calcularTotalesCarrito();
            const clienteNombre = document.getElementById('pos-csh-cliente')?.value?.trim() || 'Consumidor Final';
            const clienteCedula = document.getElementById('pos-csh-cedula')?.value?.trim() || '';
            const inicialUSD = round2(Math.min(t.totalUSD, Math.max(0, Number(document.getElementById('pos-csh-inicial-usd')?.value) || 0)));
            const metodoInicialId = document.getElementById('pos-csh-instrumento')?.value || 'pago_pos';
            const pctCalculado = t.totalUSD > 0 ? Math.round((inicialUSD / t.totalUSD) * 100) : 0;

            const resumenProds = app.cart.map(it => `${it.cantidad}x ${it.nombre}`).join(', ');
            // Inferir categoría principal del primer producto del carrito
            const firstProd = app.cart[0];
            let catPrincipal = 'Panadería';
            const nm = String(firstProd?.nombre || '').toLowerCase();
            if (/torta|pastel|dulce|pie|quesillo|brazo/i.test(nm)) catPrincipal = 'Pastelería';
            else if (/jam[oó]n|queso|mortadela|salchich|embut/i.test(nm)) catPrincipal = 'Charcutería';
            else if (/harina|caf[eé]|leche|az[uú]car|aceite|v[ií]vere/i.test(nm)) catPrincipal = 'Víveres';

            // Descontar stock en productos POS
            for (const item of app.cart) {
                const prod = (app.productos || []).find(p => p.id === item.id);
                if (prod) {
                    prod.stock = Math.max(0, (Number(prod.stock) || 0) - (Number(item.cantidad) || 0));
                    if (window.ViasaStorage?.guardarRegistro) {
                        await window.ViasaStorage.guardarRegistro('productos', prod);
                    }
                }
            }

            const { op, ventaFiscal } = await this.registrarOperacionCompleta({
                clienteNombre,
                clienteCedula,
                productosResumen: resumenProds,
                categoriaPrincipal: catPrincipal,
                codigoOrdenCashea: codigo,
                totalFacturadoUSD: t.totalUSD,
                subtotalExentoUSD: t.subtotalExentoUSD,
                baseImponibleUSD: t.subtotalGravadoUSD,
                ivaUSD: t.ivaUSD,
                inicialUSD,
                nivelInicial: `${pctCalculado}% Inicial`,
                metodoInicialId,
                items: [...app.cart],
                origen: 'POS'
            });

            // Limpiar carrito y actualizar POS
            app.ultimaVenta = ventaFiscal;
            app.cart = [];
            app.renderCart();
            if (typeof app.renderPOSCatalog === 'function') app.renderPOSCatalog();
            if (window.ViasaAudio?.playCashRegister) window.ViasaAudio.playCashRegister();

            this.cerrarModalCobroPOS();

            if (app.mostrarNotificacionToast) {
                app.mostrarNotificacionToast(
                    `✅ Factura #${op.numeroFactura} emitida con Cashea (${op.codigoOrdenCashea}) • Caja: ${fmtUSD(op.inicialUSD)} + CxC Cashea: ${fmtUSD(op.saldoFinanciadoUSD)}`,
                    'success'
                );
            }
        },

        // ======================================================================
        // RENDERIZADOR PRINCIPAL DEL MÓDULO CASHEA VIASA (5 PESTAÑAS)
        // ======================================================================
        cambiarTab(tabId) {
            this.activeTab = tabId;
            this.render();
        },

        filtrarVencidas() {
            this.activeTab = 'tab2_bitacora';
            this.filtros.estado = 'vencida';
            this.render();
        },

        render() {
            this.init();
            const root = document.getElementById('cashea-viasa-root');
            if (!root) return;

            const m = this.calcularMetricas();

            let tabContent = '';
            if (this.activeTab === 'tab1_flujo') tabContent = this.renderTab1Flujo(m);
            else if (this.activeTab === 'tab2_bitacora') tabContent = this.renderTab2Bitacora(m);
            else if (this.activeTab === 'tab3_conciliador') tabContent = this.renderTab3Conciliador(m);
            else if (this.activeTab === 'tab4_simulador') tabContent = this.renderTab4Simulador(m);
            else if (this.activeTab === 'tab5_offline') tabContent = this.renderTab5Offline(m);

            root.innerHTML = `
                <div class="cashea-module-wrap">
                    <!-- CABECERA EJECUTIVA CORPORATIVA CASHEA VIASA -->
                    <div class="cashea-exec-header">
                        <div class="cashea-header-brand">
                            <div class="cashea-logo-pill-dark">
                                ${CasheaLogo('full', { size: 32, theme: 'dark' })}
                                <span class="cashea-viasa-tag">VIASA</span>
                            </div>
                            <div>
                                <h2 class="cashea-main-title">Centro Financiero, Fiscal y Conciliación Cashea</h2>
                                <div class="cashea-main-sub">Panadería y Pastelería Nueva Viasa, C.A. • RIF: J-31163165-8 • Tasa BCV: <strong>${fmtBs(m.tasaBCV)}</strong></div>
                            </div>
                        </div>

                        <div class="cashea-header-controls">
                            <!-- Selector Editable de % Comisión Comercial Cashea -->
                            <div class="cashea-commission-box" title="Porcentaje de comisión comercial descontado por Cashea sobre el saldo financiado">
                                <label for="cashea-cfg-comision">Comisión Cashea (%):</label>
                                <input type="number" id="cashea-cfg-comision" step="0.1" min="0" max="35" value="${Number(this.config.comisionPorcentaje).toFixed(1)}" onchange="ViasaCasheaEngine.actualizarComisionGlobal(this.value)" />
                            </div>

                            <!-- Indicador de Alertas de Liquidaciones Vencidas -->
                            ${m.vencidasCount > 0 ? `
                                <button type="button" class="cashea-alert-vencida-btn" onclick="ViasaCasheaEngine.filtrarVencidas()" title="Clic para auditar liquidaciones vencidas">
                                    <i class="fa-solid fa-triangle-exclamation"></i>
                                    <span>${m.vencidasCount} ${m.vencidasCount === 1 ? 'Liquidación Vencida' : 'Liquidaciones Vencidas'}</span>
                                </button>
                            ` : `
                                <span class="cashea-alert-ok-pill">
                                    <i class="fa-solid fa-circle-check"></i> Sin Liquidaciones Vencidas
                                </span>
                            `}
                        </div>
                    </div>

                    <!-- NAVEGACIÓN DE 5 PESTAÑAS OPERATIVAS -->
                    <div class="cashea-tabs-bar">
                        <button type="button" class="cashea-tab-btn ${this.activeTab === 'tab1_flujo' ? 'active' : ''}" onclick="ViasaCasheaEngine.cambiarTab('tab1_flujo')">
                            <i class="fa-solid fa-chart-line"></i> 1. Flujo y Proyección de Liquidez
                        </button>
                        <button type="button" class="cashea-tab-btn ${this.activeTab === 'tab2_bitacora' ? 'active' : ''}" onclick="ViasaCasheaEngine.cambiarTab('tab2_bitacora')">
                            <i class="fa-solid fa-list-check"></i> 2. Tráfico y Bitácora (${this.operaciones.length})
                        </button>
                        <button type="button" class="cashea-tab-btn ${this.activeTab === 'tab3_conciliador' ? 'active' : ''}" onclick="ViasaCasheaEngine.cambiarTab('tab3_conciliador')">
                            <i class="fa-solid fa-building-columns"></i> 3. Conciliador Anti-Fugas (${m.transitoCount})
                        </button>
                        <button type="button" class="cashea-tab-btn ${this.activeTab === 'tab4_simulador' ? 'active' : ''}" onclick="ViasaCasheaEngine.cambiarTab('tab4_simulador')">
                            <i class="fa-solid fa-cake-candles"></i> 4. Simulador Tortas & WhatsApp
                        </button>
                        <button type="button" class="cashea-tab-btn ${this.activeTab === 'tab5_offline' ? 'active' : ''}" onclick="ViasaCasheaEngine.cambiarTab('tab5_offline')">
                            <i class="fa-solid fa-shield-halved"></i> 5. Contingencia Offline
                        </button>
                    </div>

                    <!-- CONTENIDO ACTIVO -->
                    <div class="cashea-tab-body">
                        ${tabContent}
                    </div>
                </div>
            `;
        },

        // ----------------------------------------------------------------------
        // PESTAÑA 1: FLUJO DE DINERO Y PROYECCIÓN DE LIQUIDEZ
        // ----------------------------------------------------------------------
        renderTab1Flujo(m) {
            const liftPct = m.ticketPromedioTradicional > 0
                ? Math.round(((m.ticketPromedioCashea - m.ticketPromedioTradicional) / m.ticketPromedioTradicional) * 100)
                : 0;
            const maxCatUSD = m.mixCategorias.length > 0 ? m.mixCategorias[0].totalUSD : 1;

            return `
                <!-- 4 TARJETAS KPI EJECUTIVAS -->
                <div class="cashea-kpi-grid-4">
                    <div class="cashea-kpi-card accent-yellow">
                        <div class="cashea-kpi-lbl">1. Volumen Facturado Cashea (Hoy / Mes)</div>
                        <div class="cashea-kpi-val">${fmtUSD(m.facturadoHoyUSD)} <span class="cashea-kpi-sub-inline">/ ${fmtUSD(m.facturadoMesUSD)} mes</span></div>
                        <div class="cashea-kpi-meta">${fmtBs(m.facturadoHoyBs)} hoy • 100% Libro Ventas SENIAT</div>
                    </div>

                    <div class="cashea-kpi-card accent-green">
                        <div class="cashea-kpi-lbl">2. Iniciales Cobradas en Mostrador</div>
                        <div class="cashea-kpi-val" style="color:#15803D !important;">${fmtUSD(m.inicialesTotalUSD)}</div>
                        <div class="cashea-kpi-meta">Hoy en caja: <strong>${fmtUSD(m.inicialesHoyUSD)}</strong> (${fmtBs(m.inicialesHoyBs)})</div>
                    </div>

                    <div class="cashea-kpi-card accent-amber">
                        <div class="cashea-kpi-lbl">3. Capital en Tránsito (Por Liquidar)</div>
                        <div class="cashea-kpi-val" style="color:#B45309 !important;">${fmtUSD(m.transitoTotalUSD)}</div>
                        <div class="cashea-kpi-meta">${m.transitoCount} órdenes • Neto esperado: <strong>${fmtUSD(m.transitoNetoUSD)}</strong></div>
                    </div>

                    <div class="cashea-kpi-card accent-blue">
                        <div class="cashea-kpi-lbl">4. Liquidado Neto en Banco</div>
                        <div class="cashea-kpi-val" style="color:#1D4ED8 !important;">${fmtUSD(m.liquidadoNetoUSD)}</div>
                        <div class="cashea-kpi-meta">Comisiones totales (${this.config.comisionPorcentaje}%): <strong>${fmtUSD(m.comisionesTotalUSD)}</strong></div>
                    </div>
                </div>

                <!-- CALENDARIO DE FLUJO FUTURO + TERMÓMETRO RENTABILIDAD -->
                <div class="cashea-two-col-grid">
                    <!-- Calendario Inteligente de Flujo de Caja Futuro -->
                    <div class="cashea-panel-card">
                        <div class="cashea-panel-hdr">
                            <div>
                                <h3><i class="fa-regular fa-calendar-check" style="color:#C88A2B;"></i> Calendario Inteligente de Flujo de Caja Futuro</h3>
                                <p>Proyección día por día de abonos bancarios Cashea para planificar compras de harina y charcutería.</p>
                            </div>
                        </div>

                        ${m.calendarioLiquidaciones.length === 0 ? `
                            <div class="cashea-empty-box">✅ Todas las operaciones Cashea se encuentran liquidadas en banco.</div>
                        ` : `
                            <div class="cashea-calendar-list">
                                ${m.calendarioLiquidaciones.map(dia => `
                                    <div class="cashea-cal-item ${dia.vencida ? 'vencida' : ''}">
                                        <div class="cashea-cal-date-box">
                                            <span class="cashea-cal-date">${fmtFechaVE(dia.fecha)}</span>
                                            <span class="cashea-cal-tag">${dia.vencida ? '⚠️ VENCIDA' : 'PROYECTADA'}</span>
                                        </div>
                                        <div class="cashea-cal-mid">
                                            <div class="cashea-cal-ops">${dia.ops} ${dia.ops === 1 ? 'operación' : 'operaciones'} por abonar</div>
                                            <div class="cashea-cal-breakdown">Bruto: ${fmtUSD(dia.brutoUSD)} &minus; Com. ${this.config.comisionPorcentaje}%: ${fmtUSD(dia.comisionUSD)}</div>
                                        </div>
                                        <div class="cashea-cal-right">
                                            <div class="cashea-cal-neto">${fmtUSD(dia.netoUSD)}</div>
                                            <div class="cashea-cal-bs">${fmtBs(dia.netoUSD * m.tasaBCV)}</div>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        `}
                    </div>

                    <!-- Termómetro de Rentabilidad y Mix de Productos -->
                    <div class="cashea-panel-card">
                        <div class="cashea-panel-hdr">
                            <div>
                                <h3><i class="fa-solid fa-fire" style="color:#C88A2B;"></i> Termómetro de Rentabilidad y Mix de Productos</h3>
                                <p>Impacto comercial de Cashea sobre el ticket promedio y categorías de Panadería Nueva Viasa.</p>
                            </div>
                        </div>

                        <div class="cashea-ticket-compare">
                            <div class="cashea-ticket-box cashea-side">
                                <span class="cashea-tk-lbl">Ticket Promedio CASHEA</span>
                                <strong class="cashea-tk-val">${fmtUSD(m.ticketPromedioCashea)}</strong>
                                <span class="cashea-tk-lift">${liftPct >= 0 ? `+${liftPct}% superior` : `${liftPct}%`}</span>
                            </div>
                            <div class="cashea-ticket-vs">VS</div>
                            <div class="cashea-ticket-box trad-side">
                                <span class="cashea-tk-lbl">Ticket Promedio Tradicional</span>
                                <strong class="cashea-tk-val">${fmtUSD(m.ticketPromedioTradicional)}</strong>
                                <span class="cashea-tk-note">Mostrador contado</span>
                            </div>
                        </div>

                        <div class="cashea-mix-list">
                            ${m.mixCategorias.map(cat => {
                                const wPct = Math.max(8, Math.round((cat.totalUSD / (maxCatUSD || 1)) * 100));
                                return `
                                    <div class="cashea-mix-row">
                                        <div class="cashea-mix-top">
                                            <span><strong>${escHtml(cat.categoria)}</strong> (${cat.ops} ops)</span>
                                            <strong>${fmtUSD(cat.totalUSD)}</strong>
                                        </div>
                                        <div class="cashea-mix-track">
                                            <div class="cashea-mix-fill" style="width:${wPct}%;"></div>
                                        </div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                </div>
            `;
        },

        // ----------------------------------------------------------------------
        // PESTAÑA 2: TRÁFICO Y BITÁCORA DETALLADA DE OPERACIONES
        // ----------------------------------------------------------------------
        obtenerOperacionesFiltradas() {
            const f = this.filtros;
            const q = String(f.busqueda || '').trim().toLowerCase();
            return this.operaciones.filter(op => {
                if (f.desde && op.fecha < f.desde) return false;
                if (f.hasta && op.fecha > f.hasta) return false;
                const estVis = this.getEstadoVisual(op);
                if (f.estado !== 'todos' && estVis !== f.estado) return false;
                if (f.cajero !== 'todos' && op.cajero !== f.cajero) return false;
                if (q) {
                    const hay = `${op.numeroFactura} ${op.clienteNombre} ${op.clienteCedula} ${op.codigoOrdenCashea} ${op.productosResumen}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                }
                return true;
            });
        },

        renderTab2Bitacora(m) {
            // Tráfico por franja horaria (Mañana, Mediodía, Tarde)
            let manana = 0, mediodia = 0, tarde = 0;
            this.operaciones.forEach(op => {
                const h = parseInt(String(op.hora || '12:00').split(':')[0], 10);
                if (h < 12) manana++;
                else if (h < 16) mediodia++;
                else tarde++;
            });
            const maxFranja = Math.max(1, manana, mediodia, tarde);
            const cajerosUnicos = [...new Set(this.operaciones.map(o => o.cajero).filter(Boolean))];
            const filtradas = this.obtenerOperacionesFiltradas();

            return `
                <!-- MONITOR DE TRÁFICO POR FRANJA HORARIA -->
                <div class="cashea-panel-card" style="margin-bottom:16px;">
                    <div class="cashea-panel-hdr">
                        <div>
                            <h3><i class="fa-solid fa-clock" style="color:#C88A2B;"></i> Monitor de Tráfico Cashea por Franja Horaria y Turno</h3>
                            <p>Identifica las horas pico de uso de Cashea en mostrador para reforzar cajeros y despachadores.</p>
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                            <button type="button" class="cashea-btn-outline" onclick="ViasaCasheaEngine.exportarBitacoraCSV()">
                                <i class="fa-solid fa-file-csv"></i> Exportar .CSV
                            </button>
                            <button type="button" class="cashea-btn-dark" onclick="ViasaCasheaEngine.imprimirAuditoria()">
                                <i class="fa-solid fa-print"></i> Imprimir Auditoría
                            </button>
                        </div>
                    </div>

                    <div class="cashea-traffic-bars">
                        <div class="cashea-tf-col">
                            <div class="cashea-tf-head"><span>🌅 Mañana (06:00 – 11:59)</span><strong>${manana} ops</strong></div>
                            <div class="cashea-tf-track"><div class="cashea-tf-fill morning" style="width:${Math.round((manana / maxFranja) * 100)}%;"></div></div>
                        </div>
                        <div class="cashea-tf-col">
                            <div class="cashea-tf-head"><span>☀️ Mediodía (12:00 – 15:59)</span><strong>${mediodia} ops</strong></div>
                            <div class="cashea-tf-track"><div class="cashea-tf-fill midday" style="width:${Math.round((mediodia / maxFranja) * 100)}%;"></div></div>
                        </div>
                        <div class="cashea-tf-col">
                            <div class="cashea-tf-head"><span>🌇 Tarde / Noche (16:00 – 21:00)</span><strong>${tarde} ops</strong></div>
                            <div class="cashea-tf-track"><div class="cashea-tf-fill afternoon" style="width:${Math.round((tarde / maxFranja) * 100)}%;"></div></div>
                        </div>
                    </div>
                </div>

                <!-- FILTROS Y TABLA AUDITORA COMPLETA -->
                <div class="cashea-panel-card">
                    <div class="cashea-filter-bar">
                        <input type="text" placeholder="🔍 Buscar factura, código Cashea o cliente..." value="${escHtml(this.filtros.busqueda)}" oninput="ViasaCasheaEngine.filtros.busqueda=this.value; ViasaCasheaEngine.render();" class="cashea-input" style="flex:1.4; min-width:210px;" />
                        <input type="date" value="${escHtml(this.filtros.desde)}" onchange="ViasaCasheaEngine.filtros.desde=this.value; ViasaCasheaEngine.render();" class="cashea-input" title="Fecha Desde" />
                        <input type="date" value="${escHtml(this.filtros.hasta)}" onchange="ViasaCasheaEngine.filtros.hasta=this.value; ViasaCasheaEngine.render();" class="cashea-input" title="Fecha Hasta" />
                        <select class="cashea-input" onchange="ViasaCasheaEngine.filtros.estado=this.value; ViasaCasheaEngine.render();">
                            <option value="todos" ${this.filtros.estado === 'todos' ? 'selected' : ''}>Estado: Todos</option>
                            <option value="en_transito" ${this.filtros.estado === 'en_transito' ? 'selected' : ''}>En Tránsito</option>
                            <option value="liquidado" ${this.filtros.estado === 'liquidado' ? 'selected' : ''}>Liquidado en Banco</option>
                            <option value="vencida" ${this.filtros.estado === 'vencida' ? 'selected' : ''}>⚠️ Liquidación Vencida</option>
                        </select>
                        <select class="cashea-input" onchange="ViasaCasheaEngine.filtros.cajero=this.value; ViasaCasheaEngine.render();">
                            <option value="todos">Cajero: Todos</option>
                            ${cajerosUnicos.map(c => `<option value="${escHtml(c)}" ${this.filtros.cajero === c ? 'selected' : ''}>${escHtml(c)}</option>`).join('')}
                        </select>
                    </div>

                    <div class="cashea-table-wrap">
                        <table class="cashea-audit-table">
                            <thead>
                                <tr>
                                    <th>N° Factura</th>
                                    <th>Fecha y Hora</th>
                                    <th>Cliente / Cédula</th>
                                    <th>Productos</th>
                                    <th>Código Cashea</th>
                                    <th class="num">Total 100%</th>
                                    <th>Inicial + Instrumento</th>
                                    <th class="num">Saldo Cashea</th>
                                    <th class="num">Comisión</th>
                                    <th class="num">Neto Banco</th>
                                    <th>Cajero</th>
                                    <th>Estado</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${filtradas.length === 0 ? `
                                    <tr><td colspan="12" style="text-align:center; padding:24px; color:#5C4D44; font-weight:700;">No hay operaciones Cashea con los filtros seleccionados.</td></tr>
                                ` : filtradas.map(op => {
                                    const est = this.getEstadoVisual(op);
                                    const badgeHtml = est === 'liquidado'
                                        ? `<span class="csh-st-badge ok">✅ Liquidado en Banco</span>`
                                        : (est === 'vencida'
                                            ? `<span class="csh-st-badge overdue">⚠️ Liquidación Vencida</span>`
                                            : `<span class="csh-st-badge transit">⏳ En Tránsito</span>`);
                                    return `
                                        <tr>
                                            <td><strong>#${escHtml(op.numeroFactura)}</strong></td>
                                            <td style="white-space:nowrap;">${fmtFechaVE(op.fecha)}<br><small style="color:#6B5B50;">${escHtml(op.hora)}</small></td>
                                            <td><strong>${escHtml(op.clienteNombre)}</strong><br><small style="color:#6B5B50;">${escHtml(op.clienteCedula)}</small></td>
                                            <td style="max-width:200px;">${escHtml(op.productosResumen)}</td>
                                            <td><span class="csh-code-pill">${escHtml(op.codigoOrdenCashea)}</span></td>
                                            <td class="num"><strong>${fmtUSD(op.totalFacturadoUSD)}</strong></td>
                                            <td><strong>${fmtUSD(op.inicialUSD)}</strong><br><small style="color:#5C4D44;">${escHtml(op.instrumentoInicial)}</small></td>
                                            <td class="num" style="color:#B45309; font-weight:800;">${fmtUSD(op.saldoFinanciadoUSD)}</td>
                                            <td class="num" style="color:#B91C1C;">-${fmtUSD(op.comisionUSD)}</td>
                                            <td class="num" style="color:#15803D; font-weight:900;">${fmtUSD(op.netoARecibirUSD)}</td>
                                            <td><small>${escHtml(op.cajero)}</small></td>
                                            <td>${badgeHtml}</td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        },

        // ----------------------------------------------------------------------
        // PESTAÑA 3: CONCILIADOR BANCARIO ANTI-FUGAS ("CERO DINERO PERDIDO")
        // ----------------------------------------------------------------------
        toggleSeleccionConciliacion(opId) {
            if (this.seleccionConciliacion.has(opId)) this.seleccionConciliacion.delete(opId);
            else this.seleccionConciliacion.add(opId);
            this.render();
        },

        toggleSeleccionarTodasConciliacion() {
            const pendientes = this.operaciones.filter(o => o.estado !== 'liquidado');
            if (this.seleccionConciliacion.size === pendientes.length) {
                this.seleccionConciliacion.clear();
            } else {
                pendientes.forEach(o => this.seleccionConciliacion.add(o.id));
            }
            this.render();
        },

        ejecutarConciliacionBancaria(forzarConDiscrepancia = false) {
            const seleccionadas = this.operaciones.filter(o => o.estado !== 'liquidado' && this.seleccionConciliacion.has(o.id));
            if (seleccionadas.length === 0) {
                window.ViasaApp?.mostrarNotificacionToast?.('Selecciona al menos una operación En Tránsito para conciliar.', 'warning');
                return;
            }

            const brutoSel = round2(seleccionadas.reduce((a, o) => a + (Number(o.saldoFinanciadoUSD) || 0), 0));
            const comPorc = round2(this.config.comisionPorcentaje ?? 6.0);
            const comSel = round2(brutoSel * (comPorc / 100));
            const netoEsperado = round2(brutoSel - comSel);

            const montoRealInp = document.getElementById('csh-concil-monto-real');
            const refInp = document.getElementById('csh-concil-ref');
            const alertaBox = document.getElementById('csh-concil-discrepancia-box');

            const montoReal = round2(Number(montoRealInp?.value));
            const refBancaria = String(refInp?.value || '').trim();

            if (!refBancaria) {
                if (refInp) refInp.focus();
                window.ViasaApp?.mostrarNotificacionToast?.('Ingresa el número de Referencia Bancaria del abono Cashea.', 'warning');
                return;
            }
            if (!(montoReal > 0)) {
                if (montoRealInp) montoRealInp.focus();
                window.ViasaApp?.mostrarNotificacionToast?.('Ingresa el Monto Real Transferido por Cashea en USD.', 'warning');
                return;
            }

            const diferencia = round2(montoReal - netoEsperado);

            if (Math.abs(diferencia) >= 0.01 && !forzarConDiscrepancia) {
                if (alertaBox) {
                    const signo = diferencia > 0 ? '+' : '-';
                    alertaBox.style.display = 'block';
                    alertaBox.innerHTML = `
                        <div class="cashea-discrepancia-alert">
                            <div style="font-size:14px; font-weight:900; color:#991B1B; margin-bottom:6px;">
                                🚨 ALERTA ROJA DE DISCREPANCIA BANCARIA DETECTADA
                            </div>
                            <div style="font-size:12.5px; color:#7F1D1D; line-height:1.45;">
                                El monto transferido por Cashea (<strong>${fmtUSD(montoReal)}</strong>) NO coincide al céntimo con el Monto Neto Esperado (<strong>${fmtUSD(netoEsperado)}</strong>).<br>
                                <strong>Diferencia exacta para auditoría: <span style="font-size:14px; background:#FEE2E2; padding:2px 8px; border-radius:6px; border:1px solid #DC2626;">${signo}${fmtUSD(Math.abs(diferencia))}</span></strong>
                            </div>
                            <div style="display:flex; gap:10px; margin-top:10px; flex-wrap:wrap;">
                                <button type="button" class="cashea-btn-outline" onclick="document.getElementById('csh-concil-discrepancia-box').style.display='none'">Revisar Selección / Monto</button>
                                <button type="button" class="cashea-btn-danger" onclick="ViasaCasheaEngine.ejecutarConciliacionBancaria(true)">Registrar Liquidación con Nota de Auditoría (${signo}${fmtUSD(Math.abs(diferencia))})</button>
                            </div>
                        </div>
                    `;
                }
                if (window.ViasaAudio?.playError) window.ViasaAudio.playError();
                return;
            }

            // Conciliación exitosa: marcar seleccionadas como Liquidado en Banco
            const fechaHoy = getLocalDateStr();
            const tasaLiqui = this.getTasaBCV();
            seleccionadas.forEach((op, idx) => {
                op.estado = 'liquidado';
                op.fechaLiquidacionReal = fechaHoy;
                op.referenciaBancaria = refBancaria;
                op.tasaBCVLiquidacion = tasaLiqui;
                // Asignar proporción del monto real (o exacto si coincidió)
                op.montoRealTransferidoUSD = (idx === 0 && Math.abs(diferencia) >= 0.01)
                    ? round2(op.netoARecibirUSD + diferencia)
                    : op.netoARecibirUSD;
                if (Math.abs(diferencia) >= 0.01) {
                    op.notaAuditoria = `Conciliado con discrepancia de ${diferencia > 0 ? '+' : '-'}${fmtUSD(Math.abs(diferencia))}`;
                }
            });

            this.seleccionConciliacion.clear();
            this.guardarEstado();
            if (window.ViasaContabilidadSyncBridge && typeof window.ViasaContabilidadSyncBridge.onCasheaLiquidacion === 'function') {
                seleccionadas.forEach(op => {
                    window.ViasaContabilidadSyncBridge.onCasheaLiquidacion(op).catch(() => {});
                });
            }
            this.actualizarBadgesYDashboard();
            this.render();
            if (window.ViasaAudio?.playCashRegister) window.ViasaAudio.playCashRegister();
            window.ViasaApp?.mostrarNotificacionToast?.(
                `✅ ${seleccionadas.length} operaciones conciliadas como "Liquidado en Banco" (Ref: ${refBancaria} • ${fmtUSD(montoReal)})`,
                'success'
            );
        },

        async conciliarOperacionesDesdeContabilidad({ opIds = [], referenciaBancaria = '', montoRealTransferidoUSD = null, tasaBCVLiquidacion = null } = {}) {
            this.init();
            const seleccionadas = this.operaciones.filter(o => o && o.estado !== 'liquidado' && o.estado !== 'anulado' && opIds.includes(o.id));
            if (seleccionadas.length === 0) {
                return { ok: false, error: 'Selecciona al menos una operación En Tránsito.' };
            }
            const fechaHoy = getLocalDateStr();
            const tasaLiqui = Number(tasaBCVLiquidacion) > 0 ? Number(tasaBCVLiquidacion) : this.getTasaBCV();
            const esperadoTotal = round2(seleccionadas.reduce((a, o) => a + (Number(o.netoARecibirUSD) || 0), 0));
            const montoReal = Number(montoRealTransferidoUSD) > 0 ? round2(montoRealTransferidoUSD) : esperadoTotal;
            const dif = round2(montoReal - esperadoTotal);
            const ref = String(referenciaBancaria || '').trim() || ('BNC-' + Date.now());

            seleccionadas.forEach((op, idx) => {
                op.estado = 'liquidado';
                op.fechaLiquidacionReal = fechaHoy;
                op.referenciaBancaria = ref;
                op.tasaBCVLiquidacion = tasaLiqui;
                op.montoRealTransferidoUSD = (idx === 0 && Math.abs(dif) >= 0.01)
                    ? round2((Number(op.netoARecibirUSD) || 0) + dif)
                    : round2(op.netoARecibirUSD || 0);
                if (Math.abs(dif) >= 0.01) {
                    op.notaAuditoria = `Conciliado desde CONTABILIDAD VIASA (Dif: ${dif > 0 ? '+' : '-'}${fmtUSD(Math.abs(dif))})`;
                }
            });

            this.guardarEstado();
            if (window.ViasaContabilidadSyncBridge && typeof window.ViasaContabilidadSyncBridge.onCasheaLiquidacion === 'function') {
                for (const op of seleccionadas) {
                    await window.ViasaContabilidadSyncBridge.onCasheaLiquidacion(op);
                }
            }
            this.actualizarBadgesYDashboard();
            if (window.ViasaApp?.currentView === 'cashea-viasa') this.render();
            window.ViasaApp?.mostrarNotificacionToast?.(
                `✅ ${seleccionadas.length} liquidación(es) Cashea conciliada(s) y contabilizada(s) (Ref: ${ref}).`,
                'success'
            );
            return { ok: true, count: seleccionadas.length, ops: seleccionadas };
        },

        async anularOperacion(opId, motivo = 'Anulación operativa') {
            this.init();
            const op = this.operaciones.find(o => o && o.id === opId);
            if (!op || op.estado === 'anulado') return { ok: false };
            op.estado = 'anulado';
            op.motivoAnulacion = motivo;
            op.fechaAnulacion = new Date().toISOString();
            this.guardarEstado();
            if (window.ViasaContabilidadSyncBridge && typeof window.ViasaContabilidadSyncBridge.onCasheaAnulacion === 'function') {
                await window.ViasaContabilidadSyncBridge.onCasheaAnulacion(op);
            }
            this.actualizarBadgesYDashboard();
            if (window.ViasaApp?.currentView === 'cashea-viasa') this.render();
            return { ok: true, op };
        },

        renderTab3Conciliador(m) {
            const pendientes = this.operaciones.filter(o => o.estado !== 'liquidado');
            const seleccionadas = pendientes.filter(o => this.seleccionConciliacion.has(o.id));
            const brutoSel = round2(seleccionadas.reduce((a, o) => a + (Number(o.saldoFinanciadoUSD) || 0), 0));
            const comPorc = round2(this.config.comisionPorcentaje ?? 6.0);
            const comSel = round2(brutoSel * (comPorc / 100));
            const netoEsperado = round2(brutoSel - comSel);

            return `
                <div class="cashea-panel-card">
                    <div class="cashea-panel-hdr">
                        <div>
                            <h3><i class="fa-solid fa-shield-halved" style="color:#15803D;"></i> Conciliador Bancario Anti-Fugas ("Cero Dinero Perdido")</h3>
                            <p>Selecciona las operaciones En Tránsito incluidas en el lote bancario de Cashea y valida al céntimo contra tu estado de cuenta.</p>
                        </div>
                        <button type="button" class="cashea-btn-outline" onclick="ViasaCasheaEngine.toggleSeleccionarTodasConciliacion()">
                            <i class="fa-solid fa-check-double"></i> ${this.seleccionConciliacion.size === pendientes.length && pendientes.length > 0 ? 'Deseleccionar Todas' : 'Seleccionar Todas'}
                        </button>
                    </div>

                    <!-- BARRA DE CÁLCULO INSTANTÁNEO -->
                    <div class="cashea-concil-summary">
                        <div class="cashea-cs-box">
                            <span>Órdenes Seleccionadas</span>
                            <strong>${seleccionadas.length} de ${pendientes.length}</strong>
                        </div>
                        <div class="cashea-cs-box">
                            <span>Suma Bruta Seleccionada</span>
                            <strong>${fmtUSD(brutoSel)}</strong>
                        </div>
                        <div class="cashea-cs-box">
                            <span>Comisión Comercial (${comPorc.toFixed(1)}%)</span>
                            <strong style="color:#B91C1C !important;">-${fmtUSD(comSel)}</strong>
                        </div>
                        <div class="cashea-cs-box highlight">
                            <span>MONTO NETO EXACTO ESPERADO EN BANCO</span>
                            <strong>${fmtUSD(netoEsperado)}</strong>
                            <small>${fmtBs(netoEsperado * m.tasaBCV)}</small>
                        </div>
                    </div>

                    <!-- FORMULARIO DE VALIDACIÓN CONTRA BANCO -->
                    <div class="cashea-concil-form">
                        <div>
                            <label>Monto Real Transferido por Cashea ($ USD):</label>
                            <input type="number" step="0.01" id="csh-concil-monto-real" class="cashea-input" placeholder="${netoEsperado.toFixed(2)}" value="${netoEsperado > 0 ? netoEsperado.toFixed(2) : ''}" />
                        </div>
                        <div>
                            <label>Referencia Bancaria del Abono:</label>
                            <input type="text" id="csh-concil-ref" class="cashea-input" placeholder="Ej: BNC-2026-4810293" />
                        </div>
                        <div style="display:flex; align-items:flex-end;">
                            <button type="button" class="cashea-btn-yellow" style="width:100%; justify-content:center; padding:11px 16px;" onclick="ViasaCasheaEngine.ejecutarConciliacionBancaria(false)">
                                <i class="fa-solid fa-scale-balanced"></i> Validar y Conciliar Lote en Banco
                            </button>
                        </div>
                    </div>

                    <!-- CONTENEDOR ALERTA ROJA DE DISCREPANCIA -->
                    <div id="csh-concil-discrepancia-box" style="display:none; margin-bottom:14px;"></div>

                    <!-- TABLA DE ÓRDENES EN TRÁNSITO -->
                    <div class="cashea-table-wrap">
                        <table class="cashea-audit-table">
                            <thead>
                                <tr>
                                    <th style="width:36px; text-align:center;">Sel.</th>
                                    <th>Factura</th>
                                    <th>Fecha</th>
                                    <th>Código Cashea</th>
                                    <th>Cliente</th>
                                    <th class="num">Saldo Bruto</th>
                                    <th class="num">Comisión (${comPorc}%)</th>
                                    <th class="num">Neto Esperado</th>
                                    <th>Estado</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${pendientes.length === 0 ? `
                                    <tr><td colspan="9" style="text-align:center; padding:24px; color:#15803D; font-weight:800;">✅ Excelente: 0 operaciones pendientes en tránsito. Todo está conciliado en banco.</td></tr>
                                ` : pendientes.map(op => {
                                    const checked = this.seleccionConciliacion.has(op.id);
                                    const venc = this.esVencida(op);
                                    return `
                                        <tr class="${checked ? 'csh-row-selected' : ''}" onclick="ViasaCasheaEngine.toggleSeleccionConciliacion('${op.id}')" style="cursor:pointer;">
                                            <td style="text-align:center;">
                                                <input type="checkbox" ${checked ? 'checked' : ''} onclick="event.stopPropagation(); ViasaCasheaEngine.toggleSeleccionConciliacion('${op.id}');" style="width:16px; height:16px; cursor:pointer;" />
                                            </td>
                                            <td><strong>#${escHtml(op.numeroFactura)}</strong></td>
                                            <td>${fmtFechaVE(op.fecha)}</td>
                                            <td><span class="csh-code-pill">${escHtml(op.codigoOrdenCashea)}</span></td>
                                            <td>${escHtml(op.clienteNombre)}</td>
                                            <td class="num"><strong>${fmtUSD(op.saldoFinanciadoUSD)}</strong></td>
                                            <td class="num" style="color:#B91C1C;">-${fmtUSD(op.comisionUSD)}</td>
                                            <td class="num" style="color:#15803D; font-weight:900;">${fmtUSD(op.netoARecibirUSD)}</td>
                                            <td>${venc ? '<span class="csh-st-badge overdue">⚠️ Vencida</span>' : '<span class="csh-st-badge transit">⏳ En Tránsito</span>'}</td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        },

        // ----------------------------------------------------------------------
        // PESTAÑA 4: SIMULADOR DE ENCARGOS, TORTAS Y COMBOS (MOSTRADOR + WHATSAPP)
        // ----------------------------------------------------------------------
        actualizarSimulador(campo, valor) {
            if (campo === 'precioUSD') this.simulador.precioUSD = Math.max(0, Number(valor) || 0);
            else if (campo === 'producto') this.simulador.producto = valor;
            else if (campo === 'nivel') this.simulador.nivel = valor;
            else if (campo === 'inicialCustomPorc') this.simulador.inicialCustomPorc = Math.max(0, Math.min(99, Number(valor) || 0));
            this.render();
        },

        calcularDatosSimulador() {
            const precio = round2(this.simulador.precioUSD);
            const pct = this.simulador.nivel === 'custom'
                ? Number(this.simulador.inicialCustomPorc)
                : Number(this.simulador.nivel);
            const inicialUSD = round2(precio * (pct / 100));
            const saldoFinanciado = round2(precio - inicialUSD);
            const cuotaBase = round2(saldoFinanciado / 3);
            const cuota3 = round2(saldoFinanciado - (cuotaBase * 2));
            const hoy = getLocalDateStr();
            const cuotas = [
                { num: 1, fecha: addDaysStr(hoy, 14), montoUSD: cuotaBase },
                { num: 2, fecha: addDaysStr(hoy, 28), montoUSD: cuotaBase },
                { num: 3, fecha: addDaysStr(hoy, 42), montoUSD: cuota3 }
            ];
            return { precio, pct, inicialUSD, saldoFinanciado, cuotas, tasaBCV: this.getTasaBCV() };
        },

        copiarCotizacionWhatsApp() {
            const s = this.calcularDatosSimulador();
            const prod = this.simulador.producto?.trim() || 'Tu Pedido Especial';
            const msg = [
                `🥖 *PANADERÍA Y PASTELERÍA NUEVA VIASA, C.A.*`,
                `💛 *Cotización Oficial con CASHEA (0% Interés)*`,
                ``,
                `📌 *Producto / Encargo:* ${prod}`,
                `💰 *Precio Total:* ${fmtUSD(s.precio)} (${fmtBs(s.precio * s.tasaBCV)} BCV)`,
                `✅ *Inicial Hoy (${s.pct}%):* ${fmtUSD(s.inicialUSD)} (${fmtBs(s.inicialUSD * s.tasaBCV)})`,
                ``,
                `📅 *3 Cuotas Quincenales Sin Interés (cada 14 días):*`,
                `• Cuota 1 (${fmtFechaVE(s.cuotas[0].fecha)}): *${fmtUSD(s.cuotas[0].montoUSD)}*`,
                `• Cuota 2 (${fmtFechaVE(s.cuotas[1].fecha)}): *${fmtUSD(s.cuotas[1].montoUSD)}*`,
                `• Cuota 3 (${fmtFechaVE(s.cuotas[2].fecha)}): *${fmtUSD(s.cuotas[2].montoUSD)}*`,
                ``,
                `✨ _¡Te esperamos en Panadería y Pastelería Nueva Viasa!_`
            ].join('\n');

            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(msg).then(() => {
                    window.ViasaApp?.mostrarNotificacionToast?.('📋 Cotización Cashea copiada al portapapeles lista para pegar en WhatsApp.', 'success');
                }).catch(() => {
                    window.prompt('Copia esta cotización para WhatsApp:', msg);
                });
            } else {
                window.prompt('Copia esta cotización para WhatsApp:', msg);
            }
        },

        renderTab4Simulador() {
            const s = this.calcularDatosSimulador();
            return `
                <div class="cashea-two-col-grid">
                    <!-- Configuración del Simulador -->
                    <div class="cashea-panel-card">
                        <div class="cashea-panel-hdr">
                            <div>
                                <h3><i class="fa-solid fa-cake-candles" style="color:#C88A2B;"></i> Simulador Rápido de Encargos, Tortas y Combos</h3>
                                <p>Calcula al instante la inicial y las 3 cuotas quincenales sin interés para tus clientes en mostrador o WhatsApp.</p>
                            </div>
                        </div>

                        <div style="display:flex; flex-direction:column; gap:12px;">
                            <div>
                                <label class="cashea-field-lbl">Nombre del Producto, Torta o Combo:</label>
                                <input type="text" class="cashea-input" value="${escHtml(this.simulador.producto)}" oninput="ViasaCasheaEngine.simulador.producto=this.value" placeholder="Ej: Torta 3 Leches 2kg / Pieza de Jamón" style="width:100%;" />
                            </div>

                            <div>
                                <label class="cashea-field-lbl">Precio del Producto ($ USD):</label>
                                <input type="number" step="0.50" min="1" class="cashea-input" value="${s.precio}" onchange="ViasaCasheaEngine.actualizarSimulador('precioUSD', this.value)" style="width:100%; font-size:16px; font-weight:900;" />
                                <div style="display:flex; gap:6px; margin-top:8px; flex-wrap:wrap;">
                                    <button type="button" class="cashea-chip-btn" onclick="ViasaCasheaEngine.actualizarSimulador('precioUSD', 45)">Combo $45</button>
                                    <button type="button" class="cashea-chip-btn" onclick="ViasaCasheaEngine.actualizarSimulador('precioUSD', 65)">Torta $65</button>
                                    <button type="button" class="cashea-chip-btn" onclick="ViasaCasheaEngine.actualizarSimulador('precioUSD', 90)">Jamón $90</button>
                                    <button type="button" class="cashea-chip-btn" onclick="ViasaCasheaEngine.actualizarSimulador('precioUSD', 120)">Evento $120</button>
                                </div>
                            </div>

                            <div>
                                <label class="cashea-field-lbl">Nivel del Cliente en Cashea:</label>
                                <div style="display:grid; grid-template-columns:repeat(2, 1fr); gap:8px;">
                                    <button type="button" class="csh-lvl-btn ${this.simulador.nivel === '60' ? 'active' : ''}" onclick="ViasaCasheaEngine.actualizarSimulador('nivel', '60')">Nivel 1: 60% Inicial</button>
                                    <button type="button" class="csh-lvl-btn ${this.simulador.nivel === '50' ? 'active' : ''}" onclick="ViasaCasheaEngine.actualizarSimulador('nivel', '50')">Nivel 2: 50% Inicial</button>
                                    <button type="button" class="csh-lvl-btn ${this.simulador.nivel === '40' ? 'active' : ''}" onclick="ViasaCasheaEngine.actualizarSimulador('nivel', '40')">Nivel 3+: 40% Inicial</button>
                                    <button type="button" class="csh-lvl-btn ${this.simulador.nivel === 'custom' ? 'active' : ''}" onclick="ViasaCasheaEngine.actualizarSimulador('nivel', 'custom')">Personalizada / Cotidianas</button>
                                </div>
                            </div>

                            ${this.simulador.nivel === 'custom' ? `
                                <div>
                                    <label class="cashea-field-lbl">Porcentaje Inicial Personalizado (%):</label>
                                    <input type="number" min="5" max="95" class="cashea-input" value="${this.simulador.inicialCustomPorc}" onchange="ViasaCasheaEngine.actualizarSimulador('inicialCustomPorc', this.value)" style="width:100%;" />
                                </div>
                            ` : ''}
                        </div>
                    </div>

                    <!-- Resultado Visual de Cotización -->
                    <div class="cashea-panel-card cashea-sim-result-card">
                        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #E2D9C8; padding-bottom:10px; margin-bottom:12px;">
                            ${CasheaLogo('full', { size: 24, theme: 'light' })}
                            <span style="background:#FFF000; color:#111111; border:1px solid #111111; padding:2px 10px; border-radius:999px; font-size:10.5px; font-weight:900;">0% INTERÉS</span>
                        </div>

                        <div class="cashea-sim-inicial-banner">
                            <div>
                                <div style="font-size:11px; font-weight:800; color:#78350F;">INICIAL A PAGAR HOY (${s.pct}%)</div>
                                <div style="font-size:26px; font-weight:900; color:#2C1A12;">${fmtUSD(s.inicialUSD)}</div>
                            </div>
                            <div style="text-align:right;">
                                <div style="font-size:12px; font-weight:800; color:#15803D;">${fmtBs(s.inicialUSD * s.tasaBCV)}</div>
                                <div style="font-size:10.5px; color:#5C4D44;">Tasa Oficial BCV</div>
                            </div>
                        </div>

                        <div style="font-size:11.5px; font-weight:800; color:#2C1A12; margin:12px 0 8px;">3 Cuotas Quincenales (cada 14 días) — Saldo: ${fmtUSD(s.saldoFinanciado)}</div>
                        <div class="cashea-sim-cuotas-grid">
                            ${s.cuotas.map(c => `
                                <div class="cashea-sim-cuota-box">
                                    <span class="cuota-num">CUOTA ${c.num}</span>
                                    <strong class="cuota-val">${fmtUSD(c.montoUSD)}</strong>
                                    <span class="cuota-date"><i class="fa-regular fa-calendar"></i> ${fmtFechaVE(c.fecha)}</span>
                                </div>
                            `).join('')}
                        </div>

                        <button type="button" class="cashea-btn-whatsapp" onclick="ViasaCasheaEngine.copiarCotizacionWhatsApp()">
                            <i class="fa-brands fa-whatsapp"></i> 📋 Copiar Cotización Lista para WhatsApp
                        </button>
                    </div>
                </div>
            `;
        },

        // ----------------------------------------------------------------------
        // PESTAÑA 5: CONTINGENCIA OFFLINE Y AUDITORÍA DE SINCRONIZACIÓN
        // ----------------------------------------------------------------------
        async guardarOperacionOffline(event) {
            event.preventDefault();
            const G = window.ViasaFormGuard || { EMPTY_RECORD_MSG: 'Ingresa al menos un dato para guardar el registro', safeNum: (v, d = 0) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d), hasAnyValue: (...a) => a.some(x => String(x || '').trim() !== '') };
            const codigo = String(document.getElementById('csh-off-codigo')?.value || '').trim().toUpperCase();
            const clienteRaw = String(document.getElementById('csh-off-cliente')?.value || '').trim();
            const cedulaRaw = String(document.getElementById('csh-off-cedula')?.value || '').trim();
            const productosRaw = String(document.getElementById('csh-off-productos')?.value || '').trim();
            const rawTotal = document.getElementById('csh-off-total')?.value;
            const rawInicial = document.getElementById('csh-off-inicial')?.value;

            if (!G.hasAnyValue(codigo, clienteRaw, cedulaRaw, productosRaw, G.safeNum(rawTotal, 0), G.safeNum(rawInicial, 0))) {
                window.ViasaApp?.mostrarNotificacionToast?.(G.EMPTY_RECORD_MSG, 'warning');
                return;
            }

            const cliente = clienteRaw || 'Consumidor Final';
            const cedula = cedulaRaw;
            const productos = productosRaw || 'Compra Contingencia Mostrador';
            const categoria = document.getElementById('csh-off-categoria')?.value || 'Panadería';
            const totalUSD = round2(Math.max(0, G.safeNum(rawTotal, 0)));
            const inicialUSD = round2(Math.max(0, G.safeNum(rawInicial, 0)));
            const metodoInicialId = document.getElementById('csh-off-instrumento')?.value || 'pago_pos';
            const esExento = document.getElementById('csh-off-fiscal')?.value === 'exento';

            if (totalUSD > 0 && inicialUSD > totalUSD) {
                window.ViasaApp?.mostrarNotificacionToast?.('La inicial no puede ser mayor que el monto total de la factura.', 'danger');
                return;
            }

            const baseImp = esExento ? 0 : round2(totalUSD / 1.16);
            const ivaUSD = esExento ? 0 : round2(totalUSD - baseImp);
            const exentoUSD = esExento ? totalUSD : 0;
            const pctNivel = totalUSD > 0 ? Math.round((inicialUSD / totalUSD) * 100) : 0;

            const { op } = await this.registrarOperacionCompleta({
                clienteNombre: cliente,
                clienteCedula: cedula,
                productosResumen: productos,
                categoriaPrincipal: categoria,
                codigoOrdenCashea: codigo,
                totalFacturadoUSD: totalUSD,
                subtotalExentoUSD: exentoUSD,
                baseImponibleUSD: baseImp,
                ivaUSD: ivaUSD,
                inicialUSD,
                nivelInicial: `${pctNivel}% Offline`,
                metodoInicialId,
                origen: 'CONTINGENCIA_OFFLINE'
            });

            if (window.ViasaAudio?.playCashRegister) window.ViasaAudio.playCashRegister();
            window.ViasaApp?.mostrarNotificacionToast?.(
                `🛡️ Contingencia Offline sincronizada: Factura #${op.numeroFactura} (${op.codigoOrdenCashea}) registrada en POS, Caja y Libro SENIAT.`,
                'success'
            );
            this.activeTab = 'tab2_bitacora';
            this.render();
        },

        renderTab5Offline() {
            const opsOffline = this.operaciones.filter(o => o.origen === 'CONTINGENCIA_OFFLINE');
            return `
                <div class="cashea-two-col-grid">
                    <div class="cashea-panel-card">
                        <div class="cashea-panel-hdr">
                            <div>
                                <h3><i class="fa-solid fa-shield-halved" style="color:#C88A2B;"></i> Registro Manual de Contingencia Offline</h3>
                                <p>Utiliza este módulo si ocurrió una caída de internet en caja pero el cliente aprobó su compra desde sus datos móviles. Sincroniza automáticamente con POS, Caja y Libro de Ventas SENIAT.</p>
                            </div>
                        </div>

                        <form onsubmit="ViasaCasheaEngine.guardarOperacionOffline(event)" style="display:flex; flex-direction:column; gap:12px;" novalidate>
                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                                <div>
                                    <label class="cashea-field-lbl">Código de Orden Cashea (App Cliente):</label>
                                    <input type="text" id="csh-off-codigo" class="cashea-input" placeholder="Ej: CSH-992014" style="width:100%; background:#FFFBEB !important; border-color:#111111 !important; font-weight:800; text-transform:uppercase;" />
                                </div>
                                <div>
                                    <label class="cashea-field-lbl">Categoría Principal:</label>
                                    <select id="csh-off-categoria" class="cashea-input" style="width:100%;">
                                        <option value="Panadería">Panadería</option>
                                        <option value="Pastelería">Pastelería</option>
                                        <option value="Charcutería">Charcutería</option>
                                        <option value="Víveres">Víveres</option>
                                    </select>
                                </div>
                            </div>

                            <div style="display:grid; grid-template-columns:1.3fr 1fr; gap:10px;">
                                <div>
                                    <label class="cashea-field-lbl">Nombre del Cliente:</label>
                                    <input type="text" id="csh-off-cliente" class="cashea-input" placeholder="Ej: Pedro José Morales" style="width:100%;" />
                                </div>
                                <div>
                                    <label class="cashea-field-lbl">Cédula / RIF:</label>
                                    <input type="text" id="csh-off-cedula" class="cashea-input" placeholder="V-17.220.410" style="width:100%;" />
                                </div>
                            </div>

                            <div>
                                <label class="cashea-field-lbl">Productos / Descripción de la Compra:</label>
                                <input type="text" id="csh-off-productos" class="cashea-input" placeholder="Ej: 1x Pieza de Jamón + 2x Panes de Jamón" style="width:100%;" />
                            </div>

                            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px;">
                                <div>
                                    <label class="cashea-field-lbl">Total Factura 100% ($ USD):</label>
                                    <input type="number" step="0.01" min="1" id="csh-off-total" class="cashea-input" placeholder="90.00" style="width:100%; font-weight:900;" />
                                </div>
                                <div>
                                    <label class="cashea-field-lbl">Inicial Cobrada Hoy ($ USD):</label>
                                    <input type="number" step="0.01" min="0" id="csh-off-inicial" class="cashea-input" placeholder="36.00" style="width:100%; font-weight:900;" />
                                </div>
                                <div>
                                    <label class="cashea-field-lbl">Condición IVA:</label>
                                    <select id="csh-off-fiscal" class="cashea-input" style="width:100%;">
                                        <option value="gravado">Gravado IVA 16%</option>
                                        <option value="exento">Exento de IVA (Pan)</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label class="cashea-field-lbl">Instrumento de Pago de la Inicial en Mostrador:</label>
                                <select id="csh-off-instrumento" class="cashea-input" style="width:100%;">
                                    ${INSTRUMENTOS_INICIAL.map(i => `<option value="${i.id}">${i.label}</option>`).join('')}
                                </select>
                            </div>

                            <button type="submit" class="cashea-btn-yellow" style="justify-content:center; padding:12px 18px; font-size:13.5px;">
                                <i class="fa-solid fa-cloud-arrow-up"></i> Guardar y Sincronizar con POS, Caja y SENIAT
                            </button>
                        </form>
                    </div>

                    <div class="cashea-panel-card">
                        <div class="cashea-panel-hdr">
                            <div>
                                <h3><i class="fa-solid fa-clock-rotate-left" style="color:#15803D;"></i> Auditoría de Sincronización Offline</h3>
                                <p>Historial de operaciones de contingencia integradas al Libro de Ventas y Caja.</p>
                            </div>
                        </div>

                        <div style="background:#ECFDF5; border:1px solid #A7F3D0; border-radius:10px; padding:12px 14px; margin-bottom:12px; font-size:12px; color:#047857; font-weight:700;">
                            <i class="fa-solid fa-circle-check"></i> Estado del Almacenamiento Local: <strong>100% Operativo (Resiliencia Offline Activa)</strong><br>
                            <span style="font-weight:600; color:#2C1A12;">Total operaciones respaldadas localmente: ${this.operaciones.length} • Registros de contingencia: ${opsOffline.length}</span>
                        </div>

                        ${opsOffline.length === 0 ? `
                            <div class="cashea-empty-box">No se han requerido registros de contingencia offline todavía. Todas las operaciones han fluido en línea desde el POS.</div>
                        ` : `
                            <div class="cashea-calendar-list">
                                ${opsOffline.map(op => `
                                    <div class="cashea-cal-item">
                                        <div>
                                            <strong>#${escHtml(op.numeroFactura)} • ${escHtml(op.codigoOrdenCashea)}</strong>
                                            <div style="font-size:11px; color:#5C4D44;">${escHtml(op.clienteNombre)} • ${fmtFechaVE(op.fecha)} ${escHtml(op.hora)}</div>
                                        </div>
                                        <div style="text-align:right;">
                                            <strong>${fmtUSD(op.totalFacturadoUSD)}</strong>
                                            <div style="font-size:10.5px; color:#15803D; font-weight:700;">Sincronizado POS/SENIAT</div>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        `}
                    </div>
                </div>
            `;
        },

        // ======================================================================
        // EXPORTACIÓN CSV E IMPRESIÓN OFICIAL DE AUDITORÍA
        // ======================================================================
        exportarBitacoraCSV() {
            const rows = this.obtenerOperacionesFiltradas();
            const headers = [
                'N_Factura', 'Fecha', 'Hora', 'Cliente', 'Cedula_RIF', 'Productos',
                'Codigo_Cashea', 'Total_Facturado_USD', 'Inicial_USD', 'Instrumento_Inicial',
                'Saldo_Cashea_USD', 'Comision_USD', 'Neto_Banco_USD', 'Cajero', 'Estado', 'Ref_Bancaria'
            ];
            const csvLines = [headers.join(',')];
            rows.forEach(op => {
                const line = [
                    op.numeroFactura,
                    op.fecha,
                    op.hora,
                    `"${String(op.clienteNombre || '').replace(/"/g, '""')}"`,
                    op.clienteCedula,
                    `"${String(op.productosResumen || '').replace(/"/g, '""')}"`,
                    op.codigoOrdenCashea,
                    round2(op.totalFacturadoUSD).toFixed(2),
                    round2(op.inicialUSD).toFixed(2),
                    `"${op.instrumentoInicial || ''}"`,
                    round2(op.saldoFinanciadoUSD).toFixed(2),
                    round2(op.comisionUSD).toFixed(2),
                    round2(op.netoARecibirUSD).toFixed(2),
                    `"${op.cajero || ''}"`,
                    this.getEstadoVisual(op),
                    op.referenciaBancaria || ''
                ];
                csvLines.push(line.join(','));
            });

            const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `CASHEA_VIASA_Auditoria_${getLocalDateStr()}.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            window.ViasaApp?.mostrarNotificacionToast?.('Reporte CSV de Auditoría CASHEA VIASA descargado.', 'success');
        },

        imprimirAuditoria() {
            const rows = this.obtenerOperacionesFiltradas();
            const m = this.calcularMetricas();
            const win = window.open('', '_blank', 'width=1024,height=760');
            if (!win) {
                window.ViasaApp?.mostrarNotificacionToast?.('Permite ventanas emergentes para imprimir el reporte.', 'warning');
                return;
            }
            win.document.write(`
                <!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
                <title>Auditoría Oficial CASHEA VIASA - ${getLocalDateStr()}</title>
                <style>
                    body { font-family: Arial, sans-serif; color: #2C1A12; margin: 24px; }
                    .hdr { display:flex; justify-content:space-between; border-bottom:3px solid #111111; padding-bottom:12px; margin-bottom:16px; }
                    table { width:100%; border-collapse:collapse; font-size:11px; margin-top:12px; }
                    th, td { border:1px solid #D6C5A9; padding:6px 8px; text-align:left; }
                    th { background:#FAF7F2; font-weight:800; }
                    .num { text-align:right; }
                </style></head><body>
                <div class="hdr">
                    <div>
                        <h2 style="margin:0;">PANADERÍA Y PASTELERÍA NUEVA VIASA, C.A.</h2>
                        <div style="font-size:12px;">RIF: J-31163165-8 • Reporte Oficial de Auditoría CASHEA VIASA</div>
                    </div>
                    <div style="text-align:right; font-size:12px;">
                        <div><strong>Fecha Emisión:</strong> ${fmtFechaVE(getLocalDateStr())}</div>
                        <div><strong>Tasa BCV:</strong> ${fmtBs(m.tasaBCV)}</div>
                    </div>
                </div>
                <table>
                    <thead><tr>
                        <th>Factura</th><th>Fecha</th><th>Cliente</th><th>Código Cashea</th>
                        <th class="num">Total 100%</th><th class="num">Inicial Caja</th>
                        <th class="num">Saldo Cashea</th><th class="num">Neto Banco</th><th>Estado</th>
                    </tr></thead>
                    <tbody>
                        ${rows.map(o => `<tr>
                            <td>#${escHtml(o.numeroFactura)}</td><td>${fmtFechaVE(o.fecha)} ${escHtml(o.hora)}</td>
                            <td>${escHtml(o.clienteNombre)} (${escHtml(o.clienteCedula)})</td><td>${escHtml(o.codigoOrdenCashea)}</td>
                            <td class="num">${fmtUSD(o.totalFacturadoUSD)}</td><td class="num">${fmtUSD(o.inicialUSD)}</td>
                            <td class="num">${fmtUSD(o.saldoFinanciadoUSD)}</td><td class="num">${fmtUSD(o.netoARecibirUSD)}</td>
                            <td>${this.getEstadoVisual(o).toUpperCase()}</td>
                        </tr>`).join('')}
                    </tbody>
                </table>
                <script>window.onload = function(){ window.print(); };</script>
                </body></html>
            `);
            win.document.close();
        }
    };

    window.CasheaLogo = CasheaLogo;
    window.ViasaCasheaEngine = ViasaCasheaEngine;
})(window);
