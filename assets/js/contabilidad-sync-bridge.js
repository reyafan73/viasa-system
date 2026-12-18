/**
 * ==============================================================================
 * VIASA SYSTEM V1.5 - PUENTE DE SINCRONIZACIÓN CONTABLE EN TIEMPO REAL
 * Matrimonio Absoluto CASHEA VIASA <-> CONTABILIDAD VIASA + POS + COMPRAS + CAJA
 * Idempotencia estricta por sourceEventId (0 asientos duplicados)
 * ==============================================================================
 */
(function (window) {
    'use strict';

    function round2(n) {
        const v = Number(n);
        if (!Number.isFinite(v)) return 0;
        return Math.round((v + Number.EPSILON) * 100) / 100;
    }

    function normalizeFecha(fechaStr) {
        if (!fechaStr) {
            const d = new Date();
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }
        const s = String(fechaStr).trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
        const d = new Date(s);
        if (Number.isNaN(d.getTime())) return normalizeFecha('');
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function esCategoriaPropia(cat) {
        const c = String(cat || '').toLowerCase();
        return /panad|pastel|cafet|panv|propia|autoct|producc/.test(c);
    }

    function resolverCuentaPago(metodoId) {
        const id = String(metodoId || '').toLowerCase();
        if (id.includes('usd') || id.includes('divisa') || id.includes('zelle') || id.includes('usdt')) {
            return { codigo: '1.1.01.02', nombre: 'Caja Divisas (USD)' };
        }
        if (id.includes('efectivo_bs') || id.includes('cash_bs') || id === 'efectivo') {
            return { codigo: '1.1.01.01', nombre: 'Caja Principal (Bs.)' };
        }
        if (id.includes('trans') || id.includes('banco')) {
            return { codigo: '1.1.02.01', nombre: 'Bancos Nacionales (Bs.)' };
        }
        if (id.includes('wallet') || id.includes('credito')) {
            return { codigo: '1.1.03.01', nombre: 'Cuentas por Cobrar Clientes' };
        }
        return { codigo: '1.1.02.02', nombre: 'Punto de Venta / Pago Móvil por Conciliar' };
    }

    const ViasaContabilidadSyncBridge = {
        initialized: false,
        listeners: new Set(),
        _syncLock: false,

        subscribe(fn) {
            if (typeof fn === 'function') this.listeners.add(fn);
            return () => this.listeners.delete(fn);
        },

        emit(eventName, payload) {
            this.listeners.forEach(fn => {
                try { fn(eventName, payload); } catch (_) {}
            });
            try {
                if (typeof window.CustomEvent === 'function') {
                    window.dispatchEvent(new CustomEvent('viasa:contabilidad-sync', { detail: { eventName, payload } }));
                }
            } catch (_) {}
        },

        async init() {
            if (this.initialized) return;
            this.initialized = true;
            this._hookStorageEvents();
            await this.sincronizarTodo({ silent: true });
        },

        _hookStorageEvents() {
            const storage = window.ViasaStorage;
            if (!storage || storage.__viasaContabSyncHooked) return;
            storage.__viasaContabSyncHooked = true;

            const origReg = storage.guardarRegistro.bind(storage);
            const origCol = storage.guardarColeccion.bind(storage);
            const self = this;

            storage.guardarRegistro = async function (storeName, reg, opts = {}) {
                const res = await origReg(storeName, reg, opts);
                if (!opts.fromRemoteSync) {
                    self._onStoreChanged(storeName, reg).catch(() => {});
                }
                return res;
            };

            storage.guardarColeccion = async function (storeName, col, opts = {}) {
                const res = await origCol(storeName, col, opts);
                if (!opts.fromRemoteSync) {
                    self._onStoreChanged(storeName, col).catch(() => {});
                }
                return res;
            };
        },

        async _onStoreChanged(storeName, data) {
            if (!storeName || storeName.startsWith('contabilidad_')) return;
            if (storeName === 'ventas') {
                if (Array.isArray(data)) {
                    for (const v of data.slice(-5)) await this.onVentaPOS(v, { persist: true, render: false });
                } else if (data && typeof data === 'object') {
                    await this.onVentaPOS(data, { persist: true, render: true });
                }
            } else if (storeName === 'ordenes_compra' || storeName === 'cuentas_por_pagar' || storeName === 'cierres_caja' || storeName === 'movimientos_banco') {
                await this.sincronizarTodo({ silent: true });
                this._refrescarUISiActiva();
            }
        },

        _refrescarUISiActiva() {
            const eng = window.ViasaContabilidadViasaEngine;
            if (!eng) return;
            if (window.ViasaApp?.currentView === 'contabilidad' || document.getElementById('cv-module-root')) {
                eng.render();
            }
        },

        _getEngine() {
            return window.ViasaContabilidadViasaEngine || null;
        },

        _tieneEvento(sourceEventId) {
            const eng = this._getEngine();
            if (!eng || !sourceEventId) return false;
            return (eng.comprobantes || []).some(c => c.sourceEventId === sourceEventId);
        },

        _registrarComprobanteAutomatico(eng, spec, { persist = true } = {}) {
            if (!eng || !spec || !spec.sourceEventId) return null;
            if (this._tieneEvento(spec.sourceEventId)) return null;

            const tasa = Number(spec.tasaBCV) > 0 ? Number(spec.tasaBCV) : eng.getTasaBCV();
            const lineasLimpias = (spec.lineas || [])
                .map(ln => {
                    const dU = round2(ln.debeUSD || 0);
                    const hU = round2(ln.haberUSD || 0);
                    const dB = ln.debeBs !== undefined ? round2(ln.debeBs) : round2(dU * tasa);
                    const hB = ln.haberBs !== undefined ? round2(ln.haberBs) : round2(hU * tasa);
                    const cta = eng.buscarCuenta(ln.cuentaCodigo);
                    return {
                        cuentaCodigo: cta ? cta.codigo : String(ln.cuentaCodigo || ''),
                        cuentaNombre: cta ? cta.nombre : String(ln.cuentaNombre || ''),
                        descripcion: String(ln.descripcion || spec.descripcion || ''),
                        debeUSD: dU,
                        haberUSD: hU,
                        debeBs: dB,
                        haberBs: hB
                    };
                })
                .filter(ln => ln.debeUSD > 0 || ln.haberUSD > 0 || ln.debeBs > 0 || ln.haberBs > 0);

            if (lineasLimpias.length < 2) return null;

            let totDU = round2(lineasLimpias.reduce((a, l) => a + l.debeUSD, 0));
            let totHU = round2(lineasLimpias.reduce((a, l) => a + l.haberUSD, 0));
            let totDB = round2(lineasLimpias.reduce((a, l) => a + l.debeBs, 0));
            let totHB = round2(lineasLimpias.reduce((a, l) => a + l.haberBs, 0));

            // Blindaje centésimo USD/Bs para cierre perfecto de partida doble
            const diffU = round2(totDU - totHU);
            if (diffU !== 0 && Math.abs(diffU) <= 0.05) {
                const target = lineasLimpias.find(l => l.haberUSD > 0) || lineasLimpias[lineasLimpias.length - 1];
                if (target.haberUSD > 0) {
                    target.haberUSD = round2(target.haberUSD + diffU);
                    target.haberBs = round2(target.haberUSD * tasa);
                } else {
                    target.debeUSD = round2(target.debeUSD - diffU);
                    target.debeBs = round2(target.debeUSD * tasa);
                }
                totDU = round2(lineasLimpias.reduce((a, l) => a + l.debeUSD, 0));
                totHU = round2(lineasLimpias.reduce((a, l) => a + l.haberUSD, 0));
                totDB = round2(lineasLimpias.reduce((a, l) => a + l.debeBs, 0));
                totHB = round2(lineasLimpias.reduce((a, l) => a + l.haberBs, 0));
            }

            const diffB = round2(totDB - totHB);
            if (diffB !== 0 && Math.abs(diffB) <= 2.50) {
                const target = lineasLimpias.find(l => l.haberBs > 0) || lineasLimpias[lineasLimpias.length - 1];
                if (target.haberBs > 0) target.haberBs = round2(target.haberBs + diffB);
                else target.debeBs = round2(target.debeBs - diffB);
                totDB = round2(lineasLimpias.reduce((a, l) => a + l.debeBs, 0));
                totHB = round2(lineasLimpias.reduce((a, l) => a + l.haberBs, 0));
            }

            const comp = {
                id: 'CMP-AUTO-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                numero: eng.generarNumeroCorrelativo(),
                fecha: normalizeFecha(spec.fecha),
                tipo: spec.tipo || 'Diario',
                estado: 'Contabilizado',
                tasaBCV: tasa,
                descripcion: spec.descripcion || '',
                referencia: spec.referencia || '',
                sourceModule: spec.sourceModule || 'SISTEMA',
                sourceId: String(spec.sourceId || ''),
                sourceEventId: spec.sourceEventId,
                lineas: lineasLimpias,
                totalDebeUSD: totDU,
                totalHaberUSD: totHU,
                totalDebeBs: totDB,
                totalHaberBs: totHB,
                usuario: spec.usuario || 'Sync Engine',
                updatedAt: new Date().toISOString()
            };

            eng.comprobantes.unshift(comp);
            if (persist) {
                eng.persistirComprobantes().catch(() => {});
            }
            return comp;
        },

        // ======================================================================
        // 1. SINCRONIZACIÓN CASHEA VIASA <-> CONTABILIDAD VIASA (PRIORIDAD MÁXIMA)
        // ======================================================================
        construirAsientoVentaCashea(op, eng, opts = {}) {
            if (!op || !op.id) return null;
            const totalUSD = round2(op.totalFacturadoUSD || 0);
            if (totalUSD <= 0) return null;

            const tasa = Number(op.tasaBCV) || eng.getTasaBCV();
            const inicialUSD = round2(Math.min(totalUSD, Math.max(0, Number(op.inicialUSD) || 0)));
            const saldoUSD = round2(totalUSD - inicialUSD);
            const exentoUSD = round2(op.subtotalExentoUSD || 0);
            const ivaUSD = round2(op.ivaUSD || 0);
            let baseGravUSD = round2(op.baseImponibleUSD || 0);
            if (exentoUSD === 0 && baseGravUSD === 0 && ivaUSD === 0) {
                baseGravUSD = round2(totalUSD / 1.16);
            }

            const ctaInicial = resolverCuentaPago(op.metodoInicialId);
            const propia = esCategoriaPropia(op.categoriaPrincipal);
            const ctaExento = propia
                ? { codigo: '4.1.01.01', nombre: 'Ventas Exentas (E) — Panadería y PANV' }
                : { codigo: '4.1.01.02', nombre: 'Ventas Exentas (E) — Víveres Exentos' };
            const ctaGravado = propia
                ? { codigo: '4.1.02.01', nombre: 'Ventas Gravadas 16% (G) — Pastelería, Cafetín y PANV Gravado' }
                : { codigo: '4.1.02.02', nombre: 'Ventas Gravadas 16% (G) — Víveres, Charcutería y Heladería' };

            const sumIngresos = round2(exentoUSD + baseGravUSD + ivaUSD);
            const ajuste = round2(totalUSD - sumIngresos);
            if (ajuste !== 0) {
                if (baseGravUSD > 0 || exentoUSD === 0) baseGravUSD = round2(baseGravUSD + ajuste);
            }

            const lineas = [];
            if (inicialUSD > 0) {
                lineas.push({
                    cuentaCodigo: ctaInicial.codigo,
                    cuentaNombre: ctaInicial.nombre,
                    descripcion: `Inicial Cashea ${op.codigoOrdenCashea || op.numeroFactura} (${op.instrumentoInicial || op.metodoInicialId || ''})`,
                    debeUSD: inicialUSD,
                    haberUSD: 0
                });
            }
            if (saldoUSD > 0) {
                lineas.push({
                    cuentaCodigo: '1.1.03.05',
                    cuentaNombre: 'Cuentas por Cobrar — CASHEA en Tránsito',
                    descripcion: `Saldo financiado Cashea Orden ${op.codigoOrdenCashea || op.id}`,
                    debeUSD: saldoUSD,
                    haberUSD: 0
                });
            }
            if (exentoUSD > 0) {
                lineas.push({
                    cuentaCodigo: ctaExento.codigo,
                    cuentaNombre: ctaExento.nombre,
                    descripcion: `Venta Exenta Cashea Fac #${op.numeroFactura || ''}`,
                    debeUSD: 0,
                    haberUSD: exentoUSD
                });
            }
            if (baseGravUSD > 0) {
                lineas.push({
                    cuentaCodigo: ctaGravado.codigo,
                    cuentaNombre: ctaGravado.nombre,
                    descripcion: `Venta Gravada Cashea Fac #${op.numeroFactura || ''}`,
                    debeUSD: 0,
                    haberUSD: baseGravUSD
                });
            }
            if (ivaUSD > 0) {
                lineas.push({
                    cuentaCodigo: '2.1.02.01',
                    cuentaNombre: 'Débito Fiscal IVA (16%)',
                    descripcion: `IVA 16% Fac #${op.numeroFactura || ''} (${op.codigoOrdenCashea || ''})`,
                    debeUSD: 0,
                    haberUSD: ivaUSD
                });
            }

            return this._registrarComprobanteAutomatico(eng, {
                fecha: op.fecha || op.fechaISO,
                tipo: 'Cashea',
                tasaBCV: tasa,
                descripcion: `Venta CASHEA VIASA #${op.numeroFactura || ''} — ${op.clienteNombre || 'Cliente'} (${op.codigoOrdenCashea || op.id})`,
                referencia: `${op.codigoOrdenCashea || op.id} / Fac ${op.numeroFactura || ''}`,
                sourceModule: 'CASHEA',
                sourceId: op.id,
                sourceEventId: `CASHEA:VENTA:${op.id}`,
                lineas,
                usuario: op.cajero || 'CASHEA VIASA'
            }, opts);
        },

        construirAsientoLiquidacionCashea(op, eng, opts = {}) {
            if (!op || !op.id || op.estado !== 'liquidado') return null;
            const saldoUSD = round2(op.saldoFinanciadoUSD || 0);
            if (saldoUSD <= 0) return null;

            const tasaOrig = Number(op.tasaBCV) > 0 ? Number(op.tasaBCV) : eng.getTasaBCV();
            const tasaLiqui = Number(op.tasaBCVLiquidacion) > 0 ? Number(op.tasaBCVLiquidacion) : tasaOrig;

            const netoRecibidoUSD = round2(op.montoRealTransferidoUSD ?? op.netoARecibirUSD ?? 0);
            let comisionUSD = round2(saldoUSD - netoRecibidoUSD);
            let gananciaCambiariaUSD = 0;
            if (comisionUSD < 0) {
                gananciaCambiariaUSD = Math.abs(comisionUSD);
                comisionUSD = 0;
            }

            const bancoBs = round2(netoRecibidoUSD * tasaLiqui);
            const comBs = round2(comisionUSD * tasaLiqui);
            const saldoOrigBs = round2(saldoUSD * tasaOrig);
            const gananciaU_Bs = round2(gananciaCambiariaUSD * tasaLiqui);

            const lineas = [
                {
                    cuentaCodigo: '1.1.02.01',
                    cuentaNombre: 'Bancos Nacionales (Bs.)',
                    descripcion: `Abono liquidación Cashea ${op.codigoOrdenCashea || ''} Ref ${op.referenciaBancaria || ''}`,
                    debeUSD: netoRecibidoUSD,
                    haberUSD: 0,
                    debeBs: bancoBs,
                    haberBs: 0
                }
            ];

            if (comisionUSD > 0) {
                lineas.push({
                    cuentaCodigo: '6.2.05.01',
                    cuentaNombre: 'Comisiones y Cargos Plataforma CASHEA',
                    descripcion: `Comisión plataforma (${Number(op.comisionPorc || 6).toFixed(1)}%) — ${op.codigoOrdenCashea || ''}`,
                    debeUSD: comisionUSD,
                    haberUSD: 0,
                    debeBs: comBs,
                    haberBs: 0
                });
            }

            lineas.push({
                cuentaCodigo: '1.1.03.05',
                cuentaNombre: 'Cuentas por Cobrar — CASHEA en Tránsito',
                descripcion: `Descargo por liquidación ${op.codigoOrdenCashea || op.id}`,
                debeUSD: 0,
                haberUSD: saldoUSD,
                debeBs: 0,
                haberBs: saldoOrigBs
            });

            if (gananciaCambiariaUSD > 0) {
                lineas.push({
                    cuentaCodigo: '4.2.01.01',
                    cuentaNombre: 'Ganancia por Diferencial Cambiario (BCV)',
                    descripcion: `Excedente/ajuste en liquidación ${op.codigoOrdenCashea || ''}`,
                    debeUSD: 0,
                    haberUSD: gananciaCambiariaUSD,
                    debeBs: 0,
                    haberBs: gananciaU_Bs
                });
            }

            // Diferencial cambiario puro en Bs cuando Tasa BCV Liquidación != Tasa BCV Venta
            const diffBs = round2((bancoBs + comBs) - (saldoOrigBs + gananciaU_Bs));
            if (diffBs > 0.005) {
                lineas.push({
                    cuentaCodigo: '4.2.01.01',
                    cuentaNombre: 'Ganancia por Diferencial Cambiario (BCV)',
                    descripcion: `Diferencial BCV (${tasaOrig.toFixed(2)} -> ${tasaLiqui.toFixed(2)}) en liquidación ${op.codigoOrdenCashea || ''}`,
                    debeUSD: 0,
                    haberUSD: 0,
                    debeBs: 0,
                    haberBs: diffBs
                });
            } else if (diffBs < -0.005) {
                lineas.push({
                    cuentaCodigo: '6.2.06.01',
                    cuentaNombre: 'Pérdida por Diferencial Cambiario (BCV)',
                    descripcion: `Diferencial BCV (${tasaOrig.toFixed(2)} -> ${tasaLiqui.toFixed(2)}) en liquidación ${op.codigoOrdenCashea || ''}`,
                    debeUSD: 0,
                    haberUSD: 0,
                    debeBs: Math.abs(diffBs),
                    haberBs: 0
                });
            }

            return this._registrarComprobanteAutomatico(eng, {
                fecha: op.fechaLiquidacionReal || new Date().toISOString(),
                tipo: 'Cashea',
                tasaBCV: tasaLiqui,
                descripcion: `Liquidación CASHEA VIASA → Banco (${op.codigoOrdenCashea || op.id} • Ref: ${op.referenciaBancaria || 'S/R'})`,
                referencia: op.referenciaBancaria || op.codigoOrdenCashea || op.id,
                sourceModule: 'CASHEA',
                sourceId: op.id,
                sourceEventId: `CASHEA:LIQUIDACION:${op.id}`,
                lineas,
                usuario: 'Conciliación CASHEA'
            }, opts);
        },

        async onCasheaVenta(op) {
            const eng = this._getEngine();
            if (!eng || !op) return null;
            if (!eng.initialized) await eng.init();
            const c = this.construirAsientoVentaCashea(op, eng, { persist: true });
            if (c) {
                await eng.registrarBitacora('SYNC_CASHEA_VENTA', 'Comprobante', c.numero, `Venta Cashea ${op.codigoOrdenCashea || op.id} (${c.totalDebeUSD.toFixed(2)} USD)`);
                this.emit('cashea_venta', { op, comprobante: c });
            }
            this._refrescarUISiActiva();
            return c;
        },

        async onCasheaLiquidacion(op) {
            const eng = this._getEngine();
            if (!eng || !op) return null;
            if (!eng.initialized) await eng.init();
            // Asegurar que la venta original también exista antes de liquidar
            this.construirAsientoVentaCashea(op, eng, { persist: false });
            const c = this.construirAsientoLiquidacionCashea(op, eng, { persist: true });
            if (c) {
                await eng.registrarBitacora('SYNC_CASHEA_LIQUIDACION', 'Comprobante', c.numero, `Liquidación Cashea ${op.codigoOrdenCashea || op.id}`);
                this.emit('cashea_liquidacion', { op, comprobante: c });
            }
            this._refrescarUISiActiva();
            return c;
        },

        async onCasheaAnulacion(op) {
            const eng = this._getEngine();
            if (!eng || !op || !op.id) return null;
            const revEvent = `CASHEA:REVERSO:${op.id}`;
            if (this._tieneEvento(revEvent)) return null;

            const orig = (eng.comprobantes || []).find(c => c.sourceEventId === `CASHEA:VENTA:${op.id}`);
            if (!orig) return null;

            const rev = this._registrarComprobanteAutomatico(eng, {
                fecha: new Date().toISOString(),
                tipo: 'Reverso',
                tasaBCV: orig.tasaBCV || eng.getTasaBCV(),
                descripcion: `Reverso por anulación CASHEA ${op.codigoOrdenCashea || op.id} — ${op.motivoAnulacion || ''}`.trim(),
                referencia: orig.numero,
                sourceModule: 'CASHEA',
                sourceId: op.id,
                sourceEventId: revEvent,
                lineas: (orig.lineas || []).map(ln => ({
                    cuentaCodigo: ln.cuentaCodigo,
                    cuentaNombre: ln.cuentaNombre,
                    descripcion: `Reverso anulación: ${ln.descripcion || orig.numero}`,
                    debeUSD: round2(ln.haberUSD || 0),
                    haberUSD: round2(ln.debeUSD || 0),
                    debeBs: round2(ln.haberBs || 0),
                    haberBs: round2(ln.debeBs || 0)
                })),
                usuario: 'Anulación CASHEA'
            }, { persist: true });

            if (rev) {
                orig.estado = 'Reversado';
                await eng.persistirComprobantes();
                await eng.registrarBitacora('SYNC_CASHEA_ANULACION', 'Comprobante', rev.numero, `Reverso Cashea ${op.codigoOrdenCashea || op.id}`);
                this.emit('cashea_anulacion', { op, comprobante: rev });
            }
            this._refrescarUISiActiva();
            return rev;
        },

        // ======================================================================
        // 2. SINCRONIZACIÓN PUNTO DE VENTA (POS), COMPRAS Y CAJA
        // ======================================================================
        async onVentaPOS(venta, { persist = true, render = true } = {}) {
            const eng = this._getEngine();
            if (!eng || !venta || !venta.id) return null;
            // Excluir ventas Cashea (ya contabilizadas en CASHEA:VENTA:{op.id} para 0 duplicados)
            if (venta.esVentaCashea || String(venta.id).startsWith('VTA-CSH-')) return null;
            if (Array.isArray(venta.pagos) && venta.pagos.some(p => p.metodoId === 'pago_cashea_financiado')) return null;

            const totalUSD = round2(venta.totalUSD || 0);
            if (totalUSD <= 0) return null;

            const tasa = Number(venta.tasaBCV) || eng.getTasaBCV();
            const lineas = [];
            const pagos = Array.isArray(venta.pagos) && venta.pagos.length > 0 ? venta.pagos : [{ metodoId: venta.metodoPago || 'pago_efectivo_bs', montoUSD: totalUSD }];

            let pendienteDebe = totalUSD;
            for (const p of pagos) {
                const rawM = round2(p.montoUSD || 0);
                if (rawM <= 0 || pendienteDebe <= 0) continue;
                const aplicado = Math.min(pendienteDebe, rawM);
                pendienteDebe = round2(pendienteDebe - aplicado);
                const cta = resolverCuentaPago(p.metodoId || p.nombre);
                lineas.push({
                    cuentaCodigo: cta.codigo,
                    cuentaNombre: cta.nombre,
                    descripcion: `Cobro POS Fac #${venta.numeroFactura || venta.id} (${p.nombre || p.metodoId || ''})`,
                    debeUSD: aplicado,
                    haberUSD: 0
                });
            }
            if (pendienteDebe > 0) {
                lineas.push({
                    cuentaCodigo: '1.1.01.01',
                    cuentaNombre: 'Caja Principal (Bs.)',
                    descripcion: `Cobro POS Fac #${venta.numeroFactura || venta.id}`,
                    debeUSD: pendienteDebe,
                    haberUSD: 0
                });
            }

            // Separar línea Producción Propia vs Reventa por items
            let exPropia = 0, exReventa = 0, grPropia = 0, grReventa = 0;
            const exentoTotal = round2(venta.subtotalExentoUSD || 0);
            const gravadoTotal = round2(venta.subtotalGravadoUSD || 0);
            const ivaTotal = round2(venta.ivaUSD || 0);

            if (Array.isArray(venta.items) && venta.items.length > 0 && (exentoTotal > 0 || gravadoTotal > 0)) {
                let sumPropEx = 0, sumRevEx = 0, sumPropGr = 0, sumRevGr = 0;
                for (const it of venta.items) {
                    const totIt = round2((Number(it.precioUSD) || 0) * (Number(it.cantidad) || 1));
                    const esProp = esCategoriaPropia(it.categoria || it.origen || it.seccion || it.familia);
                    if (it.exentoIVA) {
                        if (esProp) sumPropEx += totIt; else sumRevEx += totIt;
                    } else {
                        if (esProp) sumPropGr += totIt; else sumRevGr += totIt;
                    }
                }
                const totEx = sumPropEx + sumRevEx;
                const totGr = sumPropGr + sumRevGr;
                if (totEx > 0) {
                    exPropia = round2(exentoTotal * (sumPropEx / totEx));
                    exReventa = round2(exentoTotal - exPropia);
                } else {
                    exPropia = exentoTotal;
                }
                if (totGr > 0) {
                    grPropia = round2(gravadoTotal * (sumPropGr / totGr));
                    grReventa = round2(gravadoTotal - grPropia);
                } else {
                    grPropia = gravadoTotal;
                }
            } else {
                exPropia = exentoTotal;
                grPropia = gravadoTotal;
                if (exentoTotal === 0 && gravadoTotal === 0 && ivaTotal === 0) {
                    exPropia = totalUSD;
                }
            }

            if (exPropia > 0) lineas.push({ cuentaCodigo: '4.1.01.01', cuentaNombre: 'Ventas Exentas (E) — Panadería y PANV', descripcion: `POS Exento Propia #${venta.numeroFactura || ''}`, debeUSD: 0, haberUSD: exPropia });
            if (exReventa > 0) lineas.push({ cuentaCodigo: '4.1.01.02', cuentaNombre: 'Ventas Exentas (E) — Víveres Exentos', descripcion: `POS Exento Reventa #${venta.numeroFactura || ''}`, debeUSD: 0, haberUSD: exReventa });
            if (grPropia > 0) lineas.push({ cuentaCodigo: '4.1.02.01', cuentaNombre: 'Ventas Gravadas 16% (G) — Pastelería, Cafetín y PANV Gravado', descripcion: `POS Gravado Propia #${venta.numeroFactura || ''}`, debeUSD: 0, haberUSD: grPropia });
            if (grReventa > 0) lineas.push({ cuentaCodigo: '4.1.02.02', cuentaNombre: 'Ventas Gravadas 16% (G) — Víveres, Charcutería y Heladería', descripcion: `POS Gravado Reventa #${venta.numeroFactura || ''}`, debeUSD: 0, haberUSD: grReventa });
            if (ivaTotal > 0) lineas.push({ cuentaCodigo: '2.1.02.01', cuentaNombre: 'Débito Fiscal IVA (16%)', descripcion: `IVA 16% POS Fac #${venta.numeroFactura || ''}`, debeUSD: 0, haberUSD: ivaTotal });

            const comp = this._registrarComprobanteAutomatico(eng, {
                fecha: venta.fecha,
                tipo: 'Ingreso',
                tasaBCV: tasa,
                descripcion: `Venta POS Fac #${venta.numeroFactura || venta.id} — ${venta.cliente?.nombre || 'Consumidor Final'}`,
                referencia: `Fac ${venta.numeroFactura || venta.id}`,
                sourceModule: 'POS',
                sourceId: venta.id,
                sourceEventId: `POS:VENTA:${venta.id}`,
                lineas,
                usuario: venta.cajero || 'POS Mostrador'
            }, { persist });

            if (comp && render) this._refrescarUISiActiva();
            return comp;
        },

        construirAsientoCompra(oc, eng, opts = {}) {
            if (!oc || !oc.id) return null;
            if (oc.estado && !['Recibida', 'Aprobada', 'Pagada', 'Pendiente'].includes(oc.estado)) return null;
            const totalUSD = round2(oc.totalUSD || oc.montoUSD || 0);
            if (totalUSD <= 0) return null;

            const esExenta = String(oc.condicionPago || oc.condicionFiscal || '').toLowerCase().includes('exent');
            const baseUSD = esExenta ? totalUSD : round2(totalUSD / 1.16);
            const ivaUSD = esExenta ? 0 : round2(totalUSD - baseUSD);
            const esMateriaPrima = /harina|az[uú]car|levadura|manteca|materia|producc/i.test(String(oc.descripcion || oc.categoria || oc.proveedorNombre || ''));
            const esContado = String(oc.condicionPago || '').toLowerCase().includes('contado');

            const ctaCosto = esMateriaPrima
                ? { codigo: '5.1.01.01', nombre: 'Costo de Materia Prima y Producción Propia' }
                : { codigo: '5.1.02.01', nombre: 'Costo de Mercancía Vendida (Víveres y Reventa)' };
            const ctaPago = esContado
                ? { codigo: '1.1.02.01', nombre: 'Bancos Nacionales (Bs.)' }
                : { codigo: '2.1.01.01', nombre: 'Cuentas por Pagar Proveedores' };

            const lineas = [
                { cuentaCodigo: ctaCosto.codigo, cuentaNombre: ctaCosto.nombre, descripcion: `Compra ${oc.numeroOrden || oc.id} — ${oc.proveedorNombre || ''}`, debeUSD: baseUSD, haberUSD: 0 }
            ];
            if (ivaUSD > 0) {
                lineas.push({ cuentaCodigo: '1.1.05.01', cuentaNombre: 'Crédito Fiscal IVA (16%)', descripcion: `IVA 16% Compra ${oc.numeroOrden || oc.id}`, debeUSD: ivaUSD, haberUSD: 0 });
            }
            lineas.push({ cuentaCodigo: ctaPago.codigo, cuentaNombre: ctaPago.nombre, descripcion: `Obligación proveedor ${oc.proveedorNombre || ''}`, debeUSD: 0, haberUSD: totalUSD });

            return this._registrarComprobanteAutomatico(eng, {
                fecha: oc.fecha || oc.fechaEmision,
                tipo: 'Egreso',
                tasaBCV: oc.tasaBCV || eng.getTasaBCV(),
                descripcion: `Compra Proveedor ${oc.proveedorNombre || ''} (${oc.numeroOrden || oc.id})`,
                referencia: oc.numeroFactura || oc.numeroControl || oc.numeroOrden || oc.id,
                sourceModule: 'COMPRAS',
                sourceId: oc.id,
                sourceEventId: `COMPRAS:OC:${oc.id}`,
                lineas,
                usuario: 'Proveedores / Compras'
            }, opts);
        },

        // ======================================================================
        // 3. SINCRONIZACIÓN COMPLETA IDEMPOTENTE (INICIAL + MANUAL)
        // ======================================================================
        async sincronizarTodo({ forceNotify = false, silent = true } = {}) {
            if (this._syncLock) return { nuevosAsientos: 0, casheaSync: 0, posSync: 0, comprasSync: 0 };
            this._syncLock = true;
            let nuevosAsientos = 0, casheaSync = 0, posSync = 0, comprasSync = 0;

            try {
                const eng = this._getEngine();
                if (!eng) return { nuevosAsientos: 0, casheaSync: 0, posSync: 0, comprasSync: 0 };
                await eng._sincronizarPlanBase();

                // A. Sincronizar CASHEA VIASA completo (histórico + en tránsito + liquidado + anulado)
                const csh = window.ViasaCasheaEngine;
                let ops = [];
                if (csh) {
                    if (!csh.initialized && typeof csh.init === 'function') {
                        try { await csh.init(); } catch (_) {}
                    }
                    if (Array.isArray(csh.operaciones)) ops = [...csh.operaciones];
                }
                if (window.ViasaStorage && typeof window.ViasaStorage.obtenerColeccion === 'function') {
                    try {
                        const opsSt = await window.ViasaStorage.obtenerColeccion('cashea_operaciones');
                        if (Array.isArray(opsSt) && opsSt.length > 0) {
                            const seenOp = new Set(ops.map(o => o && o.id).filter(Boolean));
                            for (const o of opsSt) {
                                if (o && o.id && !seenOp.has(o.id)) {
                                    ops.push(o);
                                    seenOp.add(o.id);
                                }
                            }
                        }
                    } catch (_) {}
                }
                for (const op of ops) {
                    if (!op || !op.id) continue;
                    if (op.estado !== 'anulado') {
                        const cV = this.construirAsientoVentaCashea(op, eng, { persist: false });
                        if (cV) { nuevosAsientos++; casheaSync++; }
                        if (op.estado === 'liquidado') {
                            const cL = this.construirAsientoLiquidacionCashea(op, eng, { persist: false });
                            if (cL) { nuevosAsientos++; casheaSync++; }
                        }
                    }
                }

                // B. Sincronizar Ventas POS (combinar Storage + ViasaDatabase sin duplicar)
                const ventasMap = new Map();
                if (window.ViasaStorage && typeof window.ViasaStorage.obtenerColeccion === 'function') {
                    try {
                        const vSt = await window.ViasaStorage.obtenerColeccion('ventas');
                        if (Array.isArray(vSt)) {
                            for (const v of vSt) if (v && v.id) ventasMap.set(v.id, v);
                        }
                    } catch (_) {}
                }
                if (Array.isArray(window.ViasaDatabase?.ventas)) {
                    for (const v of window.ViasaDatabase.ventas) {
                        if (v && v.id && !ventasMap.has(v.id)) ventasMap.set(v.id, v);
                    }
                }
                for (const v of ventasMap.values()) {
                    const cP = await this.onVentaPOS(v, { persist: false, render: false });
                    if (cP) { nuevosAsientos++; posSync++; }
                }

                // C. Sincronizar Compras y CxP (combinar Storage + ViasaApp.ordenesCompra sin duplicar)
                const ocMap = new Map();
                if (window.ViasaStorage && typeof window.ViasaStorage.obtenerColeccion === 'function') {
                    try {
                        const ocSt = await window.ViasaStorage.obtenerColeccion('ordenes_compra');
                        if (Array.isArray(ocSt)) {
                            for (const oc of ocSt) if (oc && oc.id) ocMap.set(oc.id, oc);
                        }
                    } catch (_) {}
                }
                if (Array.isArray(window.ViasaApp?.ordenesCompra)) {
                    for (const oc of window.ViasaApp.ordenesCompra) {
                        if (oc && oc.id && !ocMap.has(oc.id)) ocMap.set(oc.id, oc);
                    }
                }
                for (const oc of ocMap.values()) {
                    const cC = this.construirAsientoCompra(oc, eng, { persist: false });
                    if (cC) { nuevosAsientos++; comprasSync++; }
                }

                if (nuevosAsientos > 0) {
                    await eng.persistirComprobantes();
                    await eng.registrarBitacora('SYNC_LOTE', 'Sistema', 'MULTI', `Sincronizados ${nuevosAsientos} asiento(s) (Cashea: ${casheaSync}, POS: ${posSync}, Compras: ${comprasSync})`);
                }

                this.emit('sync_complete', { nuevosAsientos, casheaSync, posSync, comprasSync });
                if (forceNotify && !silent) {
                    this._refrescarUISiActiva();
                }
                return { nuevosAsientos, casheaSync, posSync, comprasSync };
            } finally {
                this._syncLock = false;
            }
        }
    };

    window.ViasaContabilidadSyncBridge = ViasaContabilidadSyncBridge;
})(window);
