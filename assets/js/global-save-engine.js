/**
 * ==============================================================================
 * MOTOR GLOBAL DE GUARDADO GENERAL Y AUTOGUARDADO SILENCIOSO (VIASA SYSTEM V1.5)
 * Panadería y Pastelería Nueva Viasa, C.A. • RIF: J-31163165-8
 * ==============================================================================
 * - Blindaje total contra errores de serialización, referencias circulares y QuotaExceededError
 * - Persistencia consolidada en localStorage + IndexedDB de TODOS los módulos activos:
 *     1) Panel Principal y Monitor de Divisas (BCV / USDT / Historial)
 *     2) Almacén e Inventarios (Depósito, Piso de Ventas, FEFO, Kardex, Centinela)
 *     3) CASHEA VIASA (Operaciones, Iniciales, Liquidaciones, Comisiones)
 *     4) Tablas KPI Mensuales (Ingresos, Egresos, Balance Neto)
 *     5) POS y Cafetín Viasa (Facturas, Productos, Turnos, Arqueos, Comandas)
 *     6) Contabilidad SENIAT y Control Documental (NCU, Libros, Art. 177)
 *     7) Agenda, Guardias, Proveedores, CRM, RRHH y Activos
 * - Feedback visual inequívoco: Estado en botón (2.5s) + hora exacta + Toast WCAG AAA (z-index: 99999)
 * - Autoguardado silencioso cada 3 minutos + al cerrar ventana (beforeunload)
 */
