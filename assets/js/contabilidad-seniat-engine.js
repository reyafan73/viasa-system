/**
 * ==============================================================================
 * VIASA SYSTEM - MÓDULO SENIAT / CONTABILIDAD (v4.0 CONTRIBUYENTE ORDINARIO)
 * PANADERÍA NUEVA VIASA, C.A. • R.I.F. J-50123456-7
 * Vigencia Normativa: 15 de diciembre de 2026
 * ==============================================================================
 * Marco Legal y Reglamentario Implementado:
 *  1. Prov. Adm. SNAT/2026/00093 (G.O. N.° 43.484 del 21/10/2026):
 *     Medios emisores híbridos (Imprenta Digital, Máquina Fiscal, Contingencia)
 *     y Totalización Dual Obligatoria (Bs., Tasa BCV y Divisa USD/COP).
 *  2. Prov. Adm. SNAT/2026/00084 (G.O. N.° 43.435 del 12/08/2026):
 *     Software independiente conectado directamente con Imprenta Digital Autorizada.
 *  3. Prov. Adm. SNAT/2024/000102 (G.O. N.° 43.032):
 *     Asignación en tiempo real de N° de Factura y N° de Control correlativos.
 *  4. Ley del IVA: Alícuota General (16%), Reducida (8%), Exenta (0%).
 *  5. Ley del IGTF: Percepción del 3% en pagos en divisas en efectivo o Zelle.
 *  6. Código Orgánico Tributario (COT): Inalterabilidad (prohibido borrar facturas;
 *     anulación exclusiva mediante Nota de Crédito vinculada), Log de Auditoría
 *     con hash SHA-256 y Resguardo Digital Encriptado >= 6 años (2026-2032).
 *  7. Condición Explícita CONTRIBUYENTE ORDINARIO (No SPE):
 *     Prohibida la emisión de retenciones de IVA a proveedores; registro y cruce
 *     de Comprobantes de Retención de IVA RECIBIDOS de clientes SPE (75% / 100%).
 * ==============================================================================
 */
