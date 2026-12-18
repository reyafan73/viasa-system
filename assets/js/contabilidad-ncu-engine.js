/**
 * ==============================================================================
 * VIASA SYSTEM V1.5 - MOTOR DE CONTROL DOCUMENTAL (NCU) DENTRO DE CONTABILIDAD VIASA
 * Panadería y Pastelería Nueva Viasa, C.A. • RIF: J-31163165-8
 * ==============================================================================
 * - Migración idempotente de Control Documental legado (documentos_mercantiles + banco_memoria_documental)
 * - Sincronización en tiempo real con Comprobantes, Libros IVA, Retenciones ISLR,
 *   Guías de Despacho, Libro Art. 177, Bancos/Conciliación y CASHEA VIASA
 * - Trazabilidad NCU <-> Asiento Contable, alertas de documentos OBSERVADO/ANULADO y cobertura de cierre
 * ==============================================================================
 */
(function (window) {
    'use strict';

    const STORE_NCU = 'contabilidad_ncu_registros';
    const LS_NCU = 'viasa_contab_ncu_v1_registros';

    const TIPOS_DOCUMENTO = [
        'Factura Compra',
        'Factura/Ticket Venta',
        'Reporte Z',
        'Nota Crédito/Débito',
        'Retención ISLR',
        'Guía de Despacho',
        'Contingencia',
        'Extracto Bancario',
        'Liquidación/Soporte CASHEA',
        'Ajuste/Merma Art. 177'
    ];

    const ESTADOS_DOCUMENTALES = [
        'VERIFICADO',
        'PENDIENTE_SOPORTE',
        'OBSERVADO',
        'ANULADO_REVERSADO'
    ];

    const ESTADO_LABELS = {
        VERIFICADO: { label: 'Verificado', cls: 'ok' },
        PENDIENTE_SOPORTE: { label: 'Pendiente de Soporte', cls: 'warn' },
        OBSERVADO: { label: 'Observado', cls: 'err' },
        ANULADO_REVERSADO: { label: 'Anulado / Reversado', cls: 'err' }
    };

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

    const ViasaContabilidadNCUEngine = {
        initialized: false,
        registros: [],
        filtros: {
            texto: '',
            tipo: 'TODOS',
            estado: 'TODOS',
            libro: 'TODOS'
        },
        _draft: null,

        getTasaBCV() {
            return window.ViasaContabilidadViasaEngine?.getTasaBCV?.() || Number(window.ViasaApp?.tasaBCV) || 36.85;
        },

        async init() {
            if (this.initialized) return;
            this.initialized = true;
            await this.cargarDesdeStorage();
            await this.sincronizarDesdeModulos({ persist: true, silent: true });
        },

        async recargarDesdeStorage({ renderIfActive = false } = {}) {
            await this.cargarDesdeStorage();
            if (renderIfActive && window.ViasaApp?.currentView === 'contabilidad') {
                window.ViasaContabilidadViasaEngine?.render?.();
            }
        },

        async cargarDesdeStorage() {
            let dbData = null;
            if (window.ViasaStorage && typeof window.ViasaStorage.obtenerColeccion === 'function') {
                try {
                    if (window.ViasaStorage.initPromise) await window.ViasaStorage.initPromise.catch(() => {});
                    dbData = await window.ViasaStorage.obtenerColeccion(STORE_NCU);
                } catch (_) {}
            }
            if (Array.isArray(dbData) && dbData.length > 0) {
                this.registros = dbData;
                return;
            }
            try {
                const raw = localStorage.getItem(LS_NCU);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed)) {
                        this.registros = parsed;
                        return;
                    }
                }
            } catch (_) {}
            this.registros = [];
        },

        async persistir() {
            try { localStorage.setItem(LS_NCU, JSON.stringify(this.registros)); } catch (_) {}
            if (window.ViasaStorage && typeof window.ViasaStorage.guardarColeccion === 'function') {
                try { await window.ViasaStorage.guardarColeccion(STORE_NCU, this.registros); } catch (_) {}
            }
        },

        generarCodigoNCU(fechaISO = normFecha()) {
            const p = normFecha(fechaISO).slice(0, 7).replace('-', '');
            const prefix = `NCU-${p}-`;
            const seqs = (this.registros || [])
                .map(r => String(r.ncu_id || ''))
                .filter(c => c.startsWith(prefix))
                .map(c => parseInt(c.slice(prefix.length), 10) || 0);
            const next = (seqs.length > 0 ? Math.max(...seqs) : 0) + 1;
            return `${prefix}${String(next).padStart(6, '0')}`;
        },

        _mapCondicionIVA(exentoBs, gravadoBs) {
            const ex = round2(exentoBs);
            const gr = round2(gravadoBs);
            if (ex > 0 && gr > 0) return 'Mixto';
            if (gr > 0) return 'Gravado';
            return 'Exento';
        },

        upsertDesdeEvento(spec, { persist = false } = {}) {
            if (!spec || !spec.sourceKey) return { rec: null, changed: false };
            const idx = (this.registros || []).findIndex(r => r && r.sourceKey === spec.sourceKey);
            const tasa = Number(spec.tasa_bcv) > 0 ? Number(spec.tasa_bcv) : this.getTasaBCV();
            const fecha = normFecha(spec.fecha_emision);
            const montoBs = spec.monto_bs !== undefined ? round2(spec.monto_bs) : round2((Number(spec.monto_usd) || 0) * tasa);
            const montoUsd = spec.monto_usd !== undefined ? round2(spec.monto_usd) : round2(montoBs / (tasa || 1));

            if (idx >= 0) {
                const cur = this.registros[idx];
                const estadoPreservado = (cur.estadoManual || cur.estado_documental === 'OBSERVADO' || cur.estado_documental === 'ANULADO_REVERSADO' || cur.estado_documental === 'VERIFICADO')
                    ? cur.estado_documental
                    : (spec.estado_documental || cur.estado_documental || 'PENDIENTE_SOPORTE');
                const updated = {
                    ...cur,
                    tipo_documento: spec.tipo_documento || cur.tipo_documento || 'Factura Compra',
                    rif_tercero: spec.rif_tercero || cur.rif_tercero || '',
                    nombre_tercero: spec.nombre_tercero || cur.nombre_tercero || '',
                    numero_documento: spec.numero_documento || cur.numero_documento || '',
                    numero_control: spec.numero_control !== undefined && spec.numero_control !== '' ? spec.numero_control : (cur.numero_control || ''),
                    fecha_emision: fecha,
                    hora_emision: spec.hora_emision || cur.hora_emision || '12:00',
                    tasa_bcv: tasa,
                    monto_bs: montoBs || cur.monto_bs || 0,
                    monto_usd: montoUsd || cur.monto_usd || 0,
                    condicion_iva: spec.condicion_iva || cur.condicion_iva || 'Mixto',
                    estado_documental: estadoPreservado,
                    comprobante_id: spec.comprobante_id || cur.comprobante_id || '',
                    comprobante_numero: spec.comprobante_numero || cur.comprobante_numero || '',
                    libro_ref: spec.libro_ref || cur.libro_ref || '',
                    cashea_op_id: spec.cashea_op_id || cur.cashea_op_id || '',
                    sku_ref: spec.sku_ref || cur.sku_ref || '',
                    adjunto_ref: cur.adjunto_ref || spec.adjunto_ref || ''
                };
                const diff = JSON.stringify({
                    t: updated.tipo_documento, d: updated.numero_documento, c: updated.numero_control,
                    mb: updated.monto_bs, cid: updated.comprobante_id, lr: updated.libro_ref, ed: updated.estado_documental
                }) !== JSON.stringify({
                    t: cur.tipo_documento, d: cur.numero_documento, c: cur.numero_control,
                    mb: cur.monto_bs, cid: cur.comprobante_id, lr: cur.libro_ref, ed: cur.estado_documental
                });
                this.registros[idx] = updated;
                if (diff && persist) this.persistir().catch(() => {});
                return { rec: updated, changed: diff };
            }

            const nuevo = {
                id: 'NCU-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                ncu_id: spec.ncu_id || this.generarCodigoNCU(fecha),
                sourceKey: spec.sourceKey,
                tipo_documento: spec.tipo_documento || 'Factura Compra',
                rif_tercero: String(spec.rif_tercero || '').toUpperCase(),
                nombre_tercero: spec.nombre_tercero || 'Tercero / Operación VIASA',
                numero_documento: spec.numero_documento || '',
                numero_control: spec.numero_control || '',
                fecha_emision: fecha,
                hora_emision: spec.hora_emision || '12:00',
                tasa_bcv: tasa,
                monto_bs: montoBs,
                monto_usd: montoUsd,
                condicion_iva: spec.condicion_iva || 'Mixto',
                estado_documental: spec.estado_documental || 'PENDIENTE_SOPORTE',
                observacion: spec.observacion || '',
                comprobante_id: spec.comprobante_id || '',
                comprobante_numero: spec.comprobante_numero || '',
                libro_ref: spec.libro_ref || '',
                cashea_op_id: spec.cashea_op_id || '',
                sku_ref: spec.sku_ref || '',
                adjunto_ref: spec.adjunto_ref || '',
                estadoManual: !!spec.estadoManual,
                updatedAt: new Date().toISOString()
            };
            this.registros.unshift(nuevo);
            if (persist) this.persistir().catch(() => {});
            return { rec: nuevo, changed: true };
        },

        // ======================================================================
        // MIGRACIÓN LEGADA + SINCRONIZACIÓN EN TIEMPO REAL CON TODOS LOS MÓDULOS
        // ======================================================================
        async sincronizarDesdeModulos({ persist = true, silent = true } = {}) {
            let cambios = 0;
            const tasaDef = this.getTasaBCV();

            const comps = Array.isArray(window.ViasaContabilidadViasaEngine?.comprobantes)
                ? window.ViasaContabilidadViasaEngine.comprobantes
                : [];
            const findCompByEvent = (evId, srcId) => comps.find(c =>
                c && ((evId && c.sourceEventId === evId) || (srcId && String(c.sourceId) === String(srcId)))
            );

            // 1. Migración idempotente de registros legados (documentos_mercantiles + banco_memoria_documental)
            const legacyDocs = new Map();
            const addLegacyList = (arr) => {
                if (!Array.isArray(arr)) return;
                for (const d of arr) if (d && d.id) legacyDocs.set(String(d.id), d);
            };
            if (window.ViasaStorage?.obtenerColeccion) {
                try { addLegacyList(await window.ViasaStorage.obtenerColeccion('documentos_mercantiles')); } catch (_) {}
            }
            addLegacyList(window.ViasaApp?.documentosMercantiles);
            addLegacyList(window.ViasaDatabase?.documentosMercantiles);

            const legacyMemMap = new Map();
            const addMem = (arr) => {
                if (!Array.isArray(arr)) return;
                for (const m of arr) if (m && (m.documentoId || m.id)) legacyMemMap.set(String(m.documentoId || m.id), m);
            };
            if (window.ViasaStorage?.obtenerColeccion) {
                try { addMem(await window.ViasaStorage.obtenerColeccion('banco_memoria_documental')); } catch (_) {}
            }
            addMem(window.ViasaApp?.bancoMemoriaDocumental);
            addMem(window.ViasaDatabase?.bancoMemoriaDocumental);

            for (const d of legacyDocs.values()) {
                const tipoMap = {
                    despacho: 'Guía de Despacho',
                    entrega: 'Guía de Despacho',
                    venta: 'Factura/Ticket Venta',
                    compra: 'Factura Compra',
                    credito: 'Nota Crédito/Débito'
                };
                const mem = legacyMemMap.get(String(d.id));
                const tD = Number(d.tasaBCV) || tasaDef;
                const { changed } = this.upsertDesdeEvento({
                    sourceKey: `LEGACY_DOC:${d.id}`,
                    ncu_id: d.ncu ? `NCU-HIST-${String(d.ncu).padStart(6, '0')}` : undefined,
                    tipo_documento: tipoMap[d.tipo] || 'Factura/Ticket Venta',
                    rif_tercero: d.receptor?.rif || '',
                    nombre_tercero: d.receptor?.nombre || d.emisor?.nombre || 'Cliente / Tercero',
                    numero_documento: d.id,
                    numero_control: String(d.ncu || d.numeroControl || ''),
                    fecha_emision: normFecha(d.fecha),
                    hora_emision: '09:00',
                    tasa_bcv: tD,
                    monto_usd: round2(d.totalUSD || 0),
                    monto_bs: round2(d.totalBs || ((Number(d.totalUSD) || 0) * tD)),
                    condicion_iva: Number(d.ivaUSD || 0) > 0 ? 'Mixto' : 'Exento',
                    estado_documental: (d.anulado || mem?.anulado) ? 'ANULADO_REVERSADO' : 'VERIFICADO',
                    libro_ref: 'Control Documental Histórico',
                    observacion: d.observaciones || `Migrado desde Banco de Memoria (${d.tipoTitulo || d.tipo})`,
                    adjunto_ref: d.adjuntoUrl || ''
                }, { persist: false });
                if (changed) cambios++;
            }

            // 2. Compras IVA (Libro de Compras)
            const fEng = window.ViasaContabilidadFiscalEngine;
            for (const c of (fEng?.comprasIVA || [])) {
                if (!c || !c.id) continue;
                const comp = findCompByEvent(`FISCAL:COMPRA:${c.id}`, c.sourceOcId || c.id);
                const tieneSoporte = Boolean(String(c.numeroFactura || '').trim() && (String(c.numeroControl || '').trim() || String(c.numeroControlDigital || '').trim()));
                const { changed } = this.upsertDesdeEvento({
                    sourceKey: `COMPRA_IVA:${c.id}`,
                    tipo_documento: (c.tipoDocumento === 'Nota de Crédito' || c.tipoDocumento === 'Nota de Débito') ? 'Nota Crédito/Débito' : 'Factura Compra',
                    rif_tercero: c.rifProveedor || '',
                    nombre_tercero: c.razonSocial || 'Proveedor',
                    numero_documento: c.numeroFactura || c.id,
                    numero_control: c.numeroControlDigital || c.numeroControl || '',
                    fecha_emision: c.fecha,
                    hora_emision: c.horaEmision || '10:00',
                    tasa_bcv: Number(c.tasaBCV) || tasaDef,
                    monto_bs: round2(c.totalConIVABs || 0),
                    condicion_iva: this._mapCondicionIVA(c.exentasBs, c.baseImponible16Bs),
                    estado_documental: tieneSoporte ? 'VERIFICADO' : 'PENDIENTE_SOPORTE',
                    comprobante_id: comp?.id || '',
                    comprobante_numero: comp?.numero || '',
                    libro_ref: `Libro de Compras (${normFecha(c.fecha).slice(0, 7)})`
                }, { persist: false });
                if (changed) cambios++;
            }

            // 3. Reportes Z / Facturas Ventas (Libro de Ventas)
            for (const z of (fEng?.reportesZ || [])) {
                if (!z || !z.id) continue;
                const comp = findCompByEvent(`FISCAL:REPORTE_Z:${z.id}`, z.id);
                const { changed } = this.upsertDesdeEvento({
                    sourceKey: `REPORTE_Z:${z.id}`,
                    tipo_documento: z.medioEmision && z.medioEmision.includes('Contingencia') ? 'Contingencia' : 'Reporte Z',
                    rif_tercero: z.clienteRif || 'J-31163165-8',
                    nombre_tercero: z.clienteRazonSocial || `Cierre Fiscal Máq. ${z.serialMaquina || ''}`,
                    numero_documento: z.numeroZ || z.id,
                    numero_control: z.numeroControlDigital || `${z.facturaInicial || ''}-${z.facturaFinal || ''}`,
                    fecha_emision: z.fecha,
                    hora_emision: z.horaEmision || '20:00',
                    tasa_bcv: Number(z.tasaBCV) || tasaDef,
                    monto_bs: round2(z.totalVentasConIVABs || 0),
                    condicion_iva: this._mapCondicionIVA(z.ventasExentasBs, z.baseImponible16Bs),
                    estado_documental: z.numeroZ ? 'VERIFICADO' : 'PENDIENTE_SOPORTE',
                    comprobante_id: comp?.id || '',
                    comprobante_numero: comp?.numero || '',
                    libro_ref: `Libro de Ventas (${normFecha(z.fecha).slice(0, 7)})`
                }, { persist: false });
                if (changed) cambios++;
            }

            // 4. Retenciones ISLR
            for (const r of (fEng?.retencionesISLR || [])) {
                if (!r || !r.id) continue;
                const comp = findCompByEvent(`FISCAL:ISLR_RET:${r.id}`, r.id);
                const { changed } = this.upsertDesdeEvento({
                    sourceKey: `RET_ISLR:${r.id}`,
                    tipo_documento: 'Retención ISLR',
                    rif_tercero: r.rifRetenido || '',
                    nombre_tercero: r.razonSocial || 'Sujeto Retenido',
                    numero_documento: r.numeroComprobante || r.id,
                    numero_control: r.numeroControl || r.numeroFactura || '',
                    fecha_emision: r.fechaOperacion,
                    hora_emision: '15:00',
                    tasa_bcv: Number(r.tasaBCV) || tasaDef,
                    monto_bs: round2(r.impuestoRetenidoBs || 0),
                    condicion_iva: 'Exento',
                    estado_documental: (r.numeroComprobante && r.rifRetenido) ? 'VERIFICADO' : 'PENDIENTE_SOPORTE',
                    comprobante_id: comp?.id || '',
                    comprobante_numero: comp?.numero || '',
                    libro_ref: `Retenciones ISLR (${normFecha(r.fechaOperacion).slice(0, 7)})`
                }, { persist: false });
                if (changed) cambios++;
            }

            // 5. Guías de Despacho (SNAT/2026/00093)
            for (const g of (fEng?.guiasDespacho || [])) {
                if (!g || !g.id) continue;
                const { changed } = this.upsertDesdeEvento({
                    sourceKey: `GUIA:${g.id}`,
                    tipo_documento: 'Guía de Despacho',
                    rif_tercero: g.rifDestinatario || '',
                    nombre_tercero: g.destinatario || 'Destinatario',
                    numero_documento: g.numeroGuia || g.id,
                    numero_control: g.facturaVinculada || '',
                    fecha_emision: g.fecha,
                    hora_emision: g.horaEmision || '09:00',
                    tasa_bcv: tasaDef,
                    monto_bs: round2(g.montoRefBs || 0),
                    condicion_iva: 'Mixto',
                    estado_documental: 'VERIFICADO',
                    libro_ref: `Guías Despacho (${normFecha(g.fecha).slice(0, 7)})`
                }, { persist: false });
                if (changed) cambios++;
            }

            // 6. CASHEA VIASA (Ventas financiadas + Liquidaciones)
            const opsCashea = Array.isArray(window.ViasaCasheaEngine?.operaciones) ? window.ViasaCasheaEngine.operaciones : [];
            for (const op of opsCashea) {
                if (!op || !op.id) continue;
                const compV = findCompByEvent(`CASHEA:VENTA:${op.id}`, op.id);
                const tOp = Number(op.tasaBCV) || tasaDef;
                const stV = op.estado === 'anulado'
                    ? 'ANULADO_REVERSADO'
                    : (op.numeroFactura ? 'VERIFICADO' : 'PENDIENTE_SOPORTE');
                const r1 = this.upsertDesdeEvento({
                    sourceKey: `CASHEA:VENTA:${op.id}`,
                    tipo_documento: 'Factura/Ticket Venta',
                    rif_tercero: op.clienteCedula || '',
                    nombre_tercero: op.clienteNombre || 'Cliente CASHEA',
                    numero_documento: op.numeroFactura || op.codigoOrdenCashea || op.id,
                    numero_control: op.numeroControl || op.codigoOrdenCashea || '',
                    fecha_emision: op.fecha || op.fechaISO,
                    hora_emision: op.hora || '12:00',
                    tasa_bcv: tOp,
                    monto_usd: round2(op.totalFacturadoUSD || 0),
                    monto_bs: round2((Number(op.totalFacturadoUSD) || 0) * tOp),
                    condicion_iva: this._mapCondicionIVA(op.subtotalExentoUSD, op.baseImponibleUSD),
                    estado_documental: stV,
                    comprobante_id: compV?.id || '',
                    comprobante_numero: compV?.numero || '',
                    libro_ref: 'CASHEA VIASA',
                    cashea_op_id: op.id
                }, { persist: false });
                if (r1.changed) cambios++;

                if (op.estado === 'liquidado') {
                    const compL = findCompByEvent(`CASHEA:LIQUIDACION:${op.id}`, op.id);
                    const tLiq = Number(op.tasaBCVLiquidacion) || tOp;
                    const montoLiqUSD = round2(op.montoRealTransferidoUSD ?? op.netoARecibirUSD ?? 0);
                    const r2 = this.upsertDesdeEvento({
                        sourceKey: `CASHEA:LIQ:${op.id}`,
                        tipo_documento: 'Liquidación/Soporte CASHEA',
                        rif_tercero: 'J-50284910-0',
                        nombre_tercero: `Liquidación CASHEA (${op.codigoOrdenCashea || op.id})`,
                        numero_documento: op.referenciaBancaria || op.codigoOrdenCashea || op.id,
                        numero_control: op.codigoOrdenCashea || '',
                        fecha_emision: op.fechaLiquidacionReal || op.fecha,
                        hora_emision: '16:00',
                        tasa_bcv: tLiq,
                        monto_usd: montoLiqUSD,
                        monto_bs: round2(montoLiqUSD * tLiq),
                        condicion_iva: 'Exento',
                        estado_documental: op.referenciaBancaria ? 'VERIFICADO' : 'PENDIENTE_SOPORTE',
                        comprobante_id: compL?.id || '',
                        comprobante_numero: compL?.numero || '',
                        libro_ref: 'Conciliación CASHEA',
                        cashea_op_id: op.id
                    }, { persist: false });
                    if (r2.changed) cambios++;
                }
            }

            // 7. Libro Art. 177 (Mermas, Retiros, Autoconsumo)
            const movs177 = Array.isArray(window.ViasaContabilidadInventariosLegalEngine?.movimientos)
                ? window.ViasaContabilidadInventariosLegalEngine.movimientos
                : [];
            for (const mv of movs177) {
                if (!mv || !mv.id) continue;
                const compM = findCompByEvent(`INV177:MERMA:${mv.id}`, mv.id);
                const { changed } = this.upsertDesdeEvento({
                    sourceKey: `ART177:${mv.id}`,
                    tipo_documento: 'Ajuste/Merma Art. 177',
                    rif_tercero: 'J-31163165-8',
                    nombre_tercero: `${mv.motivo || 'Merma'} — ${mv.nombre || mv.sku}`,
                    numero_documento: mv.id,
                    numero_control: `ART177-${mv.sku || ''}`,
                    fecha_emision: mv.fecha,
                    hora_emision: '17:00',
                    tasa_bcv: Number(mv.tasaBCV) || tasaDef,
                    monto_bs: round2(mv.costoTotalBs || 0),
                    condicion_iva: 'Exento',
                    estado_documental: mv.observacion ? 'VERIFICADO' : 'PENDIENTE_SOPORTE',
                    comprobante_id: compM?.id || '',
                    comprobante_numero: compM?.numero || '',
                    libro_ref: 'Libro Art. 177 RLISLR',
                    sku_ref: mv.sku || ''
                }, { persist: false });
                if (changed) cambios++;
            }

            // 8. Extractos Bancarios
            const extractos = Array.isArray(window.ViasaContabilidadBancosCierresEngine?.extractos)
                ? window.ViasaContabilidadBancosCierresEngine.extractos
                : [];
            for (const ex of extractos) {
                if (!ex || !ex.id) continue;
                const montoExt = Math.max(Number(ex.credito) || 0, Number(ex.debito) || 0);
                const { changed } = this.upsertDesdeEvento({
                    sourceKey: `EXTRACTO:${ex.id}`,
                    tipo_documento: 'Extracto Bancario',
                    rif_tercero: '',
                    nombre_tercero: ex.descripcion || 'Movimiento Extracto Bancario',
                    numero_documento: ex.referencia || ex.id,
                    numero_control: ex.bancoId || '',
                    fecha_emision: ex.fecha,
                    hora_emision: '14:00',
                    tasa_bcv: tasaDef,
                    monto_bs: round2(montoExt),
                    condicion_iva: 'Exento',
                    estado_documental: ex.conciliado ? 'VERIFICADO' : 'PENDIENTE_SOPORTE',
                    comprobante_id: ex.matchedCompId || '',
                    libro_ref: 'Conciliación Bancaria'
                }, { persist: false });
                if (changed) cambios++;
            }

            // 9. Comprobantes Contabilizados directos (que aún no tengan NCU desde evento fiscal/Cashea)
            for (const cp of comps) {
                if (!cp || !cp.id || cp.estado === 'Borrador') continue;
                const yaVinculado = this.registros.some(r => r && (r.comprobante_id === cp.id || r.sourceKey === `COMP:${cp.id}`));
                if (yaVinculado) continue;
                const isReverso = cp.estado === 'Reversado' || cp.tipo === 'Reverso';
                const tipoSugerido = cp.sourceModule === 'POS'
                    ? 'Factura/Ticket Venta'
                    : (cp.sourceModule === 'COMPRAS' ? 'Factura Compra' : (cp.sourceModule === 'CASHEA' ? 'Liquidación/Soporte CASHEA' : 'Factura Compra'));
                const { changed } = this.upsertDesdeEvento({
                    sourceKey: `COMP:${cp.id}`,
                    tipo_documento: tipoSugerido,
                    rif_tercero: '',
                    nombre_tercero: cp.descripcion || `Asiento ${cp.numero}`,
                    numero_documento: cp.referencia || cp.numero,
                    numero_control: '',
                    fecha_emision: cp.fecha,
                    hora_emision: '12:00',
                    tasa_bcv: Number(cp.tasaBCV) || tasaDef,
                    monto_bs: round2(cp.totalDebeBs || 0),
                    monto_usd: round2(cp.totalDebeUSD || 0),
                    condicion_iva: 'Mixto',
                    estado_documental: isReverso ? 'ANULADO_REVERSADO' : (cp.referencia ? 'VERIFICADO' : 'PENDIENTE_SOPORTE'),
                    comprobante_id: cp.id,
                    comprobante_numero: cp.numero,
                    libro_ref: `Comprobantes (${cp.sourceModule || 'MANUAL'})`
                }, { persist: false });
                if (changed) cambios++;
            }

            this.registros.sort((a, b) => normFecha(b.fecha_emision).localeCompare(normFecha(a.fecha_emision)) || String(b.ncu_id || '').localeCompare(String(a.ncu_id || '')));

            if (cambios > 0 && persist) {
                await this.persistir();
            }
            if (!silent) {
                window.ViasaApp?.mostrarNotificacionToast?.(`🔄 Índice NCU sincronizado (${this.registros.length} documentos).`, 'success');
            }
            return { total: this.registros.length, cambios };
        },

        upsertDesdeComprobante(comp) {
            if (!comp || !comp.id) return null;
            const existByComp = (this.registros || []).find(r => r && r.comprobante_id === comp.id);
            if (existByComp) return existByComp;
            const isRev = comp.estado === 'Reversado' || comp.tipo === 'Reverso';
            const tipoDoc = comp.sourceModule === 'POS' ? 'Factura/Ticket Venta'
                : (comp.sourceModule === 'CASHEA' ? 'Liquidación/Soporte CASHEA'
                    : (comp.sourceModule === 'INVENTARIOS_177' ? 'Ajuste/Merma Art. 177' : 'Factura Compra'));
            const { rec } = this.upsertDesdeEvento({
                sourceKey: `COMP:${comp.id}`,
                tipo_documento: tipoDoc,
                nombre_tercero: comp.descripcion || comp.numero,
                numero_documento: comp.referencia || comp.numero,
                fecha_emision: comp.fecha,
                tasa_bcv: Number(comp.tasaBCV) || this.getTasaBCV(),
                monto_bs: round2(comp.totalDebeBs || 0),
                monto_usd: round2(comp.totalDebeUSD || 0),
                estado_documental: isRev ? 'ANULADO_REVERSADO' : (comp.referencia ? 'VERIFICADO' : 'PENDIENTE_SOPORTE'),
                comprobante_id: comp.id,
                comprobante_numero: comp.numero,
                libro_ref: `Comprobantes (${comp.sourceModule || 'MANUAL'})`
            }, { persist: true });
            return rec;
        },

        upsertDesdeFiscal(tipo, reg) {
            if (!reg || !reg.id) return null;
            this.sincronizarDesdeModulos({ persist: true, silent: true }).catch(() => {});
            return this.registros.find(r => r.sourceKey === `${tipo}:${reg.id}`) || null;
        },

        upsertDesdeArt177(mov, comp) {
            if (!mov || !mov.id) return null;
            const { rec } = this.upsertDesdeEvento({
                sourceKey: `ART177:${mov.id}`,
                tipo_documento: 'Ajuste/Merma Art. 177',
                rif_tercero: 'J-31163165-8',
                nombre_tercero: `${mov.motivo || 'Merma'} — ${mov.nombre || mov.sku}`,
                numero_documento: mov.id,
                numero_control: `ART177-${mov.sku || ''}`,
                fecha_emision: mov.fecha,
                tasa_bcv: Number(mov.tasaBCV) || this.getTasaBCV(),
                monto_bs: round2(mov.costoTotalBs || 0),
                condicion_iva: 'Exento',
                estado_documental: mov.observacion ? 'VERIFICADO' : 'PENDIENTE_SOPORTE',
                comprobante_id: comp?.id || '',
                comprobante_numero: comp?.numero || '',
                libro_ref: 'Libro Art. 177 RLISLR',
                sku_ref: mov.sku || ''
            }, { persist: true });
            return rec;
        },

        // ======================================================================
        // MÉTRICAS DE DASHBOARD, COMPROBANTES Y COBERTURA DE CIERRE
        // ======================================================================
        obtenerResumenDashboard() {
            const list = this.registros || [];
            const verificados = list.filter(r => r.estado_documental === 'VERIFICADO').length;
            const pendientes = list.filter(r => r.estado_documental === 'PENDIENTE_SOPORTE').length;
            const observados = list.filter(r => r.estado_documental === 'OBSERVADO').length;
            const anulados = list.filter(r => r.estado_documental === 'ANULADO_REVERSADO').length;
            const total = list.length;
            const coberturaPct = total > 0 ? round2((verificados / total) * 100) : 100;
            return { total, verificados, pendientes, observados, anulados, coberturaPct };
        },

        obtenerNCUPorComprobante(comp) {
            if (!comp) return null;
            const matches = (this.registros || []).filter(r =>
                r && (
                    (comp.id && r.comprobante_id === comp.id) ||
                    (comp.sourceEventId && (r.sourceKey === comp.sourceEventId || r.sourceKey === `CASHEA:${comp.sourceEventId}`)) ||
                    (comp.sourceId && (r.sourceKey === `COMPRA_IVA:${comp.sourceId}` || r.sourceKey === `REPORTE_Z:${comp.sourceId}` || r.sourceKey === `RET_ISLR:${comp.sourceId}` || r.sourceKey === `ART177:${comp.sourceId}`))
                )
            );
            if (matches.length === 0) return null;
            return matches.find(m => m.estado_documental === 'OBSERVADO' || m.estado_documental === 'ANULADO_REVERSADO') || matches[0];
        },

        obtenerCoberturaPeriodo(periodoYYYYMM) {
            const cEng = window.ViasaContabilidadViasaEngine;
            const compsMes = (cEng?.comprobantes || []).filter(c => c && c.estado === 'Contabilizado' && normFecha(c.fecha).startsWith(periodoYYYYMM));
            let conNcuVerificado = 0;
            let sinNcuVerificado = 0;
            let observadosEnMes = 0;
            for (const c of compsMes) {
                const ncu = this.obtenerNCUPorComprobante(c);
                if (ncu && ncu.estado_documental === 'VERIFICADO') {
                    conNcuVerificado++;
                } else {
                    sinNcuVerificado++;
                    if (ncu && ncu.estado_documental === 'OBSERVADO') observadosEnMes++;
                }
            }
            const totalComprobantes = compsMes.length;
            const coberturaPct = totalComprobantes > 0 ? round2((conNcuVerificado / totalComprobantes) * 100) : 100;
            return { periodo: periodoYYYYMM, totalComprobantes, conNcuVerificado, sinNcuVerificado, observadosEnMes, coberturaPct };
        },

        // ======================================================================
        // ACCIONES DE AUDITORÍA Y CRUD NCU (SIN REQUIRED NI *)
        // ======================================================================
        setFiltro(campo, val) {
            this.filtros[campo] = val;
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        filtrarPorEstado(estado) {
            this.filtros.estado = estado;
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        async cambiarEstadoNCU(ncuId, nuevoEstado, motivo = '') {
            const r = (this.registros || []).find(x => x.id === ncuId || x.ncu_id === ncuId);
            if (!r) return null;
            r.estado_documental = nuevoEstado;
            r.estadoManual = true;
            if (motivo) r.observacion = motivo;
            r.updatedAt = new Date().toISOString();
            await this.persistir();

            const cEng = window.ViasaContabilidadViasaEngine;
            if (cEng?.registrarBitacora) {
                await cEng.registrarBitacora('NCU_' + nuevoEstado, 'NCU', r.ncu_id, `${r.tipo_documento} #${r.numero_documento || r.id}${motivo ? ' • ' + motivo : ''}`);
            }

            if ((nuevoEstado === 'OBSERVADO' || nuevoEstado === 'ANULADO_REVERSADO') && r.comprobante_id) {
                window.ViasaApp?.mostrarNotificacionToast?.(
                    `⚠ NCU ${r.ncu_id} marcado como ${nuevoEstado}. Revisa el comprobante vinculado (${r.comprobante_numero || r.comprobante_id}) para reversar o ajustar.`,
                    'warning'
                );
            } else {
                window.ViasaApp?.mostrarNotificacionToast?.(`✅ NCU ${r.ncu_id} actualizado a ${ESTADO_LABELS[nuevoEstado]?.label || nuevoEstado}.`, 'success');
            }
            cEng?.render?.();
            return r;
        },

        irAComprobanteVinculado(compId) {
            const cEng = window.ViasaContabilidadViasaEngine;
            if (!cEng) return;
            const comp = (cEng.comprobantes || []).find(c => c.id === compId);
            cEng.activeTab = 'comprobantes';
            if (comp) {
                const rango = cEng.getRangoFechas();
                if (!cEng.estaEnPeriodo(comp.fecha, rango)) {
                    cEng.periodoMode = 'personalizado';
                    cEng.periodoDesde = normFecha(comp.fecha);
                    cEng.periodoHasta = normFecha();
                }
                cEng.filtrosComp.texto = comp.numero;
                cEng.filtrosComp.estado = 'TODOS';
                cEng.filtrosComp.tipo = 'TODOS';
                cEng.filtrosComp.origen = 'TODOS';
            }
            cEng.render();
        },

        abrirModalNCU(ncuId = null) {
            const old = document.getElementById('cv-modal-ncu');
            if (old) old.remove();
            const found = ncuId ? (this.registros || []).find(r => r.id === ncuId || r.ncu_id === ncuId) : null;
            const comps = (window.ViasaContabilidadViasaEngine?.comprobantes || []).slice(0, 120);
            const opsCashea = (window.ViasaCasheaEngine?.operaciones || []).slice(0, 60);
            const fechaNow = normFecha();

            const d = found ? { ...found } : {
                id: 'NCU-' + Date.now(),
                ncu_id: this.generarCodigoNCU(fechaNow),
                sourceKey: 'MANUAL:' + Date.now(),
                tipo_documento: 'Factura Compra',
                rif_tercero: '',
                nombre_tercero: '',
                numero_documento: '',
                numero_control: '',
                fecha_emision: fechaNow,
                hora_emision: new Date().toTimeString().slice(0, 5),
                tasa_bcv: this.getTasaBCV(),
                monto_bs: 0,
                monto_usd: 0,
                condicion_iva: 'Mixto',
                estado_documental: 'VERIFICADO',
                observacion: '',
                comprobante_id: '',
                comprobante_numero: '',
                libro_ref: 'Registro Manual NCU',
                cashea_op_id: '',
                sku_ref: '',
                adjunto_ref: ''
            };
            this._draft = d;

            const modal = document.createElement('div');
            modal.id = 'cv-modal-ncu';
            modal.className = 'cv-modal-backdrop';
            modal.innerHTML = `
                <div class="cv-modal-card" style="max-width:860px;" role="dialog" aria-modal="true" aria-label="Ficha Control Documental NCU">
                    <div class="cv-modal-head">
                        <div>
                            <h3 class="cv-modal-title"><i class="fa-solid fa-folder-open"></i> ${found ? 'Editar Ficha Documental (NCU)' : 'Nueva Ficha de Control Documental (NCU)'} <span class="cv-pill-neutral">${esc(d.ncu_id)}</span></h3>
                            <div class="cv-modal-sub">Esquema unificado VIASA • Vínculo con Comprobantes, Libros IVA, CASHEA, Art. 177 y Media Cloud • Sin campos bloqueantes</div>
                        </div>
                        <button type="button" class="cv-modal-close" onclick="document.getElementById('cv-modal-ncu')?.remove()">&times;</button>
                    </div>
                    <div class="cv-modal-body">
                        <div class="cv-form-grid" style="grid-template-columns:repeat(3,1fr);">
                            <div>
                                <label class="cv-lbl">Código NCU</label>
                                <input type="text" id="cv-ncu-codigo" class="cv-input" style="width:100%;" value="${esc(d.ncu_id)}">
                            </div>
                            <div>
                                <label class="cv-lbl">Tipo de Documento</label>
                                <select id="cv-ncu-tipo" class="cv-select" style="width:100%;">
                                    ${TIPOS_DOCUMENTO.map(t => `<option value="${esc(t)}" ${d.tipo_documento === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label class="cv-lbl">Estado Documental</label>
                                <select id="cv-ncu-estado" class="cv-select" style="width:100%;">
                                    ${ESTADOS_DOCUMENTALES.map(e => `<option value="${e}" ${d.estado_documental === e ? 'selected' : ''}>${esc(ESTADO_LABELS[e]?.label || e)}</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label class="cv-lbl">RIF / Cédula Tercero</label>
                                <input type="text" id="cv-ncu-rif" class="cv-input" style="width:100%;" placeholder="J-00000000-0" value="${esc(d.rif_tercero)}">
                            </div>
                            <div style="grid-column:span 2;">
                                <label class="cv-lbl">Razón Social / Tercero</label>
                                <input type="text" id="cv-ncu-nombre" class="cv-input" style="width:100%;" placeholder="Proveedor, Cliente o Banco" value="${esc(d.nombre_tercero)}">
                            </div>
                            <div>
                                <label class="cv-lbl">N.° Documento / Factura</label>
                                <input type="text" id="cv-ncu-numdoc" class="cv-input" style="width:100%;" placeholder="000450" value="${esc(d.numero_documento)}">
                            </div>
                            <div>
                                <label class="cv-lbl">N.° de Control SENIAT / Digital</label>
                                <input type="text" id="cv-ncu-ctrl" class="cv-input" style="width:100%;" placeholder="00-001920" value="${esc(d.numero_control)}">
                            </div>
                            <div>
                                <label class="cv-lbl">Condición IVA</label>
                                <select id="cv-ncu-iva" class="cv-select" style="width:100%;">
                                    ${['Exento', 'Gravado', 'Mixto'].map(c => `<option value="${c}" ${d.condicion_iva === c ? 'selected' : ''}>${c}</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label class="cv-lbl">Fecha Emisión</label>
                                <input type="date" id="cv-ncu-fecha" class="cv-input" style="width:100%;" value="${esc(normFecha(d.fecha_emision))}">
                            </div>
                            <div>
                                <label class="cv-lbl">Hora Emisión (HH:MM)</label>
                                <input type="time" id="cv-ncu-hora" class="cv-input" style="width:100%;" value="${esc(d.hora_emision || '12:00')}">
                            </div>
                            <div>
                                <label class="cv-lbl">Tasa BCV (Bs./USD)</label>
                                <input type="number" step="0.01" id="cv-ncu-tasa" class="cv-input num" style="width:100%;" value="${Number(d.tasa_bcv || this.getTasaBCV()).toFixed(2)}" oninput="ViasaContabilidadNCUEngine._syncModalMontos('usd')">
                            </div>
                            <div>
                                <label class="cv-lbl">Monto Bolívares (Bs.)</label>
                                <input type="number" step="0.01" id="cv-ncu-mbs" class="cv-input num" style="width:100%;" value="${Number(d.monto_bs || 0).toFixed(2)}" oninput="ViasaContabilidadNCUEngine._syncModalMontos('bs')">
                            </div>
                            <div>
                                <label class="cv-lbl">Monto Divisa (USD)</label>
                                <input type="number" step="0.01" id="cv-ncu-musd" class="cv-input num" style="width:100%;" value="${Number(d.monto_usd || 0).toFixed(2)}" oninput="ViasaContabilidadNCUEngine._syncModalMontos('usd')">
                            </div>
                            <div>
                                <label class="cv-lbl">Libro / Módulo Origen</label>
                                <input type="text" id="cv-ncu-libro" class="cv-input" style="width:100%;" value="${esc(d.libro_ref || '')}">
                            </div>
                            <div>
                                <label class="cv-lbl">Comprobante Contable Vinculado</label>
                                <select id="cv-ncu-comp" class="cv-select" style="width:100%;">
                                    <option value="">— Sin comprobante vinculado —</option>
                                    ${comps.map(c => `<option value="${esc(c.id)}" data-num="${esc(c.numero)}" ${d.comprobante_id === c.id ? 'selected' : ''}>${esc(c.numero)} (${fmtFechaVE(c.fecha)} • ${fmtUSD(c.totalDebeUSD)})</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label class="cv-lbl">Operación CASHEA VIASA (Opcional)</label>
                                <select id="cv-ncu-cashea" class="cv-select" style="width:100%;">
                                    <option value="">— No aplica —</option>
                                    ${opsCashea.map(o => `<option value="${esc(o.id)}" ${d.cashea_op_id === o.id ? 'selected' : ''}>${esc(o.codigoOrdenCashea || o.id)} — ${esc(o.clienteNombre)}</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label class="cv-lbl">SKU Art. 177 (Opcional)</label>
                                <input type="text" id="cv-ncu-sku" class="cv-input" style="width:100%;" placeholder="Ej: PNV-CAN-01" value="${esc(d.sku_ref || '')}">
                            </div>
                            <div style="grid-column:span 2;">
                                <label class="cv-lbl">Soporte Adjunto (URL / Media Cloud)</label>
                                <div style="display:flex; gap:6px;">
                                    <input type="text" id="cv-ncu-adjunto" class="cv-input" style="flex:1;" placeholder="/media/documents/..." value="${esc(d.adjunto_ref || '')}">
                                    <label class="cv-btn-outline" style="cursor:pointer; margin:0;">
                                        <i class="fa-solid fa-cloud-arrow-up"></i> Subir Soporte
                                        <input type="file" accept="image/*,.pdf" style="display:none;" onchange="ViasaContabilidadNCUEngine.subirAdjuntoModal(this)">
                                    </label>
                                </div>
                            </div>
                            <div>
                                <label class="cv-lbl">Observación de Auditoría</label>
                                <input type="text" id="cv-ncu-obs" class="cv-input" style="width:100%;" placeholder="Notas de revisión o motivo" value="${esc(d.observacion || '')}">
                            </div>
                        </div>
                    </div>
                    <div class="cv-modal-foot">
                        <button type="button" class="cv-btn-outline" onclick="document.getElementById('cv-modal-ncu')?.remove()">Cancelar</button>
                        <button type="button" class="cv-btn-primary" id="cv-btn-save-ncu" onclick="ViasaContabilidadNCUEngine.guardarModalNCU()"><i class="fa-solid fa-floppy-disk"></i> Guardar Ficha NCU</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        },

        _syncModalMontos(origen) {
            const tasa = Number(document.getElementById('cv-ncu-tasa')?.value || 0) || 1;
            const bsEl = document.getElementById('cv-ncu-mbs');
            const usdEl = document.getElementById('cv-ncu-musd');
            if (origen === 'bs' && bsEl && usdEl) {
                usdEl.value = round2((Number(bsEl.value) || 0) / tasa).toFixed(2);
            } else if (origen === 'usd' && bsEl && usdEl) {
                bsEl.value = round2((Number(usdEl.value) || 0) * tasa).toFixed(2);
            }
        },

        async subirAdjuntoModal(input) {
            const file = input?.files?.[0];
            if (!file) return;
            const urlEl = document.getElementById('cv-ncu-adjunto');
            try {
                const fd = new FormData();
                fd.append('file', file);
                fd.append('category', 'documents');
                fd.append('name', `ncu_${Date.now()}`);
                const res = await fetch('/api/v1/media/upload', { method: 'POST', body: fd });
                if (res.ok) {
                    const data = await res.json();
                    if (data?.url && urlEl) {
                        urlEl.value = data.url;
                        window.ViasaApp?.mostrarNotificacionToast?.('✅ Soporte documental subido a Media Cloud.', 'success');
                        return;
                    }
                }
            } catch (_) {}
            if (urlEl) urlEl.value = `/media/documents/${file.name}`;
        },

        async guardarModalNCU() {
            if (!this._draft) return;
            const compSel = document.getElementById('cv-ncu-comp');
            const compOpt = compSel?.selectedOptions?.[0];
            const compId = String(compSel?.value || '').trim();
            const compNum = String(compOpt?.dataset?.num || '').trim();
            const rec = {
                ...this._draft,
                ncu_id: String(document.getElementById('cv-ncu-codigo')?.value || '').trim() || this._draft.ncu_id,
                tipo_documento: document.getElementById('cv-ncu-tipo')?.value || 'Factura Compra',
                estado_documental: document.getElementById('cv-ncu-estado')?.value || 'VERIFICADO',
                estadoManual: true,
                rif_tercero: String(document.getElementById('cv-ncu-rif')?.value || '').trim().toUpperCase(),
                nombre_tercero: String(document.getElementById('cv-ncu-nombre')?.value || '').trim() || 'Tercero / Operación VIASA',
                numero_documento: String(document.getElementById('cv-ncu-numdoc')?.value || '').trim(),
                numero_control: String(document.getElementById('cv-ncu-ctrl')?.value || '').trim(),
                condicion_iva: document.getElementById('cv-ncu-iva')?.value || 'Mixto',
                fecha_emision: normFecha(document.getElementById('cv-ncu-fecha')?.value),
                hora_emision: String(document.getElementById('cv-ncu-hora')?.value || '12:00').slice(0, 5),
                tasa_bcv: Number(document.getElementById('cv-ncu-tasa')?.value || this.getTasaBCV()) || this.getTasaBCV(),
                monto_bs: round2(document.getElementById('cv-ncu-mbs')?.value || 0),
                monto_usd: round2(document.getElementById('cv-ncu-musd')?.value || 0),
                libro_ref: String(document.getElementById('cv-ncu-libro')?.value || '').trim(),
                comprobante_id: compId,
                comprobante_numero: compNum,
                cashea_op_id: String(document.getElementById('cv-ncu-cashea')?.value || '').trim(),
                sku_ref: String(document.getElementById('cv-ncu-sku')?.value || '').trim(),
                adjunto_ref: String(document.getElementById('cv-ncu-adjunto')?.value || '').trim(),
                observacion: String(document.getElementById('cv-ncu-obs')?.value || '').trim(),
                updatedAt: new Date().toISOString()
            };

            const idx = this.registros.findIndex(x => x.id === rec.id);
            if (idx >= 0) this.registros[idx] = rec;
            else this.registros.unshift(rec);
            await this.persistir();

            if (window.ViasaContabilidadViasaEngine?.registrarBitacora) {
                await window.ViasaContabilidadViasaEngine.registrarBitacora(
                    idx >= 0 ? 'EDITAR_NCU' : 'CREAR_NCU',
                    'NCU',
                    rec.ncu_id,
                    `${rec.tipo_documento} #${rec.numero_documento || 'S/N'} (${rec.estado_documental})`
                );
            }

            document.getElementById('cv-modal-ncu')?.remove();
            this._draft = null;
            window.ViasaContabilidadViasaEngine?.render?.();
            window.ViasaApp?.mostrarNotificacionToast?.(`✅ Ficha NCU ${rec.ncu_id} guardada correctamente.`, 'success');
            return rec;
        },

        async eliminarRegistroNCU(ncuId) {
            this.registros = (this.registros || []).filter(r => r.id !== ncuId && r.ncu_id !== ncuId);
            await this.persistir();
            window.ViasaContabilidadViasaEngine?.render?.();
        },

        // ======================================================================
        // RENDER PESTAÑA PRINCIPAL: CONTROL DOCUMENTAL (NCU)
        // ======================================================================
        obtenerRegistrosFiltrados() {
            const f = this.filtros;
            const q = String(f.texto || '').trim().toLowerCase();
            return (this.registros || []).filter(r => {
                if (f.tipo !== 'TODOS' && r.tipo_documento !== f.tipo) return false;
                if (f.estado !== 'TODOS' && r.estado_documental !== f.estado) return false;
                if (f.libro !== 'TODOS' && !String(r.libro_ref || '').toLowerCase().includes(f.libro.toLowerCase())) return false;
                if (q) {
                    const hay = `${r.ncu_id} ${r.tipo_documento} ${r.rif_tercero} ${r.nombre_tercero} ${r.numero_documento} ${r.numero_control} ${r.comprobante_numero} ${r.sku_ref}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                }
                return true;
            });
        },

        renderTabNCU() {
            const res = this.obtenerResumenDashboard();
            const list = this.obtenerRegistrosFiltrados();
            const f = this.filtros;

            return `
                <div class="cv-fiscal-note">
                    <strong>Control Documental Unificado (NCU):</strong> Trazabilidad auditada documento ↔ asiento contable ↔ Libros IVA, Retenciones ISLR, Guías de Despacho, Libro Art. 177, Bancos y CASHEA VIASA.
                </div>

                <div class="cv-kpi-grid" style="margin-bottom:12px;">
                    <div class="cv-kpi-card" onclick="ViasaContabilidadNCUEngine.filtrarPorEstado('TODOS')">
                        <div class="cv-kpi-top"><span class="cv-kpi-label">Total Documentos NCU</span><span class="cv-kpi-badge neutral">Cobertura ${res.coberturaPct.toFixed(0)}%</span></div>
                        <div class="cv-kpi-val">${res.total}</div>
                    </div>
                    <div class="cv-kpi-card cv-tone-green" onclick="ViasaContabilidadNCUEngine.filtrarPorEstado('VERIFICADO')">
                        <div class="cv-kpi-top"><span class="cv-kpi-label">Verificados</span><span class="cv-kpi-badge ok">Con Soporte</span></div>
                        <div class="cv-kpi-val">${res.verificados}</div>
                    </div>
                    <div class="cv-kpi-card cv-tone-amber" onclick="ViasaContabilidadNCUEngine.filtrarPorEstado('PENDIENTE_SOPORTE')">
                        <div class="cv-kpi-top"><span class="cv-kpi-label">Pendientes de Soporte</span><span class="cv-kpi-badge warn">Completar</span></div>
                        <div class="cv-kpi-val">${res.pendientes}</div>
                    </div>
                    <div class="cv-kpi-card cv-tone-red" onclick="ViasaContabilidadNCUEngine.filtrarPorEstado('OBSERVADO')">
                        <div class="cv-kpi-top"><span class="cv-kpi-label">Observados / Anulados</span><span class="cv-kpi-badge err">${res.observados} obs • ${res.anulados} an.</span></div>
                        <div class="cv-kpi-val">${res.observados + res.anulados}</div>
                    </div>
                </div>

                <div class="cv-panel-card">
                    <div class="cv-toolbar">
                        <div class="cv-toolbar-filters">
                            <input type="text" id="cv-ncu-buscar" class="cv-input" placeholder="Buscar NCU, RIF, factura, control, SKU..." value="${esc(f.texto)}" oninput="ViasaContabilidadNCUEngine.setFiltro('texto', this.value)">
                            <select id="cv-ncu-filtro-tipo" class="cv-select" onchange="ViasaContabilidadNCUEngine.setFiltro('tipo', this.value)">
                                <option value="TODOS" ${f.tipo === 'TODOS' ? 'selected' : ''}>Tipo: Todos</option>
                                ${TIPOS_DOCUMENTO.map(t => `<option value="${esc(t)}" ${f.tipo === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
                            </select>
                            <select id="cv-ncu-filtro-estado" class="cv-select" onchange="ViasaContabilidadNCUEngine.setFiltro('estado', this.value)">
                                <option value="TODOS" ${f.estado === 'TODOS' ? 'selected' : ''}>Estado: Todos</option>
                                ${ESTADOS_DOCUMENTALES.map(e => `<option value="${e}" ${f.estado === e ? 'selected' : ''}>${esc(ESTADO_LABELS[e]?.label || e)}</option>`).join('')}
                            </select>
                        </div>
                        <div class="cv-toolbar-actions">
                            <button type="button" class="cv-btn-outline" id="cv-btn-sync-ncu" onclick="ViasaContabilidadNCUEngine.sincronizarDesdeModulos({ persist: true, silent: false }).then(() => ViasaContabilidadViasaEngine.render())"><i class="fa-solid fa-arrows-rotate"></i> Sincronizar NCU</button>
                            <button type="button" class="cv-btn-outline" id="cv-btn-csv-ncu" onclick="ViasaContabilidadNCUEngine.exportarIndiceNCUExcelCSV()"><i class="fa-solid fa-file-excel"></i> Excel / CSV</button>
                            <button type="button" class="cv-btn-outline" id="cv-btn-pdf-ncu" onclick="ViasaContabilidadNCUEngine.imprimirIndiceNCU()"><i class="fa-solid fa-print"></i> PDF Índice NCU</button>
                            <button type="button" class="cv-btn-primary" id="cv-btn-add-ncu" onclick="ViasaContabilidadNCUEngine.abrirModalNCU()"><i class="fa-solid fa-plus"></i> Nuevo NCU</button>
                        </div>
                    </div>

                    <div class="cv-table-wrap">
                        <table class="cv-table" id="cv-ncu-table">
                            <thead>
                                <tr>
                                    <th>Código NCU</th>
                                    <th>Tipo / Libro</th>
                                    <th>Fecha / Hora</th>
                                    <th>Tercero / RIF</th>
                                    <th>N.° Doc / Control</th>
                                    <th class="num">Monto (Bs. / USD)</th>
                                    <th>Vínculos Contables</th>
                                    <th>Estado</th>
                                    <th>Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${list.length === 0 ? `<tr><td colspan="9" class="cv-empty-cell">No hay registros NCU para el filtro seleccionado.</td></tr>`
                                    : list.map(r => {
                                        const st = ESTADO_LABELS[r.estado_documental] || { label: r.estado_documental, cls: 'neutral' };
                                        const isObs = r.estado_documental === 'OBSERVADO' || r.estado_documental === 'ANULADO_REVERSADO';
                                        return `
                                            <tr class="${isObs ? 'cv-row-warn' : ''}" data-ncu-id="${esc(r.ncu_id)}">
                                                <td><strong>${esc(r.ncu_id)}</strong></td>
                                                <td>
                                                    <span class="cv-pill-neutral">${esc(r.tipo_documento)}</span>
                                                    <div class="cv-desc-ref">${esc(r.libro_ref || '')}</div>
                                                </td>
                                                <td>${fmtFechaVE(r.fecha_emision)}<div class="cv-desc-ref">${esc(r.hora_emision || '')}</div></td>
                                                <td>
                                                    <div class="cv-desc-main">${esc(r.nombre_tercero)}</div>
                                                    <small class="cv-desc-ref">${esc(r.rif_tercero || 'Sin RIF')} • IVA: ${esc(r.condicion_iva || 'Mixto')}</small>
                                                </td>
                                                <td>
                                                    <strong>${esc(r.numero_documento || '—')}</strong>
                                                    <div class="cv-desc-ref">Ctrl: ${esc(r.numero_control || '—')}</div>
                                                </td>
                                                <td class="num">
                                                    <strong>${fmtBs(r.monto_bs)}</strong>
                                                    <div class="cv-desc-ref">${fmtUSD(r.monto_usd)}</div>
                                                </td>
                                                <td>
                                                    ${r.comprobante_id ? `<button type="button" class="cv-ncu-link-btn" onclick="ViasaContabilidadNCUEngine.irAComprobanteVinculado('${esc(r.comprobante_id)}')"><i class="fa-solid fa-link"></i> ${esc(r.comprobante_numero || 'Asiento')}</button>` : `<span class="cv-desc-ref">Sin asiento</span>`}
                                                    ${r.cashea_op_id ? `<div class="cv-desc-ref">CASHEA: ${esc(r.cashea_op_id)}</div>` : ''}
                                                    ${r.sku_ref ? `<div class="cv-desc-ref">SKU: ${esc(r.sku_ref)}</div>` : ''}
                                                </td>
                                                <td>
                                                    <span class="cv-kpi-badge ${st.cls}">${esc(st.label)}</span>
                                                    ${r.observacion ? `<div class="cv-desc-ref">${esc(r.observacion)}</div>` : ''}
                                                </td>
                                                <td class="cv-actions-cell">
                                                    <button type="button" class="cv-icon-btn" title="Editar ficha NCU" onclick="ViasaContabilidadNCUEngine.abrirModalNCU('${esc(r.id)}')"><i class="fa-solid fa-pen"></i></button>
                                                    ${r.estado_documental !== 'VERIFICADO' ? `<button type="button" class="cv-icon-btn" title="Marcar Verificado" onclick="ViasaContabilidadNCUEngine.cambiarEstadoNCU('${esc(r.id)}', 'VERIFICADO')"><i class="fa-solid fa-check"></i></button>` : ''}
                                                    ${r.estado_documental !== 'OBSERVADO' ? `<button type="button" class="cv-icon-btn warn" title="Marcar Observado" onclick="ViasaContabilidadNCUEngine.cambiarEstadoNCU('${esc(r.id)}', 'OBSERVADO', 'Observado en revisión documental')"><i class="fa-solid fa-triangle-exclamation"></i></button>` : ''}
                                                    ${isObs && r.comprobante_id ? `<button type="button" class="cv-icon-btn err" title="Reversar Comprobante Vinculado" onclick="ViasaContabilidadViasaEngine.reversarComprobante('${esc(r.comprobante_id)}')"><i class="fa-solid fa-rotate-left"></i></button>` : ''}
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

        // ======================================================================
        // EXPORTACIONES EXCEL/CSV Y PDF OFICIAL PARA PAQUETE DEL CONTADOR
        // ======================================================================
        generarFilasIndiceNCUSheet() {
            const rows = [
                ['NCU_ID', 'Tipo_Documento', 'Estado_Documental', 'Fecha', 'Hora', 'RIF_Tercero', 'Tercero', 'Nro_Documento', 'Nro_Control', 'Condicion_IVA', 'Monto_Bs', 'Monto_USD', 'Tasa_BCV', 'Comprobante', 'Libro_Origen', 'Cashea_Op', 'SKU_Art177', 'Adjunto']
            ];
            (this.registros || []).forEach(r => {
                rows.push([
                    r.ncu_id, r.tipo_documento, r.estado_documental, r.fecha_emision, r.hora_emision,
                    r.rif_tercero, r.nombre_tercero, r.numero_documento, r.numero_control, r.condicion_iva,
                    r.monto_bs, r.monto_usd, r.tasa_bcv, r.comprobante_numero || r.comprobante_id || '',
                    r.libro_ref || '', r.cashea_op_id || '', r.sku_ref || '', r.adjunto_ref || ''
                ]);
            });
            return rows;
        },

        exportarIndiceNCUExcelCSV() {
            const rows = this.generarFilasIndiceNCUSheet();
            const f = normFecha().slice(0, 7);
            if (window.XLSX && typeof window.XLSX.utils?.book_new === 'function') {
                const wb = window.XLSX.utils.book_new();
                const ws = window.XLSX.utils.aoa_to_sheet(rows);
                window.XLSX.utils.book_append_sheet(wb, ws, 'Indice_Control_NCU');
                window.XLSX.writeFile(wb, `Indice_Control_Documental_NCU_${f}.xlsx`);
                return true;
            }
            const lines = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
            const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Indice_Control_Documental_NCU_${f}.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            return true;
        },

        generarHTMLIndiceNCU() {
            const c = window.ViasaContabilidadFiscalEngine?.empresaConfig || {
                razonSocial: 'Panadería y Pastelería Nueva Viasa, C.A.',
                rif: 'J-31163165-8',
                domicilioFiscal: 'Av. San Salvador c/c Calle Colón, Edif. Portugal, PB, Locales 1 y 2, Sector La Sabanita, Ciudad Bolívar, Edo. Bolívar'
            };
            const res = this.obtenerResumenDashboard();
            return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Índice Control Documental NCU - ${esc(c.razonSocial)}</title>
                <style>body{font-family:Arial,sans-serif;color:#111;margin:22px;font-size:10.5px;} .hdr{border-bottom:2px solid #2C180E;padding-bottom:8px;margin-bottom:12px;display:flex;justify-content:space-between;} table{width:100%;border-collapse:collapse;} th,td{border:1px solid #999;padding:4px 6px;} th{background:#f5f2eb;color:#2C180E;} .num{text-align:right;}</style></head>
                <body>
                    <div class="hdr">
                        <div><h2 style="margin:0;">${esc(c.razonSocial)}</h2><div>RIF: <strong>${esc(c.rif)}</strong> • ${esc(c.domicilioFiscal)}</div></div>
                        <div style="text-align:right;"><strong>ÍNDICE DE CONTROL DOCUMENTAL (NCU)</strong><br>Total: ${res.total} • Verificados: ${res.verificados} (${res.coberturaPct}%)<br>Pendientes: ${res.pendientes} • Observados/Anulados: ${res.observados + res.anulados}</div>
                    </div>
                    <table><thead><tr><th>NCU</th><th>Tipo</th><th>Fecha</th><th>Tercero / RIF</th><th>Doc / Control</th><th class="num">Monto Bs.</th><th>Comprobante</th><th>Estado</th></tr></thead>
                    <tbody>${(this.registros || []).map(r => `<tr><td>${esc(r.ncu_id)}</td><td>${esc(r.tipo_documento)}</td><td>${fmtFechaVE(r.fecha_emision)}</td><td>${esc(r.nombre_tercero)} (${esc(r.rif_tercero)})</td><td>${esc(r.numero_documento)} / ${esc(r.numero_control || '—')}</td><td class="num">${fmtBs(r.monto_bs)}</td><td>${esc(r.comprobante_numero || '—')}</td><td><strong>${esc(r.estado_documental)}</strong></td></tr>`).join('')}</tbody></table>
                </body></html>`;
        },

        imprimirIndiceNCU() {
            const win = window.open('', '_blank', 'width=1040,height=740');
            if (!win) {
                window.ViasaApp?.mostrarNotificacionToast?.('Permite ventanas emergentes para imprimir el índice NCU.', 'warning');
                return;
            }
            win.document.write(this.generarHTMLIndiceNCU());
            win.document.close();
            setTimeout(() => win.print(), 200);
        }
    };

    window.ViasaContabilidadNCUEngine = ViasaContabilidadNCUEngine;
})(window);