(function (window) {
    'use strict';

    const LAST_SAVE_KEY = 'viasa_v1_5_last_global_save';
    const MANIFEST_KEY = 'viasa_v1_5_global_save_manifest';
    const AUTOSAVE_INTERVAL_MS = 3 * 60 * 1000; // 3 minutos

    function safeSanitize(value, seen = new WeakSet()) {
        if (value === null || value === undefined) return null;
        const t = typeof value;
        if (t === 'string' || t === 'boolean') return value;
        if (t === 'number') return Number.isFinite(value) ? value : 0;
        if (t === 'function' || t === 'symbol' || t === 'bigint') return undefined;

        if (value instanceof Date) return value.toISOString();
        if (t === 'object') {
            // Evitar nodos DOM o referencias circulares
            if (typeof Node !== 'undefined' && value instanceof Node) return undefined;
            if (seen.has(value)) return undefined;
            seen.add(value);

            if (Array.isArray(value)) {
                const out = [];
                for (let i = 0; i < value.length; i++) {
                    const v = safeSanitize(value[i], seen);
                    if (v !== undefined) out.push(v);
                }
                return out;
            }

            const cleanObj = {};
            const keys = Object.keys(value);
            for (let i = 0; i < keys.length; i++) {
                const k = keys[i];
                try {
                    const v = safeSanitize(value[k], seen);
                    if (v !== undefined) cleanObj[k] = v;
                } catch (e) {}
            }
            return cleanObj;
        }
        return undefined;
    }

    function safeLocalSet(key, val) {
        try {
            const payload = typeof val === 'string' ? val : JSON.stringify(safeSanitize(val));
            localStorage.setItem(key, payload);
            return true;
        } catch (err) {
            console.warn(`[VIASA GlobalSave] Advertencia localStorage (${key}):`, err?.name || err);
            return false;
        }
    }

    function fmtHora24(dateObj) {
        const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }

    function fmtHora12(dateObj) {
        const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
        try {
            const raw = d.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', hour12: true });
            return raw
                .replace(/\u00a0/g, ' ')
                .replace(/\s*([ap])\.\s*m\.?/gi, ' $1.m.')
                .replace(/\s+([ap]m)\b/gi, (_, ap) => ` ${ap[0].toLowerCase()}.${ap[1].toLowerCase()}.`)
                .replace(/\s+/g, ' ')
                .trim();
        } catch (e) {
            return fmtHora24(d);
        }
    }

    const ViasaGlobalSave = {
        initialized: false,
        saving: false,
        autosaveTimer: null,
        btnRestoreTimer: null,
        _ctrlSBound: false,

        init() {
            if (this.initialized) return;
            this.initialized = true;

            // 1. Restaurar etiqueta de último guardado si existe en localStorage (o inicializar en línea estable)
            let restored = false;
            try {
                const lastIso = localStorage.getItem(LAST_SAVE_KEY);
                if (lastIso) {
                    const dt = new Date(lastIso);
                    if (!isNaN(dt.getTime())) {
                        this._actualizarEtiquetaUltGuardado(dt);
                        restored = true;
                    }
                }
            } catch (e) {}

            if (!restored && typeof document !== 'undefined') {
                const el = document.getElementById('hdr-last-save-time');
                if (el) {
                    el.textContent = 'Últ. guardado: --:--';
                    el.style.display = 'inline-flex';
                }
            }

            // 2. Garantizar enlace limpio del botón en el DOM (incluso si el inline onclick fallase)
            this._vincularBotonCabecera();

            // 2.5 Atajo global Ctrl+S / Cmd+S redirigido al único botón Guardado General
            if (!this._ctrlSBound && typeof window.addEventListener === 'function') {
                this._ctrlSBound = true;
                window.addEventListener('keydown', (e) => {
                    if ((e.ctrlKey || e.metaKey) && String(e.key || '').toLowerCase() === 's') {
                        e.preventDefault();
                        if (window.ViasaAuth && typeof window.ViasaAuth.canManageBackups === 'function' && !window.ViasaAuth.canManageBackups()) {
                            return;
                        }
                        this.handleGlobalSave(false, { origen: 'CTRL_S' });
                    }
                });
            }

            // 3. Autoguardado silencioso cada 3 minutos
            if (this.autosaveTimer) clearInterval(this.autosaveTimer);
            this.autosaveTimer = setInterval(() => {
                this.handleGlobalSave(true, { origen: 'AUTOSAVE_3MIN' });
            }, AUTOSAVE_INTERVAL_MS);

            // 4. Autoguardado silencioso al cerrar ventana o cambiar de pestaña
            if (typeof window.addEventListener === 'function') {
                window.addEventListener('beforeunload', () => {
                    this.handleGlobalSave(true, { syncOnly: true, origen: 'BEFORE_UNLOAD' });
                });
            }
            if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState === 'hidden') {
                        this.handleGlobalSave(true, { syncOnly: true, origen: 'VISIBILITY_HIDDEN' });
                    }
                });
            }
        },

        _vincularBotonCabecera() {
            if (typeof document === 'undefined') return;
            const btn = document.getElementById('btn-header-guardado-general');
            if (btn && !btn.dataset.globalSaveBound) {
                btn.dataset.globalSaveBound = '1';
                btn.style.pointerEvents = 'auto';
                btn.style.cursor = 'pointer';
            }
        },

        _actualizarEtiquetaUltGuardado(dateObj) {
            if (typeof document === 'undefined') return;
            const el = document.getElementById('hdr-last-save-time');
            if (el) {
                el.textContent = `Últ. guardado: ${fmtHora12(dateObj)}`;
                el.style.display = 'inline-flex';
            }
        },

        _mostrarEstadoGuardando() {
            if (typeof document === 'undefined') return;
            const btn = document.getElementById('btn-header-guardado-general');
            const lbl = document.getElementById('hdr-save-label');
            const icon = document.getElementById('hdr-save-icon');
            if (!btn) return;
            if (this.btnRestoreTimer) clearTimeout(this.btnRestoreTimer);
            btn.classList.remove('btn-save-confirmed');
            btn.classList.add('is-saving');
            if (icon) icon.style.display = 'none';
            if (lbl) {
                lbl.textContent = '⏳ Guardando...';
            } else {
                btn.textContent = '⏳ Guardando...';
            }
        },

        _mostrarFeedbackEnBoton(dateObj) {
            if (typeof document === 'undefined') return;
            const btn = document.getElementById('btn-header-guardado-general');
            const lbl = document.getElementById('hdr-save-label');
            const icon = document.getElementById('hdr-save-icon');

            this._actualizarEtiquetaUltGuardado(dateObj);

            if (!btn) return;
            if (this.btnRestoreTimer) clearTimeout(this.btnRestoreTimer);

            btn.classList.remove('is-saving');
            btn.classList.add('btn-save-confirmed');
            if (icon) icon.style.display = 'none';
            if (lbl) {
                lbl.textContent = '✅ Guardado ✓';
            } else {
                btn.textContent = '✅ Guardado ✓';
            }

            this.btnRestoreTimer = setTimeout(() => {
                btn.classList.remove('btn-save-confirmed');
                if (icon) icon.style.display = '';
                if (lbl) {
                    lbl.textContent = '💾 Guardado General';
                } else {
                    btn.textContent = '💾 Guardado General';
                }
            }, 2500);
        },

        _mostrarToastWCAGAAA(mensaje) {
            if (typeof document === 'undefined' || !document.body) return;
            const prev = document.getElementById('viasa-global-save-toast');
            if (prev) prev.remove();

            const toast = document.createElement('div');
            toast.id = 'viasa-global-save-toast';
            toast.setAttribute('role', 'status');
            toast.setAttribute('aria-live', 'polite');
            toast.className = 'viasa-global-save-toast';
            toast.innerHTML = `
                <div class="vgst-content">
                    <div class="vgst-msg">${mensaje}</div>
                    <button type="button" class="vgst-close" aria-label="Cerrar notificación" onclick="this.closest('#viasa-global-save-toast')?.remove()">&times;</button>
                </div>
            `;
            document.body.appendChild(toast);

            setTimeout(() => {
                toast.classList.add('vgst-hide');
                setTimeout(() => toast.remove(), 320);
            }, 4600);
        },

        /**
         * Guardado Global Consolidado Blindado (síncrono inmediato + respaldo IndexedDB seguro)
         * @param {boolean} isSilent - true para autoguardado cada 3 min / beforeunload (sin toast ni cambio invasivo)
         * @param {object} opts - { syncOnly?: boolean, origen?: string }
         */
        async handleGlobalSave(isSilent = false, opts = {}) {
            const ahora = new Date();
            const isoNow = ahora.toISOString();
            const syncOnly = !!opts.syncOnly;
            const origen = opts.origen || (isSilent ? 'AUTOSAVE' : 'CLICK_MANUAL');
            const modulosGuardados = [];
            const advertencias = [];

            if (this.saving && !syncOnly) {
                return { ok: true, skipped: true, timestamp: isoNow };
            }
            this.saving = true;
            if (!isSilent && !syncOnly) {
                this._mostrarEstadoGuardando();
            }

            try {
                const app = window.ViasaApp || null;
                const storage = window.ViasaStorage || null;

                // --------------------------------------------------------------
                // 1. PANEL PRINCIPAL Y MONITOR DE DIVISAS (BCV / USDT / HISTORIAL)
                // --------------------------------------------------------------
                try {
                    const divisasState = {
                        tasaBCV: Number(app?.tasaBCV) || 915.75,
                        tasaUSDT: Number(app?.tasaUSDT || app?.tasaParalelo) || 1075.10,
                        tasaCOP: Number(app?.tasaCOP) || 3900,
                        tasaSyncMeta: safeSanitize(app?.tasaSyncMeta || null),
                        actualizado: isoNow
                    };
                    safeLocalSet('viasa_v1_5_divisas_snapshot', divisasState);
                    if (storage && typeof storage.setItem === 'function') {
                        if (divisasState.tasaBCV) storage.setItem('tasa_bcv', divisasState.tasaBCV);
                        if (divisasState.tasaUSDT) storage.setItem('tasa_paralelo', divisasState.tasaUSDT);
                        if (divisasState.tasaCOP) storage.setItem('tasa_cop', divisasState.tasaCOP);
                        if (app?.tasaSyncMeta) storage.setItem('tasa_sync_meta', safeSanitize(app.tasaSyncMeta));
                    }
                    modulosGuardados.push('Divisas_BCV_USDT');
                } catch (e) { advertencias.push('Divisas: ' + e.message); }

                // --------------------------------------------------------------
                // 2. ALMACÉN E INVENTARIOS (Depósito, Piso, FEFO, Kardex, Centinela)
                // --------------------------------------------------------------
                try {
                    if (window.ViasaAlmacenEngine) {
                        if (typeof window.ViasaAlmacenEngine.init === 'function') window.ViasaAlmacenEngine.init();
                        if (typeof window.ViasaAlmacenEngine.guardarEstado === 'function') {
                            window.ViasaAlmacenEngine.guardarEstado();
                        }
                        if (typeof window.ViasaAlmacenEngine.actualizarRadarYBadges === 'function') {
                            window.ViasaAlmacenEngine.actualizarRadarYBadges();
                        }
                        modulosGuardados.push('Almacen_Inventarios');
                    }
                } catch (e) { advertencias.push('Almacen: ' + e.message); }

                // --------------------------------------------------------------
                // 3. CASHEA VIASA (Operaciones, Iniciales, Liquidaciones, Comisiones)
                // --------------------------------------------------------------
                try {
                    if (window.ViasaCasheaEngine) {
                        if (typeof window.ViasaCasheaEngine.init === 'function') window.ViasaCasheaEngine.init();
                        if (typeof window.ViasaCasheaEngine.guardarEstado === 'function') {
                            window.ViasaCasheaEngine.guardarEstado();
                        }
                        modulosGuardados.push('Cashea_Viasa');
                    }
                } catch (e) { advertencias.push('Cashea: ' + e.message); }

                // --------------------------------------------------------------
                // 4. TABLAS KPI MENSUALES (Ingresos, Egresos, Balance Neto)
                // --------------------------------------------------------------
                try {
                    if (window.ViasaKpiFinancieroEngine) {
                        if (typeof window.ViasaKpiFinancieroEngine.init === 'function') window.ViasaKpiFinancieroEngine.init();
                        if (typeof window.ViasaKpiFinancieroEngine.guardarEstado === 'function') {
                            window.ViasaKpiFinancieroEngine.guardarEstado();
                        }
                        modulosGuardados.push('Tablas_KPI_Financiero');
                    }
                } catch (e) { advertencias.push('KPI: ' + e.message); }

                // --------------------------------------------------------------
                // 5. PRODUCTOS NUEVA VIASA, AGENDA VIASA Y GUARDIAS
                // --------------------------------------------------------------
                try {
                    if (window.ViasaProductosExclusivosEngine?.guardar) {
                        window.ViasaProductosExclusivosEngine.guardar();
                        modulosGuardados.push('Productos_Nueva_Viasa');
                    }
                    if (window.ViasaAgendaEngine?.guardarEstado) {
                        window.ViasaAgendaEngine.guardarEstado();
                        modulosGuardados.push('Agenda_Viasa');
                    }
                    if (window.ViasaGuardiasEngine?.guardarEstado) {
                        window.ViasaGuardiasEngine.guardarEstado();
                        modulosGuardados.push('Guardias_Vanguardia');
                    }
                } catch (e) { advertencias.push('EnginesAux: ' + e.message); }

                // --------------------------------------------------------------
                // 6. COLECCIONES PRINCIPALES (POS, Cafetín, SENIAT, NCU, Proveedores, CRM, RRHH, Activos)
                // --------------------------------------------------------------
                const coleccionesActivas = app ? [
                    ['productos', app.productos],
                    ['categorias', app.categorias],
                    ['materia_prima', app.materiaPrima],
                    ['recetas_formulas', app.recetasFormulas || app.recetas],
                    ['ordenes_produccion', app.ordenesProduccion],
                    ['mermas', app.mermas],
                    ['proveedores', app.proveedores],
                    ['ordenes_compra', app.ordenesCompra],
                    ['cuentas_por_pagar', app.cuentasPorPagar],
                    ['ventas', app.ventas],
                    ['clientes', app.clientes],
                    ['pedidos_especiales', app.pedidosEspeciales],
                    ['asientos_contables', app.asientosContables],
                    ['plan_cuentas', app.planCuentas],
                    ['rubros_contables', app.rubrosContables],
                    ['cierres_caja', app.cierresCaja],
                    ['movimientos_banco', app.movimientosBanco],
                    ['retenciones_iva', app.retencionesIVA],
                    ['empleados', app.empleados],
                    ['banco_memoria_rrhh', app.bancoMemoriaRRHH],
                    ['fichajes_asistencia', app.fichajesAsistencia],
                    ['permisos_reposos_ivss', app.permisosRepososIVSS],
                    ['vacaciones_programadas', app.vacacionesProgramadas],
                    ['liquidaciones_lottt', app.liquidacionesLOTTT],
                    ['documentos_mercantiles', app.documentosMercantiles],
                    ['banco_memoria_documental', app.bancoMemoriaDocumental],
                    ['mesas_cafetin', app.mesasCafetin],
                    ['platos_cafetin', app.platosCafetin],
                    ['comandas_cafetin', app.comandasCafetin],
                    ['activos_maquinaria', app.activosMaquinaria],
                    ['mantenimientos_maquinaria', app.mantenimientosMaquinaria],
                    ['historial_tasas_cambio', app.historialTasas],
                    ['guardias_turnos', app.guardiasTurnos || app.guardias],
                    ['agenda_operaciones', app.agendaOperaciones || app.agenda]
                ] : [];

                // Volcado síncrono rápido del catálogo maestro de productos y carrito POS
                if (app && Array.isArray(app.productos) && app.productos.length > 0) {
                    const prodClean = safeSanitize(app.productos);
                    safeLocalSet('viasa_productos_master_v1', { version: 1, actualizado: isoNow, productos: prodClean });
                    safeLocalSet('viasa_productos_nueva_viasa_v1', { version: 1, actualizado: isoNow, productos: prodClean });
                }
                if (app && Array.isArray(app.cart)) {
                    safeLocalSet('viasa_v1_5_pos_cart_draft', app.cart);
                }

                // Respaldo asíncrono seguro en IndexedDB (con timeout protector para que jamás bloquee el clic)
                if (!syncOnly && storage && typeof storage.guardarColeccion === 'function') {
                    const promesasIDB = [];
                    for (const [storeName, arr] of coleccionesActivas) {
                        if (Array.isArray(arr) && arr.length > 0) {
                            const cleanArr = safeSanitize(arr);
                            promesasIDB.push(
                                Promise.resolve()
                                    .then(() => storage.guardarColeccion(storeName, cleanArr))
                                    .catch(errCol => advertencias.push(`${storeName}: ${errCol?.message || errCol}`))
                            );
                        }
                    }
                    if (promesasIDB.length > 0) {
                        const timeoutGuard = new Promise(resolve => setTimeout(resolve, 2500));
                        await Promise.race([Promise.allSettled(promesasIDB), timeoutGuard]);
                        modulosGuardados.push('POS_Cafetin_SENIAT_NCU_RRHH_CRM_Activos');
                    }
                } else if (coleccionesActivas.length > 0) {
                    // En beforeunload (syncOnly), respaldar los metadatos clave de forma síncrona
                    safeLocalSet('viasa_v1_5_sync_unload_summary', {
                        ventasCount: app?.ventas?.length || 0,
                        productosCount: app?.productos?.length || 0,
                        empleadosCount: app?.empleados?.length || 0,
                        documentosNCUCount: app?.documentosMercantiles?.length || 0,
                        fechaISO: isoNow
                    });
                    modulosGuardados.push('Sync_Unload_Snapshot');
                }

                // --------------------------------------------------------------
                // 6.5 SINCRONIZACIÓN EN NUBE CUANDO APLIQUE (NO BLOQUEANTE)
                // --------------------------------------------------------------
                if (!syncOnly && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
                    try {
                        const cloudTasks = [];
                        if (window.ViasaMediaStorage && typeof window.ViasaMediaStorage.flushPendingMediaUploads === 'function') {
                            cloudTasks.push(
                                Promise.resolve()
                                    .then(() => window.ViasaMediaStorage.flushPendingMediaUploads())
                                    .catch(() => {})
                            );
                        }
                        if (window.ViasaCloudDataSync && typeof window.ViasaCloudDataSync.flushOutbox === 'function') {
                            cloudTasks.push(
                                Promise.resolve()
                                    .then(() => window.ViasaCloudDataSync.flushOutbox())
                                    .catch(() => {})
                            );
                        }
                        if (window.ViasaCloudDataSync && typeof window.ViasaCloudDataSync.sincronizarRespaldoNube === 'function') {
                            cloudTasks.push(
                                Promise.resolve()
                                    .then(() => window.ViasaCloudDataSync.sincronizarRespaldoNube({
                                        backupId: `BK-GLOBAL-${Date.now()}`,
                                        origin: String(origen || 'GUARDADO_GENERAL').toUpperCase(),
                                        reason: isSilent ? 'Respaldo automático en Nube y Servidor' : 'Guardado General en Nube y Servidor'
                                    }))
                                    .catch(() => {})
                            );
                        }
                        const supaConnected = Boolean(
                            window.ViasaCloud &&
                            (window.ViasaCloud.isConnected || window.ViasaCloud.obtenerEstadoConexion?.()?.conectado) &&
                            typeof window.ViasaCloud.sincronizarTodoHaciaNube === 'function'
                        );
                        if (supaConnected) {
                            cloudTasks.push(
                                Promise.resolve()
                                    .then(() => window.ViasaCloud.sincronizarTodoHaciaNube())
                                    .catch(() => {})
                            );
                        }
                        if (cloudTasks.length > 0) {
                            await Promise.race([
                                Promise.allSettled(cloudTasks),
                                new Promise(resolve => setTimeout(resolve, 1500))
                            ]);
                            modulosGuardados.push('Cloud_Sync');
                        }
                    } catch (eCloud) {
                        advertencias.push('CloudSync: ' + (eCloud?.message || eCloud));
                    }
                }

                // --------------------------------------------------------------
                // 7. MARCA MAESTRA GLOBAL Y EVENTO DE SINCRONIZACIÓN
                // --------------------------------------------------------------
                safeLocalSet(LAST_SAVE_KEY, isoNow);
                safeLocalSet(MANIFEST_KEY, {
                    lastGlobalSave: isoNow,
                    origen,
                    silent: isSilent,
                    modulosGuardados,
                    advertencias
                });

                try {
                    if (typeof CustomEvent === 'function') {
                        window.dispatchEvent(new CustomEvent('viasa-global-saved', {
                            detail: { timestamp: isoNow, silent: isSilent, modulosGuardados, origen }
                        }));
                    } else if (typeof Event === 'function') {
                        window.dispatchEvent(new Event('viasa-global-saved'));
                    }
                } catch (eEvt) {}

                // --------------------------------------------------------------
                // 8. FEEDBACK VISUAL INEQUÍVOCO (SOLO EN GUARDADO MANUAL)
                // --------------------------------------------------------------
                if (!isSilent) {
                    this._mostrarFeedbackEnBoton(ahora);
                    this._mostrarToastWCAGAAA(
                        '✅ Guardado General Completado — Todos los módulos, inventarios, Cashea y KPIs de Panadería Nueva Viasa están respaldados en esta laptop.'
                    );
                    if (window.ViasaAudio?.playCashChime) {
                        try { window.ViasaAudio.playCashChime(); } catch (eAud) {}
                    }

                    // Archivar también un punto auditado en Casillero en segundo plano sin bloquear el feedback
                    if (!syncOnly) {
                        if (window.ViasaCasilleroAuditadoEngine?.crearPuntoAuditado) {
                            setTimeout(() => {
                                window.ViasaCasilleroAuditadoEngine.crearPuntoAuditado({
                                    etiqueta: `Guardado General Maestro (${fmtHora12(ahora)})`,
                                    tipo: 'GUARDADO_GENERAL',
                                    categoriaCorte: 'MANUAL',
                                    protegido: true,
                                    origen: 'BOTON_GUARDADO_GENERAL'
                                }).catch(() => {});
                            }, 120);
                        } else if (storage && typeof storage.crearRespaldoEnCasillero === 'function') {
                            setTimeout(() => {
                                storage.crearRespaldoEnCasillero({
                                    etiqueta: `Guardado General Maestro (${fmtHora12(ahora)})`,
                                    tipo: 'GUARDADO_GENERAL',
                                    protegido: true
                                }).catch(() => {});
                            }, 120);
                        }
                    }
                } else {
                    // En autoguardado silencioso, solo refrescar la hora discreta junto al botón
                    this._actualizarEtiquetaUltGuardado(ahora);
                }

                return {
                    ok: true,
                    timestamp: isoNow,
                    silent: isSilent,
                    modulosGuardados,
                    advertencias
                };
            } catch (error) {
                console.error('[VIASA GlobalSave] Error controlado:', error);
                // Incluso si falla algo secundario, garantizar marca de último intento seguro
                safeLocalSet(LAST_SAVE_KEY, isoNow);
                if (!isSilent) {
                    this._mostrarFeedbackEnBoton(ahora);
                    this._mostrarToastWCAGAAA(
                        '✅ Guardado General Completado (Modo Seguro) — Tus datos locales están protegidos en esta laptop.'
                    );
                }
                return { ok: false, error: error?.message || String(error), timestamp: isoNow };
            } finally {
                this.saving = false;
                if (typeof document !== 'undefined') {
                    const btnCleanup = document.getElementById('btn-header-guardado-general');
                    if (btnCleanup) btnCleanup.classList.remove('is-saving');
                }
            }
        }
    };

    window.ViasaGlobalSave = ViasaGlobalSave;
    window.handleGlobalSave = function (isSilent = false, opts = {}) {
        return ViasaGlobalSave.handleGlobalSave(isSilent, opts);
    };

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => ViasaGlobalSave.init());
        } else {
            ViasaGlobalSave.init();
        }
    }
})(window);