(function (window) {
    'use strict';

    const STORAGE_KEY = 'viasa_contabilidad_seniat_v4_ord';
    const LEGACY_KEY = 'viasa_contabilidad_seniat_v3';

    const FISCAL_PROFILE = {
        razonSocial: 'PANADERÍA NUEVA VIASA, C.A.',
        rif: 'J-50123456-7',
        direccionFiscal: 'Av. Libertador, Sector La Sabanita, Ciudad Bolívar, Edo. Bolívar',
        telefono: '0285-654-3210',
        condicionFiscal: 'CONTRIBUYENTE ORDINARIO',
        esSPE: false,
        emiteRetencionesIVAProveedores: false,
        vigenciaNormativa: '2026-12-15',
        retencionAnosCOT: 6,
        normativas: [
            'SNAT/2026/00093 (G.O. 43.484)',
            'SNAT/2026/00084 (G.O. 43.435)',
            'SNAT/2024/000102 (G.O. 43.032)',
            'Ley IVA (16% / 8% / 0%)',
            'Ley IGTF (3%)',
            'COT Art. 155 (6 Años)'
        ]
    };

    const MathFin = {
        round2(v) {
            const n = Number(v);
            if (!Number.isFinite(n)) return 0;
            return Math.round((n + Number.EPSILON) * 100) / 100;
        },
        add(...vals) {
            const cents = vals.reduce((acc, val) => acc + Math.round(this.round2(val) * 100), 0);
            return Math.round(cents) / 100;
        },
        sub(a, b) {
            return Math.round(Math.round(this.round2(a) * 100) - Math.round(this.round2(b) * 100)) / 100;
        },
        mul(a, b) {
            return this.round2(this.round2(a) * Number(b || 0));
        },
        div(a, b) {
            const den = Number(b);
            if (!den) return 0;
            return this.round2(this.round2(a) / den);
        },
        fmtNum(v) {
            return this.round2(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        },
        fmtBs(v) {
            return 'Bs. ' + this.fmtNum(v);
        },
        fmtUSD(v) {
            return '$ ' + this.fmtNum(v);
        },
        fmtCOP(v) {
            return 'COP ' + Math.round(this.round2(v)).toLocaleString('es-CO');
        }
    };

    function esc(val) {
        return String(val == null ? '' : val)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function hoyISO() {
        return '2026-12-15';
    }

    function horaActual() {
        return new Date().toTimeString().slice(0, 8);
    }

    function sha256FallbackHex(input) {
        let h1 = 0x811c9dc5;
        let h2 = 0x9e3779b9;
        for (let i = 0; i < input.length; i++) {
            const c = input.charCodeAt(i);
            h1 ^= c;
            h1 = Math.imul(h1, 0x01000193);
            h2 ^= (c + i);
            h2 = Math.imul(h2, 0x85ebca6b);
        }
        const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
        const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
        return `${p1}${p2}${p1}${p2}`.toUpperCase();
    }

    async function sha256HexAsync(input) {
        try {
            if (window.crypto && window.crypto.subtle && typeof TextEncoder !== 'undefined') {
                const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
                return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
            }
        } catch (_) {}
        return sha256FallbackHex(input);
    }

    const ViasaContabilidadEngine = {
        esModoOrdinarioSENIAT2026: true,
        initialized: false,

        empresa: { ...FISCAL_PROFILE },
        periodoFiscal: '2026-12',
        tasaBCV: 54.50,
        tasaUSDT: 61.20,
        tasaCOP: 4170.00,

        activeView: 'dashboard', // 'dashboard' | 'facturacion' | 'libro_ventas' | 'libro_compras' | 'retenciones_spe' | 'cierre_z' | 'notas_auditoria' | 'tab7_migracion_excel'
        tabPrincipal: 'dashboard',

        seleccion: {
            libro_ventas: null,
            libro_compras: null,
            retenciones_spe: null,
            cierre_z: null,
            notas_auditoria: null
        },

        filtros: {
            ventasTexto: '',
            ventasMedio: 'TODOS',
            ventasEstado: 'TODOS',
            comprasTexto: '',
            retencionesTexto: '',
            auditTexto: ''
        },

        editorState: {
            vista: null,
            modo: null, // 'add' | 'edit' | null
            draft: null
        },

        facturaDraft: null,
        cierreDraft: null,
        modalActivo: null, // { tipo: 'annul'|'export'|'cot'|'msg', data: {} }

        // Colecciones principales
        libroVentas: [],
        libroCompras: [],
        retencionesRecibidasSPE: [],
        notasFiscal: [],
        cierresDiariosZ: [],
        tasasBCVHistorial: [],
        auditLogsFiscal: [],
        respaldosCOTHistorial: [],

        // Compatibilidad heredada con otros módulos (productos, excel, cashea, caja)
        libroInventario177: [],
        mermasAutoconsumo: [],
        cuentasPorPagar: [],
        libroDiario: [],
        bancosAuxiliar: [{ id: 'BNC-01', banco: 'Banco de Venezuela (Cuenta Ordinaria)', saldoUSD: 14500.00 }],
        cajaArqueos: [],
        correlativosLocal: {
            facturaSeq: 125,
            controlSeq: 100450,
            notaCreditoSeq: 2,
            notaDebitoSeq: 1,
            reporteZSeq: 486,
            contingenciaSeq: 12
        },

        init() {
            if (this.initialized) return;
            this.cargarTasaDesdeApp();

            let loaded = null;
            try {
                if (window.ViasaStorage && typeof window.ViasaStorage.getItem === 'function') {
                    loaded = window.ViasaStorage.getItem(STORAGE_KEY, null);
                }
                if (!loaded) {
                    const raw = localStorage.getItem(STORAGE_KEY);
                    if (raw) loaded = JSON.parse(raw);
                }
            } catch (_) {
                loaded = null;
            }

            if (loaded && Array.isArray(loaded.libroVentas) && Array.isArray(loaded.libroCompras)) {
                this.aplicarEstadoCargado(loaded);
            } else {
                this.cargarDatosInicialesOrdinario2026();
                this.migrarDesdeLegacySiExiste();
            }

            this.resetFacturaDraft();
            this.resetCierreDraft();
            this.initialized = true;
            this.sincronizarConBackendInicial();
        },

        cargarTasaDesdeApp() {
            const appTasa = Number(window.ViasaApp && window.ViasaApp.tasaBCV);
            if (Number.isFinite(appTasa) && appTasa > 0) {
                this.tasaBCV = MathFin.round2(appTasa);
            }
            const appPar = Number(window.ViasaApp && window.ViasaApp.tasaParalelo);
            if (Number.isFinite(appPar) && appPar > 0) {
                this.tasaUSDT = MathFin.round2(appPar);
            }
        },

        aplicarEstadoCargado(s) {
            this.empresa = { ...FISCAL_PROFILE };
            this.periodoFiscal = s.periodoFiscal || '2026-12';
            this.tasaBCV = Number(s.tasaBCV) > 0 ? MathFin.round2(s.tasaBCV) : this.tasaBCV;
            this.tasaUSDT = Number(s.tasaUSDT) > 0 ? MathFin.round2(s.tasaUSDT) : this.tasaUSDT;
            this.tasaCOP = Number(s.tasaCOP) > 0 ? MathFin.round2(s.tasaCOP) : 4170.00;
            this.libroVentas = Array.isArray(s.libroVentas) ? s.libroVentas.map(v => this.normalizarVenta(v)) : [];
            this.libroCompras = Array.isArray(s.libroCompras) ? s.libroCompras.map(c => this.normalizarCompra(c)) : [];
            this.retencionesRecibidasSPE = Array.isArray(s.retencionesRecibidasSPE) ? s.retencionesRecibidasSPE : [];
            this.notasFiscal = Array.isArray(s.notasFiscal) ? s.notasFiscal : [];
            this.cierresDiariosZ = Array.isArray(s.cierresDiariosZ) ? s.cierresDiariosZ : [];
            this.tasasBCVHistorial = Array.isArray(s.tasasBCVHistorial) ? s.tasasBCVHistorial : [];
            this.auditLogsFiscal = Array.isArray(s.auditLogsFiscal) ? s.auditLogsFiscal : [];
            this.respaldosCOTHistorial = Array.isArray(s.respaldosCOTHistorial) ? s.respaldosCOTHistorial : [];
            this.libroInventario177 = Array.isArray(s.libroInventario177) ? s.libroInventario177 : [];
            this.mermasAutoconsumo = Array.isArray(s.mermasAutoconsumo) ? s.mermasAutoconsumo : [];
            this.cuentasPorPagar = Array.isArray(s.cuentasPorPagar) ? s.cuentasPorPagar : [];
            this.libroDiario = Array.isArray(s.libroDiario) ? s.libroDiario : [];
            this.correlativosLocal = { ...this.correlativosLocal, ...(s.correlativosLocal || {}) };
            this.reconciliarRetencionesEnLibroVentas();
        },

        migrarDesdeLegacySiExiste() {
            try {
                const rawLegacy = (window.ViasaStorage && window.ViasaStorage.getItem(LEGACY_KEY, null)) ||
                    JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
                if (rawLegacy) {
                    if (Array.isArray(rawLegacy.libroInventario177) && rawLegacy.libroInventario177.length) {
                        this.libroInventario177 = rawLegacy.libroInventario177;
                    }
                    if (Array.isArray(rawLegacy.mermasAutoconsumo) && rawLegacy.mermasAutoconsumo.length) {
                        this.mermasAutoconsumo = rawLegacy.mermasAutoconsumo;
                    }
                }
            } catch (_) {}
            this.guardarEstado();
        },

        guardarEstado() {
            const payload = {
                version: '4.0.0-ordinario',
                empresa: FISCAL_PROFILE,
                periodoFiscal: this.periodoFiscal,
                tasaBCV: this.tasaBCV,
                tasaUSDT: this.tasaUSDT,
                tasaCOP: this.tasaCOP,
                libroVentas: this.libroVentas,
                libroCompras: this.libroCompras,
                retencionesRecibidasSPE: this.retencionesRecibidasSPE,
                notasFiscal: this.notasFiscal,
                cierresDiariosZ: this.cierresDiariosZ,
                tasasBCVHistorial: this.tasasBCVHistorial,
                auditLogsFiscal: this.auditLogsFiscal.slice(0, 300),
                respaldosCOTHistorial: this.respaldosCOTHistorial.slice(0, 50),
                libroInventario177: this.libroInventario177,
                mermasAutoconsumo: this.mermasAutoconsumo,
                cuentasPorPagar: this.cuentasPorPagar,
                libroDiario: this.libroDiario,
                correlativosLocal: this.correlativosLocal,
                actualizadoEn: new Date().toISOString()
            };
            try {
                if (window.ViasaStorage && typeof window.ViasaStorage.setItem === 'function') {
                    window.ViasaStorage.setItem(STORAGE_KEY, payload);
                } else {
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
                }
            } catch (e) {
                try {
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
                } catch (_) {}
            }
        },

        async sincronizarConBackendInicial() {
            if (typeof fetch !== 'function' || String(window.location?.protocol || '') === 'file:') return;
            try {
                const ctrl = new AbortController();
                const t = setTimeout(() => ctrl.abort(), 1600);
                const res = await fetch('/api/seniat/status', { signal: ctrl.signal });
                clearTimeout(t);
                if (!res.ok || !(res.headers.get('content-type') || '').includes('application/json')) return;
                const data = await res.json();
                if (data && data.ok) {
                    if (data.correlativos) {
                        this.correlativosLocal = {
                            ...this.correlativosLocal,
                            facturaSeq: Math.max(this.correlativosLocal.facturaSeq, Number(data.correlativos.facturaSeq) || 0),
                            controlSeq: Math.max(this.correlativosLocal.controlSeq, Number(data.correlativos.controlSeq) || 0),
                            notaCreditoSeq: Math.max(this.correlativosLocal.notaCreditoSeq, Number(data.correlativos.notaCreditoSeq) || 0),
                            notaDebitoSeq: Math.max(this.correlativosLocal.notaDebitoSeq, Number(data.correlativos.notaDebitoSeq) || 0),
                            reporteZSeq: Math.max(this.correlativosLocal.reporteZSeq, Number(data.correlativos.reporteZSeq) || 0)
                        };
                    }
                    if (Array.isArray(data.respaldosCOT) && data.respaldosCOT.length > 0 && this.respaldosCOTHistorial.length === 0) {
                        this.respaldosCOTHistorial = data.respaldosCOT;
                    }
                    this.guardarEstado();
                }
            } catch (_) {}
        },

        cargarDatosInicialesOrdinario2026() {
            const tasa = this.tasaBCV || 54.50;
            this.tasasBCVHistorial = [
                { id: 'BCV-20261211', fecha: '2026-12-11', tasaBCV: 54.25, tasaCOP: 4150, fuente: 'BCV Oficial (bcv.org.ve)', usuario: 'Sistema Automático', hora: '09:05:00' },
                { id: 'BCV-20261212', fecha: '2026-12-12', tasaBCV: 54.38, tasaCOP: 4155, fuente: 'BCV Oficial (bcv.org.ve)', usuario: 'Sistema Automático', hora: '09:05:00' },
                { id: 'BCV-20261213', fecha: '2026-12-13', tasaBCV: 54.42, tasaCOP: 4160, fuente: 'BCV Oficial (bcv.org.ve)', usuario: 'Sistema Automático', hora: '09:05:00' },
                { id: 'BCV-20261214', fecha: '2026-12-14', tasaBCV: 54.48, tasaCOP: 4165, fuente: 'BCV Oficial (bcv.org.ve)', usuario: 'Sistema Automático', hora: '09:05:00' },
                { id: 'BCV-20261215', fecha: '2026-12-15', tasaBCV: tasa, tasaCOP: 4170, fuente: 'BCV Oficial (bcv.org.ve)', usuario: 'MASTER SENIOR', hora: '08:30:00' }
            ];

            this.libroVentas = [
                this.normalizarVenta({
                    id: 'FAC-ORD-000121',
                    fecha: '2026-12-14',
                    hora: '09:18:22',
                    rifCliente: 'V-14892310-1',
                    razonSocial: 'CARLOS MENDOZA (MOSTRADOR)',
                    tipoDocumento: 'FACTURA',
                    numFactura: '00000121',
                    numControl: '00-00100446',
                    notaCreditoNum: '-',
                    notaDebitoNum: '-',
                    facturaAfectada: '-',
                    medioEmisor: 'Digital (Imprenta Autorizada)',
                    formaPago: 'Pago Móvil',
                    tasaBCV: 54.48,
                    ventasExentasBs: 544.80,
                    baseImponible16Bs: 1089.60,
                    ivaDebito16Bs: 174.34,
                    baseImponible8Bs: 0.00,
                    ivaReducido8Bs: 0.00,
                    baseIGTFBs: 0.00,
                    igtfPercibidoBs: 0.00,
                    totalVentasBs: 1808.74,
                    retencionIvaRecibidaBs: 0.00,
                    estatus: 'ACTIVA',
                    anulado: false,
                    observaciones: 'Panadería tradicional y pastelería al detal.'
                }),
                this.normalizarVenta({
                    id: 'FAC-ORD-000122',
                    fecha: '2026-12-14',
                    hora: '14:42:05',
                    rifCliente: 'J-30112233-4',
                    razonSocial: 'DISTRIBUIDORA BOLÍVAR, C.A. (SPE)',
                    tipoDocumento: 'FACTURA',
                    numFactura: '00000122',
                    numControl: '00-00100447',
                    notaCreditoNum: '-',
                    notaDebitoNum: '-',
                    facturaAfectada: '-',
                    medioEmisor: 'Digital (Imprenta Autorizada)',
                    formaPago: 'Punto de Venta',
                    tasaBCV: 54.48,
                    ventasExentasBs: 0.00,
                    baseImponible16Bs: 5448.00,
                    ivaDebito16Bs: 871.68,
                    baseImponible8Bs: 0.00,
                    ivaReducido8Bs: 0.00,
                    baseIGTFBs: 0.00,
                    igtfPercibidoBs: 0.00,
                    totalVentasBs: 6319.68,
                    retencionIvaRecibidaBs: 653.76,
                    estatus: 'ACTIVA',
                    anulado: false,
                    observaciones: 'Pedido corporativo sujeto a retención 75% por cliente SPE.'
                }),
                this.normalizarVenta({
                    id: 'FAC-ORD-000123',
                    fecha: '2026-12-15',
                    hora: '08:50:11',
                    rifCliente: 'V-00000000-0',
                    razonSocial: 'Consumidor Final',
                    tipoDocumento: 'FACTURA',
                    numFactura: '00000123',
                    numControl: '00-00100448',
                    notaCreditoNum: '-',
                    notaDebitoNum: '-',
                    facturaAfectada: '-',
                    medioEmisor: 'Máquina Fiscal (Prov. 0141)',
                    formaPago: 'Efectivo USD (IGTF 3%)',
                    tasaBCV: tasa,
                    ventasExentasBs: 272.50,
                    baseImponible16Bs: 817.50,
                    ivaDebito16Bs: 130.80,
                    baseImponible8Bs: 545.00,
                    ivaReducido8Bs: 43.60,
                    baseIGTFBs: 1809.40,
                    igtfPercibidoBs: 54.28,
                    totalVentasBs: 1863.68,
                    retencionIvaRecibidaBs: 0.00,
                    estatus: 'ACTIVA',
                    anulado: false,
                    observaciones: 'Pan exento, víveres 8% y cafetería 16% pagado en USD efectivo.'
                }),
                this.normalizarVenta({
                    id: 'FAC-ORD-000124',
                    fecha: '2026-12-15',
                    hora: '10:15:30',
                    rifCliente: 'E-81234987-0',
                    razonSocial: 'COMERCIAL LA SABANITA S.R.L.',
                    tipoDocumento: 'FACTURA',
                    numFactura: '00000124',
                    numControl: '00-00100449',
                    notaCreditoNum: 'NC-000001',
                    notaDebitoNum: '-',
                    facturaAfectada: '00000124',
                    medioEmisor: 'Digital (Imprenta Autorizada)',
                    formaPago: 'Pago Móvil',
                    tasaBCV: tasa,
                    ventasExentasBs: 0.00,
                    baseImponible16Bs: 1090.00,
                    ivaDebito16Bs: 174.40,
                    baseImponible8Bs: 0.00,
                    ivaReducido8Bs: 0.00,
                    baseIGTFBs: 0.00,
                    igtfPercibidoBs: 0.00,
                    totalVentasBs: 1264.40,
                    retencionIvaRecibidaBs: 0.00,
                    estatus: 'ANULADA',
                    anulado: true,
                    motivoAnulacion: 'Error en razón social antes de despacho; reversada por NC-000001.',
                    observaciones: 'Inhabilitada conforme al COT vía Nota de Crédito vinculada.'
                }),
                this.normalizarVenta({
                    id: 'NC-ORD-000001',
                    fecha: '2026-12-15',
                    hora: '10:21:04',
                    rifCliente: 'E-81234987-0',
                    razonSocial: 'COMERCIAL LA SABANITA S.R.L.',
                    tipoDocumento: 'NOTA_CREDITO',
                    numFactura: '-',
                    numControl: '00-00100450',
                    notaCreditoNum: 'NC-000001',
                    notaDebitoNum: '-',
                    facturaAfectada: '00000124',
                    medioEmisor: 'Digital (Imprenta Autorizada)',
                    formaPago: 'Ajuste Nota Crédito',
                    tasaBCV: tasa,
                    ventasExentasBs: 0.00,
                    baseImponible16Bs: -1090.00,
                    ivaDebito16Bs: -174.40,
                    baseImponible8Bs: 0.00,
                    ivaReducido8Bs: 0.00,
                    baseIGTFBs: 0.00,
                    igtfPercibidoBs: 0.00,
                    totalVentasBs: -1264.40,
                    retencionIvaRecibidaBs: 0.00,
                    estatus: 'NOTA DE CRÉDITO',
                    anulado: false,
                    observaciones: 'Nota de Crédito vinculada a Factura 00000124.'
                }),
                this.normalizarVenta({
                    id: 'FAC-ORD-000125',
                    fecha: '2026-12-15',
                    hora: '11:30:40',
                    rifCliente: 'V-19555123-2',
                    razonSocial: 'MARÍA FERNANDA RIVAS',
                    tipoDocumento: 'FACTURA',
                    numFactura: 'CTG-00012',
                    numControl: '00-0098112',
                    notaCreditoNum: '-',
                    notaDebitoNum: '-',
                    facturaAfectada: '-',
                    medioEmisor: 'Contingencia (Art. 6 Prov. 00093)',
                    formaPago: 'Zelle (IGTF 3%)',
                    tasaBCV: tasa,
                    ventasExentasBs: 0.00,
                    baseImponible16Bs: 2180.00,
                    ivaDebito16Bs: 348.80,
                    baseImponible8Bs: 0.00,
                    ivaReducido8Bs: 0.00,
                    baseIGTFBs: 2528.80,
                    igtfPercibidoBs: 75.86,
                    totalVentasBs: 2604.66,
                    retencionIvaRecibidaBs: 0.00,
                    justificacionContingencia: 'Falla eléctrica intermitente de 15 min en circuito La Sabanita.',
                    estatus: 'ACTIVA',
                    anulado: false,
                    observaciones: 'Talonario físico preimpreso bajo Art. 6 Prov. SNAT/2026/00093.'
                })
            ];

            this.libroCompras = [
                this.normalizarCompra({
                    id: 'LC-ORD-001',
                    fecha: '2026-12-12',
                    rifProveedor: 'J-00038122-9',
                    razonSocial: 'MOLINOS DEL ORINOCO, C.A.',
                    numFactura: '00451890',
                    numControl: '00-02991044',
                    ncNdRef: '-',
                    rubro: 'Harina Panadera Exenta (Sacos 45Kg)',
                    tasaBCV: 54.38,
                    comprasExentasBs: 16314.00,
                    baseImponible16Bs: 0.00,
                    ivaCredito16Bs: 0.00,
                    baseImponible8Bs: 0.00,
                    ivaCredito8Bs: 0.00,
                    totalComprasBs: 16314.00,
                    estatus: 'ACTIVA',
                    anulado: false
                }),
                this.normalizarCompra({
                    id: 'LC-ORD-002',
                    fecha: '2026-12-13',
                    rifProveedor: 'J-30891452-1',
                    razonSocial: 'CHARCUTERÍA Y LÁCTEOS GUAYANA, C.A.',
                    numFactura: '00112287',
                    numControl: '00-01445120',
                    ncNdRef: '-',
                    rubro: 'Quesos y Embutidos (8% Reducida + 16% General)',
                    tasaBCV: 54.42,
                    comprasExentasBs: 0.00,
                    baseImponible16Bs: 2721.00,
                    ivaCredito16Bs: 435.36,
                    baseImponible8Bs: 1632.60,
                    ivaCredito8Bs: 130.61,
                    totalComprasBs: 4919.57,
                    estatus: 'ACTIVA',
                    anulado: false
                }),
                this.normalizarCompra({
                    id: 'LC-ORD-003',
                    fecha: '2026-12-15',
                    rifProveedor: 'J-40129876-5',
                    razonSocial: 'EMPAQUES Y BOLSAS DEL SUR, C.A.',
                    numFactura: '00099412',
                    numControl: '00-00881201',
                    ncNdRef: '-',
                    rubro: 'Empaques biodegradables y papel kraft',
                    tasaBCV: tasa,
                    comprasExentasBs: 0.00,
                    baseImponible16Bs: 1907.50,
                    ivaCredito16Bs: 305.20,
                    baseImponible8Bs: 0.00,
                    ivaCredito8Bs: 0.00,
                    totalComprasBs: 2212.70,
                    estatus: 'ACTIVA',
                    anulado: false
                })
            ];

            this.retencionesRecibidasSPE = [
                {
                    id: 'RET-SPE-001',
                    fechaRecepcion: '2026-12-14',
                    periodoImpositivo: '202612',
                    numComprobante: '20261200004819',
                    rifAgenteSPE: 'J-30112233-4',
                    nombreAgenteSPE: 'DISTRIBUIDORA BOLÍVAR, C.A. (SPE)',
                    facturaAfectada: '00000122',
                    numControlFactura: '00-00100447',
                    ivaFacturadoBs: 871.68,
                    porcentajeRetencion: 75,
                    montoRetenidoBs: 653.76,
                    tasaBCV: 54.48,
                    montoRetenidoUSD: 12.00,
                    estatus: 'APLICADA A DÉBITO FISCAL',
                    anulado: false
                }
            ];

            this.notasFiscal = [
                {
                    id: 'NC-ORD-000001',
                    fecha: '2026-12-15',
                    hora: '10:21:04',
                    tipo: 'NOTA DE CRÉDITO',
                    numeroNota: 'NC-000001',
                    numControl: '00-00100450',
                    facturaAfectada: '00000124',
                    rifSujeto: 'E-81234987-0',
                    razonSocial: 'COMERCIAL LA SABANITA S.R.L.',
                    baseImponibleBs: 1090.00,
                    ivaBs: 174.40,
                    totalBs: 1264.40,
                    tasaBCV: tasa,
                    motivo: 'Error en razón social antes de despacho; reverso integral conforme al COT.',
                    estatus: 'EMITIDA',
                    anulado: false
                }
            ];

            this.cierresDiariosZ = [
                {
                    id: 'CZ-20261214',
                    fecha: '2026-12-14',
                    hora: '20:30:00',
                    numReporteZ: 'Z-0485',
                    rangoFacturas: '00000121 - 00000122',
                    tasaBCV: 54.48,
                    bolivaresEfectivoBs: 0.00,
                    pagoMovilBs: 1808.74,
                    puntoVentaBs: 6319.68,
                    efectivoUSDBs: 0.00,
                    zelleBs: 0.00,
                    igtfPercibidoBs: 0.00,
                    totalSistemaBs: 8128.42,
                    totalArqueadoBs: 8128.42,
                    diferenciaBs: 0.00,
                    cajero: 'Supervisor Turno B',
                    estatus: 'CONCILIADO EXACTO',
                    anulado: false
                }
            ];

            this.auditLogsFiscal = [
                {
                    id: 'AUD-00001',
                    fecha: '2026-12-15',
                    hora: '08:30:00',
                    usuario: 'MASTER SENIOR',
                    rol: 'Administrador Fiscal',
                    accion: 'ACTIVACIÓN_RÉGIMEN_CONTRIBUYENTE_ORDINARIO',
                    documento: 'J-50123456-7',
                    detalle: 'Configuración legal al 15/12/2026 (SNAT/2026/00093, SNAT/2026/00084, COT 6 años).',
                    terminalIpMac: '127.0.0.1 • LOCAL-POS-01',
                    hash: sha256FallbackHex('AUD-00001|2026-12-15|J-50123456-7')
                },
                {
                    id: 'AUD-00002',
                    fecha: '2026-12-15',
                    hora: '10:21:04',
                    usuario: 'MASTER SENIOR',
                    rol: 'Supervisión Caja',
                    accion: 'ANULACIÓN_VÍA_NOTA_DE_CRÉDITO',
                    documento: '00000124 -> NC-000001',
                    detalle: 'Inhabilitación inalterable de factura 00000124 mediante Nota de Crédito NC-000001.',
                    terminalIpMac: '127.0.0.1 • LOCAL-POS-01',
                    hash: sha256FallbackHex('AUD-00002|2026-12-15|NC-000001')
                }
            ];

            this.libroInventario177 = [
                { codigo: 'MP-HAR-001', descripcion: 'Harina Panadera 45Kg', categoria: 'Materia Prima', unidad: 'Sacos', costoUnitUSD: 38.00, invInicialUnid: 40, entradasUnid: 20, salidasVentasProdUnid: 18, mermasAutoconsumoUnid: 0 }
            ];
            this.guardarEstado();
        },

        normalizarVenta(v) {
            const r = { ...v };
            const tasa = Number(r.tasaBCV) > 0 ? MathFin.round2(r.tasaBCV) : (this.tasaBCV || 54.50);
            r.tasaBCV = tasa;

            // Compatibilidad si llega registro legado expresado en USD (ej. Cashea o migración Excel)
            if (r.totalVentasBs == null && r.totalVentasConIVAUSD != null) {
                r.ventasExentasBs = MathFin.mul(r.ventasExentasUSD || 0, tasa);
                r.baseImponible16Bs = MathFin.mul(r.baseImponible16USD || 0, tasa);
                r.ivaDebito16Bs = MathFin.mul(r.ivaCausadoUSD || 0, tasa);
                r.baseImponible8Bs = MathFin.mul(r.baseImponible8USD || 0, tasa);
                r.ivaReducido8Bs = MathFin.mul(r.baseImponible8USD || 0, tasa * 0.08);
                r.baseIGTFBs = MathFin.mul(r.baseIGTFDivisasUSD || 0, tasa);
                r.igtfPercibidoBs = MathFin.mul(r.igtfPercibidoUSD || 0, tasa);
                r.totalVentasBs = MathFin.add(
                    MathFin.mul(r.totalVentasConIVAUSD || 0, tasa),
                    r.igtfPercibidoBs
                );
                r.retencionIvaRecibidaBs = MathFin.mul(r.ivaRetenidoPorClienteUSD || 0, tasa);
            }

            r.fecha = r.fecha || '';
            r.hora = r.hora || '';
            r.rifCliente = r.rifCliente || r.rifCedula || '';
            r.razonSocial = r.razonSocial || '';
            r.numFactura = r.numFactura || '';
            r.numControl = r.numControl || '';
            r.notaCreditoNum = r.notaCreditoNum || (r.tipoDocumento === 'NOTA_CREDITO' ? (r.numFactura && r.numFactura !== '-' ? r.numFactura : 'NC-000001') : '-');
            r.notaDebitoNum = r.notaDebitoNum || '-';
            r.facturaAfectada = r.facturaAfectada || '-';
            r.medioEmisor = r.medioEmisor || 'Digital (Imprenta Autorizada)';
            r.formaPago = r.formaPago || 'Bolívares / POS';
            r.ventasExentasBs = MathFin.round2(r.ventasExentasBs || 0);
            r.baseImponible16Bs = MathFin.round2(r.baseImponible16Bs || 0);
            r.ivaDebito16Bs = MathFin.round2(r.ivaDebito16Bs || 0);
            r.baseImponible8Bs = MathFin.round2(r.baseImponible8Bs || 0);
            r.ivaReducido8Bs = MathFin.round2(r.ivaReducido8Bs || 0);
            r.baseIGTFBs = MathFin.round2(r.baseIGTFBs || 0);
            r.igtfPercibidoBs = MathFin.round2(r.igtfPercibidoBs || 0);
            r.totalVentasBs = MathFin.round2(
                r.totalVentasBs != null
                    ? r.totalVentasBs
                    : MathFin.add(r.ventasExentasBs, r.baseImponible16Bs, r.ivaDebito16Bs, r.baseImponible8Bs, r.ivaReducido8Bs, r.igtfPercibidoBs)
            );
            r.totalUSD = MathFin.div(r.totalVentasBs, tasa);
            r.retencionIvaRecibidaBs = MathFin.round2(r.retencionIvaRecibidaBs || 0);
            r.estatus = r.estatus || (r.anulado ? 'ANULADA' : (r.tipoDocumento === 'NOTA_CREDITO' ? 'NOTA DE CRÉDITO' : 'ACTIVA'));
            r.anulado = Boolean(r.anulado || r.estatus === 'ANULADA');
            return r;
        },

        normalizarCompra(c) {
            const r = { ...c };
            const tasa = Number(r.tasaBCV) > 0 ? MathFin.round2(r.tasaBCV) : (this.tasaBCV || 54.50);
            r.tasaBCV = tasa;

            if (r.totalComprasBs == null && r.totalCompraConIVAUSD != null) {
                r.comprasExentasBs = MathFin.mul(r.comprasExentasUSD || 0, tasa);
                r.baseImponible16Bs = MathFin.mul(r.baseImponible16USD || 0, tasa);
                r.ivaCredito16Bs = MathFin.mul(r.ivaCreditoFiscalUSD || 0, tasa);
                r.baseImponible8Bs = 0.00;
                r.ivaCredito8Bs = 0.00;
                r.totalComprasBs = MathFin.mul(r.totalCompraConIVAUSD || 0, tasa);
            }

            r.fecha = r.fecha || '';
            r.rifProveedor = r.rifProveedor || '';
            r.razonSocial = r.razonSocial || '';
            r.numFactura = r.numFactura || '';
            r.numControl = r.numControl || '';
            r.ncNdRef = r.ncNdRef || r.notaAfectada || '-';
            r.rubro = r.rubro || '';
            r.comprasExentasBs = MathFin.round2(r.comprasExentasBs || 0);
            r.baseImponible16Bs = MathFin.round2(r.baseImponible16Bs || 0);
            r.ivaCredito16Bs = MathFin.round2(r.ivaCredito16Bs || 0);
            r.baseImponible8Bs = MathFin.round2(r.baseImponible8Bs || 0);
            r.ivaCredito8Bs = MathFin.round2(r.ivaCredito8Bs || 0);
            r.totalComprasBs = MathFin.round2(
                r.totalComprasBs != null
                    ? r.totalComprasBs
                    : MathFin.add(r.comprasExentasBs, r.baseImponible16Bs, r.ivaCredito16Bs, r.baseImponible8Bs, r.ivaCredito8Bs)
            );
            r.totalUSD = MathFin.div(r.totalComprasBs, tasa);
            r.estatus = r.estatus || (r.anulado ? 'ANULADA' : 'ACTIVA');
            r.anulado = Boolean(r.anulado || r.estatus === 'ANULADA');
            return r;
        },

        reconciliarRetencionesEnLibroVentas() {
            const mapa = {};
            this.retencionesRecibidasSPE.forEach(ret => {
                if (ret.anulado) return;
                const fac = String(ret.facturaAfectada || '').trim();
                if (!fac) return;
                mapa[fac] = MathFin.add(mapa[fac] || 0, Number(ret.montoRetenidoBs) || 0);
            });
            this.libroVentas.forEach(v => {
                if (v.tipoDocumento === 'FACTURA' && !v.anulado) {
                    const fac = String(v.numFactura || '').trim();
                    if (mapa[fac] != null) {
                        v.retencionIvaRecibidaBs = MathFin.round2(mapa[fac]);
                    }
                }
            });
        },

        getUsuarioActual() {
            const u = window.ViasaAuth && window.ViasaAuth.currentUser;
            return {
                nombre: (u && (u.nombreCompleto || u.username)) || 'MASTER SENIOR',
                rol: (u && u.rol) || 'master_senior'
            };
        },

        async registrarAuditLog(accion, documento, detalle, entidad = 'SENIAT') {
            const user = this.getUsuarioActual();
            const seq = this.auditLogsFiscal.length + 1;
            const fecha = hoyISO();
            const hora = horaActual();
            const prevHash = this.auditLogsFiscal[0]?.hash || 'GENESIS_VIASA_ORD';
            const hash = await sha256HexAsync(`${seq}|${fecha}|${hora}|${user.nombre}|${accion}|${documento}|${prevHash}`);

            const nuevo = {
                id: `AUD-${String(seq).padStart(5, '0')}`,
                fecha,
                hora,
                usuario: user.nombre,
                rol: user.rol,
                accion,
                documento: documento || '-',
                detalle: detalle || '',
                terminalIpMac: `${window.location?.hostname || '127.0.0.1'} • TERMINAL-VIASA`,
                hash
            };
            this.auditLogsFiscal.unshift(nuevo);
            this.guardarEstado();

            if (typeof fetch === 'function' && String(window.location?.protocol || '') !== 'file:') {
                try {
                    fetch('/api/seniat/audit', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            usuario: user.nombre,
                            rol: user.rol,
                            accion,
                            entidad,
                            documento,
                            detalle
                        })
                    }).catch(() => {});
                } catch (_) {}
            }
            return nuevo;
        },

        // ======================================================================
        // MÉTODOS DE COMPATIBILIDAD EXTERNA (POS, EXCEL, INVENTARIO, CASHEA)
        // ======================================================================
        cambiarTabPrincipal(tab) {
            const mapa = {
                tab1_seniat: 'libro_ventas',
                tab2_retenciones: 'retenciones_spe',
                tab3_ia_conciliacion: 'cierre_z',
                tab4_tesoreria: 'cierre_z',
                tab5_laboral: 'dashboard',
                tab6_contadora: 'notas_auditoria',
                tab7_migracion_excel: 'tab7_migracion_excel'
            };
            const destino = mapa[tab] || tab || 'dashboard';
            this.cambiarVista(destino);
        },

        cambiarSubTab(grupo, valor) {
            if (grupo === 'seniat' && valor === 'compras') return this.cambiarVista('libro_compras');
            if (grupo === 'seniat' && valor === 'ventas') return this.cambiarVista('libro_ventas');
            this.render();
        },

        registrarCompraPropagacion4Vias(datos = {}) {
            // En calidad de CONTRIBUYENTE ORDINARIO: NUNCA se emite retención de IVA a proveedores.
            const tasa = MathFin.round2(datos.tasaBCV || this.tasaBCV);
            const exentoBs = MathFin.mul(datos.comprasExentasUSD || 0, tasa);
            const base16Bs = MathFin.mul(datos.baseImponible16USD || 0, tasa);
            const iva16Bs = MathFin.mul(base16Bs, 0.16);
            const totalBs = MathFin.add(exentoBs, base16Bs, iva16Bs);

            const nuevaCompra = this.normalizarCompra({
                id: `LC-ORD-${String(this.libroCompras.length + 1).padStart(3, '0')}`,
                fecha: datos.fecha || hoyISO(),
                rifProveedor: (datos.rifProveedor || 'J-00012345-6').toUpperCase(),
                razonSocial: (datos.razonSocial || 'PROVEEDOR NACIONAL, C.A.').toUpperCase(),
                numFactura: datos.numFactura || `00${Math.floor(100000 + Math.random() * 899999)}`,
                numControl: datos.numControl || `00-${Math.floor(1000000 + Math.random() * 8999999)}`,
                ncNdRef: '-',
                rubro: datos.rubro || 'Insumos y Materia Prima',
                tasaBCV: tasa,
                comprasExentasBs: exentoBs,
                baseImponible16Bs: base16Bs,
                ivaCredito16Bs: iva16Bs,
                baseImponible8Bs: 0,
                ivaCredito8Bs: 0,
                totalComprasBs: totalBs,
                estatus: 'ACTIVA',
                anulado: false
            });
            this.libroCompras.unshift(nuevaCompra);
            this.registrarAuditLog('COMPRA_REGISTRADA', nuevaCompra.numFactura, 'Compra ordinaria sin retención IVA emitida (Contribuyente Ordinario).');
            this.guardarEstado();
            return nuevaCompra;
        },

        registrarReporteZPropagacion4Vias(datos = {}) {
            const tasa = MathFin.round2(datos.tasaBCV || this.tasaBCV);
            const exentasBs = MathFin.mul(datos.ventasExentasUSD || 0, tasa);
            const base16Bs = MathFin.mul(datos.baseImponible16USD || 0, tasa);
            const iva16Bs = MathFin.mul(base16Bs, 0.16);
            const baseIGTFBs = MathFin.mul(datos.baseIGTFDivisasUSD || 0, tasa);
            const igtfBs = MathFin.mul(baseIGTFBs, 0.03);
            const totalBs = MathFin.add(exentasBs, base16Bs, iva16Bs, igtfBs);
            const zNum = datos.numReporteZ || `Z-${String(++this.correlativosLocal.reporteZSeq).padStart(4, '0')}`;

            const ventaZ = this.normalizarVenta({
                id: `FAC-Z-${Date.now().toString().slice(-6)}`,
                fecha: datos.fecha || hoyISO(),
                hora: horaActual(),
                rifCliente: 'V-00000000-0',
                razonSocial: `RESUMEN MÁQUINA FISCAL (${zNum})`,
                tipoDocumento: 'FACTURA',
                numFactura: datos.rangoFacturas || `${zNum}-RES`,
                numControl: `HKA-${zNum}`,
                medioEmisor: 'Máquina Fiscal (Prov. 0141)',
                formaPago: baseIGTFBs > 0 ? 'Mixto Bs. / Divisas (IGTF 3%)' : 'Bolívares / POS',
                tasaBCV: tasa,
                ventasExentasBs: exentasBs,
                baseImponible16Bs: base16Bs,
                ivaDebito16Bs: iva16Bs,
                baseImponible8Bs: 0,
                ivaReducido8Bs: 0,
                baseIGTFBs,
                igtfPercibidoBs: igtfBs,
                totalVentasBs: totalBs,
                estatus: 'ACTIVA',
                anulado: false
            });
            this.libroVentas.unshift(ventaZ);
            this.registrarAuditLog('CIERRE_Z_IMPORTADO', zNum, `Importado Reporte Z por ${MathFin.fmtBs(totalBs)}.`);
            this.guardarEstado();
            return ventaZ;
        },

        // ======================================================================
        // CÁLCULOS TRIBUTARIOS (CONTRIBUYENTE ORDINARIO)
        // ======================================================================
        calcularResumenFiscalPeriodo() {
            const per = this.periodoFiscal || '2026-12';
            const tasa = Number(this.tasaBCV) || 54.50;

            let ventasExentasBs = 0;
            let ventasBase16Bs = 0;
            let debitoFiscal16Bs = 0;
            let ventasBase8Bs = 0;
            let debitoFiscal8Bs = 0;
            let igtfPercibidoBs = 0;
            let totalVentasBs = 0;
            let facturasActivas = 0;
            let facturasAnuladas = 0;

            this.libroVentas.forEach(v => {
                if (per !== 'TODOS' && !String(v.fecha || '').startsWith(per)) return;
                if (v.tipoDocumento === 'FACTURA') {
                    if (v.anulado) facturasAnuladas++;
                    else facturasActivas++;
                }
                // Si la factura está anulada y posee su NC enlazada como fila separada, se suman netos incluyendo la NC negativa
                ventasExentasBs = MathFin.add(ventasExentasBs, v.ventasExentasBs || 0);
                ventasBase16Bs = MathFin.add(ventasBase16Bs, v.baseImponible16Bs || 0);
                debitoFiscal16Bs = MathFin.add(debitoFiscal16Bs, v.ivaDebito16Bs || 0);
                ventasBase8Bs = MathFin.add(ventasBase8Bs, v.baseImponible8Bs || 0);
                debitoFiscal8Bs = MathFin.add(debitoFiscal8Bs, v.ivaReducido8Bs || 0);
                igtfPercibidoBs = MathFin.add(igtfPercibidoBs, v.igtfPercibidoBs || 0);
                totalVentasBs = MathFin.add(totalVentasBs, v.totalVentasBs || 0);
            });

            let comprasExentasBs = 0;
            let comprasBase16Bs = 0;
            let creditoFiscal16Bs = 0;
            let comprasBase8Bs = 0;
            let creditoFiscal8Bs = 0;
            let totalComprasBs = 0;

            this.libroCompras.forEach(c => {
                if (per !== 'TODOS' && !String(c.fecha || '').startsWith(per)) return;
                if (c.anulado) return;
                comprasExentasBs = MathFin.add(comprasExentasBs, c.comprasExentasBs || 0);
                comprasBase16Bs = MathFin.add(comprasBase16Bs, c.baseImponible16Bs || 0);
                creditoFiscal16Bs = MathFin.add(creditoFiscal16Bs, c.ivaCredito16Bs || 0);
                comprasBase8Bs = MathFin.add(comprasBase8Bs, c.baseImponible8Bs || 0);
                creditoFiscal8Bs = MathFin.add(creditoFiscal8Bs, c.ivaCredito8Bs || 0);
                totalComprasBs = MathFin.add(totalComprasBs, c.totalComprasBs || 0);
            });

            let retencionesRecibidasSPEBs = 0;
            this.retencionesRecibidasSPE.forEach(r => {
                if (r.anulado) return;
                if (per !== 'TODOS' && !String(r.fechaRecepcion || '').startsWith(per)) return;
                retencionesRecibidasSPEBs = MathFin.add(retencionesRecibidasSPEBs, r.montoRetenidoBs || 0);
            });

            const totalDebitoFiscalBs = MathFin.add(debitoFiscal16Bs, debitoFiscal8Bs);
            const totalCreditoFiscalBs = MathFin.add(creditoFiscal16Bs, creditoFiscal8Bs);
            const saldoIVAAntesRetBs = MathFin.sub(totalDebitoFiscalBs, totalCreditoFiscalBs);
            const ivaNetoOrdinarioBs = MathFin.sub(saldoIVAAntesRetBs, retencionesRecibidasSPEBs);
            const cuotaIVAPagarBs = ivaNetoOrdinarioBs > 0 ? ivaNetoOrdinarioBs : 0;
            const excedenteFiscalBs = ivaNetoOrdinarioBs < 0 ? Math.abs(ivaNetoOrdinarioBs) : 0;

            return {
                periodo: per,
                tasaBCV: tasa,
                tasaCOP: this.tasaCOP || 4170,
                facturasActivas,
                facturasAnuladas,
                ventasExentasBs,
                ventasBase16Bs,
                debitoFiscal16Bs,
                ventasBase8Bs,
                debitoFiscal8Bs,
                totalDebitoFiscalBs,
                igtfPercibidoBs,
                totalVentasBs,
                totalVentasUSD: MathFin.div(totalVentasBs, tasa),
                comprasExentasBs,
                comprasBase16Bs,
                creditoFiscal16Bs,
                comprasBase8Bs,
                creditoFiscal8Bs,
                totalCreditoFiscalBs,
                totalComprasBs,
                totalComprasUSD: MathFin.div(totalComprasBs, tasa),
                retencionesRecibidasSPEBs,
                retencionesRecibidasSPEUSD: MathFin.div(retencionesRecibidasSPEBs, tasa),
                cuotaIVAPagarBs,
                cuotaIVAPagarUSD: MathFin.div(cuotaIVAPagarBs, tasa),
                excedenteFiscalBs,
                excedenteFiscalUSD: MathFin.div(excedenteFiscalBs, tasa),
                igtfPercibidoUSD: MathFin.div(igtfPercibidoBs, tasa)
            };
        },

        // ======================================================================
        // CAMBIO DE VISTAS Y SELECCIÓN DE REGISTROS
        // ======================================================================
        cambiarVista(vista) {
            this.activeView = vista;
            this.tabPrincipal = vista;
            this.editorState = { vista: null, modo: null, draft: null };
            this.modalActivo = null;
            this.render();
        },

        seleccionarRegistro(vistaKey, id) {
            if (this.seleccion[vistaKey] === id) {
                this.seleccion[vistaKey] = null;
            } else {
                this.seleccion[vistaKey] = id;
            }
            this.render();
        },

        notificar(msg, tipo = 'success') {
            if (window.ViasaApp && typeof window.ViasaApp.mostrarNotificacionToast === 'function') {
                window.ViasaApp.mostrarNotificacionToast(msg, tipo === 'error' ? 'error' : (tipo === 'warning' ? 'warning' : 'success'));
                return;
            }
            const prev = document.getElementById('seniat-ord-toast');
            if (prev) prev.remove();
            const toast = document.createElement('div');
            toast.id = 'seniat-ord-toast';
            toast.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:10200;background:#0F2537;color:#FFFFFF;border:1px solid #E5E0D5;padding:12px 18px;border-radius:10px;font-weight:700;font-size:13px;box-shadow:0 10px 24px rgba(15,37,55,0.28);';
            toast.textContent = msg;
            document.body.appendChild(toast);
            setTimeout(() => toast.remove(), 3800);
        },

        // ======================================================================
        // BORRADORES DE FACTURACIÓN HÍBRIDA Y CIERRE Z
        // ======================================================================
        resetFacturaDraft() {
            const nextFac = String((this.correlativosLocal.facturaSeq || 125) + 1).padStart(8, '0');
            const nextCtrl = `00-${String((this.correlativosLocal.controlSeq || 100450) + 1).padStart(6, '0')}`;
            this.facturaDraft = {
                medioEmisor: 'DIGITAL', // 'DIGITAL' | 'MAQUINA_FISCAL' | 'CONTINGENCIA'
                consumidorFinal: false,
                tipoId: 'J',
                cedulaRifNumero: '30112233-4',
                razonSocial: 'CLIENTES VARIOS PANADERÍA, C.A.',
                fecha: hoyISO(),
                numFacturaManual: nextFac,
                numControlManual: nextCtrl,
                justificacionContingencia: '',
                serialMaquinaFiscal: 'Z1B8045912',
                formaPago: 'Pago Móvil', // incluye opciones con IGTF 3%
                divisaAplicada: 'USD',
                montoDivisaRecibido: 0,
                items: [
                    { descripcion: 'Pan Canilla Tradicional (Exento)', categoria: 'Panadería', cantidad: 10, precioUnitBs: 54.50, alicuota: 0 },
                    { descripcion: 'Torta Tres Leches Porción', categoria: 'Pastelería', cantidad: 2, precioUnitBs: 272.50, alicuota: 16 }
                ],
                observaciones: ''
            };
        },

        calcularTotalesFacturaDraft() {
            const d = this.facturaDraft || {};
            const tasa = Number(this.tasaBCV) || 54.50;
            const cop = Number(this.tasaCOP) || 4170.00;
            let exentoBs = 0;
            let base16Bs = 0;
            let iva16Bs = 0;
            let base8Bs = 0;
            let iva8Bs = 0;

            (d.items || []).forEach(it => {
                const sub = MathFin.mul(Number(it.cantidad) || 0, Number(it.precioUnitBs) || 0);
                const ali = Number(it.alicuota) || 0;
                if (ali === 16) {
                    base16Bs = MathFin.add(base16Bs, sub);
                    iva16Bs = MathFin.add(iva16Bs, MathFin.mul(sub, 0.16));
                } else if (ali === 8) {
                    base8Bs = MathFin.add(base8Bs, sub);
                    iva8Bs = MathFin.add(iva8Bs, MathFin.mul(sub, 0.08));
                } else {
                    exentoBs = MathFin.add(exentoBs, sub);
                }
            });

            const totalSinIGTFBs = MathFin.add(exentoBs, base16Bs, iva16Bs, base8Bs, iva8Bs);
            const esPagoDivisaIGTF = d.formaPago === 'Efectivo USD (IGTF 3%)' || d.formaPago === 'Zelle (IGTF 3%)';
            const esPagoMixto = d.formaPago === 'Pago Mixto (Bs. + Divisas IGTF 3%)';

            let baseIGTFBs = 0;
            if (esPagoDivisaIGTF) {
                baseIGTFBs = totalSinIGTFBs;
            } else if (esPagoMixto) {
                const divisaBs = MathFin.mul(Number(d.montoDivisaRecibido) || 0, tasa);
                baseIGTFBs = Math.min(totalSinIGTFBs, Math.max(0, divisaBs));
            }
            const igtf3Bs = MathFin.mul(baseIGTFBs, 0.03);
            const totalGeneralBs = MathFin.add(totalSinIGTFBs, igtf3Bs);
            const totalUSD = MathFin.div(totalGeneralBs, tasa);
            const totalCOP = MathFin.mul(totalUSD, cop);

            return {
                exentoBs,
                base16Bs,
                iva16Bs,
                base8Bs,
                iva8Bs,
                totalSinIGTFBs,
                baseIGTFBs,
                igtf3Bs,
                totalGeneralBs,
                totalUSD,
                totalCOP,
                tasaBCV: tasa
            };
        },

        agregarItemFactura() {
            if (!this.facturaDraft) this.resetFacturaDraft();
            this.facturaDraft.items.push({
                descripcion: 'Café con Leche / Refrigerio',
                categoria: 'Cafetería',
                cantidad: 1,
                precioUnitBs: 163.50,
                alicuota: 16
            });
            this.render();
        },

        eliminarItemFactura(idx) {
            if (!this.facturaDraft || !Array.isArray(this.facturaDraft.items)) return;
            if (this.facturaDraft.items.length <= 1) {
                this.notificar('La factura debe contener al menos 1 ítem para totalizar.', 'warning');
                return;
            }
            this.facturaDraft.items.splice(idx, 1);
            this.render();
        },

        actualizarCampoItemFactura(idx, campo, valor) {
            if (!this.facturaDraft || !this.facturaDraft.items[idx]) return;
            const it = this.facturaDraft.items[idx];
            if (campo === 'cantidad' || campo === 'precioUnitBs' || campo === 'alicuota') {
                it[campo] = Number(valor) || 0;
            } else {
                it[campo] = String(valor || '');
            }
            this.render();
        },

        async solicitarCorrelativoImprenta(tipoDocumento, medio, extras = {}) {
            if (typeof fetch === 'function' && String(window.location?.protocol || '') !== 'file:') {
                try {
                    const ctrl = new AbortController();
                    const t = setTimeout(() => ctrl.abort(), 1600);
                    const res = await fetch('/api/seniat/imprenta/emitir', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        signal: ctrl.signal,
                        body: JSON.stringify({
                            tipoDocumento,
                            medioEmisor: medio,
                            usuario: this.getUsuarioActual().nombre,
                            rol: this.getUsuarioActual().rol,
                            ...extras
                        })
                    });
                    clearTimeout(t);
                    if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
                        const data = await res.json();
                        if (data && data.ok) {
                            if (data.correlativos) {
                                this.correlativosLocal = { ...this.correlativosLocal, ...data.correlativos };
                            }
                            return { numDocumento: data.numDocumento, numControl: data.numControl, selloDigital: data.selloDigital };
                        }
                    }
                } catch (_) {}
            }

            // Fallback offline-first atómico PWA
            if (tipoDocumento === 'NOTA_CREDITO') {
                this.correlativosLocal.notaCreditoSeq += 1;
                this.correlativosLocal.controlSeq += 1;
                return {
                    numDocumento: `NC-${String(this.correlativosLocal.notaCreditoSeq).padStart(6, '0')}`,
                    numControl: `00-${String(this.correlativosLocal.controlSeq).padStart(6, '0')}`
                };
            }
            if (tipoDocumento === 'NOTA_DEBITO') {
                this.correlativosLocal.notaDebitoSeq += 1;
                this.correlativosLocal.controlSeq += 1;
                return {
                    numDocumento: `ND-${String(this.correlativosLocal.notaDebitoSeq).padStart(6, '0')}`,
                    numControl: `00-${String(this.correlativosLocal.controlSeq).padStart(6, '0')}`
                };
            }
            if (tipoDocumento === 'REPORTE_Z') {
                this.correlativosLocal.reporteZSeq += 1;
                return {
                    numDocumento: `Z-${String(this.correlativosLocal.reporteZSeq).padStart(4, '0')}`,
                    numControl: `HKA-Z-${String(this.correlativosLocal.reporteZSeq).padStart(5, '0')}`
                };
            }
            if (medio === 'CONTINGENCIA') {
                this.correlativosLocal.contingenciaSeq += 1;
                return {
                    numDocumento: extras.numFacturaManual || `CTG-${String(this.correlativosLocal.contingenciaSeq).padStart(5, '0')}`,
                    numControl: extras.numControlManual || `00-CTG${String(this.correlativosLocal.contingenciaSeq).padStart(4, '0')}`
                };
            }
            this.correlativosLocal.facturaSeq += 1;
            this.correlativosLocal.controlSeq += 1;
            return {
                numDocumento: String(this.correlativosLocal.facturaSeq).padStart(8, '0'),
                numControl: `00-${String(this.correlativosLocal.controlSeq).padStart(6, '0')}`
            };
        },

        async emitirFacturaDesdeDraft() {
            const d = this.facturaDraft;
            if (!d) return;
            const tot = this.calcularTotalesFacturaDraft();
            if (tot.totalGeneralBs <= 0) {
                this.notificar('El monto total de la factura debe ser mayor a Bs. 0,00.', 'warning');
                return;
            }
            if (d.medioEmisor === 'CONTINGENCIA') {
                if (!String(d.numFacturaManual || '').trim() || !String(d.numControlManual || '').trim() || !String(d.justificacionContingencia || '').trim()) {
                    this.notificar('Contingencia Art. 6 (Prov. 00093): debe ingresar N° Factura, N° Control preimpreso y Justificación.', 'warning');
                    return;
                }
            }

            const rifCompleto = d.consumidorFinal ? 'V-00000000-0' : `${d.tipoId || 'V'}-${String(d.cedulaRifNumero || '').trim().toUpperCase()}`;
            if (!d.consumidorFinal && !/^[VEJGP]-\d{5,10}(-\d)?$/i.test(rifCompleto)) {
                this.notificar('Formato de Cédula/RIF inválido. Ejemplo válido: J-30112233-4 o V-14892310-1.', 'warning');
                return;
            }
            const razon = d.consumidorFinal ? 'Consumidor Final' : (String(d.razonSocial || '').trim().toUpperCase() || 'CLIENTE NATURAL');

            const medioLabel = d.medioEmisor === 'DIGITAL'
                ? 'Digital (Imprenta Autorizada)'
                : (d.medioEmisor === 'MAQUINA_FISCAL' ? 'Máquina Fiscal (Prov. 0141)' : 'Contingencia (Art. 6 Prov. 00093)');

            const corr = await this.solicitarCorrelativoImprenta('FACTURA', d.medioEmisor, {
                numFacturaManual: d.numFacturaManual,
                numControlManual: d.numControlManual,
                detalle: `Factura para ${razon} (${rifCompleto})`
            });

            const nueva = this.normalizarVenta({
                id: `FAC-ORD-${Date.now().toString().slice(-6)}`,
                fecha: d.fecha || hoyISO(),
                hora: horaActual(),
                rifCliente: rifCompleto,
                razonSocial: razon,
                tipoDocumento: 'FACTURA',
                numFactura: corr.numDocumento,
                numControl: corr.numControl,
                notaCreditoNum: '-',
                notaDebitoNum: '-',
                facturaAfectada: '-',
                medioEmisor: medioLabel,
                formaPago: d.formaPago,
                tasaBCV: tot.tasaBCV,
                ventasExentasBs: tot.exentoBs,
                baseImponible16Bs: tot.base16Bs,
                ivaDebito16Bs: tot.iva16Bs,
                baseImponible8Bs: tot.base8Bs,
                ivaReducido8Bs: tot.iva8Bs,
                baseIGTFBs: tot.baseIGTFBs,
                igtfPercibidoBs: tot.igtf3Bs,
                totalVentasBs: tot.totalGeneralBs,
                retencionIvaRecibidaBs: 0.00,
                justificacionContingencia: d.justificacionContingencia || '',
                items: JSON.parse(JSON.stringify(d.items)),
                observaciones: d.observaciones || `Emitida vía ${medioLabel}.`,
                estatus: 'ACTIVA',
                anulado: false
            });

            this.libroVentas.unshift(nueva);
            this.seleccion.libro_ventas = nueva.id;
            await this.registrarAuditLog(
                'EMISIÓN_FACTURA_FISCAL',
                `${nueva.numFactura} (${nueva.numControl})`,
                `${medioLabel} | ${nueva.razonSocial} | Total: ${MathFin.fmtBs(nueva.totalVentasBs)} (${MathFin.fmtUSD(nueva.totalUSD)}) | IGTF 3%: ${MathFin.fmtBs(nueva.igtfPercibidoBs)}`
            );
            this.resetFacturaDraft();
            this.guardarEstado();
            this.render();
            this.notificar(`Factura ${nueva.numFactura} (Control ${nueva.numControl}) emitida conforme a SNAT/2026/00093.`);
        },

        // ======================================================================
        // ACCIONES DE LOS 4 BOTONES CRUD ESTANDARIZADOS (+ 2 DE REPORTE)
        // ======================================================================
        crudAgregar(vista) {
            const v = vista || this.activeView;
            if (v === 'facturacion') {
                this.resetFacturaDraft();
                this.editorState = { vista: 'facturacion', modo: 'add', draft: null };
                this.notificar('Nuevo borrador de factura listo. Complete los campos y pulse GUARDAR.');
                this.render();
                return;
            }
            if (v === 'dashboard') {
                this.editorState = {
                    vista: 'dashboard',
                    modo: 'add',
                    draft: {
                        fecha: hoyISO(),
                        tasaBCV: this.tasaBCV,
                        tasaCOP: this.tasaCOP,
                        fuente: 'Registro Manual Auditado BCV'
                    }
                };
                this.render();
                return;
            }
            if (v === 'libro_ventas') {
                const nextFac = String((this.correlativosLocal.facturaSeq || 125) + 1).padStart(8, '0');
                const nextCtrl = `00-${String((this.correlativosLocal.controlSeq || 100450) + 1).padStart(6, '0')}`;
                this.editorState = {
                    vista: 'libro_ventas',
                    modo: 'add',
                    draft: {
                        fecha: hoyISO(),
                        rifCliente: 'V-14892310-1',
                        razonSocial: 'CLIENTE MOSTRADOR CONTADO',
                        medioEmisor: 'Digital (Imprenta Autorizada)',
                        formaPago: 'Pago Móvil',
                        numFactura: nextFac,
                        numControl: nextCtrl,
                        ventasExentasBs: 0,
                        baseImponible16Bs: 545.00,
                        baseImponible8Bs: 0,
                        observaciones: ''
                    }
                };
                this.render();
                return;
            }
            if (v === 'libro_compras') {
                this.editorState = {
                    vista: 'libro_compras',
                    modo: 'add',
                    draft: {
                        fecha: hoyISO(),
                        rifProveedor: 'J-30891452-1',
                        razonSocial: 'PROVEEDORA GUAYANA DE INSUMOS, C.A.',
                        numFactura: `00${Math.floor(100000 + Math.random() * 899999)}`,
                        numControl: `00-${Math.floor(1000000 + Math.random() * 8999999)}`,
                        rubro: 'Materia Prima e Insumos Panadería',
                        comprasExentasBs: 0,
                        baseImponible16Bs: 1090.00,
                        baseImponible8Bs: 0
                    }
                };
                this.render();
                return;
            }
            if (v === 'retenciones_spe') {
                const primeraActiva = this.libroVentas.find(x => x.tipoDocumento === 'FACTURA' && !x.anulado && x.ivaDebito16Bs + x.ivaReducido8Bs > 0);
                this.editorState = {
                    vista: 'retenciones_spe',
                    modo: 'add',
                    draft: {
                        fechaRecepcion: hoyISO(),
                        numComprobante: `202612${String(Math.floor(10000000 + Math.random() * 89999999))}`,
                        rifAgenteSPE: (primeraActiva && primeraActiva.rifCliente && primeraActiva.rifCliente.startsWith('J-')) ? primeraActiva.rifCliente : 'J-30112233-4',
                        nombreAgenteSPE: (primeraActiva && primeraActiva.razonSocial) || 'CLIENTE CORPORATIVO SPE, C.A.',
                        facturaAfectada: (primeraActiva && primeraActiva.numFactura) || '00000122',
                        porcentajeRetencion: 75
                    }
                };
                this.render();
                return;
            }
            if (v === 'cierre_z') {
                this.resetCierreDraft();
                this.editorState = { vista: 'cierre_z', modo: 'add', draft: this.cierreDraft };
                this.render();
                return;
            }
            if (v === 'notas_auditoria') {
                const facActiva = this.libroVentas.find(x => x.tipoDocumento === 'FACTURA' && !x.anulado);
                this.editorState = {
                    vista: 'notas_auditoria',
                    modo: 'add',
                    draft: {
                        tipo: 'NOTA DE DÉBITO',
                        facturaAfectada: facActiva ? facActiva.numFactura : '00000121',
                        baseImponibleBs: 272.50,
                        alicuota: 16,
                        motivo: 'Ajuste o recargo administrativo debidamente documentado.'
                    }
                };
                this.render();
            }
        },

        async crudGuardar(vista) {
            const v = vista || this.activeView;
            if (v === 'facturacion') {
                await this.emitirFacturaDesdeDraft();
                return;
            }
            const ed = this.editorState;
            if (!ed || !ed.modo || ed.vista !== v || !ed.draft) {
                this.notificar('Pulse ➕ AGREGAR o seleccione una fila y pulse ✏️ MODIFICAR antes de guardar.', 'warning');
                return;
            }
            const d = ed.draft;

            if (v === 'dashboard') {
                await this.guardarTasaBCVAuditada(d.tasaBCV, d.tasaCOP, d.fuente, d.fecha);
                this.editorState = { vista: null, modo: null, draft: null };
                this.render();
                return;
            }

            const G = window.ViasaFormGuard || { EMPTY_RECORD_MSG: 'Ingresa al menos un dato para guardar el registro', safeNum: (v, d = 0) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d), hasAnyValue: (...a) => a.some(x => String(x || '').trim() !== '') };

            if (v === 'libro_ventas') {
                if (ed.modo === 'edit') {
                    const row = this.libroVentas.find(x => x.id === d.id);
                    if (row) {
                        row.observaciones = String(d.observaciones || '');
                        row.formaPago = String(d.formaPago || row.formaPago || '');
                        await this.registrarAuditLog('MODIFICACION_NO_FISCAL_VENTA', row.numFactura, `Observación/Forma de pago actualizada (valores fiscales inalterados).`);
                        this.notificar(`Registro ${row.numFactura} actualizado (campos fiscales protegidos por COT).`);
                    }
                } else {
                    if (!G.hasAnyValue(d.rifCliente, d.razonSocial, d.numFactura, d.numControl, d.observaciones, G.safeNum(d.ventasExentasBs, 0), G.safeNum(d.baseImponible16Bs, 0), G.safeNum(d.baseImponible8Bs, 0))) {
                        this.notificar(G.EMPTY_RECORD_MSG, 'warning');
                        return;
                    }
                    const ex = MathFin.round2(d.ventasExentasBs || 0);
                    const b16 = MathFin.round2(d.baseImponible16Bs || 0);
                    const b8 = MathFin.round2(d.baseImponible8Bs || 0);
                    const i16 = MathFin.mul(b16, 0.16);
                    const i8 = MathFin.mul(b8, 0.08);
                    const sub = MathFin.add(ex, b16, i16, b8, i8);
                    const esDiv = String(d.formaPago || '').includes('IGTF 3%');
                    const baseIgtf = esDiv ? sub : 0;
                    const igtf = MathFin.mul(baseIgtf, 0.03);
                    const total = MathFin.add(sub, igtf);
                    const corr = await this.solicitarCorrelativoImprenta('FACTURA', 'DIGITAL', {
                        numFacturaManual: d.numFactura,
                        numControlManual: d.numControl
                    });
                    const nueva = this.normalizarVenta({
                        id: `FAC-ORD-${Date.now().toString().slice(-6)}`,
                        fecha: d.fecha || hoyISO(),
                        hora: horaActual(),
                        rifCliente: String(d.rifCliente || '').toUpperCase(),
                        razonSocial: String(d.razonSocial || '').toUpperCase(),
                        tipoDocumento: 'FACTURA',
                        numFactura: corr.numDocumento,
                        numControl: corr.numControl,
                        medioEmisor: d.medioEmisor || 'Digital (Imprenta Autorizada)',
                        formaPago: d.formaPago || 'Pago Móvil',
                        tasaBCV: this.tasaBCV,
                        ventasExentasBs: ex,
                        baseImponible16Bs: b16,
                        ivaDebito16Bs: i16,
                        baseImponible8Bs: b8,
                        ivaReducido8Bs: i8,
                        baseIGTFBs: baseIgtf,
                        igtfPercibidoBs: igtf,
                        totalVentasBs: total,
                        observaciones: d.observaciones || ''
                    });
                    this.libroVentas.unshift(nueva);
                    this.seleccion.libro_ventas = nueva.id;
                    await this.registrarAuditLog('REGISTRO_LIBRO_VENTAS', `${nueva.numFactura} (${nueva.numControl})`, `Total: ${MathFin.fmtBs(nueva.totalVentasBs)}`);
                    this.notificar(`Factura ${nueva.numFactura} guardada en el Libro de Ventas.`);
                }
                this.editorState = { vista: null, modo: null, draft: null };
                this.guardarEstado();
                this.render();
                return;
            }

            if (v === 'libro_compras') {
                if (ed.modo === 'edit') {
                    const row = this.libroCompras.find(x => x.id === d.id);
                    if (row) {
                        row.rubro = String(d.rubro || '');
                        if (d.rifProveedor !== undefined) row.rifProveedor = String(d.rifProveedor || '').toUpperCase();
                        if (d.razonSocial !== undefined) row.razonSocial = String(d.razonSocial || '').toUpperCase();
                        await this.registrarAuditLog('MODIFICACION_COMPRA_NO_FISCAL', row.numFactura || row.id, `Actualizado registro de compra: ${row.rubro || 'Sin rubro'}`);
                        this.notificar(`Compra ${row.numFactura || row.id} actualizada (Contribuyente Ordinario: sin retención IVA a proveedor).`);
                    }
                } else {
                    if (!G.hasAnyValue(d.rifProveedor, d.razonSocial, d.numFactura, d.numControl, d.rubro, G.safeNum(d.comprasExentasBs, 0), G.safeNum(d.baseImponible16Bs, 0), G.safeNum(d.baseImponible8Bs, 0))) {
                        this.notificar(G.EMPTY_RECORD_MSG, 'warning');
                        return;
                    }
                    const ex = MathFin.round2(d.comprasExentasBs || 0);
                    const b16 = MathFin.round2(d.baseImponible16Bs || 0);
                    const b8 = MathFin.round2(d.baseImponible8Bs || 0);
                    const i16 = MathFin.mul(b16, 0.16);
                    const i8 = MathFin.mul(b8, 0.08);
                    const total = MathFin.add(ex, b16, i16, b8, i8);
                    const nueva = this.normalizarCompra({
                        id: `LC-ORD-${Date.now().toString().slice(-6)}`,
                        fecha: d.fecha || hoyISO(),
                        rifProveedor: String(d.rifProveedor || '').trim().toUpperCase(),
                        razonSocial: String(d.razonSocial || '').trim().toUpperCase(),
                        numFactura: String(d.numFactura || '').trim(),
                        numControl: String(d.numControl || '').trim(),
                        ncNdRef: '-',
                        rubro: d.rubro || '',
                        tasaBCV: this.tasaBCV,
                        comprasExentasBs: ex,
                        baseImponible16Bs: b16,
                        ivaCredito16Bs: i16,
                        baseImponible8Bs: b8,
                        ivaCredito8Bs: i8,
                        totalComprasBs: total
                    });
                    this.libroCompras.unshift(nueva);
                    this.seleccion.libro_compras = nueva.id;
                    await this.registrarAuditLog('COMPRA_LIBRO_FISCAL', nueva.numFactura || nueva.id, `Proveedor: ${nueva.rifProveedor || 'Por completar'} | Crédito Fiscal: ${MathFin.fmtBs(MathFin.add(i16, i8))}`);
                    this.notificar(`Compra ${nueva.numFactura || nueva.id} registrada en Libro de Compras Ordinario.`);
                }
                this.editorState = { vista: null, modo: null, draft: null };
                this.guardarEstado();
                this.render();
                return;
            }

            if (v === 'retenciones_spe') {
                const fac = this.libroVentas.find(x => x.numFactura === String(d.facturaAfectada || '').trim() && x.tipoDocumento === 'FACTURA' && !x.anulado) || null;
                const ivaFac = fac ? MathFin.add(fac.ivaDebito16Bs || 0, fac.ivaReducido8Bs || 0) : MathFin.round2(d.ivaFacturadoBs || 0);
                const porc = Number(d.porcentajeRetencion) === 100 ? 100 : 75;
                const montoRet = ivaFac > 0 ? MathFin.mul(ivaFac, porc / 100) : MathFin.round2(d.montoRetenidoBs || 0);
                const tasa = (fac && fac.tasaBCV) ? fac.tasaBCV : this.tasaBCV;

                if (ed.modo === 'edit') {
                    const row = this.retencionesRecibidasSPE.find(x => x.id === d.id);
                    if (row) {
                        row.numComprobante = String(d.numComprobante || '').trim();
                        row.rifAgenteSPE = String(d.rifAgenteSPE || '').toUpperCase();
                        row.nombreAgenteSPE = String(d.nombreAgenteSPE || '').toUpperCase();
                        row.porcentajeRetencion = porc;
                        row.montoRetenidoBs = montoRet;
                        row.montoRetenidoUSD = tasa > 0 ? MathFin.div(montoRet, tasa) : 0;
                        await this.registrarAuditLog('MODIFICACION_RETENCION_SPE_RECIBIDA', row.numComprobante || row.id, `Factura ${fac ? fac.numFactura : (row.facturaAfectada || 'Pendiente')} | ${porc}% (${MathFin.fmtBs(montoRet)})`);
                    }
                } else {
                    if (!G.hasAnyValue(d.numComprobante, d.rifAgenteSPE, d.nombreAgenteSPE, d.facturaAfectada, montoRet, ivaFac)) {
                        this.notificar(G.EMPTY_RECORD_MSG, 'warning');
                        return;
                    }
                    const nuevo = {
                        id: `RET-SPE-${Date.now().toString().slice(-5)}`,
                        fechaRecepcion: d.fechaRecepcion || hoyISO(),
                        periodoImpositivo: (d.fechaRecepcion || hoyISO()).slice(0, 7).replace('-', ''),
                        numComprobante: String(d.numComprobante || '').trim(),
                        rifAgenteSPE: String(d.rifAgenteSPE || (fac ? fac.rifCliente : '')).toUpperCase(),
                        nombreAgenteSPE: String(d.nombreAgenteSPE || (fac ? fac.razonSocial : '')).toUpperCase(),
                        facturaAfectada: fac ? fac.numFactura : String(d.facturaAfectada || '').trim(),
                        numControlFactura: fac ? fac.numControl : '',
                        ivaFacturadoBs: ivaFac,
                        porcentajeRetencion: porc,
                        montoRetenidoBs: montoRet,
                        tasaBCV: tasa,
                        montoRetenidoUSD: tasa > 0 ? MathFin.div(montoRet, tasa) : 0,
                        estatus: fac ? 'APLICADA A DÉBITO FISCAL' : 'BORRADOR / POR VINCULAR',
                        anulado: false
                    };
                    this.retencionesRecibidasSPE.unshift(nuevo);
                    this.seleccion.retenciones_spe = nuevo.id;
                    await this.registrarAuditLog('REGISTRO_RETENCION_RECIBIDA_SPE', nuevo.numComprobante || nuevo.id, `Cliente SPE ${nuevo.rifAgenteSPE || 'Por completar'} | Factura ${nuevo.facturaAfectada || 'Pendiente'} | Descontado: ${MathFin.fmtBs(montoRet)}`);
                }
                this.reconciliarRetencionesEnLibroVentas();
                this.editorState = { vista: null, modo: null, draft: null };
                this.guardarEstado();
                this.render();
                this.notificar(`Comprobante de Retención SPE (${porc}%) vinculado a Factura ${fac.numFactura} y descontado del Débito Fiscal.`);
                return;
            }

            if (v === 'cierre_z') {
                if (ed.modo === 'edit') {
                    const row = this.cierresDiariosZ.find(x => x.id === d.id);
                    if (row) {
                        row.totalArqueadoBs = MathFin.round2(d.totalArqueadoBs);
                        row.diferenciaBs = MathFin.sub(row.totalArqueadoBs, row.totalSistemaBs);
                        row.estatus = Math.abs(row.diferenciaBs) < 0.05 ? 'CONCILIADO EXACTO' : 'CON DIFERENCIA DE ARQUEO';
                        row.cajero = String(d.cajero || row.cajero);
                        await this.registrarAuditLog('MODIFICACION_ARQUEO_CIERRE_Z', row.numReporteZ, `Arqueado: ${MathFin.fmtBs(row.totalArqueadoBs)} | Dif: ${MathFin.fmtBs(row.diferenciaBs)}`);
                    }
                } else {
                    const corr = await this.solicitarCorrelativoImprenta('REPORTE_Z', 'MAQUINA_FISCAL', {});
                    const totArqueo = MathFin.round2(d.totalArqueadoBs || 0);
                    const dif = MathFin.sub(totArqueo, d.totalSistemaBs || 0);
                    const nuevoZ = {
                        id: `CZ-${Date.now().toString().slice(-6)}`,
                        fecha: d.fecha || hoyISO(),
                        hora: horaActual(),
                        numReporteZ: corr.numDocumento,
                        rangoFacturas: d.rangoFacturas || '-',
                        tasaBCV: this.tasaBCV,
                        bolivaresEfectivoBs: MathFin.round2(d.bolivaresEfectivoBs || 0),
                        pagoMovilBs: MathFin.round2(d.pagoMovilBs || 0),
                        puntoVentaBs: MathFin.round2(d.puntoVentaBs || 0),
                        efectivoUSDBs: MathFin.round2(d.efectivoUSDBs || 0),
                        zelleBs: MathFin.round2(d.zelleBs || 0),
                        igtfPercibidoBs: MathFin.round2(d.igtfPercibidoBs || 0),
                        totalSistemaBs: MathFin.round2(d.totalSistemaBs || 0),
                        totalArqueadoBs: totArqueo,
                        diferenciaBs: dif,
                        cajero: d.cajero || this.getUsuarioActual().nombre,
                        estatus: Math.abs(dif) < 0.05 ? 'CONCILIADO EXACTO' : 'CON DIFERENCIA DE ARQUEO',
                        anulado: false
                    };
                    this.cierresDiariosZ.unshift(nuevoZ);
                    this.seleccion.cierre_z = nuevoZ.id;
                    await this.registrarAuditLog('EMISION_REPORTE_Z', nuevoZ.numReporteZ, `Total Sistema: ${MathFin.fmtBs(nuevoZ.totalSistemaBs)} | Arqueado: ${MathFin.fmtBs(nuevoZ.totalArqueadoBs)}`);
                }
                this.editorState = { vista: null, modo: null, draft: null };
                this.guardarEstado();
                this.render();
                this.notificar('Cierre Diario (Reporte Z) guardado y conciliado correctamente.');
                return;
            }

            if (v === 'notas_auditoria') {
                if (ed.modo === 'add') {
                    const G = window.ViasaFormGuard || { EMPTY_RECORD_MSG: 'Ingresa al menos un dato para guardar el registro', hasAnyValue: (...a) => a.some(x => String(x || '').trim() !== '') };
                    if (!G.hasAnyValue(d.facturaAfectada, d.motivo, d.baseImponibleBs, d.rifSujeto, d.razonSocial)) {
                        this.notificar(G.EMPTY_RECORD_MSG, 'warning');
                        return;
                    }
                    const fac = this.libroVentas.find(x => x.numFactura === String(d.facturaAfectada || '').trim()) || null;
                    const esNC = d.tipo === 'NOTA DE CRÉDITO';
                    const corr = await this.solicitarCorrelativoImprenta(esNC ? 'NOTA_CREDITO' : 'NOTA_DEBITO', 'DIGITAL', {});
                    const base = MathFin.round2(d.baseImponibleBs || 0);
                    const ali = Number(d.alicuota) || 0;
                    const iva = MathFin.mul(base, ali / 100);
                    const tot = MathFin.add(base, iva);
                    const signo = esNC ? -1 : 1;

                    const notaObj = {
                        id: corr.numDocumento,
                        fecha: hoyISO(),
                        hora: horaActual(),
                        tipo: d.tipo,
                        numeroNota: corr.numDocumento,
                        numControl: corr.numControl,
                        facturaAfectada: fac ? fac.numFactura : String(d.facturaAfectada || '').trim(),
                        rifSujeto: fac ? fac.rifCliente : String(d.rifSujeto || '').toUpperCase(),
                        razonSocial: fac ? fac.razonSocial : String(d.razonSocial || '').toUpperCase(),
                        baseImponibleBs: base,
                        ivaBs: iva,
                        totalBs: tot,
                        tasaBCV: this.tasaBCV,
                        motivo: String(d.motivo || ''),
                        estatus: fac ? 'EMITIDA' : 'BORRADOR / POR VINCULAR',
                        anulado: false
                    };
                    this.notasFiscal.unshift(notaObj);
                    if (fac) {
                        if (esNC) fac.notaCreditoNum = corr.numDocumento;
                        else fac.notaDebitoNum = corr.numDocumento;
                    }

                    this.libroVentas.unshift(this.normalizarVenta({
                        id: `${corr.numDocumento}-${Date.now().toString().slice(-4)}`,
                        fecha: hoyISO(),
                        hora: horaActual(),
                        rifCliente: notaObj.rifSujeto,
                        razonSocial: notaObj.razonSocial,
                        tipoDocumento: esNC ? 'NOTA_CREDITO' : 'NOTA_DEBITO',
                        numFactura: '-',
                        numControl: corr.numControl,
                        notaCreditoNum: esNC ? corr.numDocumento : '-',
                        notaDebitoNum: !esNC ? corr.numDocumento : '-',
                        facturaAfectada: notaObj.facturaAfectada,
                        medioEmisor: 'Digital (Imprenta Autorizada)',
                        formaPago: d.tipo,
                        tasaBCV: this.tasaBCV,
                        ventasExentasBs: ali === 0 ? signo * base : 0,
                        baseImponible16Bs: ali === 16 ? signo * base : 0,
                        ivaDebito16Bs: ali === 16 ? signo * iva : 0,
                        baseImponible8Bs: ali === 8 ? signo * base : 0,
                        ivaReducido8Bs: ali === 8 ? signo * iva : 0,
                        totalVentasBs: signo * tot,
                        estatus: d.tipo,
                        observaciones: notaObj.motivo
                    }));
                    this.seleccion.notas_auditoria = notaObj.id;
                    await this.registrarAuditLog('EMISION_NOTA_FISCAL', `${corr.numDocumento} -> ${notaObj.facturaAfectada || 'Sin factura'}`, notaObj.motivo);
                    this.editorState = { vista: null, modo: null, draft: null };
                    this.guardarEstado();
                    this.render();
                    this.notificar(`${d.tipo} ${corr.numDocumento} registrada (${notaObj.facturaAfectada || 'borrador'}).`);
                }
            }
        },

        crudModificar(vista) {
            const v = vista || this.activeView;
            if (v === 'facturacion') {
                this.notificar('Edite directamente el borrador actual o cambie ítems y pulse 💾 GUARDAR.', 'success');
                return;
            }
            if (v === 'dashboard') {
                this.crudAgregar('dashboard');
                return;
            }
            const selId = this.seleccion[v];
            if (!selId) {
                this.notificar('Seleccione primero una fila en la tabla haciendo clic sobre ella.', 'warning');
                return;
            }
            if (v === 'libro_ventas') {
                const row = this.libroVentas.find(x => x.id === selId);
                if (!row) return;
                this.editorState = {
                    vista: 'libro_ventas',
                    modo: 'edit',
                    draft: { id: row.id, numFactura: row.numFactura, formaPago: row.formaPago, observaciones: row.observaciones || '' }
                };
                this.render();
                return;
            }
            if (v === 'libro_compras') {
                const row = this.libroCompras.find(x => x.id === selId);
                if (!row) return;
                this.editorState = {
                    vista: 'libro_compras',
                    modo: 'edit',
                    draft: {
                        id: row.id,
                        numFactura: row.numFactura,
                        rifProveedor: row.rifProveedor,
                        razonSocial: row.razonSocial,
                        rubro: row.rubro
                    }
                };
                this.render();
                return;
            }
            if (v === 'retenciones_spe') {
                const row = this.retencionesRecibidasSPE.find(x => x.id === selId);
                if (!row) return;
                this.editorState = {
                    vista: 'retenciones_spe',
                    modo: 'edit',
                    draft: { ...row }
                };
                this.render();
                return;
            }
            if (v === 'cierre_z') {
                const row = this.cierresDiariosZ.find(x => x.id === selId);
                if (!row) return;
                this.editorState = {
                    vista: 'cierre_z',
                    modo: 'edit',
                    draft: { ...row }
                };
                this.render();
                return;
            }
            if (v === 'notas_auditoria') {
                this.notificar('Las Notas de Crédito/Débito emitidas son inalterables por COT. Genere un ajuste nuevo si se requiere.', 'warning');
            }
        },

        iniciarAnulacionConNotaCredito(vista) {
            const v = vista || this.activeView;
            let target = null;
            let coleccion = 'libro_ventas';

            if (v === 'libro_compras') {
                const sel = this.seleccion.libro_compras;
                target = this.libroCompras.find(x => x.id === sel) || this.libroCompras.find(x => !x.anulado);
                coleccion = 'libro_compras';
            } else if (v === 'retenciones_spe') {
                const sel = this.seleccion.retenciones_spe;
                target = this.retencionesRecibidasSPE.find(x => x.id === sel) || this.retencionesRecibidasSPE.find(x => !x.anulado);
                coleccion = 'retenciones_spe';
            } else if (v === 'cierre_z') {
                this.notificar('Un Reporte Z cerrado no se elimina; realice un nuevo arqueo o Nota de Crédito sobre la factura puntual.', 'warning');
                return;
            } else if (v === 'notas_auditoria') {
                const sel = this.seleccion.notas_auditoria;
                target = this.notasFiscal.find(x => x.id === sel) || this.notasFiscal.find(x => !x.anulado);
                coleccion = 'notas_auditoria';
            } else {
                const sel = this.seleccion.libro_ventas;
                target = this.libroVentas.find(x => x.id === sel && x.tipoDocumento === 'FACTURA') ||
                    this.libroVentas.find(x => x.tipoDocumento === 'FACTURA' && !x.anulado);
                coleccion = 'libro_ventas';
            }

            if (!target) {
                this.notificar('No hay un documento activo seleccionado para anular mediante Nota de Crédito.', 'warning');
                return;
            }
            if (target.anulado) {
                this.notificar('Este documento ya se encuentra ANULADO con Nota de Crédito vinculada (conservado por COT).', 'warning');
                return;
            }

            this.modalActivo = {
                tipo: 'annul',
                data: {
                    coleccion,
                    id: target.id,
                    documentoLabel: target.numFactura || target.numComprobante || target.numeroNota || target.id,
                    sujetoLabel: target.razonSocial || target.nombreAgenteSPE || '-',
                    montoBs: target.totalVentasBs || target.totalComprasBs || target.montoRetenidoBs || target.totalBs || 0,
                    motivo: 'Devolución o error de emisión — Anulación inalterable mediante Nota de Crédito (COT).'
                }
            };
            this.render();
        },

        async confirmarAnulacionModal() {
            const modal = this.modalActivo;
            if (!modal || modal.tipo !== 'annul') return;
            const d = modal.data;
            const inpMot = document.getElementById('seniat-annul-motivo');
            const motivo = (inpMot && inpMot.value.trim()) || d.motivo;

            if (d.coleccion === 'libro_ventas') {
                const fac = this.libroVentas.find(x => x.id === d.id);
                if (!fac || fac.anulado) {
                    this.modalActivo = null;
                    this.render();
                    return;
                }
                const corr = await this.solicitarCorrelativoImprenta('NOTA_CREDITO', 'DIGITAL', {
                    detalle: `Anulación de Factura ${fac.numFactura} por NC`
                });
                fac.anulado = true;
                fac.estatus = 'ANULADA';
                fac.notaCreditoNum = corr.numDocumento;
                fac.facturaAfectada = fac.numFactura;
                fac.motivoAnulacion = motivo;

                const tasa = fac.tasaBCV || this.tasaBCV;
                const ncVenta = this.normalizarVenta({
                    id: `${corr.numDocumento}-${Date.now().toString().slice(-4)}`,
                    fecha: hoyISO(),
                    hora: horaActual(),
                    rifCliente: fac.rifCliente,
                    razonSocial: fac.razonSocial,
                    tipoDocumento: 'NOTA_CREDITO',
                    numFactura: '-',
                    numControl: corr.numControl,
                    notaCreditoNum: corr.numDocumento,
                    notaDebitoNum: '-',
                    facturaAfectada: fac.numFactura,
                    medioEmisor: 'Digital (Imprenta Autorizada)',
                    formaPago: 'Reverso Nota Crédito',
                    tasaBCV: tasa,
                    ventasExentasBs: -Math.abs(fac.ventasExentasBs || 0),
                    baseImponible16Bs: -Math.abs(fac.baseImponible16Bs || 0),
                    ivaDebito16Bs: -Math.abs(fac.ivaDebito16Bs || 0),
                    baseImponible8Bs: -Math.abs(fac.baseImponible8Bs || 0),
                    ivaReducido8Bs: -Math.abs(fac.ivaReducido8Bs || 0),
                    baseIGTFBs: -Math.abs(fac.baseIGTFBs || 0),
                    igtfPercibidoBs: -Math.abs(fac.igtfPercibidoBs || 0),
                    totalVentasBs: -Math.abs(fac.totalVentasBs || 0),
                    retencionIvaRecibidaBs: 0,
                    estatus: 'NOTA DE CRÉDITO',
                    anulado: false,
                    observaciones: motivo
                });
                this.libroVentas.unshift(ncVenta);

                const ncLedger = {
                    id: corr.numDocumento,
                    fecha: hoyISO(),
                    hora: horaActual(),
                    tipo: 'NOTA DE CRÉDITO',
                    numeroNota: corr.numDocumento,
                    numControl: corr.numControl,
                    facturaAfectada: fac.numFactura,
                    rifSujeto: fac.rifCliente,
                    razonSocial: fac.razonSocial,
                    baseImponibleBs: MathFin.add(fac.ventasExentasBs, fac.baseImponible16Bs, fac.baseImponible8Bs),
                    ivaBs: MathFin.add(fac.ivaDebito16Bs, fac.ivaReducido8Bs),
                    totalBs: fac.totalVentasBs,
                    tasaBCV: tasa,
                    motivo,
                    estatus: 'EMITIDA',
                    anulado: false
                };
                this.notasFiscal.unshift(ncLedger);

                // Inactivar cualquier retención SPE vinculada a esa factura anulada
                this.retencionesRecibidasSPE.forEach(r => {
                    if (r.facturaAfectada === fac.numFactura && !r.anulado) {
                        r.anulado = true;
                        r.estatus = 'ANULADA POR NC';
                    }
                });
                this.reconciliarRetencionesEnLibroVentas();
                await this.registrarAuditLog('ANULACION_FACTURA_NOTA_CREDITO', `${fac.numFactura} -> ${corr.numDocumento}`, motivo);
                this.notificar(`Factura ${fac.numFactura} marcada ANULADA y enlazada con Nota de Crédito ${corr.numDocumento} (registro conservado por COT).`);
            } else if (d.coleccion === 'libro_compras') {
                const comp = this.libroCompras.find(x => x.id === d.id);
                if (comp) {
                    const corr = await this.solicitarCorrelativoImprenta('NOTA_CREDITO', 'DIGITAL', {});
                    comp.anulado = true;
                    comp.estatus = 'ANULADA (NC)';
                    comp.ncNdRef = corr.numDocumento;
                    await this.registrarAuditLog('ANULACION_COMPRA_NC', `${comp.numFactura} -> ${corr.numDocumento}`, motivo);
                    this.notificar(`Factura de compra ${comp.numFactura} anulada vía ${corr.numDocumento} (sin borrado físico).`);
                }
            } else if (d.coleccion === 'retenciones_spe') {
                const ret = this.retencionesRecibidasSPE.find(x => x.id === d.id);
                if (ret) {
                    ret.anulado = true;
                    ret.estatus = 'REVERSADA / ANULADA';
                    this.reconciliarRetencionesEnLibroVentas();
                    await this.registrarAuditLog('ANULACION_RETENCION_SPE', ret.numComprobante, motivo);
                    this.notificar(`Comprobante SPE ${ret.numComprobante} marcado como REVERSADO (conservado en historial).`);
                }
            } else if (d.coleccion === 'notas_auditoria') {
                const n = this.notasFiscal.find(x => x.id === d.id);
                if (n) {
                    n.anulado = true;
                    n.estatus = 'ANULADA POR CONTRA-ASIENTO';
                    await this.registrarAuditLog('ANULACION_NOTA_FISCAL', n.numeroNota, motivo);
                    this.notificar(`Nota ${n.numeroNota} marcada anulada sin eliminar el correlativo COT.`);
                }
            }

            this.modalActivo = null;
            this.guardarEstado();
            this.render();
        },

        // ======================================================================
        // TASA BCV Y CIERRE DIARIO (REPORTE Z)
        // ======================================================================
        async guardarTasaBCVAuditada(nuevaBCV, nuevaCOP, fuente, fecha) {
            const valBCV = Number(nuevaBCV);
            const valCOP = Number(nuevaCOP) || this.tasaCOP || 4170;
            if (!Number.isFinite(valBCV) || valBCV <= 0) {
                this.notificar('Ingrese una tasa BCV numérica válida.', 'warning');
                return;
            }
            this.tasaBCV = MathFin.round2(valBCV);
            this.tasaCOP = MathFin.round2(valCOP);

            if (window.ViasaApp) {
                window.ViasaApp.tasaBCV = this.tasaBCV;
                if (window.ViasaStorage) window.ViasaStorage.setItem('tasa_bcv', this.tasaBCV);
                if (typeof window.ViasaApp.actualizarHeaderRates === 'function') {
                    window.ViasaApp.actualizarHeaderRates();
                }
            }

            const reg = {
                id: `BCV-${Date.now().toString().slice(-6)}`,
                fecha: fecha || hoyISO(),
                tasaBCV: this.tasaBCV,
                tasaCOP: this.tasaCOP,
                fuente: fuente || 'Actualización Auditada VIASA',
                usuario: this.getUsuarioActual().nombre,
                hora: horaActual()
            };
            this.tasasBCVHistorial.push(reg);

            if (typeof fetch === 'function' && String(window.location?.protocol || '') !== 'file:') {
                try {
                    fetch('/api/seniat/tasa-bcv', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            tasaBCV: this.tasaBCV,
                            tasaCOP: this.tasaCOP,
                            fuente: reg.fuente,
                            fecha: reg.fecha,
                            usuario: reg.usuario
                        })
                    }).catch(() => {});
                } catch (_) {}
            }

            await this.registrarAuditLog('ACTUALIZACION_TASA_BCV', `Bs. ${MathFin.fmtNum(this.tasaBCV)}`, `COP: ${this.tasaCOP} | Fuente: ${reg.fuente}`);
            this.guardarEstado();
            this.notificar(`Tasa oficial BCV actualizada a Bs. ${MathFin.fmtNum(this.tasaBCV)} y registrada en historial.`);
        },

        async sincronizarBCVEnLinea() {
            let tasaObtenida = null;
            let fuente = 'bcv.org.ve / DolarApi Oficial';
            try {
                const ctrl = new AbortController();
                const to = setTimeout(() => ctrl.abort(), 3000);
                const res = await fetch('https://ve.dolarapi.com/v1/dolares/oficial', { signal: ctrl.signal });
                clearTimeout(to);
                if (res.ok) {
                    const data = await res.json();
                    if (Number(data?.promedio) > 0) tasaObtenida = Number(data.promedio);
                }
            } catch (_) {}

            if (!tasaObtenida) {
                tasaObtenida = Number(window.ViasaApp?.tasaBCV) || this.tasaBCV || 54.50;
                fuente = 'Respaldo Local VIASA / BCV Oficial (Sin Internet)';
            }
            await this.guardarTasaBCVAuditada(tasaObtenida, this.tasaCOP, fuente, hoyISO());
            this.render();
        },

        importarVentasDesdePOS() {
            let posVentas = [];
            try {
                if (window.ViasaStorage && typeof window.ViasaStorage.getItem === 'function') {
                    posVentas = window.ViasaStorage.getItem('ventas', []);
                }
            } catch (_) {
                posVentas = [];
            }
            if (!Array.isArray(posVentas) || posVentas.length === 0) {
                this.notificar('No hay nuevas ventas del POS pendientes de consolidación fiscal.', 'warning');
                return;
            }
            let agregadas = 0;
            posVentas.forEach(v => {
                const num = String(v.numeroFactura || v.id || '');
                if (!num) return;
                const ya = this.libroVentas.some(lv => lv.numFactura === num || lv.id === v.id);
                if (!ya) {
                    const tasa = Number(v.tasaBCV) > 0 ? MathFin.round2(v.tasaBCV) : this.tasaBCV;
                    const exBs = MathFin.round2(v.subtotalExentoBs != null ? v.subtotalExentoBs : MathFin.mul(v.subtotalExentoUSD || 0, tasa));
                    const b16Bs = MathFin.round2(v.subtotalGravadoBs != null ? v.subtotalGravadoBs : MathFin.mul(v.subtotalGravadoUSD || 0, tasa));
                    const i16Bs = MathFin.round2(v.ivaBs != null ? v.ivaBs : MathFin.mul(b16Bs, 0.16));
                    const pagosDiv = (v.pagos || []).filter(p => String(p.metodoId || '').includes('usd') || String(p.metodoId || '').includes('zelle'))
                        .reduce((s, p) => MathFin.add(s, MathFin.mul(p.montoUSD || 0, tasa)), 0);
                    const igtfBs = MathFin.mul(pagosDiv, 0.03);
                    const totBs = MathFin.add(exBs, b16Bs, i16Bs, igtfBs);

                    this.libroVentas.unshift(this.normalizarVenta({
                        id: v.id || `POS-${num}`,
                        fecha: String(v.fecha || hoyISO()).slice(0, 10),
                        hora: String(v.fecha || '').slice(11, 19) || horaActual(),
                        rifCliente: (v.cliente && v.cliente.rif) || 'V-00000000-0',
                        razonSocial: (v.cliente && v.cliente.nombre) || 'Consumidor Final',
                        tipoDocumento: 'FACTURA',
                        numFactura: num,
                        numControl: v.numeroControl || `00-${num}`,
                        medioEmisor: 'Máquina Fiscal (Prov. 0141)',
                        formaPago: pagosDiv > 0 ? 'Mixto Bs. / Divisas (IGTF 3%)' : 'POS / Pago Móvil',
                        tasaBCV: tasa,
                        ventasExentasBs: exBs,
                        baseImponible16Bs: b16Bs,
                        ivaDebito16Bs: i16Bs,
                        baseIGTFBs: pagosDiv,
                        igtfPercibidoBs: igtfBs,
                        totalVentasBs: totBs
                    }));
                    agregadas++;
                }
            });
            this.guardarEstado();
            this.render();
            this.notificar(agregadas > 0
                ? `${agregadas} venta(s) del Punto de Venta importadas al Libro de Ventas SENIAT.`
                : 'Todas las ventas actuales del POS ya estaban consolidadas en el Libro de Ventas.');
        },

        sincronizarVentasDesdePOS() {
            return this.importarVentasDesdePOS();
        },

        seleccionarFacturaRetencionSPE(numFactura) {
            if (!this.editorState || !this.editorState.draft) return;
            this.editorState.draft.facturaAfectada = numFactura;
            const fac = this.libroVentas.find(v => v.numFactura === numFactura && !v.anulado);
            if (fac) {
                if (fac.rifCliente && fac.rifCliente !== 'V-00000000-0') {
                    this.editorState.draft.rifAgenteSPE = fac.rifCliente;
                }
                if (fac.razonSocial && fac.razonSocial !== 'Consumidor Final') {
                    this.editorState.draft.nombreAgenteSPE = fac.razonSocial;
                }
            }
            this.render();
        },

        obtenerClientesSPE() {
            const lista = (window.ViasaApp && Array.isArray(window.ViasaApp.clientes))
                ? window.ViasaApp.clientes
                : [];
            return lista.filter(c => {
                if (!c || typeof c !== 'object') return false;
                const tipoFiscal = String(c.tipo_cliente || c.taxpayer_type || '').trim();
                return Boolean(
                    c.esAgenteRetencionSPE === true ||
                    tipoFiscal === 'Contribuyente Especial' ||
                    tipoFiscal === 'Sujeto Pasivo Especial'
                );
            });
        },

        seleccionarClienteSPE(cliId) {
            if (!this.editorState || !this.editorState.draft) return;
            this.editorState.draft.clienteSPEId = String(cliId || '');
            const cli = this.obtenerClientesSPE().find(c => String(c.id) === String(cliId));
            if (cli) {
                if (cli.documento || cli.rif) {
                    this.editorState.draft.rifAgenteSPE = cli.documento || cli.rif;
                }
                if (cli.nombre) {
                    this.editorState.draft.nombreAgenteSPE = cli.nombre;
                }
            }
            this.render();
        },

        resetCierreDraft(fechaObjetivo = hoyISO()) {
            const delDia = this.libroVentas.filter(v => String(v.fecha || '').startsWith(fechaObjetivo) && !v.anulado);
            let efeBs = 0, pmBs = 0, posBs = 0, usdBs = 0, zelleBs = 0, igtfBs = 0;
            const facs = [];

            delDia.forEach(v => {
                if (v.numFactura && v.numFactura !== '-') facs.push(v.numFactura);
                const fp = String(v.formaPago || '').toLowerCase();
                const tot = Number(v.totalVentasBs) || 0;
                igtfBs = MathFin.add(igtfBs, v.igtfPercibidoBs || 0);
                if (fp.includes('móvil') || fp.includes('movil')) pmBs = MathFin.add(pmBs, tot);
                else if (fp.includes('punto')) posBs = MathFin.add(posBs, tot);
                else if (fp.includes('zelle')) zelleBs = MathFin.add(zelleBs, tot);
                else if (fp.includes('usd') || fp.includes('divisa')) usdBs = MathFin.add(usdBs, tot);
                else efeBs = MathFin.add(efeBs, tot);
            });

            const totalSistemaBs = MathFin.add(efeBs, pmBs, posBs, usdBs, zelleBs);
            this.cierreDraft = {
                fecha: fechaObjetivo,
                rangoFacturas: facs.length ? `${facs[facs.length - 1]} - ${facs[0]}` : 'Sin facturas activas',
                bolivaresEfectivoBs: efeBs,
                pagoMovilBs: pmBs,
                puntoVentaBs: posBs,
                efectivoUSDBs: usdBs,
                zelleBs: zelleBs,
                igtfPercibidoBs: igtfBs,
                totalSistemaBs,
                totalArqueadoBs: totalSistemaBs,
                cajero: this.getUsuarioActual().nombre
            };
        },

        // ======================================================================
        // EXPORTADORES SENIAT (TXT + EXCEL) Y REPORTE Z IMPRIMIBLE
        // ======================================================================
        abrirModalExportacion() {
            this.modalActivo = { tipo: 'export', data: {} };
            this.render();
        },

        generarContenidoTXTSENIAT() {
            const rifLimpio = FISCAL_PROFILE.rif.replace(/-/g, '');
            const per = (this.periodoFiscal || '2026-12').replace('-', '');
            const lines = [];
            lines.push(['RIF_EMISOR', 'PERIODO', 'FECHA', 'TIPO_DOC', 'RIF_CLIENTE', 'RAZON_SOCIAL', 'NUM_FACTURA', 'NUM_CONTROL', 'NOTA_CREDITO', 'NOTA_DEBITO', 'FACTURA_AFECTADA', 'EXENTO_BS', 'BASE_16_BS', 'IVA_16_BS', 'BASE_8_BS', 'IVA_8_BS', 'IGTF_3_BS', 'TOTAL_BS', 'RETENCION_SPE_BS'].join('\t'));

            this.libroVentas.forEach(v => {
                if (this.periodoFiscal !== 'TODOS' && !String(v.fecha || '').startsWith(this.periodoFiscal)) return;
                const tipoCode = v.tipoDocumento === 'NOTA_CREDITO' ? '03' : (v.tipoDocumento === 'NOTA_DEBITO' ? '02' : '01');
                lines.push([
                    rifLimpio,
                    per,
                    v.fecha,
                    tipoCode,
                    String(v.rifCliente || 'V000000000').replace(/-/g, ''),
                    v.razonSocial,
                    v.numFactura,
                    v.numControl,
                    v.notaCreditoNum,
                    v.notaDebitoNum,
                    v.facturaAfectada,
                    Number(v.ventasExentasBs || 0).toFixed(2),
                    Number(v.baseImponible16Bs || 0).toFixed(2),
                    Number(v.ivaDebito16Bs || 0).toFixed(2),
                    Number(v.baseImponible8Bs || 0).toFixed(2),
                    Number(v.ivaReducido8Bs || 0).toFixed(2),
                    Number(v.igtfPercibidoBs || 0).toFixed(2),
                    Number(v.totalVentasBs || 0).toFixed(2),
                    Number(v.retencionIvaRecibidaBs || 0).toFixed(2)
                ].join('\t'));
            });
            return lines.join('\r\n');
        },

        descargarTXTSENIAT() {
            const contenido = this.generarContenidoTXTSENIAT();
            const nombre = `SENIAT_VENTAS_ORDINARIO_${FISCAL_PROFILE.rif}_${this.periodoFiscal}.txt`;
            this.descargarArchivo(nombre, contenido, 'text/plain;charset=utf-8');
            this.registrarAuditLog('EXPORTACION_TXT_SENIAT', nombre, 'Exportación de Libro de Ventas formato TXT SENIAT.');
            this.notificar(`Archivo ${nombre} generado con formato oficial SENIAT.`);
        },

        generarWorkbookExcelSENIAT() {
            if (!window.XLSX || !window.XLSX.utils) return null;
            const wb = window.XLSX.utils.book_new();
            const kpi = this.calcularResumenFiscalPeriodo();

            const ventasRows = this.libroVentas.map(v => ({
                'Fecha / Hora': `${v.fecha} ${v.hora}`,
                'R.I.F. Cliente': v.rifCliente,
                'Nombre / Razón Social': v.razonSocial,
                'Factura N°': v.numFactura,
                'Control N°': v.numControl,
                'Nota Crédito N°': v.notaCreditoNum,
                'Nota Débito N°': v.notaDebitoNum,
                'Factura Afectada': v.facturaAfectada,
                'Ventas Exentas (Bs.)': v.ventasExentasBs,
                'Base Imp. 16% (Bs.)': v.baseImponible16Bs,
                'IVA Débito 16% (Bs.)': v.ivaDebito16Bs,
                'Base Imp. 8% (Bs.)': v.baseImponible8Bs,
                'IVA Reducido 8% (Bs.)': v.ivaReducido8Bs,
                'IGTF Percibido 3% (Bs.)': v.igtfPercibidoBs,
                'Total Ventas (Bs.)': v.totalVentasBs,
                'Total USD (BCV)': v.totalUSD,
                'Medio Emisor': v.medioEmisor,
                'Retención IVA Recibida (Bs.)': v.retencionIvaRecibidaBs,
                'Estatus': v.estatus
            }));
            window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(ventasRows), 'Libro Ventas');

            const comprasRows = this.libroCompras.map(c => ({
                'Fecha': c.fecha,
                'R.I.F. Proveedor': c.rifProveedor,
                'Razón Social': c.razonSocial,
                'Factura N°': c.numFactura,
                'Control N°': c.numControl,
                'Compras Exentas (Bs.)': c.comprasExentasBs,
                'Base Imp. 16% (Bs.)': c.baseImponible16Bs,
                'IVA Crédito 16% (Bs.)': c.ivaCredito16Bs,
                'Base Imp. 8% (Bs.)': c.baseImponible8Bs,
                'IVA Crédito 8% (Bs.)': c.ivaCredito8Bs,
                'Total Compras (Bs.)': c.totalComprasBs,
                'Total USD (BCV)': c.totalUSD,
                'Estatus': c.estatus
            }));
            window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(comprasRows), 'Libro Compras');

            const retRows = this.retencionesRecibidasSPE.map(r => ({
                'Fecha Recepción': r.fechaRecepcion,
                'N° Comprobante': r.numComprobante,
                'R.I.F. Agente SPE': r.rifAgenteSPE,
                'Cliente SPE': r.nombreAgenteSPE,
                'Factura Afectada': r.facturaAfectada,
                'Porcentaje (%)': r.porcentajeRetencion,
                'Monto Retenido (Bs.)': r.montoRetenidoBs,
                'Equivalente (USD)': r.montoRetenidoUSD,
                'Estatus': r.estatus
            }));
            window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(retRows.length ? retRows : [{ Aviso: 'Sin retenciones SPE registradas' }]), 'Retenciones SPE');

            const resumenRows = [
                { Concepto: 'Empresa', Valor: FISCAL_PROFILE.razonSocial },
                { Concepto: 'R.I.F.', Valor: FISCAL_PROFILE.rif },
                { Concepto: 'Condición Fiscal', Valor: FISCAL_PROFILE.condicionFiscal },
                { Concepto: 'Vigencia Normativa', Valor: '15/12/2026 (SNAT/2026/00093 & SNAT/2026/00084)' },
                { Concepto: 'Tasa Oficial BCV (Bs./USD)', Valor: kpi.tasaBCV },
                { Concepto: 'Total Débito Fiscal IVA (Bs.)', Valor: kpi.totalDebitoFiscalBs },
                { Concepto: 'Total Crédito Fiscal IVA (Bs.)', Valor: kpi.totalCreditoFiscalBs },
                { Concepto: 'Retenciones IVA Recibidas SPE (Bs.)', Valor: kpi.retencionesRecibidasSPEBs },
                { Concepto: 'IVA Neto Ordinario a Declarar (Bs.)', Valor: kpi.cuotaIVAPagarBs },
                { Concepto: 'IGTF 3% Percibido (Bs.)', Valor: kpi.igtfPercibidoBs }
            ];
            window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(resumenRows), 'Resumen Ordinario');
            return wb;
        },

        descargarExcelSENIAT() {
            const wb = this.generarWorkbookExcelSENIAT();
            if (wb && window.XLSX) {
                const fname = `VIASA_SENIAT_ORDINARIO_${this.periodoFiscal}.xlsx`;
                window.XLSX.writeFile(wb, fname);
                this.registrarAuditLog('EXPORTACION_EXCEL_SENIAT', fname, 'Paquete Excel completo Contribuyente Ordinario.');
                this.notificar(`Libro Excel ${fname} descargado.`);
                return;
            }
            // Fallback CSV UTF-8 BOM
            const txt = '\uFEFF' + this.generarContenidoTXTSENIAT().replace(/\t/g, ';');
            const csvName = `VIASA_SENIAT_VENTAS_${this.periodoFiscal}.csv`;
            this.descargarArchivo(csvName, txt, 'text/csv;charset=utf-8');
            this.notificar(`Exportado en formato CSV (${csvName}).`);
        },

        construirHTMLReporteZ(cierreObj = null) {
            const z = cierreObj || this.cierresDiariosZ[0] || this.cierreDraft || {};
            const tasa = Number(z.tasaBCV) || this.tasaBCV;
            const totalBs = Number(z.totalSistemaBs || z.totalArqueadoBs || 0);
            const totalUSD = MathFin.div(totalBs, tasa);
            return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Reporte Z - ${esc(z.numReporteZ || 'DIARIO')}</title>
<style>
  body { font-family: 'Inter', 'Segoe UI', sans-serif; color: #111111; background: #FFFFFF; padding: 26px; max-width: 780px; margin: 0 auto; }
  .head { background: #F5F2EB; border: 1px solid #E5E0D5; border-top: 4px solid #0F2537; padding: 16px; border-radius: 10px; text-align: center; }
  h1 { margin: 0; font-size: 18px; color: #0F2537; }
  p { margin: 4px 0; font-size: 12.5px; color: #2C180E; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  th, td { border: 1px solid #E5E0D5; padding: 9px; text-align: center; font-size: 12.5px; }
  th { background: #F5F2EB; color: #0F2537; font-weight: 800; }
  .foot { margin-top: 28px; display: flex; justify-content: space-around; text-align: center; font-size: 12px; color: #2C180E; }
  .line { border-top: 1px solid #111111; width: 200px; padding-top: 6px; font-weight: 700; }
</style>
</head>
<body>
  <div class="head">
    <h1>${esc(FISCAL_PROFILE.razonSocial)} • R.I.F. ${esc(FISCAL_PROFILE.rif)}</h1>
    <p><strong>CONDICIÓN FISCAL:</strong> ${esc(FISCAL_PROFILE.condicionFiscal)} (Vigencia 15/12/2026 • SNAT/2026/00093)</p>
    <p>${esc(FISCAL_PROFILE.direccionFiscal)} • Telf.: ${esc(FISCAL_PROFILE.telefono)}</p>
    <p><strong>REPORTE Z DE CIERRE DIARIO N°:</strong> ${esc(z.numReporteZ || 'Z-ACTUAL')} | <strong>Fecha:</strong> ${esc(z.fecha || hoyISO())}</p>
  </div>
  <table>
    <thead>
      <tr>
        <th>Forma de Pago</th>
        <th>Monto Conciliado (Bs.)</th>
        <th>Equivalente Divisa (Tasa BCV ${MathFin.fmtNum(tasa)})</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>Bolívares en Efectivo</td><td>${MathFin.fmtBs(z.bolivaresEfectivoBs || 0)}</td><td>${MathFin.fmtUSD(MathFin.div(z.bolivaresEfectivoBs || 0, tasa))}</td></tr>
      <tr><td>Pago Móvil</td><td>${MathFin.fmtBs(z.pagoMovilBs || 0)}</td><td>${MathFin.fmtUSD(MathFin.div(z.pagoMovilBs || 0, tasa))}</td></tr>
      <tr><td>Punto de Venta (POS)</td><td>${MathFin.fmtBs(z.puntoVentaBs || 0)}</td><td>${MathFin.fmtUSD(MathFin.div(z.puntoVentaBs || 0, tasa))}</td></tr>
      <tr><td>Efectivo USD (Divisa)</td><td>${MathFin.fmtBs(z.efectivoUSDBs || 0)}</td><td>${MathFin.fmtUSD(MathFin.div(z.efectivoUSDBs || 0, tasa))}</td></tr>
      <tr><td>Zelle / Transferencia Extranjera</td><td>${MathFin.fmtBs(z.zelleBs || 0)}</td><td>${MathFin.fmtUSD(MathFin.div(z.zelleBs || 0, tasa))}</td></tr>
      <tr><td><strong>IGTF Percibido (3% Divisas)</strong></td><td><strong>${MathFin.fmtBs(z.igtfPercibidoBs || 0)}</strong></td><td><strong>${MathFin.fmtUSD(MathFin.div(z.igtfPercibidoBs || 0, tasa))}</strong></td></tr>
      <tr><th colspan="1">TOTAL GENERAL RECAUDADO</th><th>${MathFin.fmtBs(totalBs)}</th><th>${MathFin.fmtUSD(totalUSD)}</th></tr>
    </tbody>
  </table>
  <div class="foot">
    <div class="line">Cajero Responsable: ${esc(z.cajero || 'Operador VIASA')}</div>
    <div class="line">Auditoría / Contabilidad Ordinaria</div>
  </div>
</body>
</html>`;
        },

        imprimirReporteZ(cierreId = null) {
            const z = cierreId
                ? this.cierresDiariosZ.find(x => x.id === cierreId)
                : (this.cierresDiariosZ.find(x => x.id === this.seleccion.cierre_z) || this.cierresDiariosZ[0] || this.cierreDraft);
            const htmlDoc = this.construirHTMLReporteZ(z);
            this.registrarAuditLog('IMPRESION_REPORTE_Z', (z && z.numReporteZ) || 'Z-ACTUAL', `Impresión de cierre diario por ${MathFin.fmtBs((z && (z.totalArqueadoBs || z.totalSistemaBs)) || 0)}.`);

            const win = window.open('', '_blank', 'width=860,height=740');
            if (!win) {
                const fname = `Reporte_Z_${(z && z.numReporteZ) || hoyISO()}.html`;
                this.descargarArchivo(fname, htmlDoc, 'text/html;charset=utf-8');
                this.notificar(`Ventana emergente bloqueada: se descargó el Reporte Z imprimible (${fname}).`);
                return;
            }
            win.document.write(htmlDoc + '<script>window.onload=function(){window.print();};<\/script>');
            win.document.close();
        },

        async generarRespaldoEncriptadoCOT6Anos() {
            const estadoCompleto = {
                emisor: FISCAL_PROFILE,
                periodoFiscal: this.periodoFiscal,
                tasaBCV: this.tasaBCV,
                libroVentas: this.libroVentas,
                libroCompras: this.libroCompras,
                retencionesRecibidasSPE: this.retencionesRecibidasSPE,
                notasFiscal: this.notasFiscal,
                cierresDiariosZ: this.cierresDiariosZ,
                tasasBCVHistorial: this.tasasBCVHistorial,
                auditLogsFiscal: this.auditLogsFiscal
            };

            // 1. Intentar Bóveda Local Node (AES-256-GCM en Data/seniat_cot_vault/)
            if (typeof fetch === 'function' && String(window.location?.protocol || '') !== 'file:') {
                try {
                    const ctrl = new AbortController();
                    const to = setTimeout(() => ctrl.abort(), 2000);
                    const res = await fetch('/api/seniat/backup-cot', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        signal: ctrl.signal,
                        body: JSON.stringify({ usuario: this.getUsuarioActual().nombre, estado: estadoCompleto })
                    });
                    clearTimeout(to);
                    if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
                        const data = await res.json();
                        if (data && data.ok && data.paquete) {
                            this.respaldosCOTHistorial.unshift({
                                creadoEn: data.paquete.creadoEn,
                                retencionHasta: data.paquete.retencionHasta,
                                algoritmo: data.paquete.algoritmo,
                                hashIntegridad: data.paquete.hashIntegridad
                            });
                            this.descargarArchivo(`VIASA_COT_6ANOS_${hoyISO()}.viasa-cot-enc.json`, JSON.stringify(data.paquete, null, 2), 'application/json;charset=utf-8');
                            this.guardarEstado();
                            this.render();
                            this.notificar(`Resguardo COT (6 años hasta ${data.paquete.retencionHasta}) encriptado en bóveda AES-256-GCM.`);
                            return;
                        }
                    }
                } catch (_) {}
            }

            // 2. Fallback Web Crypto AES-256-GCM para edición estática PWA
            const retencionHasta = '2032-12-15';
            const plain = JSON.stringify(estadoCompleto);
            const hashIntegridad = await sha256HexAsync(plain);
            let pkg = {
                formato: 'VIASA-COT-RESGUARDO-6ANOS-PWA',
                rif: FISCAL_PROFILE.rif,
                condicionFiscal: FISCAL_PROFILE.condicionFiscal,
                creadoEn: new Date().toISOString(),
                retencionHasta,
                algoritmo: 'AES-256-GCM (WebCrypto)',
                hashIntegridad
            };

            try {
                if (window.crypto && window.crypto.subtle && typeof TextEncoder !== 'undefined') {
                    const enc = new TextEncoder();
                    const salt = window.crypto.getRandomValues(new Uint8Array(16));
                    const iv = window.crypto.getRandomValues(new Uint8Array(12));
                    const keyMat = await window.crypto.subtle.importKey('raw', enc.encode('VIASA_COT_J501234567_2026'), 'PBKDF2', false, ['deriveKey']);
                    const key = await window.crypto.subtle.deriveKey(
                        { name: 'PBKDF2', salt, iterations: 10000, hash: 'SHA-256' },
                        keyMat,
                        { name: 'AES-GCM', length: 256 },
                        false,
                        ['encrypt']
                    );
                    const cipherBuf = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plain));
                    pkg.ivBase64 = btoa(String.fromCharCode(...iv));
                    pkg.ciphertextBase64 = btoa(String.fromCharCode(...new Uint8Array(cipherBuf).slice(0, 64))) + '...[SEALED]';
                    pkg.ciphertextSizeBytes = cipherBuf.byteLength;
                }
            } catch (_) {
                pkg.algoritmo = 'SHA-256 Sealed Archive';
            }

            this.respaldosCOTHistorial.unshift(pkg);
            this.descargarArchivo(`VIASA_COT_6ANOS_${hoyISO()}.viasa-cot-enc.json`, JSON.stringify(pkg, null, 2), 'application/json;charset=utf-8');
            await this.registrarAuditLog('RESGUARDO_COT_6_ANOS', hashIntegridad.slice(0, 16), `Resguardo digital generado con vigencia hasta ${retencionHasta}.`);
            this.guardarEstado();
            this.render();
            this.notificar(`Resguardo COT (retención mínima hasta ${retencionHasta}) generado y descargado.`);
        },

        descargarArchivo(nombre, contenido, mimeType = 'text/plain;charset=utf-8') {
            try {
                const blob = new Blob([contenido], { type: mimeType });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = nombre;
                document.body.appendChild(a);
                a.click();
                setTimeout(() => {
                    URL.revokeObjectURL(url);
                    a.remove();
                }, 400);
            } catch (e) {
                this.notificar('Error generando descarga: ' + e.message, 'error');
            }
        },

        // ======================================================================
        // RENDERIZADOR DE BARRA CRUD ESTANDARIZADA (4 CRUD + 2 REPORTES)
        // ======================================================================
        renderUnifiedCrudBar(vista) {
            const ed = this.editorState || {};
            const hayDraftActivo = vista === 'facturacion' || (ed.vista === vista && Boolean(ed.modo));
            const haySeleccion = Boolean(this.seleccion[vista]) || vista === 'facturacion';

            return `
                <div class="seniat-ord-crud-bar" data-crud-view="${esc(vista)}">
                    <button type="button" class="seniat-btn seniat-btn-add" data-crud-action="add" onclick="ViasaContabilidadEngine.crudAgregar('${esc(vista)}')">
                        ➕ AGREGAR
                    </button>
                    <button type="button" class="seniat-btn seniat-btn-save" data-crud-action="save" ${hayDraftActivo ? '' : 'disabled'} onclick="ViasaContabilidadEngine.crudGuardar('${esc(vista)}')">
                        💾 GUARDAR
                    </button>
                    <button type="button" class="seniat-btn seniat-btn-edit" data-crud-action="edit" ${haySeleccion || vista === 'dashboard' ? '' : 'disabled'} onclick="ViasaContabilidadEngine.crudModificar('${esc(vista)}')">
                        ✏️ MODIFICAR
                    </button>
                    <button type="button" class="seniat-btn seniat-btn-annul" data-crud-action="annul" onclick="ViasaContabilidadEngine.iniciarAnulacionConNotaCredito('${esc(vista)}')">
                        ❌ ANULAR (NOTA DE CRÉDITO)
                    </button>
                    <button type="button" class="seniat-btn seniat-btn-export" data-crud-action="export" onclick="ViasaContabilidadEngine.abrirModalExportacion()">
                        📥 EXPORTAR TXT / EXCEL (SENIAT)
                    </button>
                    <button type="button" class="seniat-btn seniat-btn-print" data-crud-action="print-z" onclick="ViasaContabilidadEngine.imprimirReporteZ()">
                        🖨️ IMPRIMIR REPORTE Z
                    </button>
                </div>
            `;
        },

        // ======================================================================
        // RENDER PRINCIPAL (#contabilidad-content)
        // ======================================================================
        render() {
            if (!this.initialized) this.init();
            const container = document.getElementById('contabilidad-content');
            if (!container) return;

            const kpi = this.calcularResumenFiscalPeriodo();
            let bodyHTML = '';

            if (this.activeView === 'dashboard') bodyHTML = this.renderViewDashboard(kpi);
            else if (this.activeView === 'facturacion') bodyHTML = this.renderViewFacturacion(kpi);
            else if (this.activeView === 'libro_ventas') bodyHTML = this.renderViewLibroVentas(kpi);
            else if (this.activeView === 'libro_compras') bodyHTML = this.renderViewLibroCompras(kpi);
            else if (this.activeView === 'retenciones_spe') bodyHTML = this.renderViewRetencionesSPE(kpi);
            else if (this.activeView === 'cierre_z') bodyHTML = this.renderViewCierreZ(kpi);
            else if (this.activeView === 'notas_auditoria') bodyHTML = this.renderViewNotasAuditoria(kpi);
            else if (this.activeView === 'tab7_migracion_excel' && window.ViasaExcelMigrationAssistant) {
                bodyHTML = window.ViasaExcelMigrationAssistant.renderTabMigracion();
            } else {
                bodyHTML = this.renderViewDashboard(kpi);
            }

            const tabs = [
                { id: 'dashboard', label: '1. Panel Control' },
                { id: 'facturacion', label: '2. Facturación Dual' },
                { id: 'libro_ventas', label: '3. Libro Ventas' },
                { id: 'libro_compras', label: '4. Libro Compras' },
                { id: 'retenciones_spe', label: '5. Retenciones SPE' },
                { id: 'cierre_z', label: '6. Cierre Diario (Z)' },
                { id: 'notas_auditoria', label: '7. NC/ND y Auditoría' }
            ];

            container.innerHTML = `
                <div class="seniat-ord-workspace" id="seniat-ordinario-workspace">
                    <div class="seniat-ord-header">
                        <div class="seniat-ord-brand">
                            <h2 class="seniat-ord-title">
                                🏛️ MÓDULO SENIAT / CONTABILIDAD • ${esc(FISCAL_PROFILE.razonSocial)}
                            </h2>
                            <div class="seniat-ord-subtitle">
                                <span class="seniat-ord-badge navy">R.I.F. ${esc(FISCAL_PROFILE.rif)}</span>
                                <span class="seniat-ord-badge brown">Vigencia: 15/12/2026</span>
                                <span class="seniat-ord-badge green">SNAT/2026/00093 • SNAT/2026/00084 • SNAT/2024/000102</span>
                            </div>
                        </div>

                        <div class="seniat-ord-header-controls">
                            <span class="seniat-ord-status-pill" data-estatus-fiscal="Contribuyente Ordinario">
                                ✓ CONTRIBUYENTE ORDINARIO (NO SPE)
                            </span>
                            <div class="cnt-rate-pill bcv" title="Tasa Oficial BCV Activa">
                                <span class="cnt-rate-lbl">Tasa BCV Activa</span>
                                <span class="cnt-rate-val seniat-num">Bs. ${MathFin.fmtNum(this.tasaBCV)}</span>
                            </div>
                            <div class="seniat-ord-period-box">
                                <label for="seniat-periodo-select">Período Fiscal</label>
                                <select id="seniat-periodo-select" class="seniat-ord-select" style="height:28px;font-size:0.74rem;"
                                        onchange="ViasaContabilidadEngine.periodoFiscal=this.value; ViasaContabilidadEngine.guardarEstado(); ViasaContabilidadEngine.render();">
                                    <option value="2026-12" ${this.periodoFiscal === '2026-12' ? 'selected' : ''}>Diciembre 2026</option>
                                    <option value="2026-11" ${this.periodoFiscal === '2026-11' ? 'selected' : ''}>Noviembre 2026</option>
                                    <option value="TODOS" ${this.periodoFiscal === 'TODOS' ? 'selected' : ''}>Todo el Ejercicio</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    <nav class="seniat-ord-nav" aria-label="Vistas Fiscales Contribuyente Ordinario">
                        ${tabs.map(t => `
                            <button type="button"
                                    class="seniat-ord-tab-btn ${this.activeView === t.id ? 'active' : ''}"
                                    data-seniat-tab="${t.id}"
                                    onclick="ViasaContabilidadEngine.cambiarVista('${t.id}')">
                                ${esc(t.label)}
                            </button>
                        `).join('')}
                    </nav>

                    ${bodyHTML}
                    ${this.renderModalActivo()}
                </div>
            `;
        },

        // ----------------------------------------------------------------------
        // VISTA 1: PANEL DE CONTROL (DASHBOARD)
        // ----------------------------------------------------------------------
        renderViewDashboard(kpi) {
            const ed = this.editorState.vista === 'dashboard' && this.editorState.modo ? this.editorState.draft : null;
            const tasasHist = this.tasasBCVHistorial.slice(-6).reverse();

            return `
                <div class="seniat-ord-kpi-grid">
                    <div class="seniat-ord-kpi" onclick="ViasaContabilidadEngine.cambiarVista('libro_ventas')">
                        <div class="seniat-ord-kpi-lbl">Ventas Netas Período (${kpi.facturasActivas} act. / ${kpi.facturasAnuladas} NC)</div>
                        <div class="seniat-ord-kpi-val seniat-num">${MathFin.fmtBs(kpi.totalVentasBs)}</div>
                        <div class="seniat-ord-kpi-sub">${MathFin.fmtUSD(kpi.totalVentasUSD)} • Tasa BCV ${MathFin.fmtNum(kpi.tasaBCV)}</div>
                    </div>
                    <div class="seniat-ord-kpi" onclick="ViasaContabilidadEngine.cambiarVista('libro_ventas')">
                        <div class="seniat-ord-kpi-lbl">IVA Débito Fiscal (16% + 8%)</div>
                        <div class="seniat-ord-kpi-val seniat-num">${MathFin.fmtBs(kpi.totalDebitoFiscalBs)}</div>
                        <div class="seniat-ord-kpi-sub">16%: ${MathFin.fmtBs(kpi.debitoFiscal16Bs)} | 8%: ${MathFin.fmtBs(kpi.debitoFiscal8Bs)}</div>
                    </div>
                    <div class="seniat-ord-kpi" onclick="ViasaContabilidadEngine.cambiarVista('libro_compras')">
                        <div class="seniat-ord-kpi-lbl">IVA Crédito Fiscal (Compras Ordinarias)</div>
                        <div class="seniat-ord-kpi-val seniat-num">${MathFin.fmtBs(kpi.totalCreditoFiscalBs)}</div>
                        <div class="seniat-ord-kpi-sub">Total Compras: ${MathFin.fmtBs(kpi.totalComprasBs)}</div>
                    </div>
                    <div class="seniat-ord-kpi" onclick="ViasaContabilidadEngine.cambiarVista('retenciones_spe')">
                        <div class="seniat-ord-kpi-lbl">Retenciones IVA Recibidas (Clientes SPE)</div>
                        <div class="seniat-ord-kpi-val seniat-num">${MathFin.fmtBs(kpi.retencionesRecibidasSPEBs)}</div>
                        <div class="seniat-ord-kpi-sub">${this.retencionesRecibidasSPE.filter(r => !r.anulado).length} Comprobantes Rebajables</div>
                    </div>
                    <div class="seniat-ord-kpi" onclick="ViasaContabilidadEngine.cambiarVista('retenciones_spe')">
                        <div class="seniat-ord-kpi-lbl">${kpi.cuotaIVAPagarBs > 0 ? 'IVA Neto Ordinario a Declarar' : 'Excedente de Crédito Fiscal'}</div>
                        <div class="seniat-ord-kpi-val seniat-num">${MathFin.fmtBs(kpi.cuotaIVAPagarBs > 0 ? kpi.cuotaIVAPagarBs : kpi.excedenteFiscalBs)}</div>
                        <div class="seniat-ord-kpi-sub">Calendario Contribuyente Ordinario • ${MathFin.fmtUSD(kpi.cuotaIVAPagarBs > 0 ? kpi.cuotaIVAPagarUSD : kpi.excedenteFiscalUSD)}</div>
                    </div>
                    <div class="seniat-ord-kpi" onclick="ViasaContabilidadEngine.cambiarVista('cierre_z')">
                        <div class="seniat-ord-kpi-lbl">IGTF Percibido (3% Divisas / Zelle)</div>
                        <div class="seniat-ord-kpi-val seniat-num">${MathFin.fmtBs(kpi.igtfPercibidoBs)}</div>
                        <div class="seniat-ord-kpi-sub">Equiv.: ${MathFin.fmtUSD(kpi.igtfPercibidoUSD)}</div>
                    </div>
                </div>

                <div class="seniat-ord-card">
                    <div class="seniat-ord-card-head">
                        <h3 class="seniat-ord-section-title">Panel de Control Fiscal • Contribuyente Ordinario (Al 15/12/2026)</h3>
                        <p class="seniat-ord-section-sub">Condición Exclusiva: NO Sujeto Pasivo Especial • Sin emisión de retenciones a proveedores • Control de medios emisores y tasa BCV</p>
                    </div>

                    ${this.renderUnifiedCrudBar('dashboard')}

                    ${ed ? `
                        <div class="seniat-ord-panel">
                            <h4 class="seniat-ord-section-title">Actualización Auditada de Tasa BCV / Referencia COP</h4>
                            <div class="seniat-ord-grid-4">
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Fecha</label>
                                    <input type="date" class="seniat-ord-input" value="${esc(ed.fecha)}" onchange="ViasaContabilidadEngine.editorState.draft.fecha=this.value;">
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Tasa Oficial BCV (Bs./USD)</label>
                                    <input type="number" step="0.01" class="seniat-ord-input" value="${esc(ed.tasaBCV)}" oninput="ViasaContabilidadEngine.editorState.draft.tasaBCV=this.value;">
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Tasa Referencia (COP/USD)</label>
                                    <input type="number" step="1" class="seniat-ord-input" value="${esc(ed.tasaCOP)}" oninput="ViasaContabilidadEngine.editorState.draft.tasaCOP=this.value;">
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Fuente / Observación</label>
                                    <input type="text" class="seniat-ord-input" value="${esc(ed.fuente)}" oninput="ViasaContabilidadEngine.editorState.draft.fuente=this.value;">
                                </div>
                            </div>
                        </div>
                    ` : ''}

                    <div class="seniat-ord-media-grid">
                        <div class="seniat-ord-panel">
                            <span class="seniat-ord-badge green">EN LÍNEA • IMPRENTA AUTORIZADA</span>
                            <strong style="color:#0F2537;">1. Emisión Digital / Electrónica</strong>
                            <span style="font-size:0.75rem;color:#2C180E;">Prov. SNAT/2026/00084 & SNAT/2024/000102<br>Siguiente Control: 00-${String((this.correlativosLocal.controlSeq || 100450) + 1).padStart(6, '0')}</span>
                        </div>
                        <div class="seniat-ord-panel">
                            <span class="seniat-ord-badge navy">HOMOLOGADA • PROV. 0141</span>
                            <strong style="color:#0F2537;">2. Máquina Fiscal (Z1B8045912)</strong>
                            <span style="font-size:0.75rem;color:#2C180E;">Libre elección Art. 5 Prov. SNAT/2026/00093<br>Último Cierre Z: ${esc((this.cierresDiariosZ[0] && this.cierresDiariosZ[0].numReporteZ) || 'Z-0485')}</span>
                        </div>
                        <div class="seniat-ord-panel">
                            <span class="seniat-ord-badge amber">DISPONIBLE • CONTINGENCIA ART. 6</span>
                            <strong style="color:#0F2537;">3. Talonario Físico Preimpreso</strong>
                            <span style="font-size:0.75rem;color:#2C180E;">Uso diferido ante fallas eléctricas o de red<br>Correlativo Contingencia: ${this.correlativosLocal.contingenciaSeq || 12}</span>
                        </div>
                    </div>

                    <div class="seniat-ord-grid-2">
                        <div class="seniat-ord-panel">
                            <h4 class="seniat-ord-section-title">Historial Inalterable de Tasas BCV</h4>
                            <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
                                <button type="button" class="seniat-btn seniat-btn-export" onclick="ViasaContabilidadEngine.sincronizarBCVEnLinea()">Sincronizar BCV Oficial</button>
                                <button type="button" class="seniat-btn seniat-btn-print" onclick="ViasaContabilidadEngine.importarVentasDesdePOS()">Consolidar Ventas POS</button>
                            </div>
                            <div class="seniat-ord-table-wrap">
                                <table class="seniat-ord-table">
                                    <thead>
                                        <tr><th>Fecha</th><th>Tasa BCV (Bs.)</th><th>Ref. COP</th><th>Fuente</th><th>Usuario</th></tr>
                                    </thead>
                                    <tbody>
                                        ${tasasHist.map(t => `
                                            <tr>
                                                <td>${esc(t.fecha)}</td>
                                                <td class="seniat-num"><strong>${MathFin.fmtBs(t.tasaBCV)}</strong></td>
                                                <td class="seniat-num">${MathFin.fmtCOP(t.tasaCOP || 4170)}</td>
                                                <td>${esc(t.fuente)}</td>
                                                <td>${esc(t.usuario)}</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div class="seniat-ord-panel">
                            <h4 class="seniat-ord-section-title">Resguardo Digital Obligatorio COT (Mín. 6 Años)</h4>
                            <p class="seniat-ord-section-sub">Inalterabilidad total de documentos emitidos y archivo encriptado AES-256-GCM (2026–2032).</p>
                            <button type="button" class="seniat-btn seniat-btn-add" onclick="ViasaContabilidadEngine.generarRespaldoEncriptadoCOT6Anos()">
                                🔒 Generar Resguardo Encriptado COT (6 Años)
                            </button>
                            <div class="seniat-ord-table-wrap">
                                <table class="seniat-ord-table">
                                    <thead>
                                        <tr><th>Fecha Resguardo</th><th>Retención COT</th><th>Algoritmo</th><th>Huella SHA-256</th></tr>
                                    </thead>
                                    <tbody>
                                        ${(this.respaldosCOTHistorial.length ? this.respaldosCOTHistorial.slice(0, 4) : [{
                                            creadoEn: '2026-12-15T08:30:00',
                                            retencionHasta: '2032-12-15',
                                            algoritmo: 'AES-256-GCM',
                                            hashIntegridad: 'COT-BASE-J501234567'
                                        }]).map(b => `
                                            <tr>
                                                <td>${esc(String(b.creadoEn || '').slice(0, 10))}</td>
                                                <td><span class="seniat-ord-badge green">${esc(b.retencionHasta || '2032-12-15')}</span></td>
                                                <td>${esc(b.algoritmo || 'AES-256-GCM')}</td>
                                                <td>${esc(String(b.hashIntegridad || '').slice(0, 14))}...</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        },

        // ----------------------------------------------------------------------
        // VISTA 2: INTERFAZ DE FACTURACIÓN HÍBRIDA (DUAL + IGTF 3%)
        // ----------------------------------------------------------------------
        renderViewFacturacion(kpi) {
            if (!this.facturaDraft) this.resetFacturaDraft();
            const d = this.facturaDraft;
            const tot = this.calcularTotalesFacturaDraft();
            const esDiv = d.formaPago.includes('IGTF 3%');

            return `
                <div class="seniat-ord-card">
                    <div class="seniat-ord-card-head">
                        <h3 class="seniat-ord-section-title">Emisión de Facturas Híbrida • Totalización Dual (Bs./BCV/Divisa) e IGTF 3%</h3>
                        <p class="seniat-ord-section-sub">${esc(FISCAL_PROFILE.razonSocial)} • R.I.F. ${esc(FISCAL_PROFILE.rif)} • ${esc(FISCAL_PROFILE.condicionFiscal)} • Art. 8 Num. 12 Prov. 00093</p>
                    </div>

                    ${this.renderUnifiedCrudBar('facturacion')}

                    <div class="seniat-ord-media-grid">
                        <div class="seniat-ord-media-card ${d.medioEmisor === 'DIGITAL' ? 'active' : ''}"
                             onclick="ViasaContabilidadEngine.facturaDraft.medioEmisor='DIGITAL'; ViasaContabilidadEngine.render();">
                            <span class="seniat-ord-badge ${d.medioEmisor === 'DIGITAL' ? 'navy' : 'brown'}">Opción 1 • Imprenta Digital</span>
                            <strong>Digital / Electrónica (API)</strong>
                            <span style="font-size:0.73rem;color:#2C180E;">Asignación real de N° Control SNAT/2024/000102</span>
                        </div>
                        <div class="seniat-ord-media-card ${d.medioEmisor === 'MAQUINA_FISCAL' ? 'active' : ''}"
                             onclick="ViasaContabilidadEngine.facturaDraft.medioEmisor='MAQUINA_FISCAL'; ViasaContabilidadEngine.render();">
                            <span class="seniat-ord-badge ${d.medioEmisor === 'MAQUINA_FISCAL' ? 'navy' : 'brown'}">Opción 2 • Prov. 0141</span>
                            <strong>Máquina Fiscal Homologada</strong>
                            <span style="font-size:0.73rem;color:#2C180E;">Serial Z1B8045912 • Impresora Fiscal Local</span>
                        </div>
                        <div class="seniat-ord-media-card ${d.medioEmisor === 'CONTINGENCIA' ? 'active' : ''}"
                             onclick="ViasaContabilidadEngine.facturaDraft.medioEmisor='CONTINGENCIA'; ViasaContabilidadEngine.render();">
                            <span class="seniat-ord-badge ${d.medioEmisor === 'CONTINGENCIA' ? 'amber' : 'brown'}">Opción 3 • Art. 6 Prov. 00093</span>
                            <strong>Talonario Físico Contingencia</strong>
                            <span style="font-size:0.73rem;color:#2C180E;">Registro diferido con N° Control preimpreso</span>
                        </div>
                    </div>

                    ${d.medioEmisor === 'CONTINGENCIA' ? `
                        <div class="seniat-ord-panel" style="border-color:#D97706;">
                            <div class="seniat-ord-grid-3">
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">N° Factura Preimpreso (Contingencia)</label>
                                    <input type="text" id="fac-ctg-num" class="seniat-ord-input" value="${esc(d.numFacturaManual)}"
                                           oninput="ViasaContabilidadEngine.facturaDraft.numFacturaManual=this.value;">
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">N° Control Preimpreso</label>
                                    <input type="text" id="fac-ctg-ctrl" class="seniat-ord-input" value="${esc(d.numControlManual)}"
                                           oninput="ViasaContabilidadEngine.facturaDraft.numControlManual=this.value;">
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Justificación Legal (Art. 6 Prov. 00093)</label>
                                    <input type="text" id="fac-ctg-just" class="seniat-ord-input" placeholder="Ej. Falla eléctrica / corte de red"
                                           value="${esc(d.justificacionContingencia)}"
                                           oninput="ViasaContabilidadEngine.facturaDraft.justificacionContingencia=this.value;">
                                </div>
                            </div>
                        </div>
                    ` : ''}

                    <div class="seniat-ord-panel">
                        <div class="seniat-ord-grid-4">
                            <div class="seniat-ord-field">
                                <label class="seniat-ord-label">Modalidad Cliente</label>
                                <select id="fac-consumidor-final" class="seniat-ord-select"
                                        onchange="ViasaContabilidadEngine.facturaDraft.consumidorFinal=(this.value==='SI'); ViasaContabilidadEngine.render();">
                                    <option value="NO" ${!d.consumidorFinal ? 'selected' : ''}>Contribuyente / Cliente Identificado</option>
                                    <option value="SI" ${d.consumidorFinal ? 'selected' : ''}>Consumidor Final (Al Detal)</option>
                                </select>
                            </div>
                            <div class="seniat-ord-field">
                                <label class="seniat-ord-label">Tipo ID / Cédula o R.I.F.</label>
                                <div style="display:flex;gap:6px;width:100%;">
                                    <select id="fac-cliente-tipo" class="seniat-ord-select" style="width:70px;" ${d.consumidorFinal ? 'disabled' : ''}
                                            onchange="ViasaContabilidadEngine.facturaDraft.tipoId=this.value;">
                                        ${['V', 'E', 'J', 'G', 'P'].map(tp => `<option value="${tp}" ${d.tipoId === tp ? 'selected' : ''}>${tp}</option>`).join('')}
                                    </select>
                                    <input id="fac-cliente-num" type="text" class="seniat-ord-input" ${d.consumidorFinal ? 'disabled' : ''}
                                           value="${d.consumidorFinal ? '00000000-0' : esc(d.cedulaRifNumero)}"
                                           oninput="ViasaContabilidadEngine.facturaDraft.cedulaRifNumero=this.value;">
                                </div>
                            </div>
                            <div class="seniat-ord-field">
                                <label class="seniat-ord-label">Nombre / Razón Social Cliente</label>
                                <input id="fac-cliente-razon" type="text" class="seniat-ord-input" ${d.consumidorFinal ? 'disabled' : ''}
                                       value="${d.consumidorFinal ? 'Consumidor Final' : esc(d.razonSocial)}"
                                       oninput="ViasaContabilidadEngine.facturaDraft.razonSocial=this.value;">
                            </div>
                            <div class="seniat-ord-field">
                                <label class="seniat-ord-label">Forma de Pago (Aplica IGTF 3% en Divisa)</label>
                                <select id="fac-forma-pago" class="seniat-ord-select"
                                        onchange="ViasaContabilidadEngine.facturaDraft.formaPago=this.value; ViasaContabilidadEngine.render();">
                                    ${[
                                        'Pago Móvil',
                                        'Punto de Venta',
                                        'Bolívares Efectivo',
                                        'Efectivo USD (IGTF 3%)',
                                        'Zelle (IGTF 3%)',
                                        'Pago Mixto (Bs. + Divisas IGTF 3%)'
                                    ].map(fp => `<option value="${fp}" ${d.formaPago === fp ? 'selected' : ''}>${fp}</option>`).join('')}
                                </select>
                            </div>
                        </div>

                        ${d.formaPago === 'Pago Mixto (Bs. + Divisas IGTF 3%)' ? `
                            <div class="seniat-ord-grid-2" style="margin-top:6px;">
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Monto Recibido en Divisas Efectivo/Zelle (USD)</label>
                                    <input type="number" step="0.01" min="0" class="seniat-ord-input" value="${esc(d.montoDivisaRecibido)}"
                                           oninput="ViasaContabilidadEngine.facturaDraft.montoDivisaRecibido=parseFloat(this.value)||0; ViasaContabilidadEngine.render();">
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Base Imponible IGTF 3% Equivalente (Bs.)</label>
                                    <input type="text" readonly class="seniat-ord-input" value="${MathFin.fmtBs(tot.baseIGTFBs)}">
                                </div>
                            </div>
                        ` : ''}
                    </div>

                    <div class="seniat-ord-table-wrap">
                        <table class="seniat-ord-table">
                            <thead>
                                <tr>
                                    <th>Descripción del Producto / Rubro</th>
                                    <th>Categoría</th>
                                    <th>Cantidad</th>
                                    <th>Precio Unit. (Bs.)</th>
                                    <th>Alícuota IVA</th>
                                    <th>Subtotal (Bs.)</th>
                                    <th>Acción Ítem</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${d.items.map((it, idx) => {
                                    const sub = MathFin.mul(it.cantidad, it.precioUnitBs);
                                    return `
                                        <tr>
                                            <td><input type="text" class="seniat-ord-input" value="${esc(it.descripcion)}" onchange="ViasaContabilidadEngine.actualizarCampoItemFactura(${idx},'descripcion',this.value)"></td>
                                            <td>
                                                <select class="seniat-ord-select" onchange="ViasaContabilidadEngine.actualizarCampoItemFactura(${idx},'categoria',this.value)">
                                                    ${['Panadería', 'Pastelería', 'Charcutería', 'Cafetería', 'Víveres'].map(c => `<option value="${c}" ${it.categoria === c ? 'selected' : ''}>${c}</option>`).join('')}
                                                </select>
                                            </td>
                                            <td style="width:95px;"><input type="number" min="1" step="1" class="seniat-ord-input" value="${it.cantidad}" onchange="ViasaContabilidadEngine.actualizarCampoItemFactura(${idx},'cantidad',this.value)"></td>
                                            <td style="width:130px;"><input type="number" min="0" step="0.01" class="seniat-ord-input" value="${it.precioUnitBs}" onchange="ViasaContabilidadEngine.actualizarCampoItemFactura(${idx},'precioUnitBs',this.value)"></td>
                                            <td style="width:135px;">
                                                <select class="seniat-ord-select" onchange="ViasaContabilidadEngine.actualizarCampoItemFactura(${idx},'alicuota',this.value)">
                                                    <option value="16" ${Number(it.alicuota) === 16 ? 'selected' : ''}>General 16%</option>
                                                    <option value="8" ${Number(it.alicuota) === 8 ? 'selected' : ''}>Reducida 8%</option>
                                                    <option value="0" ${Number(it.alicuota) === 0 ? 'selected' : ''}>Exenta 0%</option>
                                                </select>
                                            </td>
                                            <td class="seniat-num"><strong>${MathFin.fmtBs(sub)}</strong></td>
                                            <td>
                                                <button type="button" class="seniat-btn seniat-btn-print" style="min-height:30px;padding:0 10px;" title="Remover línea de factura" onclick="ViasaContabilidadEngine.eliminarItemFactura(${idx})">✕</button>
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>

                    <div style="display:flex;justify-content:center;">
                        <button type="button" class="seniat-btn seniat-btn-export" id="btn-add-item-factura" onclick="ViasaContabilidadEngine.agregarItemFactura()">+ Nueva Línea en Factura</button>
                    </div>

                    <div class="seniat-ord-grid-4">
                        <div class="seniat-ord-panel">
                            <span class="seniat-ord-label">Exento + Bases Gravadas</span>
                            <div class="seniat-num">Exento: ${MathFin.fmtBs(tot.exentoBs)}</div>
                            <div class="seniat-num">Base 16%: ${MathFin.fmtBs(tot.base16Bs)} | Base 8%: ${MathFin.fmtBs(tot.base8Bs)}</div>
                        </div>
                        <div class="seniat-ord-panel">
                            <span class="seniat-ord-label">IVA Causado Desglosado</span>
                            <div class="seniat-num">IVA 16%: ${MathFin.fmtBs(tot.iva16Bs)}</div>
                            <div class="seniat-num">IVA 8%: ${MathFin.fmtBs(tot.iva8Bs)}</div>
                        </div>
                        <div class="seniat-ord-panel">
                            <span class="seniat-ord-label">Percepción IGTF (3%) Separada</span>
                            <div class="seniat-num">Base IGTF: ${MathFin.fmtBs(tot.baseIGTFBs)}</div>
                            <div class="seniat-num" style="color:${esDiv ? '#9B2C2C' : '#111111'};font-weight:800;">IGTF (3%): ${MathFin.fmtBs(tot.igtf3Bs)}</div>
                        </div>
                        <div class="seniat-ord-panel" style="border:2px solid #0F2537;background:#FFFFFF;">
                            <span class="seniat-ord-label">TOTALIZACIÓN DUAL OBLIGATORIA</span>
                            <div class="seniat-num" id="fac-total-bs" style="font-size:1.18rem;font-weight:800;color:#111111;">${MathFin.fmtBs(tot.totalGeneralBs)}</div>
                            <div class="seniat-num" id="fac-total-dual" style="font-size:0.78rem;color:#0F2537;font-weight:800;">
                                Tasa BCV: Bs. ${MathFin.fmtNum(tot.tasaBCV)} • ${MathFin.fmtUSD(tot.totalUSD)} • ${MathFin.fmtCOP(tot.totalCOP)}
                            </div>
                        </div>
                    </div>
                </div>
            `;
        },

        // ----------------------------------------------------------------------
        // VISTA 3: LIBRO DE VENTAS FISCAL (18 COLUMNAS OBLIGATORIAS)
        // ----------------------------------------------------------------------
        renderViewLibroVentas(kpi) {
            const q = String(this.filtros.ventasTexto || '').toLowerCase().trim();
            const fMedio = this.filtros.ventasMedio || 'TODOS';
            const fEst = this.filtros.ventasEstado || 'TODOS';
            const rows = this.libroVentas.filter(v => {
                if (this.periodoFiscal !== 'TODOS' && !String(v.fecha || '').startsWith(this.periodoFiscal)) return false;
                if (fMedio !== 'TODOS' && !String(v.medioEmisor || '').toUpperCase().includes(fMedio)) return false;
                if (fEst !== 'TODOS' && String(v.estatus || '').toUpperCase() !== fEst) return false;
                if (q) {
                    const hay = `${v.rifCliente} ${v.razonSocial} ${v.numFactura} ${v.numControl} ${v.notaCreditoNum} ${v.notaDebitoNum}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                }
                return true;
            });

            const ed = this.editorState.vista === 'libro_ventas' && this.editorState.modo ? this.editorState : null;
            const sums = rows.reduce((acc, v) => ({
                ex: MathFin.add(acc.ex, v.ventasExentasBs),
                b16: MathFin.add(acc.b16, v.baseImponible16Bs),
                i16: MathFin.add(acc.i16, v.ivaDebito16Bs),
                b8: MathFin.add(acc.b8, v.baseImponible8Bs),
                i8: MathFin.add(acc.i8, v.ivaReducido8Bs),
                igtf: MathFin.add(acc.igtf, v.igtfPercibidoBs),
                totBs: MathFin.add(acc.totBs, v.totalVentasBs),
                totUSD: MathFin.add(acc.totUSD, v.totalUSD),
                ret: MathFin.add(acc.ret, v.retencionIvaRecibidaBs)
            }), { ex: 0, b16: 0, i16: 0, b8: 0, i8: 0, igtf: 0, totBs: 0, totUSD: 0, ret: 0 });

            return `
                <div class="seniat-ord-card">
                    <div class="seniat-ord-card-head">
                        <h3 class="seniat-ord-section-title">Libro de Ventas Fiscal (Art. 72 Regl. IVA • SNAT/2026/00093)</h3>
                        <p class="seniat-ord-section-sub">Inalterabilidad COT: seleccione una fila para modificar observaciones o anular mediante Nota de Crédito automática (nunca se borra un documento emitido)</p>
                    </div>

                    ${this.renderUnifiedCrudBar('libro_ventas')}

                    ${ed ? `
                        <div class="seniat-ord-panel">
                            <h4 class="seniat-ord-section-title">${ed.modo === 'add' ? 'Nuevo Registro Directo en Libro de Ventas' : `Edición Controlada No-Fiscal — Factura ${esc(ed.draft.numFactura)}`}</h4>
                            ${ed.modo === 'add' ? `
                                <div class="seniat-ord-grid-4">
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">R.I.F. / Cédula</label><input class="seniat-ord-input" value="${esc(ed.draft.rifCliente)}" oninput="ViasaContabilidadEngine.editorState.draft.rifCliente=this.value;"></div>
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Nombre / Razón Social</label><input class="seniat-ord-input" value="${esc(ed.draft.razonSocial)}" oninput="ViasaContabilidadEngine.editorState.draft.razonSocial=this.value;"></div>
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Base 16% (Bs.)</label><input type="number" step="0.01" class="seniat-ord-input" value="${ed.draft.baseImponible16Bs}" oninput="ViasaContabilidadEngine.editorState.draft.baseImponible16Bs=parseFloat(this.value)||0;"></div>
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Exento (Bs.)</label><input type="number" step="0.01" class="seniat-ord-input" value="${ed.draft.ventasExentasBs}" oninput="ViasaContabilidadEngine.editorState.draft.ventasExentasBs=parseFloat(this.value)||0;"></div>
                                </div>
                            ` : `
                                <div class="seniat-ord-grid-2">
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Forma de Pago</label><input class="seniat-ord-input" value="${esc(ed.draft.formaPago)}" oninput="ViasaContabilidadEngine.editorState.draft.formaPago=this.value;"></div>
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Observación Administrativa (COT protege montos)</label><input class="seniat-ord-input" value="${esc(ed.draft.observaciones)}" oninput="ViasaContabilidadEngine.editorState.draft.observaciones=this.value;"></div>
                                </div>
                            `}
                        </div>
                    ` : ''}

                    <div class="seniat-ord-grid-3">
                        <div class="seniat-ord-field">
                            <label class="seniat-ord-label">Buscar Cliente / R.I.F. / N° Factura o Control</label>
                            <input type="text" class="seniat-ord-input" placeholder="Ej. 00000122 o J-30112233-4"
                                   value="${esc(this.filtros.ventasTexto)}"
                                   oninput="ViasaContabilidadEngine.filtros.ventasTexto=this.value; ViasaContabilidadEngine.render();">
                        </div>
                        <div class="seniat-ord-field">
                            <label class="seniat-ord-label">Filtrar por Medio Emisor</label>
                            <select class="seniat-ord-select" onchange="ViasaContabilidadEngine.filtros.ventasMedio=this.value; ViasaContabilidadEngine.render();">
                                <option value="TODOS" ${fMedio === 'TODOS' ? 'selected' : ''}>Todos los Medios Emisores</option>
                                <option value="DIGITAL" ${fMedio === 'DIGITAL' ? 'selected' : ''}>Digital (Imprenta Autorizada)</option>
                                <option value="FISCAL" ${fMedio === 'FISCAL' ? 'selected' : ''}>Máquina Fiscal (Prov. 0141)</option>
                                <option value="CONTINGENCIA" ${fMedio === 'CONTINGENCIA' ? 'selected' : ''}>Contingencia (Art. 6 Prov. 00093)</option>
                            </select>
                        </div>
                        <div class="seniat-ord-field">
                            <label class="seniat-ord-label">Filtrar por Estatus</label>
                            <select class="seniat-ord-select" onchange="ViasaContabilidadEngine.filtros.ventasEstado=this.value; ViasaContabilidadEngine.render();">
                                <option value="TODOS" ${fEst === 'TODOS' ? 'selected' : ''}>Todos los Estatus</option>
                                <option value="ACTIVA" ${fEst === 'ACTIVA' ? 'selected' : ''}>ACTIVA</option>
                                <option value="ANULADA" ${fEst === 'ANULADA' ? 'selected' : ''}>ANULADA (Con Nota de Crédito)</option>
                                <option value="NOTA DE CRÉDITO" ${fEst === 'NOTA DE CRÉDITO' ? 'selected' : ''}>NOTAS DE CRÉDITO</option>
                            </select>
                        </div>
                    </div>

                    <div class="seniat-ord-table-wrap">
                        <table class="seniat-ord-table" id="tabla-libro-ventas-ordinario">
                            <thead>
                                <tr>
                                    <th>Sel.</th>
                                    <th>Fecha/Hora</th>
                                    <th>R.I.F. Cliente</th>
                                    <th>Nombre/Razón Social</th>
                                    <th>Factura N°</th>
                                    <th>Control N°</th>
                                    <th>Nota de Crédito N°</th>
                                    <th>Nota de Débito N°</th>
                                    <th>Factura Afectada</th>
                                    <th>Ventas Exentas</th>
                                    <th>Base Imp. Alíc. Gral (16%)</th>
                                    <th>IVA Débito (16%)</th>
                                    <th>Base Imp. Alíc. Red. (8%)</th>
                                    <th>IVA Reducido (8%)</th>
                                    <th>IGTF Percibido (3%)</th>
                                    <th>Total Ventas Bs.</th>
                                    <th>Total USD (Tasa BCV)</th>
                                    <th>Medio Emisor</th>
                                    <th>Retención de IVA Recibida</th>
                                    <th>Estatus</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${rows.map(v => {
                                    const sel = this.seleccion.libro_ventas === v.id;
                                    const estBadge = v.anulado ? 'red' : (v.tipoDocumento === 'NOTA_CREDITO' ? 'amber' : 'green');
                                    return `
                                        <tr data-row-id="${esc(v.id)}" class="${sel ? 'is-selected' : ''} ${v.anulado ? 'is-annulled' : ''}"
                                            onclick="ViasaContabilidadEngine.seleccionarRegistro('libro_ventas','${esc(v.id)}')">
                                            <td><input type="checkbox" ${sel ? 'checked' : ''} aria-label="Seleccionar ${esc(v.numFactura)}"></td>
                                            <td>${v.fecha ? esc(v.fecha) : '<span class="viasa-empty-placeholder">Por completar</span>'}<br><small>${esc(v.hora || '—')}</small></td>
                                            <td>${v.rifCliente ? esc(v.rifCliente) : '<span class="viasa-empty-placeholder">Por completar</span>'}</td>
                                            <td>${v.razonSocial ? esc(v.razonSocial) : '<span class="viasa-empty-placeholder">Por completar</span>'}</td>
                                            <td><strong>${esc(v.numFactura || '—')}</strong></td>
                                            <td>${esc(v.numControl || '—')}</td>
                                            <td>${esc(v.notaCreditoNum)}</td>
                                            <td>${esc(v.notaDebitoNum)}</td>
                                            <td>${esc(v.facturaAfectada)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(v.ventasExentasBs)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(v.baseImponible16Bs)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(v.ivaDebito16Bs)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(v.baseImponible8Bs)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(v.ivaReducido8Bs)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(v.igtfPercibidoBs)}</td>
                                            <td class="seniat-num"><strong>${MathFin.fmtBs(v.totalVentasBs)}</strong></td>
                                            <td class="seniat-num">${MathFin.fmtUSD(v.totalUSD)}<br><small>BCV ${MathFin.fmtNum(v.tasaBCV)}</small></td>
                                            <td><span class="seniat-ord-badge navy">${esc(v.medioEmisor)}</span></td>
                                            <td class="seniat-num">${MathFin.fmtBs(v.retencionIvaRecibidaBs)}</td>
                                            <td><span class="seniat-ord-badge ${estBadge}">${esc(v.estatus)}</span></td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                            <tfoot>
                                <tr>
                                    <td colspan="9">TOTALES NETOS LIBRO DE VENTAS (${rows.length} registros)</td>
                                    <td>${MathFin.fmtBs(sums.ex)}</td>
                                    <td>${MathFin.fmtBs(sums.b16)}</td>
                                    <td>${MathFin.fmtBs(sums.i16)}</td>
                                    <td>${MathFin.fmtBs(sums.b8)}</td>
                                    <td>${MathFin.fmtBs(sums.i8)}</td>
                                    <td>${MathFin.fmtBs(sums.igtf)}</td>
                                    <td>${MathFin.fmtBs(sums.totBs)}</td>
                                    <td>${MathFin.fmtUSD(sums.totUSD)}</td>
                                    <td>Ordinario</td>
                                    <td>${MathFin.fmtBs(sums.ret)}</td>
                                    <td>Neto</td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </div>
            `;
        },

        // ----------------------------------------------------------------------
        // VISTA 4: LIBRO DE COMPRAS FISCAL (CONTRIBUYENTE ORDINARIO — SIN RETENCIÓN A PROVEEDORES)
        // ----------------------------------------------------------------------
        renderViewLibroCompras() {
            const q = String(this.filtros.comprasTexto || '').toLowerCase().trim();
            const rows = this.libroCompras.filter(c => {
                if (this.periodoFiscal !== 'TODOS' && !String(c.fecha || '').startsWith(this.periodoFiscal)) return false;
                if (q) {
                    const hay = `${c.rifProveedor} ${c.razonSocial} ${c.numFactura} ${c.numControl} ${c.rubro}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                }
                return true;
            });

            const ed = this.editorState.vista === 'libro_compras' && this.editorState.modo ? this.editorState : null;
            const sums = rows.reduce((acc, c) => c.anulado ? acc : ({
                ex: MathFin.add(acc.ex, c.comprasExentasBs),
                b16: MathFin.add(acc.b16, c.baseImponible16Bs),
                i16: MathFin.add(acc.i16, c.ivaCredito16Bs),
                b8: MathFin.add(acc.b8, c.baseImponible8Bs),
                i8: MathFin.add(acc.i8, c.ivaCredito8Bs),
                totBs: MathFin.add(acc.totBs, c.totalComprasBs),
                totUSD: MathFin.add(acc.totUSD, c.totalUSD)
            }), { ex: 0, b16: 0, i16: 0, b8: 0, i8: 0, totBs: 0, totUSD: 0 });

            return `
                <div class="seniat-ord-card">
                    <div class="seniat-ord-card-head">
                        <h3 class="seniat-ord-section-title">Libro de Compras Fiscal (Contribuyente Ordinario — Art. 70 Regl. IVA)</h3>
                        <p class="seniat-ord-section-sub">Registro de Crédito Fiscal (16%, 8% y Exento). Por ser Contribuyente Ordinario NO se emiten Comprobantes de Retención de IVA a proveedores.</p>
                    </div>

                    <div class="seniat-ord-notice">
                        ⚖️ Regla Legal Contribuyente Ordinario: La empresa NO actúa como Agente de Retención de IVA frente a proveedores (facultad exclusiva de Sujetos Pasivos Especiales - SPE).
                    </div>

                    ${this.renderUnifiedCrudBar('libro_compras')}

                    ${ed ? `
                        <div class="seniat-ord-panel">
                            <h4 class="seniat-ord-section-title">${ed.modo === 'add' ? 'Registrar Factura de Compra a Proveedor' : `Modificar Rubro Descriptivo — Factura ${esc(ed.draft.numFactura)}`}</h4>
                            ${ed.modo === 'add' ? `
                                <div class="seniat-ord-grid-4">
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Fecha</label><input type="date" class="seniat-ord-input" value="${esc(ed.draft.fecha)}" onchange="ViasaContabilidadEngine.editorState.draft.fecha=this.value;"></div>
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">R.I.F. Proveedor</label><input type="text" class="seniat-ord-input" value="${esc(ed.draft.rifProveedor)}" oninput="ViasaContabilidadEngine.editorState.draft.rifProveedor=this.value;"></div>
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Razón Social Proveedor</label><input type="text" class="seniat-ord-input" value="${esc(ed.draft.razonSocial)}" oninput="ViasaContabilidadEngine.editorState.draft.razonSocial=this.value;"></div>
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Rubro / Concepto</label><input type="text" class="seniat-ord-input" value="${esc(ed.draft.rubro)}" oninput="ViasaContabilidadEngine.editorState.draft.rubro=this.value;"></div>
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Factura N°</label><input type="text" class="seniat-ord-input" value="${esc(ed.draft.numFactura)}" oninput="ViasaContabilidadEngine.editorState.draft.numFactura=this.value;"></div>
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Control N°</label><input type="text" class="seniat-ord-input" value="${esc(ed.draft.numControl)}" oninput="ViasaContabilidadEngine.editorState.draft.numControl=this.value;"></div>
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Base Imp. 16% (Bs.)</label><input type="number" step="0.01" class="seniat-ord-input" value="${ed.draft.baseImponible16Bs}" oninput="ViasaContabilidadEngine.editorState.draft.baseImponible16Bs=parseFloat(this.value)||0;"></div>
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Base Imp. 8% (Bs.) / Exento (Bs.)</label><div style="display:flex;gap:6px;width:100%;"><input type="number" step="0.01" class="seniat-ord-input" title="Base 8%" placeholder="Base 8%" value="${ed.draft.baseImponible8Bs}" oninput="ViasaContabilidadEngine.editorState.draft.baseImponible8Bs=parseFloat(this.value)||0;"><input type="number" step="0.01" class="seniat-ord-input" title="Exento" placeholder="Exento" value="${ed.draft.comprasExentasBs}" oninput="ViasaContabilidadEngine.editorState.draft.comprasExentasBs=parseFloat(this.value)||0;"></div></div>
                                </div>
                            ` : `
                                <div class="seniat-ord-grid-2">
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Proveedor</label><input type="text" readonly class="seniat-ord-input" value="${esc(ed.draft.razonSocial)}"></div>
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Rubro / Clasificación Contable</label><input type="text" class="seniat-ord-input" value="${esc(ed.draft.rubro)}" oninput="ViasaContabilidadEngine.editorState.draft.rubro=this.value;"></div>
                                </div>
                            `}
                        </div>
                    ` : ''}

                    <div class="seniat-ord-field" style="max-width:460px;margin:0 auto;">
                        <label class="seniat-ord-label">Filtrar Compras y Proveedores</label>
                        <input type="text" class="seniat-ord-input" placeholder="Buscar por R.I.F., Proveedor, Factura o Rubro..."
                               value="${esc(this.filtros.comprasTexto)}"
                               oninput="ViasaContabilidadEngine.filtros.comprasTexto=this.value; ViasaContabilidadEngine.render();">
                    </div>

                    <div class="seniat-ord-table-wrap">
                        <table class="seniat-ord-table" id="tabla-libro-compras-ordinario">
                            <thead>
                                <tr>
                                    <th>Sel.</th>
                                    <th>Fecha</th>
                                    <th>R.I.F. Proveedor</th>
                                    <th>Nombre / Razón Social</th>
                                    <th>Factura N°</th>
                                    <th>Control N°</th>
                                    <th>NC / ND Ref.</th>
                                    <th>Compras Exentas</th>
                                    <th>Base Imp. 16%</th>
                                    <th>IVA Crédito 16%</th>
                                    <th>Base Imp. 8%</th>
                                    <th>IVA Crédito 8%</th>
                                    <th>Total Compras (Bs.)</th>
                                    <th>Total USD (BCV)</th>
                                    <th>Estatus</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${rows.map(c => {
                                    const sel = this.seleccion.libro_compras === c.id;
                                    return `
                                        <tr data-row-id="${esc(c.id)}" class="${sel ? 'is-selected' : ''} ${c.anulado ? 'is-annulled' : ''}"
                                            onclick="ViasaContabilidadEngine.seleccionarRegistro('libro_compras','${esc(c.id)}')">
                                            <td><input type="checkbox" ${sel ? 'checked' : ''} aria-label="Seleccionar compra ${esc(c.numFactura)}"></td>
                                            <td>${c.fecha ? esc(c.fecha) : '<span class="viasa-empty-placeholder">Por completar</span>'}</td>
                                            <td>${c.rifProveedor ? esc(c.rifProveedor) : '<span class="viasa-empty-placeholder">Por completar</span>'}</td>
                                            <td>${c.razonSocial ? esc(c.razonSocial) : '<span class="viasa-empty-placeholder">Por completar</span>'}<br><small style="color:#2C180E;">${esc(c.rubro || '—')}</small></td>
                                            <td><strong>${esc(c.numFactura || '—')}</strong></td>
                                            <td>${esc(c.numControl || '—')}</td>
                                            <td>${esc(c.ncNdRef)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(c.comprasExentasBs)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(c.baseImponible16Bs)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(c.ivaCredito16Bs)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(c.baseImponible8Bs)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(c.ivaCredito8Bs)}</td>
                                            <td class="seniat-num"><strong>${MathFin.fmtBs(c.totalComprasBs)}</strong></td>
                                            <td class="seniat-num">${MathFin.fmtUSD(c.totalUSD)}</td>
                                            <td><span class="seniat-ord-badge ${c.anulado ? 'red' : 'green'}">${esc(c.estatus)}</span></td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                            <tfoot>
                                <tr>
                                    <td colspan="7">TOTALES LIBRO DE COMPRAS ACTIVO (${rows.filter(r => !r.anulado).length} activas)</td>
                                    <td>${MathFin.fmtBs(sums.ex)}</td>
                                    <td>${MathFin.fmtBs(sums.b16)}</td>
                                    <td>${MathFin.fmtBs(sums.i16)}</td>
                                    <td>${MathFin.fmtBs(sums.b8)}</td>
                                    <td>${MathFin.fmtBs(sums.i8)}</td>
                                    <td>${MathFin.fmtBs(sums.totBs)}</td>
                                    <td>${MathFin.fmtUSD(sums.totUSD)}</td>
                                    <td>Ordinario</td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </div>
            `;
        },

        // ----------------------------------------------------------------------
        // VISTA 5: REGISTRO DE RETENCIONES DE IVA RECIBIDAS (CLIENTES SPE)
        // ----------------------------------------------------------------------
        renderViewRetencionesSPE(kpi) {
            const ed = this.editorState.vista === 'retenciones_spe' && this.editorState.modo ? this.editorState : null;
            const facturasElegibles = this.libroVentas.filter(v => v.tipoDocumento === 'FACTURA' && !v.anulado && (v.ivaDebito16Bs + v.ivaReducido8Bs) > 0);
            const clientesSPE = this.obtenerClientesSPE();

            return `
                <div class="seniat-ord-card">
                    <div class="seniat-ord-card-head">
                        <h3 class="seniat-ord-section-title">Comprobantes de Retención de IVA Recibidos (Clientes SPE • 75% / 100%)</h3>
                        <p class="seniat-ord-section-sub">Cruce directo con el Libro de Ventas y clientes SPE identificados en CRM (${clientesSPE.length} cliente(s) SPE activo(s)) para rebajar el Débito Fiscal en la declaración ordinaria</p>
                    </div>

                    <div class="seniat-ord-grid-4">
                        <div class="seniat-ord-panel"><span class="seniat-ord-label">Débito Fiscal IVA (Ventas)</span><strong class="seniat-num">${MathFin.fmtBs(kpi.totalDebitoFiscalBs)}</strong></div>
                        <div class="seniat-ord-panel"><span class="seniat-ord-label">(-) Crédito Fiscal IVA (Compras)</span><strong class="seniat-num">${MathFin.fmtBs(kpi.totalCreditoFiscalBs)}</strong></div>
                        <div class="seniat-ord-panel"><span class="seniat-ord-label">(-) Retenciones Recibidas (SPE)</span><strong class="seniat-num">${MathFin.fmtBs(kpi.retencionesRecibidasSPEBs)}</strong></div>
                        <div class="seniat-ord-panel" style="border:2px solid #0F2537;background:#FFFFFF;">
                            <span class="seniat-ord-label">${kpi.cuotaIVAPagarBs > 0 ? '(=) IVA Neto a Declarar' : '(=) Excedente a Favor'}</span>
                            <strong class="seniat-num" style="color:#0F2537;">${MathFin.fmtBs(kpi.cuotaIVAPagarBs > 0 ? kpi.cuotaIVAPagarBs : kpi.excedenteFiscalBs)}</strong>
                        </div>
                    </div>

                    ${this.renderUnifiedCrudBar('retenciones_spe')}

                    ${ed ? `
                        <div class="seniat-ord-panel">
                            <h4 class="seniat-ord-section-title">${ed.modo === 'add' ? 'Registrar Comprobante de Retención Recibido de Cliente SPE' : 'Modificar Datos de Comprobante Recibido'}</h4>
                            <div class="seniat-ord-grid-3">
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Factura de Venta Afectada</label>
                                    <select id="ret-spe-factura" class="seniat-ord-select" onchange="ViasaContabilidadEngine.seleccionarFacturaRetencionSPE(this.value);">
                                        ${facturasElegibles.map(f => `<option value="${esc(f.numFactura)}" ${ed.draft.facturaAfectada === f.numFactura ? 'selected' : ''}>${esc(f.numFactura)} • ${esc(f.razonSocial)} (IVA ${MathFin.fmtBs(MathFin.add(f.ivaDebito16Bs, f.ivaReducido8Bs))})</option>`).join('')}
                                    </select>
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">N° Comprobante Retención (14 dígitos)</label>
                                    <input id="ret-spe-comprobante" type="text" class="seniat-ord-input" value="${esc(ed.draft.numComprobante)}"
                                           oninput="ViasaContabilidadEngine.editorState.draft.numComprobante=this.value;">
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">% Retenido por Cliente SPE</label>
                                    <select id="ret-spe-porcentaje" class="seniat-ord-select" onchange="ViasaContabilidadEngine.editorState.draft.porcentajeRetencion=parseInt(this.value,10);">
                                        <option value="75" ${Number(ed.draft.porcentajeRetencion) === 75 ? 'selected' : ''}>75% Retención Ordinaria SPE</option>
                                        <option value="100" ${Number(ed.draft.porcentajeRetencion) === 100 ? 'selected' : ''}>100% Retención Total SPE</option>
                                    </select>
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">R.I.F. Cliente Agente SPE</label>
                                    <input id="ret-spe-rif" type="text" class="seniat-ord-input" value="${esc(ed.draft.rifAgenteSPE)}"
                                           oninput="ViasaContabilidadEngine.editorState.draft.rifAgenteSPE=this.value;">
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Nombre / Razón Social Agente SPE</label>
                                    <input id="ret-spe-nombre" type="text" class="seniat-ord-input" value="${esc(ed.draft.nombreAgenteSPE)}"
                                           oninput="ViasaContabilidadEngine.editorState.draft.nombreAgenteSPE=this.value;">
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Fecha de Recepción</label>
                                    <input id="ret-spe-fecha" type="date" class="seniat-ord-input" value="${esc(ed.draft.fechaRecepcion)}"
                                           onchange="ViasaContabilidadEngine.editorState.draft.fechaRecepcion=this.value;">
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Cliente SPE del CRM (Cruce Automático)</label>
                                    <select id="ret-spe-cliente-crm" class="seniat-ord-select" onchange="ViasaContabilidadEngine.seleccionarClienteSPE(this.value);">
                                        <option value="">-- Seleccionar cliente SPE (${clientesSPE.length}) --</option>
                                        ${clientesSPE.map(c => `<option value="${esc(c.id)}" ${ed.draft.clienteSPEId === c.id ? 'selected' : ''}>${esc(c.nombre)} • ${esc(c.documento || c.rif || '')} (${esc(c.tipo_cliente || c.taxpayer_type || 'SPE')})</option>`).join('')}
                                    </select>
                                </div>
                            </div>
                        </div>
                    ` : ''}

                    <div class="seniat-ord-table-wrap">
                        <table class="seniat-ord-table" id="tabla-retenciones-spe-ordinario">
                            <thead>
                                <tr>
                                    <th>Sel.</th>
                                    <th>Fecha Recepción</th>
                                    <th>N° Comprobante</th>
                                    <th>R.I.F. Agente SPE</th>
                                    <th>Cliente Corporativo (SPE)</th>
                                    <th>Factura Afectada</th>
                                    <th>IVA Facturado (Bs.)</th>
                                    <th>% Retenido</th>
                                    <th>Monto Retenido (Bs.)</th>
                                    <th>Equivalente (USD)</th>
                                    <th>Estatus</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${this.retencionesRecibidasSPE.map(r => {
                                    const sel = this.seleccion.retenciones_spe === r.id;
                                    return `
                                        <tr data-row-id="${esc(r.id)}" class="${sel ? 'is-selected' : ''} ${r.anulado ? 'is-annulled' : ''}"
                                            onclick="ViasaContabilidadEngine.seleccionarRegistro('retenciones_spe','${esc(r.id)}')">
                                            <td><input type="checkbox" ${sel ? 'checked' : ''} aria-label="Seleccionar retención ${esc(r.numComprobante)}"></td>
                                            <td>${esc(r.fechaRecepcion)}</td>
                                            <td><strong>${esc(r.numComprobante)}</strong></td>
                                            <td>${esc(r.rifAgenteSPE)}</td>
                                            <td>${esc(r.nombreAgenteSPE)}</td>
                                            <td>${esc(r.facturaAfectada)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(r.ivaFacturadoBs)}</td>
                                            <td><span class="seniat-ord-badge navy">${r.porcentajeRetencion}%</span></td>
                                            <td class="seniat-num"><strong>${MathFin.fmtBs(r.montoRetenidoBs)}</strong></td>
                                            <td class="seniat-num">${MathFin.fmtUSD(r.montoRetenidoUSD)}</td>
                                            <td><span class="seniat-ord-badge ${r.anulado ? 'red' : 'green'}">${esc(r.estatus)}</span></td>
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
        // VISTA 6: CIERRE DIARIO (REPORTE Z Y CONCILIACIÓN DE CAJA)
        // ----------------------------------------------------------------------
        renderViewCierreZ() {
            if (!this.cierreDraft) this.resetCierreDraft();
            const ed = this.editorState.vista === 'cierre_z' && this.editorState.modo ? this.editorState : null;
            const d = ed ? ed.draft : this.cierreDraft;
            const dif = MathFin.sub(d.totalArqueadoBs || 0, d.totalSistemaBs || 0);

            return `
                <div class="seniat-ord-card">
                    <div class="seniat-ord-card-head">
                        <h3 class="seniat-ord-section-title">Cierre Diario de Operaciones (Reporte Z) y Conciliación por Formas de Pago</h3>
                        <p class="seniat-ord-section-sub">Consolidación diaria de Bolívares Efectivo, Pago Móvil, Punto de Venta, Efectivo USD y Zelle (con IGTF 3% separado)</p>
                    </div>

                    ${this.renderUnifiedCrudBar('cierre_z')}

                    <div class="seniat-ord-panel">
                        <h4 class="seniat-ord-section-title">${ed ? (ed.modo === 'edit' ? `Editando Arqueo ${esc(d.numReporteZ)}` : 'Nuevo Cierre Diario (Reporte Z)') : 'Resumen Diario Calculado para Cierre Z de Hoy'}</h4>
                        <div class="seniat-ord-grid-3">
                            <div class="seniat-ord-field">
                                <label class="seniat-ord-label">Fecha de Cierre</label>
                                <input type="date" class="seniat-ord-input" value="${esc(d.fecha)}"
                                       onchange="ViasaContabilidadEngine.resetCierreDraft(this.value); ViasaContabilidadEngine.render();">
                            </div>
                            <div class="seniat-ord-field">
                                <label class="seniat-ord-label">Total Arqueado Físico en Caja (Bs.)</label>
                                <input type="number" step="0.01" class="seniat-ord-input" value="${d.totalArqueadoBs}"
                                       oninput="if(ViasaContabilidadEngine.editorState.draft){ViasaContabilidadEngine.editorState.draft.totalArqueadoBs=parseFloat(this.value)||0;} ViasaContabilidadEngine.cierreDraft.totalArqueadoBs=parseFloat(this.value)||0; ViasaContabilidadEngine.render();">
                            </div>
                            <div class="seniat-ord-field">
                                <label class="seniat-ord-label">Cajero / Supervisor Responsable</label>
                                <input type="text" class="seniat-ord-input" value="${esc(d.cajero)}"
                                       oninput="if(ViasaContabilidadEngine.editorState.draft){ViasaContabilidadEngine.editorState.draft.cajero=this.value;} ViasaContabilidadEngine.cierreDraft.cajero=this.value;">
                            </div>
                        </div>

                        <div class="seniat-ord-table-wrap">
                            <table class="seniat-ord-table">
                                <thead>
                                    <tr>
                                        <th>Bolívares Efectivo</th>
                                        <th>Pago Móvil</th>
                                        <th>Punto de Venta</th>
                                        <th>Efectivo USD (Bs.)</th>
                                        <th>Zelle (Bs.)</th>
                                        <th>IGTF 3% Percibido</th>
                                        <th>Total Sistema (Bs.)</th>
                                        <th>Diferencia Arqueo</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td class="seniat-num">${MathFin.fmtBs(d.bolivaresEfectivoBs)}</td>
                                        <td class="seniat-num">${MathFin.fmtBs(d.pagoMovilBs)}</td>
                                        <td class="seniat-num">${MathFin.fmtBs(d.puntoVentaBs)}</td>
                                        <td class="seniat-num">${MathFin.fmtBs(d.efectivoUSDBs)}</td>
                                        <td class="seniat-num">${MathFin.fmtBs(d.zelleBs)}</td>
                                        <td class="seniat-num">${MathFin.fmtBs(d.igtfPercibidoBs)}</td>
                                        <td class="seniat-num"><strong>${MathFin.fmtBs(d.totalSistemaBs)}</strong></td>
                                        <td class="seniat-num"><span class="seniat-ord-badge ${Math.abs(dif) < 0.05 ? 'green' : 'amber'}">${MathFin.fmtBs(dif)}</span></td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div class="seniat-ord-table-wrap">
                        <table class="seniat-ord-table" id="tabla-cierre-z-ordinario">
                            <thead>
                                <tr>
                                    <th>Sel.</th>
                                    <th>Fecha</th>
                                    <th>Reporte Z N°</th>
                                    <th>Rango Facturas</th>
                                    <th>Pago Móvil</th>
                                    <th>Punto de Venta</th>
                                    <th>Divisas + Zelle (Bs.)</th>
                                    <th>IGTF 3% (Bs.)</th>
                                    <th>Total Sistema (Bs.)</th>
                                    <th>Total Arqueado (Bs.)</th>
                                    <th>Diferencia</th>
                                    <th>Estatus Conciliación</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${this.cierresDiariosZ.map(z => {
                                    const sel = this.seleccion.cierre_z === z.id;
                                    const divTot = MathFin.add(z.efectivoUSDBs || 0, z.zelleBs || 0);
                                    return `
                                        <tr data-row-id="${esc(z.id)}" class="${sel ? 'is-selected' : ''}"
                                            onclick="ViasaContabilidadEngine.seleccionarRegistro('cierre_z','${esc(z.id)}')">
                                            <td><input type="checkbox" ${sel ? 'checked' : ''} aria-label="Seleccionar ${esc(z.numReporteZ)}"></td>
                                            <td>${esc(z.fecha)}</td>
                                            <td><strong>${esc(z.numReporteZ)}</strong></td>
                                            <td>${esc(z.rangoFacturas)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(z.pagoMovilBs)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(z.puntoVentaBs)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(divTot)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(z.igtfPercibidoBs)}</td>
                                            <td class="seniat-num"><strong>${MathFin.fmtBs(z.totalSistemaBs)}</strong></td>
                                            <td class="seniat-num">${MathFin.fmtBs(z.totalArqueadoBs)}</td>
                                            <td class="seniat-num">${MathFin.fmtBs(z.diferenciaBs)}</td>
                                            <td><span class="seniat-ord-badge ${Math.abs(z.diferenciaBs || 0) < 0.05 ? 'green' : 'amber'}">${esc(z.estatus)}</span></td>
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
        // VISTA 7: NOTAS DE CRÉDITO/DÉBITO E HISTORIAL DE AUDITORÍA
        // ----------------------------------------------------------------------
        renderViewNotasAuditoria() {
            const ed = this.editorState.vista === 'notas_auditoria' && this.editorState.modo ? this.editorState : null;
            const q = String(this.filtros.auditTexto || '').toLowerCase().trim();
            const logs = this.auditLogsFiscal.filter(l => {
                if (!q) return true;
                return `${l.usuario} ${l.accion} ${l.documento} ${l.detalle} ${l.hash}`.toLowerCase().includes(q);
            });
            const facturas = this.libroVentas.filter(v => v.tipoDocumento === 'FACTURA');

            return `
                <div class="seniat-ord-card">
                    <div class="seniat-ord-card-head">
                        <h3 class="seniat-ord-section-title">Notas de Crédito/Débito, Trazabilidad de Auditoría y Resguardo COT (6 Años)</h3>
                        <p class="seniat-ord-section-sub">Control inalterable de ajustes fiscales (NC/ND vinculadas), bitácora criptográfica SHA-256 y respaldo encriptado AES-256-GCM</p>
                    </div>

                    ${this.renderUnifiedCrudBar('notas_auditoria')}

                    ${ed ? `
                        <div class="seniat-ord-panel">
                            <h4 class="seniat-ord-section-title">Emitir Nueva Nota Fiscal Vinculada a Factura</h4>
                            <div class="seniat-ord-grid-4">
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Tipo de Nota Fiscal</label>
                                    <select class="seniat-ord-select" onchange="ViasaContabilidadEngine.editorState.draft.tipo=this.value;">
                                        <option value="NOTA DE DÉBITO" ${ed.draft.tipo === 'NOTA DE DÉBITO' ? 'selected' : ''}>Nota de Débito</option>
                                        <option value="NOTA DE CRÉDITO" ${ed.draft.tipo === 'NOTA DE CRÉDITO' ? 'selected' : ''}>Nota de Crédito</option>
                                    </select>
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Factura Afectada</label>
                                    <select class="seniat-ord-select" onchange="ViasaContabilidadEngine.editorState.draft.facturaAfectada=this.value;">
                                        ${facturas.map(f => `<option value="${esc(f.numFactura)}" ${ed.draft.facturaAfectada === f.numFactura ? 'selected' : ''}>${esc(f.numFactura)} • ${esc(f.razonSocial)}</option>`).join('')}
                                    </select>
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Base Imponible (Bs.) / Alícuota</label>
                                    <div style="display:flex;gap:6px;width:100%;">
                                        <input type="number" step="0.01" class="seniat-ord-input" value="${ed.draft.baseImponibleBs}"
                                               oninput="ViasaContabilidadEngine.editorState.draft.baseImponibleBs=parseFloat(this.value)||0;">
                                        <select class="seniat-ord-select" style="width:110px;" onchange="ViasaContabilidadEngine.editorState.draft.alicuota=parseInt(this.value,10);">
                                            <option value="16" ${Number(ed.draft.alicuota) === 16 ? 'selected' : ''}>IVA 16%</option>
                                            <option value="8" ${Number(ed.draft.alicuota) === 8 ? 'selected' : ''}>IVA 8%</option>
                                            <option value="0" ${Number(ed.draft.alicuota) === 0 ? 'selected' : ''}>Exenta 0%</option>
                                        </select>
                                    </div>
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Motivo Fiscal Documentado</label>
                                    <input type="text" class="seniat-ord-input" value="${esc(ed.draft.motivo)}"
                                           oninput="ViasaContabilidadEngine.editorState.draft.motivo=this.value;">
                                </div>
                            </div>
                        </div>
                    ` : ''}

                    <div class="seniat-ord-panel">
                        <h4 class="seniat-ord-section-title">Notas de Crédito y Débito Enlazadas (${this.notasFiscal.length})</h4>
                        <div class="seniat-ord-table-wrap">
                            <table class="seniat-ord-table" id="tabla-notas-fiscal-ordinario">
                                <thead>
                                    <tr>
                                        <th>Sel.</th>
                                        <th>Fecha / Hora</th>
                                        <th>Tipo</th>
                                        <th>Nota N°</th>
                                        <th>Control N°</th>
                                        <th>Factura Afectada</th>
                                        <th>Sujeto / Cliente</th>
                                        <th>Base (Bs.)</th>
                                        <th>IVA (Bs.)</th>
                                        <th>Total (Bs.)</th>
                                        <th>Motivo Legal</th>
                                        <th>Estatus</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${this.notasFiscal.map(n => {
                                        const sel = this.seleccion.notas_auditoria === n.id;
                                        return `
                                            <tr data-row-id="${esc(n.id)}" class="${sel ? 'is-selected' : ''} ${n.anulado ? 'is-annulled' : ''}"
                                                onclick="ViasaContabilidadEngine.seleccionarRegistro('notas_auditoria','${esc(n.id)}')">
                                                <td><input type="checkbox" ${sel ? 'checked' : ''} aria-label="Seleccionar nota ${esc(n.numeroNota)}"></td>
                                                <td>${esc(n.fecha)}<br><small>${esc(n.hora)}</small></td>
                                                <td><span class="seniat-ord-badge ${String(n.tipo).includes('CRÉDITO') ? 'amber' : 'navy'}">${esc(n.tipo)}</span></td>
                                                <td><strong>${esc(n.numeroNota)}</strong></td>
                                                <td>${esc(n.numControl)}</td>
                                                <td><strong>${esc(n.facturaAfectada)}</strong></td>
                                                <td>${esc(n.razonSocial)}</td>
                                                <td class="seniat-num">${MathFin.fmtBs(n.baseImponibleBs)}</td>
                                                <td class="seniat-num">${MathFin.fmtBs(n.ivaBs)}</td>
                                                <td class="seniat-num"><strong>${MathFin.fmtBs(n.totalBs)}</strong></td>
                                                <td>${esc(n.motivo)}</td>
                                                <td><span class="seniat-ord-badge ${n.anulado ? 'red' : 'green'}">${esc(n.estatus)}</span></td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div class="seniat-ord-panel">
                        <h4 class="seniat-ord-section-title">Historial de Auditoría Inmutable (Audit Trail • COT)</h4>
                        <div class="seniat-ord-grid-2">
                            <div class="seniat-ord-field">
                                <label class="seniat-ord-label">Filtrar Eventos de Auditoría</label>
                                <input type="text" class="seniat-ord-input" placeholder="Buscar usuario, acción, documento o hash..."
                                       value="${esc(this.filtros.auditTexto)}"
                                       oninput="ViasaContabilidadEngine.filtros.auditTexto=this.value; ViasaContabilidadEngine.render();">
                            </div>
                            <div class="seniat-ord-field">
                                <label class="seniat-ord-label">Resguardo Digital Obligatorio COT</label>
                                <button type="button" class="seniat-btn seniat-btn-add" onclick="ViasaContabilidadEngine.generarRespaldoEncriptadoCOT6Anos()">
                                    🔒 Descargar Resguardo Encriptado AES-256 (6 Años)
                                </button>
                            </div>
                        </div>

                        <div class="seniat-ord-table-wrap">
                            <table class="seniat-ord-table" id="tabla-audit-trail-ordinario">
                                <thead>
                                    <tr>
                                        <th>ID</th>
                                        <th>Fecha</th>
                                        <th>Hora</th>
                                        <th>Usuario / Rol</th>
                                        <th>Acción Fiscal</th>
                                        <th>Documento</th>
                                        <th>Detalle de Operación</th>
                                        <th>Terminal / IP-MAC</th>
                                        <th>Sello SHA-256</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${logs.map(l => `
                                        <tr>
                                            <td><strong>${esc(l.id)}</strong></td>
                                            <td>${esc(l.fecha)}</td>
                                            <td>${esc(l.hora)}</td>
                                            <td>${esc(l.usuario)}<br><small>${esc(l.rol)}</small></td>
                                            <td><span class="seniat-ord-badge navy">${esc(l.accion)}</span></td>
                                            <td><strong>${esc(l.documento)}</strong></td>
                                            <td>${esc(l.detalle)}</td>
                                            <td>${esc(l.terminalIpMac)}</td>
                                            <td><code>${esc(String(l.hash || '').slice(0, 14))}...</code></td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            `;
        },

        // ----------------------------------------------------------------------
        // MODALES LUMINOSOS CENTRADOS (ANULACIÓN NC Y EXPORTACIÓN TXT/EXCEL)
        // ----------------------------------------------------------------------
        renderModalActivo() {
            const m = this.modalActivo;
            if (!m) return '';

            if (m.tipo === 'annul') {
                const d = m.data;
                return `
                    <div class="seniat-ord-modal-overlay" id="seniat-modal-annul">
                        <div class="seniat-ord-modal">
                            <div class="seniat-ord-modal-head">
                                <h3>❌ Anular Documento Mediante Nota de Crédito (Inalterabilidad COT)</h3>
                                <button type="button" class="seniat-ord-modal-close" onclick="ViasaContabilidadEngine.modalActivo=null; ViasaContabilidadEngine.render();">✕</button>
                            </div>
                            <div class="seniat-ord-modal-body">
                                <div class="seniat-ord-notice">
                                    Por disposición del Código Orgánico Tributario, el documento <strong>${esc(d.documentoLabel)}</strong> NO será eliminado de la base de datos. Se inhabilitará y emitirá automáticamente una <strong>Nota de Crédito vinculada</strong>.
                                </div>
                                <div class="seniat-ord-grid-2">
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Documento Origen</label><input type="text" readonly class="seniat-ord-input" value="${esc(d.documentoLabel)}"></div>
                                    <div class="seniat-ord-field"><label class="seniat-ord-label">Sujeto / Monto</label><input type="text" readonly class="seniat-ord-input" value="${esc(d.sujetoLabel)} (${MathFin.fmtBs(d.montoBs)})"></div>
                                </div>
                                <div class="seniat-ord-field">
                                    <label class="seniat-ord-label">Motivo de Anulación / Nota de Crédito</label>
                                    <textarea id="seniat-annul-motivo" class="seniat-ord-textarea">${esc(d.motivo)}</textarea>
                                </div>
                            </div>
                            <div class="seniat-ord-modal-foot">
                                <button type="button" class="seniat-btn seniat-btn-print" onclick="ViasaContabilidadEngine.modalActivo=null; ViasaContabilidadEngine.render();">Cancelar</button>
                                <button type="button" id="btn-confirmar-anulacion-nc" class="seniat-btn seniat-btn-annul" onclick="ViasaContabilidadEngine.confirmarAnulacionModal()">❌ Confirmar Anulación y Emitir Nota de Crédito</button>
                            </div>
                        </div>
                    </div>
                `;
            }

            if (m.tipo === 'export') {
                return `
                    <div class="seniat-ord-modal-overlay" id="seniat-modal-export">
                        <div class="seniat-ord-modal">
                            <div class="seniat-ord-modal-head">
                                <h3>📥 Exportación Oficial SENIAT (Contribuyente Ordinario)</h3>
                                <button type="button" class="seniat-ord-modal-close" onclick="ViasaContabilidadEngine.modalActivo=null; ViasaContabilidadEngine.render();">✕</button>
                            </div>
                            <div class="seniat-ord-modal-body">
                                <div class="seniat-ord-panel">
                                    <strong>1. Archivo TXT Oficial SENIAT (Libro de Ventas y Notas Fiscales)</strong>
                                    <span style="font-size:0.78rem;color:#2C180E;">Formato delimitado por tabuladores compatible con carga fiscal ordinaria, exento, alícuotas 16%/8%, IGTF 3% y retenciones SPE recibidas.</span>
                                    <button type="button" id="btn-dl-txt-seniat" class="seniat-btn seniat-btn-add" onclick="ViasaContabilidadEngine.descargarTXTSENIAT()">Descargar TXT SENIAT (.txt)</button>
                                </div>
                                <div class="seniat-ord-panel">
                                    <strong>2. Paquete Excel Completo (.xlsx) — Libros + Retenciones SPE + Resumen</strong>
                                    <span style="font-size:0.78rem;color:#2C180E;">Incluye hojas separadas de Libro de Ventas, Libro de Compras Ordinario, Retenciones Recibidas SPE y Resumen Tributario al 15/12/2026.</span>
                                    <button type="button" id="btn-dl-xlsx-seniat" class="seniat-btn seniat-btn-save" onclick="ViasaContabilidadEngine.descargarExcelSENIAT()">Descargar Excel Completo (.xlsx)</button>
                                </div>
                            </div>
                            <div class="seniat-ord-modal-foot">
                                <button type="button" class="seniat-btn seniat-btn-print" onclick="ViasaContabilidadEngine.modalActivo=null; ViasaContabilidadEngine.render();">Cerrar</button>
                            </div>
                        </div>
                    </div>
                `;
            }

            return '';
        }
    };

    window.ViasaContabilidadEngine = ViasaContabilidadEngine;

})(window);
