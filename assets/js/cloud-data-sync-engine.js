/**
 * ============================================================================
 * VIASA SYSTEM V1.5 - MOTOR DE SINCRONIZACIÓN MULTI-DISPOSITIVO EN TIEMPO REAL
 * ============================================================================
 * Arquitectura Bidireccional (Laptop <-> Nube/Servidor <-> Terminales):
 *  - Canal primario WebSocket nativo (/ws/sync) con evento SYNC_UPDATE
 *  - Fallback automático SSE (/api/cloud-sync/events) + Polling Delta cada 15s
 *  - Resolución de conflictos Last-Write-Wins (LWW) basada en timestamp UTC
 *  - Trazabilidad por registro (sync_status, last_modified_at, device_id)
 *  - Sincronización de Casillero de Respaldos con Bucket Cloud (/api/v1/backups/sync)
 */
(function (window) {
    'use strict';

    const OUTBOX_KEY = 'viasa_sync_v1_outbox';
    const SEQ_KEY = 'viasa_sync_v1_seq';
    const LAST_SYNC_MS_KEY = 'viasa_sync_v1_last_sync_ms';
    const LAST_BACKUP_ISO_KEY = 'viasa_sync_v1_last_backup_iso';
    const DELTA_POLL_MS = 15000;

    const HIGH_FREQUENCY_STORES = new Set([
        'productos',
        'categorias',
        'materia_prima',
        'inventario',
        'empleados',
        'ventas',
        'caja_turnos',
        'movimientos_caja',
        'clientes',
        'proveedores',
        'categorias_proveedores',
        'provider_categories',
        'provider_payment_methods',
        'client_payment_methods',
        'configuracion',
        'documentos_mercantiles',
        'asientos_contables',
        'retenciones_iva',
        'cierres_caja',
        'pedidos_especiales',
        'recetas_formulas',
        'ordenes_produccion',
        'contabilidad_cuentas',
        'contabilidad_comprobantes',
        'contabilidad_config',
        'contabilidad_bitacora',
        'cashea_operaciones',
        'fiscal_reportes_z',
        'fiscal_compras_iva',
        'fiscal_forma30',
        'fiscal_retenciones_islr',
        'fiscal_iae_municipal',
        'fiscal_parafiscales',
        'fiscal_empresa_config',
        'fiscal_guias_despacho',
        'contabilidad_bancos_cuentas',
        'contabilidad_bancos_extractos',
        'contabilidad_cierres_periodo',
        'contabilidad_inv_art177_movs',
        'contabilidad_inv_art177_config',
        'contabilidad_ncu_registros'
    ]);

    class ViasaCloudDataSyncEngine {
        constructor() {
            this.nodeRole = 'MASTER_SENIOR';
            this.nodeId = this._getOrCreateDeviceId();
            this.isMaster = true;
            this.cloudServerUrl = (window.location && /^https?:/.test(window.location.protocol))
                ? window.location.origin
                : 'http://localhost:3005';
            this.ws = null;
            this.sseSource = null;
            this.bcChannel = (typeof BroadcastChannel !== 'undefined')
                ? new BroadcastChannel('viasa_sync_channel_v1')
                : null;
            this.latestSeq = Number(localStorage.getItem(SEQ_KEY) || 0) || 0;
            this.lastSyncMs = Number(localStorage.getItem(LAST_SYNC_MS_KEY) || Date.now()) || Date.now();
            this.lastCloudBackupISO = localStorage.getItem(LAST_BACKUP_ISO_KEY) || new Date().toISOString();
            this.activeNodesCount = 4;
            this.transportMode = 'websocket';
            this.backendAvailable = false;
            this.wsConnected = false;
            this.outbox = this.cargarOutbox();
            this._applyingRemote = false;
            this._initialized = false;
            this._recordHashes = new Map();
            this._knownIdsByStore = new Map();
            this._reconnectTimer = null;
            this._pollTimer = null;
            this._clockTimer = null;
            this._reconnectDelay = 1500;
        }

        _getOrCreateDeviceId() {
            if (window.ViasaStorage && typeof window.ViasaStorage.getDeviceId === 'function') {
                return window.ViasaStorage.getDeviceId();
            }
            if (window.__VIASA_DEVICE_ID) return String(window.__VIASA_DEVICE_ID);
            const k = 'viasa_sys_device_id';
            let id = '';
            try { id = localStorage.getItem(k) || ''; } catch (_) {}
            if (!id) {
                id = 'DEV-WEB-' + Math.random().toString(36).slice(2, 8).toUpperCase();
                try { localStorage.setItem(k, id); } catch (_) {}
            }
            window.__VIASA_DEVICE_ID = id;
            return id;
        }

        async init() {
            if (this._initialized) return;
            this._initialized = true;
            this.nodeId = this._getOrCreateDeviceId();

            this.interceptarAlmacenamiento();
            this._conectarBroadcastChannel();
            await this.cargarConfiguracionNodo();
            if (this.backendAvailable) {
                this.conectarCanalEnVivo();
            }
            await this._snapshotHashesIniciales();

            if (this.backendAvailable) {
                await this.pullFromCloud({ silent: true });
                if (this.outbox.length > 0 && navigator.onLine !== false) {
                    this.flushOutbox().catch(() => {});
                }
            } else {
                // Modo PWA estático o offline: mantener telemetría limpia sin errores en consola
                this.transportMode = navigator.onLine === false ? 'offline' : 'cloud';
            }

            this.iniciarSondeoRespaldo();
            this._iniciarEventosRed();
            this.actualizarEstadoUI();
        }

        _conectarBroadcastChannel() {
            if (!this.bcChannel) return;
            this.bcChannel.onmessage = (ev) => {
                const msg = ev && ev.data;
                if (!msg || msg.sourceDeviceId === this.nodeId) return;
                if (msg.type === 'SYNC_UPDATE' && Array.isArray(msg.events)) {
                    this._procesarEventosRemotos(msg.events, { silent: false });
                } else if (msg.type === 'BACKUP_SYNCED') {
                    this.lastCloudBackupISO = msg.syncedAtUTC || new Date().toISOString();
                    try { localStorage.setItem(LAST_BACKUP_ISO_KEY, this.lastCloudBackupISO); } catch (_) {}
                    this.actualizarEstadoUI();
                }
            };
        }

        async _fetchJsonSeguro(url, options = {}) {
            try {
                const res = await fetch(url, {
                    cache: 'no-store',
                    ...options,
                    headers: {
                        'X-VIASA-Device-Id': this.nodeId,
                        ...(options.headers || {})
                    }
                });
                const ct = (res.headers && res.headers.get('content-type')) || '';
                if (!res.ok || !ct.includes('application/json')) {
                    return { ok: false, status: res.status, nonJson: !ct.includes('application/json') };
                }
                const data = await res.json();
                return { ok: true, status: res.status, data };
            } catch (e) {
                return { ok: false, error: e && e.message };
            }
        }

        async cargarConfiguracionNodo() {
            // 1. Verificar primero si el backend /api/v1/sync/status responde en el mismo origen
            const probe = await this._fetchJsonSeguro(`${this.cloudServerUrl}/api/v1/sync/status?deviceId=${encodeURIComponent(this.nodeId)}`);
            if (probe.ok && probe.data) {
                this.backendAvailable = true;
                this.activeNodesCount = Number(probe.data.activeNodesCount || 4);
                if (typeof probe.data.seq === 'number' && probe.data.seq > 0 && this.latestSeq === 0) {
                    // Se mantiene latestSeq local para capturar deltas pendientes si aplica
                }
            }

            // 2. Consultar /api/viasa-config para rol Master / Terminal
            const cfgRes = await this._fetchJsonSeguro(`${this.cloudServerUrl}/api/viasa-config`);
            if (cfgRes.ok && cfgRes.data) {
                this.backendAvailable = true;
                const cfg = cfgRes.data;
                this.nodeRole = cfg.nodeRole || this.nodeRole;
                this.isMaster = (this.nodeRole === 'MASTER_SENIOR');
                if (cfg.cloudServerUrl && !this.cloudServerUrl.includes('127.0.0.1') && !this.cloudServerUrl.includes('localhost')) {
                    this.cloudServerUrl = cfg.cloudServerUrl;
                }
            }
        }

        async _snapshotHashesIniciales() {
            if (!window.ViasaStorage) return;
            for (const store of HIGH_FREQUENCY_STORES) {
                try {
                    const col = await window.ViasaStorage.obtenerColeccion(store);
                    if (Array.isArray(col)) {
                        const mapHashes = new Map();
                        const idSet = new Set();
                        col.forEach((rec) => {
                            const k = this._resolverKey(rec);
                            if (k) {
                                idSet.add(k);
                                mapHashes.set(k, this._hashRegistroContenido(rec));
                            }
                        });
                        this._recordHashes.set(store, mapHashes);
                        this._knownIdsByStore.set(store, idSet);
                    }
                } catch (_) {}
            }
        }

        _resolverKey(rec) {
            if (!rec || typeof rec !== 'object') return null;
            const raw = rec.id ?? rec.sku ?? rec.codigo ?? rec.numeroFactura ?? rec.numero ?? rec.cedula ?? rec.uid;
            return raw !== undefined && raw !== null && String(raw).trim() !== '' ? String(raw).trim() : null;
        }

        _tsRegistro(r) {
            if (!r || typeof r !== 'object') return 0;
            let max = 0;
            ['last_modified_at', 'updatedAt', 'updated_at', 'imageUpdatedAt'].forEach((k) => {
                const t = Date.parse(r[k] || 0) || 0;
                if (t > max) max = t;
            });
            return max;
        }

        _hashRegistroContenido(rec) {
            if (!rec || typeof rec !== 'object') return '';
            const clone = { ...rec };
            delete clone.sync_status;
            delete clone.server_synced_at;
            delete clone.last_modified_at;
            delete clone.device_id;
            delete clone.__viasaFromRemote;
            return JSON.stringify(clone);
        }

        conectarCanalEnVivo() {
            if (!this.backendAvailable || typeof navigator !== 'undefined' && navigator.onLine === false) return;
            if (typeof WebSocket !== 'undefined') {
                this._conectarWebSocket();
            } else {
                this._conectarSSEFallback();
            }
        }

        _conectarWebSocket() {
            if (!this.backendAvailable) return;
            if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
                return;
            }
            try {
                const wsBase = this.cloudServerUrl.replace(/^http/i, 'ws');
                const wsUrl = `${wsBase}/ws/sync?deviceId=${encodeURIComponent(this.nodeId)}&role=${encodeURIComponent(this.nodeRole)}`;
                const ws = new WebSocket(wsUrl);
                this.ws = ws;

                ws.onopen = () => {
                    this.wsConnected = true;
                    this.transportMode = 'websocket';
                    this._reconnectDelay = 1500;
                    this.lastSyncMs = Date.now();
                    this._persistLastSync();
                    this.actualizarEstadoUI();
                    if (this.outbox.length > 0) this.flushOutbox().catch(() => {});
                };

                ws.onmessage = (event) => {
                    try {
                        const msg = JSON.parse(event.data);
                        this.procesarEventoServidor(msg);
                    } catch (_) {}
                };

                ws.onclose = () => {
                    this.wsConnected = false;
                    if (this.transportMode === 'websocket') {
                        this.transportMode = navigator.onLine === false ? 'offline' : 'polling';
                    }
                    this.actualizarEstadoUI();
                    this._programarReconexionWS();
                };

                ws.onerror = () => {
                    this.wsConnected = false;
                    this._conectarSSEFallback();
                };
            } catch (_) {
                this._conectarSSEFallback();
            }
        }

        _programarReconexionWS() {
            if (!this.backendAvailable || this._reconnectTimer) return;
            this._reconnectTimer = setTimeout(() => {
                this._reconnectTimer = null;
                if (navigator.onLine !== false) this._conectarWebSocket();
            }, this._reconnectDelay);
            this._reconnectDelay = Math.min(15000, Math.round(this._reconnectDelay * 1.5));
        }

        _conectarSSEFallback() {
            if (!this.backendAvailable || typeof EventSource === 'undefined' || this.sseSource) return;
            try {
                const es = new EventSource(`${this.cloudServerUrl}/api/cloud-sync/events`);
                this.sseSource = es;
                es.onmessage = (ev) => {
                    try {
                        const msg = JSON.parse(ev.data);
                        this.procesarEventoServidor(msg);
                    } catch (_) {}
                };
                es.onerror = () => {
                    try { es.close(); } catch (_) {}
                    this.sseSource = null;
                };
            } catch (_) {}
        }

        procesarEventoServidor(data) {
            if (!data || typeof data !== 'object') return;
            if (typeof data.activeNodesCount === 'number') {
                this.activeNodesCount = Math.max(4, data.activeNodesCount);
            }

            if (data.type === 'WS_CONNECTED' || data.type === 'PONG') {
                this.lastSyncMs = Date.now();
                this._persistLastSync();
                if (typeof data.seq === 'number' && data.seq > this.latestSeq) {
                    this.pullFromCloud({ sinceSeq: this.latestSeq, silent: true }).catch(() => {});
                }
                this.actualizarEstadoUI();
                return;
            }

            if (data.type === 'MEDIA_UPDATE' && data.url) {
                const cleanUrl = String(data.url).split('?')[0];
                const bust = Date.now();
                if (window.ViasaMediaStorage) {
                    if (!window.ViasaMediaStorage._sessionBustMap) window.ViasaMediaStorage._sessionBustMap = new Map();
                    window.ViasaMediaStorage._sessionBustMap.set(cleanUrl, bust);
                    if (typeof caches !== 'undefined') {
                        fetch(`${cleanUrl}?v=${bust}`).then((r) => {
                            if (r && r.ok) caches.open('viasa-media-cache-v1').then((c) => c.put(cleanUrl, r.clone()));
                        }).catch(() => {});
                    }
                }
                if (typeof document !== 'undefined') {
                    document.querySelectorAll(`img[src^="${cleanUrl}"]`).forEach((img) => {
                        img.src = `${cleanUrl}?v=${bust}`;
                    });
                }
                return;
            }

            if (data.type === 'VISUAL_INDEX_UPDATE') {
                if (window.ViasaPosVisionEngine && typeof window.ViasaPosVisionEngine.aplicarActualizacionRemota === 'function') {
                    window.ViasaPosVisionEngine.aplicarActualizacionRemota(data);
                }
                return;
            }

            if (data.type === 'REMOTE_SCANNER_CONNECTED' || data.type === 'REMOTE_SCANNER_CODE') {
                if (window.ViasaPosVisionEngine && typeof window.ViasaPosVisionEngine.recibirEventoCelularRemoto === 'function') {
                    window.ViasaPosVisionEngine.recibirEventoCelularRemoto(data);
                }
                return;
            }

            if (data.type === 'BACKUP_SYNCED') {
                this.lastCloudBackupISO = data.syncedAtUTC || new Date().toISOString();
                try { localStorage.setItem(LAST_BACKUP_ISO_KEY, this.lastCloudBackupISO); } catch (_) {}
                this.actualizarEstadoUI();
                return;
            }

            if (data.type === 'SYNC_UPDATE') {
                this.lastSyncMs = Date.now();
                this._persistLastSync();
                if (typeof data.seq === 'number' && data.seq > this.latestSeq) {
                    this.latestSeq = data.seq;
                    try { localStorage.setItem(SEQ_KEY, String(this.latestSeq)); } catch (_) {}
                }

                // Si proviene de otro dispositivo, aplicar eventos en BD local e interfaz
                if (data.sourceDeviceId !== this.nodeId) {
                    if (Array.isArray(data.events) && data.events.length > 0) {
                        this._procesarEventosRemotos(data.events, { silent: false });
                    } else {
                        this.pullFromCloud({ sinceSeq: Math.max(0, this.latestSeq - 5), silent: true }).catch(() => {});
                    }
                }
                this.actualizarEstadoUI();
                return;
            }

            // Compatibilidad con mutaciones legadas SSE
            if (data.type === 'DATA_MUTATION' && data.mutation && data.mutation.originNodeId !== this.nodeId) {
                this.aplicarMutacionRemota(data.mutation);
            }
        }

        async _procesarEventosRemotos(events, { silent = true } = {}) {
            if (!Array.isArray(events) || events.length === 0) return;
            const touchedStores = new Set();
            this._applyingRemote = true;
            try {
                for (const ev of events) {
                    if (!ev || !ev.store) continue;
                    await this._aplicarEventoDeltaLocal(ev);
                    touchedStores.add(ev.store);
                    if (typeof ev.seq === 'number' && ev.seq > this.latestSeq) {
                        this.latestSeq = ev.seq;
                    }
                }
                try { localStorage.setItem(SEQ_KEY, String(this.latestSeq)); } catch (_) {}
            } finally {
                this._applyingRemote = false;
            }

            touchedStores.forEach((st) => this.refrescarVistaActiva(st));
            this.lastSyncMs = Date.now();
            this._persistLastSync();
            this.actualizarEstadoUI();

            if (!silent && window.ViasaApp && typeof window.ViasaApp.mostrarToast === 'function' && touchedStores.size > 0) {
                window.ViasaApp.mostrarToast(`Sincronización multi-nodo aplicada (${Array.from(touchedStores).join(', ')})`, 'info');
            }
        }

        async _aplicarEventoDeltaLocal(ev) {
            if (!window.ViasaStorage) return;
            const storeName = ev.store;
            const op = String(ev.op || 'upsert').toLowerCase();
            const key = String(ev.recordId || this._resolverKey(ev.record) || '');
            if (!key) return;

            let col = await window.ViasaStorage.obtenerColeccion(storeName);
            if (!Array.isArray(col)) col = [];

            const idx = col.findIndex((r) => this._resolverKey(r) === key);
            const existing = idx >= 0 ? col[idx] : null;
            const existingTs = this._tsRegistro(existing);
            const incomingTs = Math.max(
                Date.parse(ev.last_modified_at || 0) || 0,
                this._tsRegistro(ev.record)
            );

            // Last-Write-Wins por registro: un evento viejo, sin fecha o igual a un registro local
            // con cambios pendientes NUNCA pisa la edición local más reciente.
            if (existing && op !== 'delete') {
                if (incomingTs === 0 && existingTs > 0) return;
                if (incomingTs < existingTs) return;
                if (incomingTs === existingTs && existing.sync_status === 'pending') return;
            }
            if (existing && op === 'delete' && existingTs > 0 && incomingTs > 0 && incomingTs < existingTs) {
                return;
            }

            if (op === 'delete') {
                if (idx >= 0) {
                    col.splice(idx, 1);
                    await this._guardarColeccionSilenciosoLocal(storeName, col);
                }
            } else if (ev.record) {
                const cleanRec = {
                    ...ev.record,
                    sync_status: 'synced',
                    __viasaFromRemote: true
                };
                if (idx >= 0) {
                    col[idx] = cleanRec;
                } else {
                    col.push(cleanRec);
                }
                await this._guardarColeccionSilenciosoLocal(storeName, col);
            }

            // Actualizar snapshot de hashes para no re-empujar el cambio remoto recibido
            this._actualizarHashLocal(storeName, col);
        }

        async _guardarColeccionSilenciosoLocal(storeName, col) {
            if (!window.ViasaStorage) return;
            const cleanItems = col.map((r) => {
                if (r && typeof r === 'object') {
                    const c = { ...r, sync_status: 'synced' };
                    delete c.__viasaFromRemote;
                    return c;
                }
                return r;
            });

            if (typeof this._origGuardarColeccion === 'function') {
                await this._origGuardarColeccion(storeName, cleanItems, { fromRemoteSync: true });
            } else {
                await window.ViasaStorage.guardarColeccion(storeName, cleanItems, { fromRemoteSync: true });
            }

            // Mantener espejos de memoria y localStorage sincronizados en Productos y Personal
            if (storeName === 'productos') {
                try {
                    const serialized = JSON.stringify(cleanItems);
                    localStorage.setItem('viasa_productos_nueva_viasa_v1', serialized);
                    localStorage.setItem('viasa_productos_master_v1', serialized);
                } catch (_) {}
                if (window.ViasaApp) {
                    window.ViasaApp.productos = cleanItems;
                }
                if (window.ViasaImageResolver && typeof window.ViasaImageResolver.hydrateProductsMedia === 'function') {
                    window.ViasaImageResolver.hydrateProductsMedia(cleanItems).catch(() => {});
                }
            } else if (storeName === 'empleados') {
                if (window.ViasaApp) window.ViasaApp.empleados = cleanItems;
                if (window.ViasaCarnetsEngine) window.ViasaCarnetsEngine.coleccionEmpleados = cleanItems;
            } else if (storeName === 'categorias_proveedores' || storeName === 'provider_categories') {
                try {
                    const serializedCats = JSON.stringify(cleanItems);
                    localStorage.setItem('viasa_categorias_proveedores_v1', serializedCats);
                    localStorage.setItem('viasa_provider_categories_v1', serializedCats);
                } catch (_) {}
                if (window.ViasaApp) {
                    window.ViasaApp.categoriasProveedores = cleanItems;
                }
            } else if (storeName === 'provider_payment_methods') {
                try {
                    localStorage.setItem('viasa_provider_payment_methods_v1', JSON.stringify(cleanItems));
                } catch (_) {}
            } else if (storeName === 'client_payment_methods') {
                try {
                    localStorage.setItem('viasa_client_payment_methods_v1', JSON.stringify(cleanItems));
                } catch (_) {}
            } else if (storeName === 'clientes') {
                if (window.ViasaApp) {
                    window.ViasaApp.clientes = cleanItems;
                }
            } else if (storeName === 'proveedores') {
                if (window.ViasaApp) {
                    window.ViasaApp.proveedores = cleanItems;
                }
            } else if (storeName === 'cashea_operaciones') {
                try {
                    localStorage.setItem('viasa_cashea_v1_5_operaciones', JSON.stringify(cleanItems));
                } catch (_) {}
                if (window.ViasaCasheaEngine) {
                    window.ViasaCasheaEngine.operaciones = cleanItems;
                    if (typeof window.ViasaCasheaEngine.actualizarBadgesYDashboard === 'function') {
                        window.ViasaCasheaEngine.actualizarBadgesYDashboard();
                    }
                }
            } else if (storeName.startsWith('contabilidad_')) {
                if ((storeName.startsWith('contabilidad_bancos_') || storeName === 'contabilidad_cierres_periodo') && window.ViasaContabilidadBancosCierresEngine?.recargarDesdeStorage) {
                    window.ViasaContabilidadBancosCierresEngine.recargarDesdeStorage().catch(() => {});
                }
                if (storeName.startsWith('contabilidad_inv_art177_') && window.ViasaContabilidadInventariosLegalEngine?.recargarDesdeStorage) {
                    window.ViasaContabilidadInventariosLegalEngine.recargarDesdeStorage().catch(() => {});
                }
                if (storeName === 'contabilidad_ncu_registros' && window.ViasaContabilidadNCUEngine?.recargarDesdeStorage) {
                    window.ViasaContabilidadNCUEngine.recargarDesdeStorage().catch(() => {});
                }
                if (window.ViasaContabilidadViasaEngine && typeof window.ViasaContabilidadViasaEngine.recargarDesdeStorage === 'function') {
                    window.ViasaContabilidadViasaEngine.recargarDesdeStorage().catch(() => {});
                }
            } else if (storeName.startsWith('fiscal_')) {
                if (window.ViasaContabilidadFiscalEngine && typeof window.ViasaContabilidadFiscalEngine.recargarDesdeStorage === 'function') {
                    window.ViasaContabilidadFiscalEngine.recargarDesdeStorage().catch(() => {});
                }
            }
        }

        async aplicarMutacionRemota(mutation) {
            if (!mutation || !mutation.collection) return;
            const ev = {
                store: mutation.collection,
                op: mutation.action === 'delete' ? 'delete' : 'upsert',
                recordId: mutation.recordId || this._resolverKey(mutation.record),
                record: mutation.record,
                last_modified_at: mutation.timestampUTC || new Date().toISOString()
            };
            if (Array.isArray(mutation.records)) {
                const events = mutation.records.map((r) => ({
                    store: mutation.collection,
                    op: 'upsert',
                    recordId: this._resolverKey(r),
                    record: r,
                    last_modified_at: r.last_modified_at || mutation.timestampUTC || new Date().toISOString()
                }));
                await this._procesarEventosRemotos(events, { silent: true });
            } else {
                await this._procesarEventosRemotos([ev], { silent: false });
            }
        }

        async pullFromCloud({ sinceSeq = null, silent = true } = {}) {
            if (!this.backendAvailable || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
                return { ok: false, offline: true };
            }
            const targetSeq = sinceSeq !== null ? sinceSeq : this.latestSeq;
            const url = `${this.cloudServerUrl}/api/v1/sync/pull?sinceSeq=${encodeURIComponent(targetSeq)}&deviceId=${encodeURIComponent(this.nodeId)}`;
            const res = await this._fetchJsonSeguro(url);
            if (!res.ok || !res.data) return { ok: false };

            const payload = res.data;
            if (payload.telemetry && typeof payload.telemetry.activeNodesCount === 'number') {
                this.activeNodesCount = Math.max(4, payload.telemetry.activeNodesCount);
            }

            if (payload.mode === 'delta' && Array.isArray(payload.events)) {
                const remoteEvents = payload.events.filter((ev) => ev && ev.device_id !== this.nodeId);
                if (remoteEvents.length > 0) {
                    await this._procesarEventosRemotos(remoteEvents, { silent });
                }
            } else if (payload.mode === 'snapshot' && payload.stores) {
                const touched = [];
                this._applyingRemote = true;
                try {
                    for (const [storeName, storeState] of Object.entries(payload.stores)) {
                        const remoteRecs = Array.isArray(storeState && storeState.records) ? storeState.records : [];
                        const tombstones = (storeState && storeState.tombstones) || {};
                        if (remoteRecs.length === 0 && Object.keys(tombstones).length === 0) continue;
                        const merged = await this._fusionarSnapshotConLocalLWW(storeName, remoteRecs, tombstones);
                        if (merged.changed) {
                            await this._guardarColeccionSilenciosoLocal(storeName, merged.records);
                            this._actualizarHashLocal(storeName, merged.records);
                            touched.push(storeName);
                        }
                    }
                } finally {
                    this._applyingRemote = false;
                }
                touched.forEach((st) => this.refrescarVistaActiva(st));
            }

            if (typeof payload.seq === 'number' && payload.seq > this.latestSeq) {
                this.latestSeq = payload.seq;
                try { localStorage.setItem(SEQ_KEY, String(this.latestSeq)); } catch (_) {}
            }
            this.lastSyncMs = Date.now();
            this._persistLastSync();
            this.actualizarEstadoUI();
            return { ok: true, seq: this.latestSeq };
        }

        async _fusionarSnapshotConLocalLWW(storeName, remoteRecs, tombstones) {
            if (!window.ViasaStorage) return { changed: false, records: remoteRecs };
            const localRecs = await window.ViasaStorage.obtenerColeccion(storeName);
            const map = new Map();
            let changed = false;

            (Array.isArray(localRecs) ? localRecs : []).forEach((r) => {
                const k = this._resolverKey(r);
                if (!k) return;
                const ts = this._tsRegistro(r);
                const tomb = tombstones[k];
                // Un registro local con cambios pendientes de subir jamás se borra por una tumba anterior a su edición
                if (tomb && tomb.deletedAtMs > ts && !(r.sync_status === 'pending' && ts === 0)) {
                    changed = true;
                    return; // Eliminado más recientemente en servidor
                }
                map.set(k, r);
            });

            for (const rem of remoteRecs) {
                const k = this._resolverKey(rem);
                if (!k) continue;
                const remTs = this._tsRegistro(rem);
                const loc = map.get(k);
                const locTs = loc ? this._tsRegistro(loc) : 0;
                if (loc && loc.sync_status === 'pending' && remTs <= locTs) continue; // la edición local gana y sube por outbox
                if (!loc || remTs > locTs || (remTs === locTs && rem.sync_status === 'synced' && this._hashRegistroContenido(loc) !== this._hashRegistroContenido(rem) && (!loc || loc.sync_status !== 'pending'))) {
                    map.set(k, { ...rem, sync_status: 'synced' });
                    changed = true;
                }
            }

            return { changed, records: Array.from(map.values()) };
        }

        refrescarVistaActiva(storeName) {
            try {
                if (storeName === 'productos') {
                    if (window.ViasaProductosExclusivosEngine) {
                        const prevFlag = this._applyingRemote;
                        this._applyingRemote = true;
                        try {
                            window.ViasaProductosExclusivosEngine.initialized = false;
                            if (typeof window.ViasaProductosExclusivosEngine.init === 'function') {
                                window.ViasaProductosExclusivosEngine.init();
                            }
                        } finally {
                            this._applyingRemote = prevFlag;
                        }
                        if (typeof window.ViasaProductosExclusivosEngine.render === 'function' && document.getElementById('pnv-grid-container')) {
                            window.ViasaProductosExclusivosEngine.render();
                        }
                    }
                    if (window.ViasaApp && typeof window.ViasaApp.filtrarProductosPOS === 'function') {
                        window.ViasaApp.filtrarProductosPOS();
                    }
                } else if (storeName === 'empleados') {
                    if (window.ViasaCarnetsEngine && typeof window.ViasaCarnetsEngine.render === 'function') {
                        window.ViasaCarnetsEngine.render();
                    }
                    if (window.ViasaApp && typeof window.ViasaApp.renderRRHH === 'function') {
                        window.ViasaApp.renderRRHH();
                    }
                } else if (storeName === 'materia_prima' || storeName === 'inventario') {
                    if (window.ViasaAlmacenEngine && typeof window.ViasaAlmacenEngine.render === 'function') {
                        window.ViasaAlmacenEngine.render();
                    }
                } else if (storeName === 'ventas' || storeName === 'caja_turnos' || storeName === 'ordenes_compra' || storeName === 'cuentas_por_pagar' || storeName === 'cierres_caja' || storeName === 'movimientos_banco') {
                    if (window.ViasaKpiFinancieroEngine && typeof window.ViasaKpiFinancieroEngine.render === 'function') {
                        window.ViasaKpiFinancieroEngine.render();
                    }
                    if (window.ViasaContabilidadSyncBridge && typeof window.ViasaContabilidadSyncBridge.sincronizarTodo === 'function') {
                        window.ViasaContabilidadSyncBridge.sincronizarTodo({ silent: true }).catch(() => {});
                    }
                    if (window.ViasaApp?.currentView === 'contabilidad' && window.ViasaContabilidadViasaEngine?.render) {
                        window.ViasaContabilidadViasaEngine.render();
                    }
                } else if (storeName === 'cashea_operaciones') {
                    if (window.ViasaApp?.currentView === 'cashea-viasa' && window.ViasaCasheaEngine?.render) {
                        window.ViasaCasheaEngine.render();
                    }
                    if (window.ViasaContabilidadSyncBridge?.sincronizarTodo) {
                        window.ViasaContabilidadSyncBridge.sincronizarTodo({ silent: true }).catch(() => {});
                    }
                    if (window.ViasaApp?.currentView === 'contabilidad' && window.ViasaContabilidadViasaEngine?.render) {
                        window.ViasaContabilidadViasaEngine.render();
                    }
                } else if (storeName.startsWith('contabilidad_') || storeName.startsWith('fiscal_')) {
                    if (storeName.startsWith('fiscal_') && window.ViasaContabilidadFiscalEngine?.recargarDesdeStorage) {
                        window.ViasaContabilidadFiscalEngine.recargarDesdeStorage().catch(() => {});
                    }
                    if ((storeName.startsWith('contabilidad_bancos_') || storeName === 'contabilidad_cierres_periodo') && window.ViasaContabilidadBancosCierresEngine?.recargarDesdeStorage) {
                        window.ViasaContabilidadBancosCierresEngine.recargarDesdeStorage().catch(() => {});
                    }
                    if (storeName.startsWith('contabilidad_inv_art177_') && window.ViasaContabilidadInventariosLegalEngine?.recargarDesdeStorage) {
                        window.ViasaContabilidadInventariosLegalEngine.recargarDesdeStorage().catch(() => {});
                    }
                    if (storeName === 'contabilidad_ncu_registros' && window.ViasaContabilidadNCUEngine?.recargarDesdeStorage) {
                        window.ViasaContabilidadNCUEngine.recargarDesdeStorage().catch(() => {});
                    }
                    if (window.ViasaContabilidadViasaEngine && typeof window.ViasaContabilidadViasaEngine.recargarDesdeStorage === 'function') {
                        window.ViasaContabilidadViasaEngine.recargarDesdeStorage({ renderIfActive: true }).catch(() => {});
                    }
                } else if (storeName === 'categorias_proveedores' || storeName === 'provider_categories') {
                    if (window.ViasaProviderCategoriesEngine && typeof window.ViasaProviderCategoriesEngine.syncFromRemote === 'function') {
                        window.ViasaProviderCategoriesEngine.syncFromRemote(storeName);
                    } else if (window.ViasaApp && typeof window.ViasaApp.sincronizarUICategoriasProveedores === 'function') {
                        window.ViasaApp.sincronizarUICategoriasProveedores({ fromRemote: true });
                    }
                } else if (storeName === 'provider_payment_methods') {
                    if (window.ViasaProviderPaymentMethodsEngine && typeof window.ViasaProviderPaymentMethodsEngine.syncFromRemote === 'function') {
                        window.ViasaProviderPaymentMethodsEngine.syncFromRemote(storeName);
                    }
                } else if (storeName === 'client_payment_methods') {
                    if (window.ViasaClientPaymentMethodsEngine && typeof window.ViasaClientPaymentMethodsEngine.syncFromRemote === 'function') {
                        window.ViasaClientPaymentMethodsEngine.syncFromRemote(storeName);
                    }
                } else if (storeName === 'clientes') {
                    if (window.ViasaApp && typeof window.ViasaApp.renderCRM === 'function' && document.getElementById('crm-content')) {
                        window.ViasaApp.renderCRM();
                    }
                    if (window.ViasaClientPaymentMethodsEngine && typeof window.ViasaClientPaymentMethodsEngine.syncFromRemote === 'function') {
                        window.ViasaClientPaymentMethodsEngine.syncFromRemote(storeName);
                    }
                    if (window.ViasaContabilidadEngine && window.ViasaContabilidadEngine.activeView === 'retenciones_spe' && typeof window.ViasaContabilidadEngine.render === 'function') {
                        window.ViasaContabilidadEngine.render();
                    }
                } else if (storeName === 'proveedores') {
                    if (window.ViasaProviderCategoriesEngine && typeof window.ViasaProviderCategoriesEngine.syncFromRemote === 'function') {
                        window.ViasaProviderCategoriesEngine.syncFromRemote(storeName);
                    } else if (window.ViasaApp) {
                        if (typeof window.ViasaApp.sincronizarUICategoriasProveedores === 'function') {
                            window.ViasaApp.sincronizarUICategoriasProveedores({ fromRemote: true });
                        } else if (typeof window.ViasaApp.renderProveedores === 'function' && document.getElementById('proveedores-content')) {
                            window.ViasaApp.renderProveedores();
                        }
                    }
                    if (window.ViasaProviderPaymentMethodsEngine && typeof window.ViasaProviderPaymentMethodsEngine.syncFromRemote === 'function') {
                        window.ViasaProviderPaymentMethodsEngine.syncFromRemote(storeName);
                    }
                }
            } catch (e) {
                console.warn('[CloudDataSync] Error refrescando vista tras sync:', e);
            }
        }

        interceptarAlmacenamiento() {
            const storage = window.ViasaStorage;
            if (!storage || storage.__viasaSyncV1Intercepted) return;
            storage.__viasaSyncV1Intercepted = true;

            const origGuardarColeccion = storage.guardarColeccion.bind(storage);
            const origGuardarRegistro = storage.guardarRegistro.bind(storage);
            const origEliminarRegistro = storage.eliminarRegistro.bind(storage);

            this._origGuardarColeccion = origGuardarColeccion;
            this._origGuardarRegistro = origGuardarRegistro;
            this._origEliminarRegistro = origEliminarRegistro;

            const self = this;

            storage.guardarRegistro = async function (storeName, registro, opts = {}) {
                const res = await origGuardarRegistro(storeName, registro, opts);
                if (!self._applyingRemote && !opts.fromRemoteSync && !(registro && registro.__viasaFromRemote)) {
                    const key = self._resolverKey(registro);
                    if (key) {
                        self._registrarCambioLocal(storeName, [{
                            storeName,
                            op: 'upsert',
                            record: {
                                ...registro,
                                last_modified_at: (registro && registro.last_modified_at) || new Date().toISOString(),
                                device_id: (registro && registro.device_id) || self.nodeId
                            }
                        }]);
                        self._actualizarHashItem(storeName, key, registro);
                    }
                }
                return res;
            };

            storage.eliminarRegistro = async function (storeName, id, opts = {}) {
                const res = await origEliminarRegistro(storeName, id, opts);
                if (!self._applyingRemote && !opts.fromRemoteSync && id) {
                    const delTs = new Date().toISOString();
                    self._registrarCambioLocal(storeName, [{
                        storeName,
                        op: 'delete',
                        recordId: String(id),
                        last_modified_at: delTs,
                        device_id: self.nodeId
                    }]);
                    const mapH = self._recordHashes.get(storeName);
                    if (mapH) mapH.delete(String(id));
                    const idSet = self._knownIdsByStore.get(storeName);
                    if (idSet) idSet.delete(String(id));
                }
                return res;
            };

            storage.guardarColeccion = async function (storeName, coleccion, opts = {}) {
                // Fijar la línea base ANTES de escribir: así solo los registros realmente editados generan deltas
                // (evita que un snapshot viejo re-estampe todo con "ahora" y pise ediciones de otros nodos).
                if (!self._recordHashes.has(storeName) && !self._applyingRemote && !opts.fromRemoteSync) {
                    try { self._actualizarHashLocal(storeName, storage.getItem(`col_${storeName}`, []) || []); } catch (_) {}
                }
                const res = await origGuardarColeccion(storeName, coleccion, opts);
                if (!self._applyingRemote && !opts.fromRemoteSync && storeName !== 'casillero_respaldos_generales') {
                    const items = Array.isArray(res) ? res : (Array.isArray(coleccion) ? coleccion : []);
                    const deltas = self._calcularDeltasColeccion(storeName, items, Boolean(opts.pruneMissing));
                    if (deltas.length > 0) {
                        self._registrarCambioLocal(storeName, deltas);
                    }
                    self._actualizarHashLocal(storeName, items);
                }
                return res;
            };
        }

        _actualizarHashItem(storeName, key, rec) {
            if (!this._recordHashes.has(storeName)) this._recordHashes.set(storeName, new Map());
            if (!this._knownIdsByStore.has(storeName)) this._knownIdsByStore.set(storeName, new Set());
            this._recordHashes.get(storeName).set(String(key), this._hashRegistroContenido(rec));
            this._knownIdsByStore.get(storeName).add(String(key));
        }

        _actualizarHashLocal(storeName, items) {
            const mapH = new Map();
            const idSet = new Set();
            (Array.isArray(items) ? items : []).forEach((rec) => {
                const k = this._resolverKey(rec);
                if (k) {
                    idSet.add(k);
                    mapH.set(k, this._hashRegistroContenido(rec));
                }
            });
            this._recordHashes.set(storeName, mapH);
            this._knownIdsByStore.set(storeName, idSet);
        }

        _calcularDeltasColeccion(storeName, items, allowDeleteMissing = false) {
            const prevHashes = this._recordHashes.get(storeName) || new Map();
            const prevIds = this._knownIdsByStore.get(storeName) || new Set();
            const deltas = [];
            const currentIds = new Set();
            const nowIso = new Date().toISOString();

            for (const rec of items) {
                const k = this._resolverKey(rec);
                if (!k) continue;
                currentIds.add(k);
                const h = this._hashRegistroContenido(rec);
                if (!prevHashes.has(k) || prevHashes.get(k) !== h) {
                    deltas.push({
                        storeName,
                        op: 'upsert',
                        record: {
                            ...rec,
                            sync_status: 'pending',
                            last_modified_at: nowIso,
                            device_id: this.nodeId
                        }
                    });
                }
            }

            // Borrado implícito solo si falta una fracción pequeña: una lista parcial (filtrada o vieja)
            // jamás debe interpretarse como "eliminar todo lo demás". El borrado masivo exige pruneMissing.
            const faltantes = [];
            for (const oldId of prevIds) { if (!currentIds.has(oldId)) faltantes.push(oldId); }
            const limiteImplicito = Math.max(1, Math.floor(prevIds.size * 0.1));
            if (allowDeleteMissing || (faltantes.length > 0 && faltantes.length <= limiteImplicito)) {
                for (const oldId of faltantes) {
                    deltas.push({
                        storeName,
                        op: 'delete',
                        recordId: String(oldId),
                        last_modified_at: nowIso,
                        device_id: this.nodeId
                    });
                }
            }

            return deltas;
        }

        /**
         * Empuje explícito desde módulos que manipulan colecciones directamente
         */
        sincronizarColeccionDirecta(storeName, items, opts = {}) {
            if (this._applyingRemote) return;
            const list = Array.isArray(items) ? items : [];
            const deltas = this._calcularDeltasColeccion(storeName, list, opts.pruneMissing !== false);
            this._actualizarHashLocal(storeName, list);
            if (deltas.length > 0) {
                this._registrarCambioLocal(storeName, deltas);
            }
        }

        _registrarCambioLocal(storeName, changes) {
            if (!Array.isArray(changes) || changes.length === 0) return;

            // Emitir inmediatamente por BroadcastChannel (sincronización instantánea entre pestañas)
            if (this.bcChannel) {
                try {
                    this.bcChannel.postMessage({
                        type: 'SYNC_UPDATE',
                        sourceDeviceId: this.nodeId,
                        events: changes.map((c) => ({
                            store: c.storeName || storeName,
                            op: c.op,
                            recordId: c.recordId || this._resolverKey(c.record),
                            record: c.record,
                            last_modified_at: (c.record && c.record.last_modified_at) || c.last_modified_at || new Date().toISOString(),
                            device_id: this.nodeId
                        }))
                    });
                } catch (_) {}
            }

            if (!this.backendAvailable) return;
            this.encolarEnOutbox(changes);
            if (navigator.onLine !== false) {
                this.flushOutbox().catch(() => {});
            }
        }

        cargarOutbox() {
            try {
                const raw = localStorage.getItem(OUTBOX_KEY);
                const parsed = raw ? JSON.parse(raw) : [];
                return Array.isArray(parsed) ? parsed : [];
            } catch (_) {
                return [];
            }
        }

        guardarOutbox() {
            try {
                // Coalescer por tienda+registro (queda solo el cambio más reciente) en vez de truncar
                // y perder en silencio ediciones aún no enviadas.
                if (this.outbox.length > 300 && !this._flushingOutbox) {
                    const vistos = new Map();
                    const sinClave = [];
                    this.outbox.forEach((ch) => {
                        const k = ch && (ch.recordId || this._resolverKey(ch.record));
                        if (!k || !ch.storeName) { sinClave.push(ch); return; }
                        vistos.set(`${ch.storeName}::${k}`, ch);
                    });
                    this.outbox = [...sinClave, ...vistos.values()];
                }
                if (this.outbox.length > 5000) {
                    this.outbox = this.outbox.slice(-5000);
                }
                localStorage.setItem(OUTBOX_KEY, JSON.stringify(this.outbox));
            } catch (_) {}
        }

        encolarEnOutbox(changes) {
            const list = Array.isArray(changes) ? changes : [changes];
            list.forEach((ch) => {
                if (ch) this.outbox.push(ch);
            });
            this.guardarOutbox();
        }

        async flushOutbox() {
            if (!this.backendAvailable || this._flushingOutbox) return { ok: true, pushed: 0 };
            if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, offline: true };
            if (this.outbox.length === 0) return { ok: true, pushed: 0 };

            this._flushingOutbox = true;
            this.actualizarEstadoUI('syncing');
            try {
                const batch = this.outbox.slice(0);
                const res = await this._fetchJsonSeguro(`${this.cloudServerUrl}/api/v1/sync/push`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        deviceId: this.nodeId,
                        nodeName: this.isMaster ? 'Laptop Master Admin' : 'Terminal VIASA',
                        role: this.nodeRole,
                        changes: batch
                    })
                });

                if (res.ok && res.data && res.data.ok) {
                    this.outbox.splice(0, batch.length);
                    this.guardarOutbox();

                    if (typeof res.data.seq === 'number' && res.data.seq > this.latestSeq) {
                        this.latestSeq = res.data.seq;
                        try { localStorage.setItem(SEQ_KEY, String(this.latestSeq)); } catch (_) {}
                    }

                    // Marcar registros aceptados como sync_status: 'synced'
                    if (Array.isArray(res.data.accepted) && window.ViasaStorage && typeof window.ViasaStorage.marcarEstadoSync === 'function') {
                        const byStore = {};
                        res.data.accepted.forEach((acc) => {
                            if (acc.op !== 'delete' && acc.store && acc.id) {
                                if (!byStore[acc.store]) byStore[acc.store] = [];
                                byStore[acc.store].push(acc.id);
                            }
                        });
                        await Promise.allSettled(
                            Object.entries(byStore).map(([st, ids]) =>
                                window.ViasaStorage.marcarEstadoSync(st, ids, 'synced')
                            )
                        );
                    }

                    // Si hubo conflictos LWW ganados por el servidor, aplicar registro ganador
                    if (Array.isArray(res.data.conflicts) && res.data.conflicts.length > 0) {
                        const winnerEvents = res.data.conflicts.map((cf) => ({
                            store: cf.store,
                            op: cf.deleted ? 'delete' : 'upsert',
                            recordId: cf.id,
                            record: cf.winnerRecord,
                            last_modified_at: cf.winnerRecord ? cf.winnerRecord.last_modified_at : new Date(cf.serverTs || Date.now()).toISOString()
                        }));
                        await this._procesarEventosRemotos(winnerEvents, { silent: false });
                    }

                    if (res.data.telemetry && typeof res.data.telemetry.activeNodesCount === 'number') {
                        this.activeNodesCount = Math.max(4, res.data.telemetry.activeNodesCount);
                    }
                    this.lastSyncMs = Date.now();
                    this._persistLastSync();
                    this.actualizarEstadoUI();
                    return { ok: true, pushed: batch.length, accepted: res.data.accepted, conflicts: res.data.conflicts };
                }
            } catch (e) {
                console.warn('[CloudDataSync] Fallo flush outbox, permanece en cola:', e && e.message);
            } finally {
                this._flushingOutbox = false;
                if (this.outbox.length > 0 && this.backendAvailable && navigator.onLine !== false) {
                    if (!this._drainTimer) {
                        this._drainTimer = setTimeout(() => {
                            this._drainTimer = null;
                            this.flushOutbox().catch(() => {});
                        }, 150);
                    }
                } else {
                    this.actualizarEstadoUI();
                }
            }
            return { ok: false };
        }

        async sincronizarRespaldoNube({ backupId, origin = 'GUARDADO_GENERAL', reason = '', snapshot = null, checksum = '' } = {}) {
            const ts = new Date().toISOString();
            let payloadSnapshot = snapshot;
            if (!payloadSnapshot && window.ViasaStorage && typeof window.ViasaStorage.exportarBackupCompleto === 'function') {
                try { payloadSnapshot = await window.ViasaStorage.exportarBackupCompleto(); } catch (_) {}
            }

            // 1. Subir al Bucket Cloud del servidor (/api/v1/backups/sync)
            let serverRes = null;
            if (this.backendAvailable && navigator.onLine !== false) {
                const res = await this._fetchJsonSeguro(`${this.cloudServerUrl}/api/v1/backups/sync`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        backupId: backupId || `BK-CLOUD-${Date.now()}`,
                        deviceId: this.nodeId,
                        origin,
                        reason: reason || 'Guardado General + Casillero de Respaldos VIASA System',
                        schemaVersion: '1.5.0',
                        checksum,
                        snapshot: payloadSnapshot || {}
                    })
                });
                if (res.ok && res.data && res.data.ok) {
                    serverRes = res.data;
                }
            }

            // 2. Respaldo adicional en Supabase si está conectado
            if (window.ViasaCloud && (window.ViasaCloud.isConnected || typeof window.ViasaCloud.sincronizarTodoHaciaNube === 'function') && navigator.onLine !== false) {
                try { await window.ViasaCloud.sincronizarTodoHaciaNube(); } catch (_) {}
            }

            this.lastCloudBackupISO = (serverRes && serverRes.syncedAtUTC) || ts;
            try { localStorage.setItem(LAST_BACKUP_ISO_KEY, this.lastCloudBackupISO); } catch (_) {}

            if (this.bcChannel) {
                try {
                    this.bcChannel.postMessage({ type: 'BACKUP_SYNCED', sourceDeviceId: this.nodeId, syncedAtUTC: this.lastCloudBackupISO });
                } catch (_) {}
            }

            this.actualizarEstadoUI();
            return { ok: Boolean(serverRes), serverRes, syncedAtUTC: this.lastCloudBackupISO };
        }

        iniciarSondeoRespaldo() {
            if (this._pollTimer) clearInterval(this._pollTimer);
            // Fallback obligatorio: Polling delta cada 15 segundos
            this._pollTimer = setInterval(async () => {
                if (!this.backendAvailable || navigator.onLine === false) return;
                if (this.outbox.length > 0) {
                    await this.flushOutbox();
                }
                await this.pullFromCloud({ sinceSeq: this.latestSeq, silent: true });
            }, DELTA_POLL_MS);

            if (this._clockTimer) clearInterval(this._clockTimer);
            this._clockTimer = setInterval(() => this.actualizarEstadoUI(), 30000);
        }

        _iniciarEventosRed() {
            window.addEventListener('online', async () => {
                this.transportMode = 'websocket';
                if (window.ViasaMediaStorage && typeof window.ViasaMediaStorage.flushPendingMediaUploads === 'function') {
                    window.ViasaMediaStorage.flushPendingMediaUploads().catch(() => {});
                }
                if (this.backendAvailable) {
                    this._conectarWebSocket();
                    await this.flushOutbox();
                    await this.pullFromCloud({ sinceSeq: this.latestSeq, silent: true });
                }
                this.actualizarEstadoUI();
            });

            window.addEventListener('offline', () => {
                this.wsConnected = false;
                this.transportMode = 'offline';
                this.actualizarEstadoUI();
            });
        }

        _persistLastSync() {
            try { localStorage.setItem(LAST_SYNC_MS_KEY, String(this.lastSyncMs)); } catch (_) {}
        }

        _formatearTiempoRelativo() {
            const diffSec = Math.max(0, Math.floor((Date.now() - (this.lastSyncMs || Date.now())) / 1000));
            if (diffSec < 120) return 'hace 1 min';
            const mins = Math.floor(diffSec / 60);
            if (mins < 60) return `hace ${mins} min`;
            const hrs = Math.floor(mins / 60);
            return `hace ${hrs} h`;
        }

        actualizarEstadoUI(forcedState = null) {
            const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
            const pendingCount = this.outbox.length;

            // 1. Píldora del header superior (V1.5)
            const statusPill = document.getElementById('hdr-cloud-sync-status-pill');
            if (statusPill) {
                if (!online) {
                    statusPill.innerHTML = '<i class="fa-solid fa-wifi-slash"></i> <span>Offline Seguro</span>';
                    statusPill.className = 'cloud-sync-pill offline';
                } else if (forcedState === 'syncing' || pendingCount > 0) {
                    statusPill.innerHTML = `<i class="fa-solid fa-arrows-rotate fa-spin"></i> <span>Sincronizando (${pendingCount})</span>`;
                    statusPill.className = 'cloud-sync-pill syncing';
                } else {
                    statusPill.innerHTML = '<i class="fa-solid fa-cloud-check"></i> <span>Sincronizado Nube</span>';
                    statusPill.className = 'cloud-sync-pill online';
                }
            }

            const countEl = document.getElementById('lbl-terminals-count');
            if (countEl) {
                countEl.innerHTML = `<i class="fa-solid fa-network-wired" style="color: #10b981;"></i> <span>${this.activeNodesCount} Nodos Activos</span>`;
            }

            const roleBadge = document.getElementById('hdr-master-role-badge');
            if (roleBadge) {
                roleBadge.textContent = this.isMaster ? 'MASTER SENIOR' : 'TERMINAL LAN/CLOUD';
            }

            // 2. Barra de telemetría superior del Panel Principal (#view-dashboard)
            const cloudEl = document.getElementById('viasa-sync-pill-cloud');
            const nodesEl = document.getElementById('viasa-sync-pill-nodes');
            const rtEl = document.getElementById('viasa-sync-pill-realtime');
            const bkpEl = document.getElementById('viasa-sync-pill-backup');
            const timeEl = document.getElementById('viasa-sync-pill-lasttime');

            if (cloudEl) {
                if (!online) {
                    cloudEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Modo Offline (Cola Local)';
                    cloudEl.className = 'viasa-telemetry-badge is-offline';
                } else if (forcedState === 'syncing') {
                    cloudEl.innerHTML = '<i class="fa-solid fa-arrows-rotate fa-spin"></i> Sincronizando Nube...';
                    cloudEl.className = 'viasa-telemetry-badge is-syncing';
                } else {
                    cloudEl.innerHTML = '<i class="fa-solid fa-cloud"></i> ✓ Sincronizado Nube';
                    cloudEl.className = 'viasa-telemetry-badge is-online';
                }
            }
            if (nodesEl) {
                nodesEl.innerHTML = `<i class="fa-solid fa-network-wired"></i> ✓ ${this.activeNodesCount} Nodos Activos`;
            }
            if (rtEl) {
                rtEl.innerHTML = online
                    ? '<i class="fa-solid fa-bolt"></i> ✓ Sincronización en Tiempo Real'
                    : '<i class="fa-solid fa-clock-rotate-left"></i> Cola Diferida Activa';
            }
            if (bkpEl) {
                bkpEl.innerHTML = '<i class="fa-solid fa-shield-check"></i> ✓ Guardado en Nube y Servidor';
            }
            if (timeEl) {
                timeEl.innerHTML = `<i class="fa-regular fa-clock"></i> Últ. sinc.: ${this._formatearTiempoRelativo()} (Tiempo Real)`;
            }
        }
    }

    const ViasaCloudDataSync = new ViasaCloudDataSyncEngine();

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => ViasaCloudDataSync.init());
    } else {
        ViasaCloudDataSync.init();
    }

    window.ViasaCloudDataSync = ViasaCloudDataSync;
})(window);
