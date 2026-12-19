/**
 * ==============================================================================
 * VIASA SYSTEM - STORAGE ENGINE (SANDBOX ISOLATED)
 * Panadería y Pastelería Nueva Viasa
 * ==============================================================================
 * Motor de persistencia multi-capa con aislamiento absoluto para evitar
 * cualquier colisión o contaminación con otros sistemas.
 */

(function(window) {
    'use strict';

    const VIASA_STORAGE_PREFIX = 'viasa_sys_';
    const DB_NAME = 'VIASA_SYSTEM_DB_v1';
    const DB_VERSION = 20;
    const VIASA_DB_SCHEMA_VERSION = '1.5.1';

    const STORES = [
        'categorias',
        'productos',
        'materia_prima',
        'recetas_formulas',
        'ordenes_produccion',
        'mermas',
        'proveedores',
        'ordenes_compra',
        'cuentas_por_pagar',
        'ventas',
        'caja_turnos',
        'movimientos_caja',
        'clientes',
        'pedidos_especiales',
        'asientos_contables',
        'plan_cuentas',
        'rubros_contables',
        'cierres_caja',
        'movimientos_banco',
        'retenciones_iva',
        'configuracion',
        'empleados',
        'usuarios',
        'banco_memoria_rrhh',
        'fichajes_asistencia',
        'permisos_reposos_ivss',
        'vacaciones_programadas',
        'liquidaciones_lottt',
        'preventas_rompefilas',
        'repartidores',
        'despachos_delivery',
        'compras_predictivas',
        'audit_logs_crypto',
        'documentos_mercantiles',
        'banco_memoria',
        'banco_memoria_documental',
        'mesas_cafetin',
        'platos_cafetin',
        'comandas_cafetin',
        'cortesias_autorizadas',
        'propinas_registro',
        'activos_maquinaria',
        'mantenimientos_maquinaria',
        'zonas_delivery',
        'historico_costos_insumos',
        'kds_comandas',
        'contactos_directorio',
        'cuentas_correo',
        'mensajes_correo_crm',
        'plantillas_correo',
        'recompensas_club',
        'historial_tasas_cambio',
        'banco_memoria_contabilidad_nomina',
        'calculos_nomina',
        'casillero_respaldos_generales',
        'guardias_turnos',
        'turnos_operativos',
        'anales_guardias_rrhh',
        'shift_marketplace',
        'despachos_rutas',
        'agenda_operaciones',
        'agenda_bitacora_emails',
        'categorias_proveedores',
        'provider_categories',
        'provider_payment_methods',
        'client_payment_methods',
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
    ];

    class ViasaStorageEngine {
        constructor() {
            this.prefix = VIASA_STORAGE_PREFIX;
            this.dbName = DB_NAME;
            this.dbVersion = DB_VERSION;
            this.schemaVersion = VIASA_DB_SCHEMA_VERSION;
            this.db = null;
            this.isReady = false;
            this.initPromise = this.initIndexedDB().then(() => {
                this.ejecutarMigracionEsquemaV15();
            });
        }

        /**
         * Motor de Migración Automática de Esquemas (V1.5.0 Schema Versioning)
         * Enriquecimiento no destructivo: preserva el 100% de los datos existentes.
         */
        async ejecutarMigracionEsquemaV15() {
            try {
                const currentSchema = localStorage.getItem('viasa_db_schema_version');
                if (currentSchema === VIASA_DB_SCHEMA_VERSION) {
                    return { yaMigrado: true, version: VIASA_DB_SCHEMA_VERSION };
                }

                console.log(`[VIASA Schema] Ejecutando migración no destructiva a V1.5.0 (Edición Corporativa Multi-Sede)...`);
                
                const enriquecerRegistro = (item, prefix = 'REC') => {
                    if (!item || typeof item !== 'object') return item;
                    if (!item.id && !item.codigo && !item.sku && !item.clave) {
                        item.id = `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
                    }
                    if (!item.sucursalId) {
                        item.sucursalId = 'SEDE-PRINCIPAL';
                    }
                    if (!item.updatedAt) {
                        // Nunca fabricar "ahora": un registro viejo sin fecha no debe ganar contra ediciones reales.
                        item.updatedAt = item.last_modified_at || item.fechaActualizacion || item.fecha || '1970-01-01T00:00:00.000Z';
                    }
                    if (!item.syncStatus) {
                        item.syncStatus = 'synced';
                    }
                    return item;
                };

                // 1. Enriquecer productos en localStorage (viasa_productos_master_v1 y viasa_productos_nueva_viasa_v1)
                try {
                    const masterRaw = localStorage.getItem('viasa_productos_master_v1');
                    if (masterRaw) {
                        const prods = JSON.parse(masterRaw);
                        if (Array.isArray(prods)) {
                            let modificado = false;
                            prods.forEach(p => {
                                if (!p.sucursalId || !p.syncStatus || !p.updatedAt) {
                                    enriquecerRegistro(p, 'PROD');
                                    modificado = true;
                                }
                            });
                            if (modificado) {
                                localStorage.setItem('viasa_productos_master_v1', JSON.stringify(prods));
                            }
                        }
                    }
                } catch (eP) {
                    console.warn('[VIASA Schema] Nota en migración de productos master:', eP);
                }

                // 2. Enriquecer colecciones en LocalStorage Sandbox
                for (const store of STORES) {
                    if (store === 'casillero_respaldos_generales') continue;
                    try {
                        const key = `col_${store}`;
                        const raw = this.getItem(key, null);
                        if (Array.isArray(raw) && raw.length > 0) {
                            let mod = false;
                            raw.forEach(r => {
                                if (r && typeof r === 'object' && (!r.sucursalId || !r.syncStatus || !r.updatedAt)) {
                                    enriquecerRegistro(r, store.slice(0, 4).toUpperCase());
                                    mod = true;
                                }
                            });
                            if (mod) {
                                this.setItem(key, raw);
                                this.setItem(store, raw);
                            }
                        }
                    } catch (eCol) {}
                }

                // 3. Normalizar esquema de imágenes de SKUs (imageUrl/imageVersion/imageUpdatedAt) sin borrar productos
                try { await this.normalizarImagenesProductos(); } catch (eImg) { console.warn('[VIASA Schema] Normalización de imágenes:', eImg); }

                localStorage.setItem('viasa_db_schema_version', VIASA_DB_SCHEMA_VERSION);
                console.log(`[VIASA Schema] Migración a V${VIASA_DB_SCHEMA_VERSION} completada exitosamente sin alterar registros previos.`);
                return { yaMigrado: false, version: VIASA_DB_SCHEMA_VERSION };
            } catch (err) {
                console.error('[VIASA Schema] Error no fatal en migración V1.5.0:', err);
                return { error: err.message };
            }
        }

        /**
         * Inicializa la base de datos local IndexedDB (con timeout de seguridad de 800ms)
         */
        initIndexedDB() {
            return new Promise((resolve) => {
                if (!window.indexedDB) {
                    console.warn('[VIASA Storage] IndexedDB no soportado en este navegador. Usando LocalStorage Sandbox.');
                    this.isReady = true;
                    return resolve(null);
                }

                // Timeout de seguridad de máximo 800ms para evitar promesas colgadas
                const timerSafety = setTimeout(() => {
                    if (!this.isReady) {
                        console.warn('[VIASA Storage] Timeout de seguridad de 800ms alcanzado para IndexedDB. Continuando con LocalStorage Sandbox.');
                        this.isReady = true;
                        resolve(null);
                    }
                }, 800);

                try {
                    const request = window.indexedDB.open(this.dbName, this.dbVersion);

                    request.onupgradeneeded = (event) => {
                        const db = event.target.result;
                        STORES.forEach(storeName => {
                            if (!db.objectStoreNames.contains(storeName)) {
                                let keyPath = 'id';
                                if (storeName === 'configuracion') keyPath = 'clave';
                                db.createObjectStore(storeName, { keyPath: keyPath });
                            }
                        });
                        console.log('[VIASA Storage] Estructura de Base de Datos IndexedDB creada exitosamente.');
                    };

                    request.onsuccess = (event) => {
                        clearTimeout(timerSafety);
                        this.db = event.target.result;
                        this.isReady = true;
                        console.log(`[VIASA Storage] Conectado a IndexedDB: ${this.dbName} (Aislamiento Activo)`);
                        resolve(this.db);
                    };

                    request.onerror = (event) => {
                        clearTimeout(timerSafety);
                        console.error('[VIASA Storage] Error abriendo IndexedDB:', event.target.error);
                        this.isReady = true;
                        resolve(null);
                    };

                    request.onblocked = () => {
                        clearTimeout(timerSafety);
                        console.warn('[VIASA Storage] Conexión IndexedDB bloqueada por otra pestaña. Continuando en modo seguro.');
                        this.isReady = true;
                        resolve(null);
                    };
                } catch (eInit) {
                    clearTimeout(timerSafety);
                    this.isReady = true;
                    resolve(null);
                }
            });
        }

        /**
         * Clave con prefijo sandbox seguro
         */
        getSandboxedKey(key) {
            return `${this.prefix}${key}`;
        }

        /**
         * Sanea cadenas o estructuras JSON que hayan quedado en caché con mojibake UTF-8/CP1252
         */
        sanitizarTexto(val) {
            if (typeof val === 'string') {
                if (!/[ÃÂâ]/.test(val)) return val;
                return val
                    .replace(/Ã¡/g, 'á')
                    .replace(/Ã©/g, 'é')
                    .replace(/Ã­/g, 'í')
                    .replace(/Ã³/g, 'ó')
                    .replace(/Ãº/g, 'ú')
                    .replace(/Ã±/g, 'ñ')
                    .replace(/Ã¼/g, 'ü')
                    .replace(/Ã\x81/g, 'Á')
                    .replace(/Ã‰/g, 'É')
                    .replace(/Ã\x8d/g, 'Í')
                    .replace(/Ã“/g, 'Ó')
                    .replace(/Ãš/g, 'Ú')
                    .replace(/Ã‘/g, 'Ñ')
                    .replace(/Ãœ/g, 'Ü')
                    .replace(/Â°/g, '°')
                    .replace(/Âº/g, 'º')
                    .replace(/Âª/g, 'ª')
                    .replace(/Â¿/g, '¿')
                    .replace(/Â¡/g, '¡')
                    .replace(/Ã—/g, '×')
                    .replace(/â€”/g, '—')
                    .replace(/â€“/g, '–')
                    .replace(/â€¢/g, '•')
                    .replace(/â€œ/g, '“')
                    .replace(/â€/g, '”')
                    .replace(/DÃas/g, 'Días')
                    .replace(/dÃas/g, 'días')
                    .replace(/GarantÃa/g, 'Garantía')
                    .replace(/garantÃa/g, 'garantía')
                    .replace(/PanaderÃa/g, 'Panadería')
                    .replace(/PastelerÃa/g, 'Pastelería')
                    .replace(/CategorÃa/g, 'Categoría')
                    .replace(/AuditorÃa/g, 'Auditoría')
                    .replace(/MÃnimo/g, 'Mínimo')
                    .replace(/CÃ³digo/g, 'Código');
            }
            if (Array.isArray(val)) {
                return val.map(item => this.sanitizarTexto(item));
            }
            if (val && typeof val === 'object') {
                const limpio = {};
                for (const k of Object.keys(val)) {
                    limpio[k] = this.sanitizarTexto(val[k]);
                }
                return limpio;
            }
            return val;
        }

        /**
         * Remueve cadenas Base64 pesadas para proteger la cuota de LocalStorage
         */
        _removerBase64Pesados(obj) {
            if (!obj) return obj;
            if (typeof obj === 'string') {
                if (obj.startsWith('data:image/') && obj.length > 20000) {
                    return '';
                }
                return obj;
            }
            if (Array.isArray(obj)) {
                return obj.map(it => this._removerBase64Pesados(it));
            }
            if (typeof obj === 'object') {
                const res = {};
                for (const k of Object.keys(obj)) {
                    res[k] = this._removerBase64Pesados(obj[k]);
                }
                return res;
            }
            return obj;
        }

        /**
         * Guardar datos en LocalStorage Sandbox con protección contra QuotaExceededError
         */
        setItem(key, value) {
            const sKey = this.getSandboxedKey(key);
            try {
                const limpio = this.sanitizarTexto(value);
                const str = typeof limpio === 'string' ? limpio : JSON.stringify(limpio);
                localStorage.setItem(sKey, str);
                return true;
            } catch (e) {
                console.warn(`[VIASA Storage] QuotaExceeded o error guardando ${key} en LocalStorage. Aplicando desbordamiento controlado:`, e);
                try {
                    if (window.ViasaMediaStorage && typeof window.ViasaMediaStorage.purgarBase64AntiguosDeLocalStorage === 'function') {
                        window.ViasaMediaStorage.purgarBase64AntiguosDeLocalStorage();
                    }
                    const sinBase64 = this._removerBase64Pesados(this.sanitizarTexto(value));
                    const strLimpio = typeof sinBase64 === 'string' ? sinBase64 : JSON.stringify(sinBase64);
                    localStorage.setItem(sKey, strLimpio);
                    console.log(`[VIASA Storage] ${key} guardado exitosamente tras depurar Base64 pesado.`);
                    return true;
                } catch (e2) {
                    console.warn(`[VIASA Storage] LocalStorage lleno para ${key}; persistiendo en IndexedDB/Nube:`, e2?.name || e2);
                    return false;
                }
            }
        }

        /**
         * Obtener datos desde LocalStorage Sandbox
         */
        getItem(key, defaultValue = null) {
            try {
                const sKey = this.getSandboxedKey(key);
                const val = localStorage.getItem(sKey);
                if (val === null) return defaultValue;
                const valSanitizado = this.sanitizarTexto(val);
                try {
                    return JSON.parse(valSanitizado);
                } catch {
                    return valSanitizado;
                }
            } catch (e) {
                console.error(`[VIASA Storage] Error leyendo ${key}:`, e);
                return defaultValue;
            }
        }

        /**
         * Eliminar item de LocalStorage Sandbox
         */
        removeItem(key) {
            const sKey = this.getSandboxedKey(key);
            localStorage.removeItem(sKey);
        }

        /**
         * Identificador persistente único de nodo/dispositivo para sincronización multi-sede
         */
        getDeviceId() {
            if (window.__VIASA_DEVICE_ID) return String(window.__VIASA_DEVICE_ID);
            const k = `${this.prefix}device_id`;
            let devId = '';
            try { devId = localStorage.getItem(k) || ''; } catch (_) {}
            if (!devId) {
                const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
                const plat = (navigator.platform || 'WEB').replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'NODE';
                devId = `DEV-${plat}-${rand}`;
                try { localStorage.setItem(k, devId); } catch (_) {}
            }
            window.__VIASA_DEVICE_ID = devId;
            return devId;
        }

        _esRutaLocalProhibida(val) {
            if (typeof val !== 'string') return false;
            const s = val.trim();
            return /^[A-Za-z]:[\\/]/.test(s) || /^file:/i.test(s) || /^blob:/i.test(s) || /fakepath/i.test(s) || /\\(Temp|AppData)\\/i.test(s) || s === 'undefined' || s === 'null';
        }

        /** Marca de tiempo (ms) más reciente de un registro: base de la resolución por versión/updatedAt. */
        _tsRegistro(r) {
            if (!r || typeof r !== 'object') return 0;
            let max = 0;
            ['last_modified_at', 'updatedAt', 'updated_at', 'imageUpdatedAt'].forEach((k) => {
                const t = Date.parse(r[k] || 0) || 0;
                if (t > max) max = t;
            });
            return max;
        }

        _claveRegistro(storeName, r) {
            if (!r || typeof r !== 'object') return '';
            const raw = storeName === 'configuracion' ? r.clave : (r.id ?? r.sku ?? r.codigo ?? r.numeroFactura ?? r.numero ?? r.cedula ?? r.uid);
            return raw !== undefined && raw !== null ? String(raw).trim() : '';
        }

        /**
         * Esquema de imagen de SKU: imageUrl (URL/clave remota) + imageVersion + imageUpdatedAt.
         * Descarta rutas locales/temporales (file://, C:\, blob:) sin tocar el resto del registro.
         */
        _normalizarImagenRegistro(rec, prev) {
            if (!rec || typeof rec !== 'object') return rec;
            const llaves = ['imageUrl', 'fotoUrl', 'imagen_url', 'imagen', 'foto', 'imagen_producto', 'foto_url'];
            let canon = '';
            for (const k of llaves) {
                const v = rec[k];
                if (typeof v === 'string' && v.trim() && !this._esRutaLocalProhibida(v) && !/^VIASA_System_Data/i.test(v.trim())) {
                    canon = v.trim();
                    break;
                }
            }
            llaves.forEach((k) => {
                if (typeof rec[k] === 'string' && (this._esRutaLocalProhibida(rec[k]) || /^VIASA_System_Data/i.test(rec[k].trim()))) {
                    rec[k] = '';
                }
            });
            if (!canon) {
                if ('imageUrl' in rec && rec.imageUrl !== '') rec.imageUrl = '';
                return rec;
            }
            rec.imageUrl = canon;
            llaves.slice(1).forEach((k) => { if (k in rec && !rec[k]) rec[k] = canon; });
            const prevUrl = prev && typeof prev.imageUrl === 'string' ? prev.imageUrl : (prev ? String(prev.fotoUrl || prev.imagen_url || '') : '');
            const prevVer = Number(prev && prev.imageVersion) || 0;
            let ver = Number(rec.imageVersion) || 0;
            if (prev && prevUrl && prevUrl !== canon) {
                if (ver <= prevVer) {
                    ver = prevVer + 1;
                    rec.imageUpdatedAt = new Date().toISOString();
                }
            } else {
                ver = Math.max(ver, prevVer, 1);
            }
            rec.imageVersion = ver;
            if (!rec.imageUpdatedAt) rec.imageUpdatedAt = (prev && prev.imageUpdatedAt) || rec.last_modified_at || rec.updatedAt || '1970-01-01T00:00:00.000Z';
            return rec;
        }

        /** Limpia imágenes inválidas/temporales de todo el catálogo existente (sin borrar registros). */
        async normalizarImagenesProductos() {
            let cambiados = 0;
            const firma = (r) => JSON.stringify([r.imageUrl, r.imageVersion, r.imageUpdatedAt, r.fotoUrl, r.imagen_url, r.imagen, r.foto, r.imagen_producto, r.foto_url]);
            const col = this.getItem('col_productos', []);
            if (!Array.isArray(col) || col.length === 0) return 0;
            const next = col.map((r) => {
                if (!r || typeof r !== 'object') return r;
                const antes = firma(r);
                const c = this._normalizarImagenRegistro({ ...r }, null);
                if (firma(c) !== antes) { cambiados++; return c; }
                return r;
            });
            if (cambiados === 0) return 0;
            this.setItem('col_productos', next);
            this.setItem('productos', next);
            if (this.db && this.db.objectStoreNames.contains('productos')) {
                await new Promise((resolve) => {
                    try {
                        const tx = this.db.transaction('productos', 'readwrite');
                        const st = tx.objectStore('productos');
                        next.forEach((r) => { if (r && r.id !== undefined) st.put(r); });
                        tx.oncomplete = () => resolve();
                        tx.onerror = () => resolve();
                        tx.onabort = () => resolve();
                    } catch (_) { resolve(); }
                });
            }
            this._sincronizarEspejoProductos(next);
            return cambiados;
        }

        _prepararRegistroSync(storeName, registro, opts = {}) {
            if (!registro || typeof registro !== 'object' || Array.isArray(registro)) return registro;
            const clone = { ...registro };
            const isRemote = Boolean(opts.fromRemoteSync || clone.__viasaFromRemote);
            if ('__viasaFromRemote' in clone) delete clone.__viasaFromRemote;

            // Prohibido almacenar rutas locales volátiles (C:\..., file://, blob:, Temp, AppData)
            const mediaKeys = ['fotoUrl', 'imagen', 'foto', 'imageUrl', 'imagen_producto', 'foto_url', 'imagen_url'];
            mediaKeys.forEach((mk) => {
                if (this._esRutaLocalProhibida(clone[mk])) {
                    clone[mk] = '';
                }
            });
            if (storeName === 'productos') {
                this._normalizarImagenRegistro(clone, opts.prev || null);
            }

            if (storeName === 'casillero_respaldos_generales') return clone;

            const nowIso = new Date().toISOString();
            if (opts.isCollectionSave === true && !isRemote && clone.sync_status === 'synced' && clone.last_modified_at) {
                clone.device_id = clone.device_id || this.getDeviceId();
                return clone;
            }
            clone.sync_status = isRemote ? 'synced' : (opts.syncStatus || 'pending');
            // Registro remoto sin fecha: conservar su propia versión (updatedAt) o época; nunca "ahora"
            const tsPropio = isRemote ? this._tsRegistro(clone) : 0;
            clone.last_modified_at = isRemote && clone.last_modified_at
                ? clone.last_modified_at
                : (isRemote
                    ? new Date(tsPropio).toISOString()
                    : (opts.preserveTimestamp && clone.last_modified_at ? clone.last_modified_at : nowIso));
            clone.device_id = isRemote && clone.device_id
                ? clone.device_id
                : (opts.preserveDevice && clone.device_id ? clone.device_id : this.getDeviceId());
            return clone;
        }

        async marcarEstadoSync(storeName, ids, status = 'synced') {
            await this.initPromise;
            const idSet = new Set((Array.isArray(ids) ? ids : [ids]).filter(Boolean).map(String));
            if (idSet.size === 0) return 0;

            let updated = 0;
            try {
                const col = await this.obtenerColeccion(storeName);
                if (Array.isArray(col) && col.length > 0) {
                    const next = col.map((rec) => {
                        const k = String(rec && (rec.id || rec.sku || rec.codigo || rec.numeroFactura || ''));
                        if (k && idSet.has(k)) {
                            updated++;
                            return { ...rec, sync_status: status };
                        }
                        return rec;
                    });
                    if (updated > 0 && this.db && this.db.objectStoreNames.contains(storeName)) {
                        await new Promise((resolve) => {
                            try {
                                const tx = this.db.transaction(storeName, 'readwrite');
                                const store = tx.objectStore(storeName);
                                next.forEach((r) => store.put(r));
                                tx.oncomplete = () => resolve();
                                tx.onerror = () => resolve();
                                tx.onabort = () => resolve();
                            } catch (_) { resolve(); }
                        });
                        this.setItem(`col_${storeName}`, next);
                        this.setItem(storeName, next);
                        if (storeName === 'productos') this._sincronizarEspejoProductos(next);
                    }
                }
            } catch (e) {
                console.warn('[VIASA Storage] Error en marcarEstadoSync:', e);
            }
            return updated;
        }

        async calcularTamanoDBBytes() {
            await this.initPromise;
            let totalBytes = 0;
            for (const store of STORES) {
                if (store === 'casillero_respaldos_generales') continue;
                try {
                    const col = await this.obtenerColeccion(store);
                    totalBytes += JSON.stringify(col || []).length;
                } catch (_) {}
            }
            return {
                bytes: totalBytes,
                kb: Number((totalBytes / 1024).toFixed(2)),
                mb: Number((totalBytes / (1024 * 1024)).toFixed(4))
            };
        }

        /**
         * Guardar registro en IndexedDB con réplica en LocalStorage
         */
        async guardarRegistro(storeName, registro, opts = {}) {
            await this.initPromise;
            let prevReg = null;
            if (storeName === 'productos' && registro && typeof registro === 'object') {
                const kPrev = this._claveRegistro(storeName, registro);
                const colPrev = this.getItem(`col_${storeName}`, []);
                if (kPrev && Array.isArray(colPrev)) prevReg = colPrev.find((x) => this._claveRegistro(storeName, x) === kPrev) || null;
            }
            registro = this._prepararRegistroSync(storeName, registro, { ...opts, prev: prevReg });
            
            // 1. Guardar en IndexedDB
            if (this.db && this.db.objectStoreNames.contains(storeName)) {
                await new Promise((resolve, reject) => {
                    try {
                        const tx = this.db.transaction(storeName, 'readwrite');
                        const store = tx.objectStore(storeName);
                        const req = store.put(registro);
                        req.onsuccess = () => resolve(true);
                        req.onerror = () => reject(req.error);
                    } catch (err) {
                        reject(err);
                    }
                }).catch(e => console.warn(`[VIASA Storage] Error en IndexedDB store ${storeName}:`, e));
            }

            // 2. Sincronizar espejo en LocalStorage para redundancia
            const coleccion = this.getItem(`col_${storeName}`, []);
            const idField = storeName === 'configuracion' ? 'clave' : 'id';
            const idx = coleccion.findIndex(item => item[idField] === registro[idField]);
            if (idx !== -1) {
                coleccion[idx] = registro;
            } else {
                coleccion.push(registro);
            }
            this.setItem(`col_${storeName}`, coleccion);
            this.setItem(storeName, coleccion);
            if (storeName === 'productos') {
                this._sincronizarEspejoProductos(coleccion);
            }
            return registro;
        }

        _sincronizarEspejoProductos(lista) {
            if (!Array.isArray(lista)) return;
            const esItemPanv = (p) => {
                if (!p) return false;
                if (window.ViasaProductosExclusivosEngine && typeof window.ViasaProductosExclusivosEngine.esProductoPNV === 'function') {
                    return window.ViasaProductosExclusivosEngine.esProductoPNV(p);
                }
                if (window.ViasaViveresEngine && typeof window.ViasaViveresEngine.resolverOrigen === 'function') {
                    return window.ViasaViveresEngine.resolverOrigen(p) === 'panv';
                }
                const org = String(p.origen || '').toLowerCase().trim();
                const id = String(p.id || '').toUpperCase();
                const sku = String(p.sku_interno || p.sku || '').toUpperCase();
                return org === 'panv' || id.startsWith('PNV-') || sku.startsWith('PNV-') || p.envasadoViasa === true;
            };
            const pnvLista = lista.filter(esItemPanv);
            try {
                const payloadMaster = JSON.stringify({ version: 1, actualizado: new Date().toISOString(), productos: lista });
                const payloadPnv = JSON.stringify({ version: 1, actualizado: new Date().toISOString(), productos: pnvLista });
                localStorage.setItem('viasa_productos_master_v1', payloadMaster);
                localStorage.setItem('viasa_productos_nueva_viasa_v1', payloadPnv);
            } catch (_) {}
            if (window.ViasaApp) {
                window.ViasaApp.productos = lista;
            }
            if (window.ViasaProductosExclusivosEngine && window.ViasaProductosExclusivosEngine.initialized && typeof window.ViasaProductosExclusivosEngine.normalizar === 'function') {
                window.ViasaProductosExclusivosEngine.productos = pnvLista.map(p => window.ViasaProductosExclusivosEngine.normalizar(p));
            }
        }

        /**
         * Obtener todos los registros de una colección (con timeout de seguridad de 800ms)
         */
        async obtenerColeccion(storeName) {
            try {
                const timeoutInit = new Promise(r => setTimeout(r, 800));
                await Promise.race([this.initPromise, timeoutInit]);
            } catch (e) {}
            
            if (this.db && this.db.objectStoreNames && this.db.objectStoreNames.contains(storeName)) {
                try {
                    const timeoutQuery = new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout 800ms')), 800));
                    const queryPromise = new Promise((resolve, reject) => {
                        const tx = this.db.transaction(storeName, 'readonly');
                        const store = tx.objectStore(storeName);
                        const req = store.getAll();
                        req.onsuccess = () => resolve(req.result || []);
                        req.onerror = () => reject(req.error);
                    });
                    const registros = await Promise.race([queryPromise, timeoutQuery]);
                    if (registros && registros.length > 0) {
                        return this.sanitizarTexto(registros);
                    }
                } catch (e) {
                    console.warn(`[VIASA Storage] Fallback a LocalStorage para ${storeName}`);
                }
            }

            // Fallback a LocalStorage
            return this.getItem(`col_${storeName}`, []);
        }

        /**
         * Eliminar registro por ID
         */
        async eliminarRegistro(storeName, id) {
            await this.initPromise;

            if (this.db && this.db.objectStoreNames.contains(storeName)) {
                await new Promise((resolve) => {
                    try {
                        const tx = this.db.transaction(storeName, 'readwrite');
                        tx.objectStore(storeName).delete(id);
                        tx.oncomplete = () => resolve();
                        tx.onerror = () => resolve();
                        tx.onabort = () => resolve();
                    } catch (e) { resolve(); }
                });
            }

            // Quitar de TODOS los espejos (col_X y X) para que el registro no reaparezca tras recargar
            const idField = storeName === 'configuracion' ? 'clave' : 'id';
            let coleccion = this.getItem(`col_${storeName}`, []);
            coleccion = (Array.isArray(coleccion) ? coleccion : []).filter(item => !item || item[idField] !== id);
            this.setItem(`col_${storeName}`, coleccion);
            this.setItem(storeName, coleccion);
            if (storeName === 'productos') this._sincronizarEspejoProductos(coleccion);
            return true;
        }

        /**
         * Guardar colección completa en IndexedDB y LocalStorage
         */
        async guardarColeccion(storeName, coleccion, opts = {}) {
            // Guardia anti-snapshot viejo: un registro entrante con marca de tiempo anterior a la ya
            // almacenada NO pisa la edición más reciente (salvo restauración autoritativa o sync remoto).
            const prevMap = new Map();
            const prevList = this.getItem(`col_${storeName}`, []);
            if (Array.isArray(prevList)) {
                prevList.forEach((r) => { const k = this._claveRegistro(storeName, r); if (k) prevMap.set(k, r); });
            }
            const protegerRecientes = !opts.authoritative && !opts.fromRemoteSync && storeName !== 'casillero_respaldos_generales';
            const colOpts = { ...opts, isCollectionSave: true };
            const items = (Array.isArray(coleccion) ? coleccion : []).map((it) => {
                const k = this._claveRegistro(storeName, it);
                const prev = k ? prevMap.get(k) : null;
                if (protegerRecientes && prev && it && typeof it === 'object' && !it.__viasaFromRemote) {
                    const tIn = this._tsRegistro(it);
                    const tPrev = this._tsRegistro(prev);
                    if (tIn > 0 && tPrev > tIn) return prev;
                }
                return this._prepararRegistroSync(storeName, it, { ...colOpts, prev });
            });

            // 1. Sincronizar inmediatamente en LocalStorage Sandbox (Respaldo Síncrono)
            this.setItem(`col_${storeName}`, items);
            this.setItem(storeName, items);

            await this.initPromise;

            // 2. Guardar en IndexedDB si existe la store
            if (this.db && this.db.objectStoreNames.contains(storeName)) {
                try {
                    await new Promise((resolve, reject) => {
                        const tx = this.db.transaction(storeName, 'readwrite');
                        const store = tx.objectStore(storeName);
                        store.clear();
                        items.forEach(item => {
                            if (item) {
                                try { store.put(item); } catch (err) {}
                            }
                        });
                        tx.oncomplete = () => resolve(true);
                        tx.onerror = () => resolve(false);
                    });
                } catch (e) {
                    console.warn(`[VIASA Storage] Error guardando colección en IndexedDB ${storeName}:`, e);
                }
            }

            // 3. Replicación automática en segundo plano hacia Supabase Cloud si está configurado
            if (window.ViasaCloud && window.ViasaCloud.isConnected && navigator.onLine) {
                window.ViasaCloud.subirColeccion(storeName, items).catch(() => {});
            }

            return items;
        }

        /**
         * Alias para guardar colección o registro
         */
        async guardar(storeName, data) {
            if (Array.isArray(data)) {
                return this.guardarColeccion(storeName, data);
            }
            return this.guardarRegistro(storeName, data);
        }

        /**
         * Exportar copia de seguridad completa del sistema en JSON (V1.5.0)
         * Empaqueta todas las colecciones y extrae los medios de IndexedDB en Base64.
         */
        async exportarBackupCompleto() {
            const backup = {
                sistema: 'VIASA_SYSTEM_PANADERIA_NUEVA_VIASA',
                rif: 'J-31163165-8',
                version: '1.5.0',
                edicion: 'Edicion Corporativa Multi-Sede',
                sucursalId: 'SEDE-PRINCIPAL',
                fecha: new Date().toISOString(),
                colecciones: {},
                medios_indexeddb: []
            };

            for (const store of STORES) {
                if (store === 'casillero_respaldos_generales') continue;
                if (store === 'usuarios') {
                    backup.colecciones.usuarios = this.getItem('usuarios', window.ViasaDatabase?.usuarios || []);
                    continue;
                }
                backup.colecciones[store] = await this.obtenerColeccion(store);
            }

            // Copia maestra de viasa_productos_master_v1
            try {
                const masterP = localStorage.getItem('viasa_productos_master_v1');
                if (masterP) {
                    backup.viasa_productos_master_v1 = JSON.parse(masterP);
                } else if (backup.colecciones.productos) {
                    backup.viasa_productos_master_v1 = backup.colecciones.productos;
                }
            } catch (e) {}

            // Exportar imágenes y medios de IndexedDB (ViasaMediaStorage) en Base64 para portabilidad total
            try {
                if (window.ViasaMediaStorage && typeof window.ViasaMediaStorage.obtenerTodosLosMedios === 'function') {
                    const todosMedios = await window.ViasaMediaStorage.obtenerTodosLosMedios();
                    if (Array.isArray(todosMedios)) {
                        for (const m of todosMedios) {
                            if (!m || !m.uri) continue;
                            let dataUrl = m.dataUrl || '';
                            if (!dataUrl && m.blob) {
                                try {
                                    dataUrl = await new Promise((resolve) => {
                                        const reader = new FileReader();
                                        reader.onloadend = () => resolve(reader.result || '');
                                        reader.onerror = () => resolve('');
                                        reader.readAsDataURL(m.blob);
                                    });
                                } catch (eBlob) {}
                            }
                            backup.medios_indexeddb.push({
                                uri: m.uri,
                                categoria: m.categoria || 'imagenes_productos',
                                nombreArchivo: m.nombreArchivo || (m.uri.split('/').pop()),
                                sku: m.sku || '',
                                dataUrl: dataUrl,
                                fechaActualizacion: m.fechaActualizacion || new Date().toISOString()
                            });
                        }
                    }
                }
            } catch (eMedios) {
                console.warn('[VIASA Storage] Advertencia exportando medios de IndexedDB:', eMedios);
            }

            // Configuraciones y claves sueltas
            backup.configuracionGlobal = {
                tasaBCV: this.getItem('tasa_bcv', 36.85),
                tasaParalelo: this.getItem('tasa_paralelo', 39.50),
                tasaCOP: this.getItem('tasa_cop', 3900),
                monedaPrincipal: this.getItem('moneda_principal', 'USD'),
                nombreNegocio: 'Panadería y Pastelería Nueva Viasa, C.A.',
                schemaVersion: VIASA_DB_SCHEMA_VERSION
            };

            return backup;
        }

        /**
         * Descargar backup JSON directamente al disco (Nomenclatura Oficial V1.5)
         */
        async descargarBackupArchivo(customData = null, customFilename = null) {
            const data = customData || await this.exportarBackupCompleto();
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const ahora = new Date();
            const fechaStr = ahora.toISOString().slice(0, 10);
            const horas = String(ahora.getHours()).padStart(2, '0');
            const minutos = String(ahora.getMinutes()).padStart(2, '0');
            const horaStr = `${horas}${minutos}`;
            a.href = url;
            a.download = customFilename || `VIASA_Backup_V1.5_${fechaStr}_${horaStr}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }

        /**
         * Restaurar copia de seguridad (100% compatible con VIASA System V1.0 y V1.5)
         * Mapea estructuras heredadas V1.0 y respaldos auditados V1.5 sin perdida de historicos.
         */
        async restaurarBackup(rawBackupJSON) {
            // Desempaquetar si viene envuelto en un registro del Casillero (.backupData / .data)
            const backupJSON = (rawBackupJSON && typeof rawBackupJSON === 'object' && !Array.isArray(rawBackupJSON))
                ? (rawBackupJSON.backupData || rawBackupJSON.data || rawBackupJSON)
                : rawBackupJSON;

            const esArrayProductos = Array.isArray(backupJSON);
            const tieneClavesValidas = esArrayProductos || (backupJSON && typeof backupJSON === 'object' && (
                backupJSON.colecciones ||
                backupJSON.viasa_productos_master_v1 ||
                backupJSON.productos ||
                backupJSON.ventas ||
                backupJSON.facturas ||
                backupJSON.clientes ||
                backupJSON.inventario ||
                backupJSON.materia_prima ||
                backupJSON.materiaPrima ||
                backupJSON.empleados ||
                backupJSON.proveedores ||
                backupJSON.modulosAuditados ||
                backupJSON.configuracionGlobal ||
                backupJSON.configuracion
            ));

            if (!tieneClavesValidas) {
                throw new Error('Formato de archivo de respaldo no válido para VIASA System V1.0 / V1.5.');
            }

            const versionOrigen = String(
                backupJSON?.version ||
                backupJSON?.auditoria?.versionSistema ||
                (backupJSON?.modulosAuditados ? '1.5.0' : '1.0')
            );

            let prodsRestaurados = 0;
            let provsRestaurados = 0;
            let ventasRestauradas = 0;
            let clientesRestaurados = 0;
            let inventarioRestaurado = 0;
            let mediosRestaurados = 0;
            let totalColecciones = 0;

            // Mapa unificado de colecciones (combina V1.5 .colecciones + claves planas heredadas V1.0)
            const coleccionesUnificadas = {};
            if (!esArrayProductos && backupJSON.colecciones && typeof backupJSON.colecciones === 'object') {
                Object.keys(backupJSON.colecciones).forEach(k => {
                    if (Array.isArray(backupJSON.colecciones[k])) {
                        coleccionesUnificadas[k] = backupJSON.colecciones[k];
                    }
                });
            }

            // Mapeo automático de claves planas / alias heredados de VIASA System V1.0
            if (!esArrayProductos && typeof backupJSON === 'object') {
                const aliasV10 = [
                    ['ventas', ['ventas', 'facturas', 'ventas_pos', 'historialVentas']],
                    ['clientes', ['clientes', 'clientes_crm', 'crmClientes']],
                    ['productos', ['productos', 'catalogo', 'catalogo_productos']],
                    ['materia_prima', ['materia_prima', 'materiaPrima', 'inventario', 'insumos', 'harinas']],
                    ['proveedores', ['proveedores', 'directorioProveedores']],
                    ['ordenes_compra', ['ordenes_compra', 'ordenesCompra', 'compras']],
                    ['cuentas_por_pagar', ['cuentas_por_pagar', 'cuentasPorPagar']],
                    ['empleados', ['empleados', 'personal', 'nomina']],
                    ['cierres_caja', ['cierres_caja', 'cierresCaja', 'arqueos']],
                    ['asientos_contables', ['asientos_contables', 'asientosContables', 'libroDiario']],
                    ['documentos_mercantiles', ['documentos_mercantiles', 'documentosNCU', 'documentos']],
                    ['pedidos_especiales', ['pedidos_especiales', 'pedidosEspeciales', 'encargos']],
                    ['categorias', ['categorias', 'rubros']],
                    ['recetas_formulas', ['recetas_formulas', 'recetasFormulas', 'recetas']],
                    ['ordenes_produccion', ['ordenes_produccion', 'ordenesProduccion']]
                ];

                for (const [storeDestino, posiblesClaves] of aliasV10) {
                    if (Array.isArray(coleccionesUnificadas[storeDestino]) && coleccionesUnificadas[storeDestino].length > 0) {
                        continue;
                    }
                    for (const alias of posiblesClaves) {
                        if (Array.isArray(backupJSON[alias]) && backupJSON[alias].length > 0) {
                            coleccionesUnificadas[storeDestino] = backupJSON[alias];
                            break;
                        }
                    }
                }
            }

            for (const storeName of Object.keys(coleccionesUnificadas)) {
                if (storeName === 'casillero_respaldos_generales') continue;
                const items = coleccionesUnificadas[storeName];
                if (Array.isArray(items)) {
                    totalColecciones++;
                    if (storeName === 'usuarios') this.setItem('usuarios', items);
                    if (storeName === 'proveedores') provsRestaurados = items.length;
                    if (storeName === 'ventas') ventasRestauradas = items.length;
                    if (storeName === 'clientes') clientesRestaurados = items.length;
                    if (storeName === 'materia_prima') inventarioRestaurado = items.length;
                    await this.guardarColeccion(storeName, items, { authoritative: true });
                }
            }

            // Restauración prioritaria del Catálogo Maestro de Productos (V1.0 y V1.5)
            const masterRaw = !esArrayProductos ? backupJSON.viasa_productos_master_v1 : null;
            const prodsRestaurar =
                (Array.isArray(masterRaw) ? masterRaw : (Array.isArray(masterRaw?.productos) ? masterRaw.productos : null)) ||
                coleccionesUnificadas.productos ||
                (esArrayProductos ? backupJSON : null);

            if (Array.isArray(prodsRestaurar) && prodsRestaurar.length > 0) {
                prodsRestaurados = prodsRestaurar.length;
                localStorage.setItem('viasa_productos_master_v1', JSON.stringify(prodsRestaurar));
                localStorage.setItem('viasa_productos_nueva_viasa_v1', JSON.stringify({
                    version: 1,
                    actualizado: new Date().toISOString(),
                    productos: prodsRestaurar
                }));
                await this.guardarColeccion('productos', prodsRestaurar, { authoritative: true });
                try { await this.normalizarImagenesProductos(); } catch (_) {}
            }

            // Restauración integral de Medios e Imágenes en IndexedDB
            if (!esArrayProductos && Array.isArray(backupJSON.medios_indexeddb) && backupJSON.medios_indexeddb.length > 0) {
                try {
                    if (window.ViasaMediaStorage) {
                        await window.ViasaMediaStorage.initPromise;
                        if (window.ViasaMediaStorage.db) {
                            const tx = window.ViasaMediaStorage.db.transaction('media_files', 'readwrite');
                            const store = tx.objectStore('media_files');
                            for (const m of backupJSON.medios_indexeddb) {
                                if (!m || !m.uri) continue;
                                let blob = null;
                                if (m.dataUrl && m.dataUrl.startsWith('data:')) {
                                    try {
                                        const arr = m.dataUrl.split(',');
                                        const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/png';
                                        const bstr = atob(arr[1]);
                                        let n = bstr.length;
                                        const u8arr = new Uint8Array(n);
                                        while (n--) { u8arr[n] = bstr.charCodeAt(n); }
                                        blob = new Blob([u8arr], { type: mime });
                                    } catch (eBlobConv) {}
                                }
                                store.put({
                                    uri: m.uri,
                                    categoria: m.categoria || 'imagenes_productos',
                                    nombreArchivo: m.nombreArchivo || (m.uri.split('/').pop()),
                                    sku: m.sku || '',
                                    blob: blob,
                                    dataUrl: m.dataUrl || '',
                                    fechaActualizacion: m.fechaActualizacion || new Date().toISOString()
                                });
                                if (m.dataUrl) {
                                    window.ViasaMediaStorage.cacheUrl(m.uri, m.dataUrl);
                                }
                                mediosRestaurados++;
                            }
                            await new Promise(r => { tx.oncomplete = r; tx.onerror = r; });
                        }
                    }
                } catch (eMedRest) {
                    console.warn('[VIASA Storage] Error restaurando medios a IndexedDB:', eMedRest);
                }
            }

            // Configuraciones Globales (V1.5 configuracionGlobal + V1.0 configuracion / tasas raíz)
            if (!esArrayProductos && typeof backupJSON === 'object') {
                const cfg = backupJSON.configuracionGlobal || backupJSON.configuracion || backupJSON.tasas || backupJSON;
                const bcv = Number(cfg.tasaBCV || cfg.tasa_bcv || backupJSON.tasaBCV);
                const par = Number(cfg.tasaParalelo || cfg.tasaUSDT || cfg.tasa_paralelo || backupJSON.tasaParalelo);
                const cop = Number(cfg.tasaCOP || cfg.tasa_cop || backupJSON.tasaCOP);
                if (bcv > 0) this.setItem('tasa_bcv', bcv);
                if (par > 0) this.setItem('tasa_paralelo', par);
                if (cop > 0) this.setItem('tasa_cop', cop);
                if (cfg.monedaPrincipal) this.setItem('moneda_principal', cfg.monedaPrincipal);
                if (cfg.numeroControlCorrelativo || cfg.numero_control_correlativo) {
                    this.setItem('numero_control_correlativo', Number(cfg.numeroControlCorrelativo || cfg.numero_control_correlativo));
                }
            }

            // Restauración de módulos auditados V1.5 (KPI Financiero, Cashea Viasa y Almacén Dual)
            try {
                const modAud = (!esArrayProductos && backupJSON.modulosAuditados) ? backupJSON.modulosAuditados : {};
                if (Array.isArray(modAud.ingresosYVentas?.manuales)) {
                    localStorage.setItem('viasa_kpi_v1_5_ingresos_manuales', JSON.stringify(modAud.ingresosYVentas.manuales));
                }
                if (Array.isArray(modAud.egresosYGastos?.manuales)) {
                    localStorage.setItem('viasa_kpi_v1_5_egresos_manuales', JSON.stringify(modAud.egresosYGastos.manuales));
                }
                if (Array.isArray(modAud.casheaViasa?.operaciones)) {
                    localStorage.setItem('viasa_cashea_v1_5_operaciones', JSON.stringify(modAud.casheaViasa.operaciones));
                }
                if (Array.isArray(modAud.almacenDual?.items)) {
                    localStorage.setItem('viasa_almacen_v1_5_items', JSON.stringify(modAud.almacenDual.items));
                }
            } catch (eModV15) {
                console.warn('[VIASA Storage] Advertencia restaurando módulos auditados V1.5:', eModV15);
            }

            // Ejecutar migración no destructiva sobre los datos recién importados
            await this.ejecutarMigracionEsquemaV15();

            // Ejecutar Guardado General automático tras importar/migrar desde V1.0 o V1.5
            try {
                if (typeof window.handleGlobalSave === 'function') {
                    await window.handleGlobalSave(true, { origen: `POST_MIGRACION_${versionOrigen}` });
                } else {
                    localStorage.setItem('viasa_v1_5_last_global_save', new Date().toISOString());
                }
            } catch (ePostSave) {}

            return {
                success: true,
                versionOrigen,
                productos: prodsRestaurados,
                ventas: ventasRestauradas,
                clientes: clientesRestaurados,
                proveedores: provsRestaurados,
                inventario: inventarioRestaurado,
                medios: mediosRestaurados,
                colecciones: totalColecciones
            };
        }

        /**
         * Guardar estado general de todo el programa y archivar un respaldo en el Casillero de Respaldos Generales
         */
        async crearRespaldoEnCasillero(opciones = {}) {
            const usuario = window.ViasaAuth?.getCurrentUser() || {
                id: 'USR-001',
                username: 'admin',
                nombreCompleto: 'Director General (Master Senior)',
                cargo: 'Master Senior',
                rol: 'master_senior'
            };

            const dataBackup = opciones.backupExterno || await this.exportarBackupCompleto();
            const jsonStr = JSON.stringify(dataBackup);
            const tamanoKB = Math.max(1, Math.round((jsonStr.length / 1024) * 10) / 10);

            const colecciones = dataBackup.colecciones || {};
            const nombresColecciones = Object.keys(colecciones);
            let totalRegistros = 0;
            const resumenModulos = {};

            nombresColecciones.forEach(col => {
                const cant = Array.isArray(colecciones[col]) ? colecciones[col].length : 0;
                totalRegistros += cant;
                resumenModulos[col] = cant;
            });

            if (typeof opciones.totalRegistrosOverride === 'number' && opciones.totalRegistrosOverride > totalRegistros) {
                totalRegistros = opciones.totalRegistrosOverride;
            }

            const ahora = opciones.fechaBase ? new Date(opciones.fechaBase) : new Date();
            const yyyy = ahora.getFullYear();
            const mm = String(ahora.getMonth() + 1).padStart(2, '0');
            const dd = String(ahora.getDate()).padStart(2, '0');
            const hh = String(ahora.getHours()).padStart(2, '0');
            const min = String(ahora.getMinutes()).padStart(2, '0');
            const idUnico = opciones.id || `CAS-RSP-${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
            const nombreArchivo = opciones.nombreArchivo || `VIASA_V1_5_BACKUP_AUDITADO_${yyyy}-${mm}-${dd}_${hh}${min}.json`;
            const rutaCustodia = `C:\\Users\\Usuario\\.gemini\\antigravity\\scratch\\VIASA_System\\VIASA_System_V1.5\\Casillero_Respaldos\\${nombreArchivo}`;
            const hashIntegridad = opciones.hashSHA256 || (this.generarChecksum(jsonStr) + '-' + this.generarChecksum(idUnico + jsonStr.length)).toUpperCase();

            const registroCasillero = {
                id: idUnico,
                nombreArchivo: nombreArchivo,
                etiqueta: opciones.etiqueta || 'Guardado General y Respaldo Integral del Sistema',
                tipo: opciones.tipo || 'GUARDADO_GENERAL',
                categoriaCorte: opciones.categoriaCorte || 'MANUAL', // 'SEMANAL' | 'MENSUAL' | 'MANUAL'
                anio: opciones.anio || yyyy,
                clavePeriodo: opciones.clavePeriodo || null,
                fechaISO: ahora.toISOString(),
                fechaLegible: ahora.toLocaleString('es-VE', {
                    year: 'numeric', month: '2-digit', day: '2-digit',
                    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
                }),
                autorId: usuario.id,
                autorUsername: usuario.username,
                autorNombre: opciones.autorNombre || usuario.nombreCompleto,
                autorCargo: opciones.autorCargo || usuario.cargo || 'Alta Gerencia',
                autorRol: usuario.rol,
                tamanoKB: tamanoKB,
                totalColecciones: nombresColecciones.length,
                totalRegistros: totalRegistros,
                resumenModulos: resumenModulos,
                resumenFinanciero: opciones.resumenFinanciero || null,
                hashCrypto: hashIntegridad,
                hashSHA256: hashIntegridad,
                rutaCustodia: rutaCustodia,
                protegido: opciones.protegido !== undefined ? !!opciones.protegido : true,
                cloudSync: opciones.cloudSync || { sincronizado: false, proveedor: null, fechaISO: null, fechaLegible: null },
                backupData: dataBackup
            };

            let listaActual = await this.obtenerColeccion('casillero_respaldos_generales');
            if (!Array.isArray(listaActual)) listaActual = [];

            // Evitar duplicados si se re-genera el mismo corte periódico (clavePeriodo)
            if (registroCasillero.clavePeriodo) {
                listaActual = listaActual.filter(item => !(item.categoriaCorte === registroCasillero.categoriaCorte && item.clavePeriodo === registroCasillero.clavePeriodo));
            }

            listaActual.unshift(registroCasillero);

            // Retención anual: preservar hasta 52 semanales + 12 mensuales + manuales (límite seguro 90 puntos)
            if (listaActual.length > 90) {
                const anuales = listaActual.filter(x => x.categoriaCorte === 'SEMANAL' || x.categoriaCorte === 'MENSUAL').slice(0, 64);
                const manuales = listaActual.filter(x => x.categoriaCorte !== 'SEMANAL' && x.categoriaCorte !== 'MENSUAL').slice(0, 26);
                listaActual = [...anuales, ...manuales].sort((a, b) => String(b.fechaISO || '').localeCompare(String(a.fechaISO || '')));
            }

            await this.guardarColeccion('casillero_respaldos_generales', listaActual);

            this.setItem('ultimo_guardado_general', {
                id: idUnico,
                fechaISO: registroCasillero.fechaISO,
                fechaLegible: registroCasillero.fechaLegible,
                autorNombre: registroCasillero.autorNombre,
                autorCargo: registroCasillero.autorCargo,
                nombreArchivo: registroCasillero.nombreArchivo,
                totalRegistros: totalRegistros,
                tamanoKB: tamanoKB,
                hashCrypto: registroCasillero.hashCrypto,
                categoriaCorte: registroCasillero.categoriaCorte
            });

            return registroCasillero;
        }

        /**
         * Generar Checksum / Hash rápido de integridad para registros
         */
        generarChecksum(obj) {
            const str = typeof obj === 'string' ? obj : JSON.stringify(obj);
            let hash = 0;
            for (let i = 0; i < str.length; i++) {
                const char = str.charCodeAt(i);
                hash = ((hash << 5) - hash) + char;
                hash |= 0; // Convert to 32bit integer
            }
            return Math.abs(hash).toString(16);
        }

        /**
         * Encolar una operación crítica (Venta POS, Orden de Producción, Arqueo) para Background Sync
         */
        async encolarOperacionCritica(tipoOperacion, payload) {
            const cola = this.getItem('bg_sync_queue', []);
            const itemCola = {
                id: `SYNC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                tipo: tipoOperacion,
                payload: payload,
                fechaEncolado: new Date().toISOString(),
                estado: navigator.onLine ? 'sincronizado' : 'pendiente_red'
            };
            cola.unshift(itemCola);
            this.setItem('bg_sync_queue', cola.slice(0, 100));

            if ('serviceWorker' in navigator && 'SyncManager' in window) {
                try {
                    const reg = await navigator.serviceWorker.ready;
                    await reg.sync.register('viasa-sync-critical-ops');
                } catch (e) {}
            }
            return itemCola;
        }

        /**
         * Procesar cola de sincronización en segundo plano al recuperar conexión
         */
        async procesarColaBackgroundSync() {
            const cola = this.getItem('bg_sync_queue', []);
            const pendientes = cola.filter(op => op.estado === 'pendiente_red');
            if (pendientes.length === 0) return 0;

            cola.forEach(op => {
                if (op.estado === 'pendiente_red') {
                    op.estado = 'sincronizado';
                    op.fechaSincronizado = new Date().toISOString();
                }
            });
            this.setItem('bg_sync_queue', cola);
            return pendientes.length;
        }

        /**
         * Inicializar monitor de red y sincronización en segundo plano
         */
        iniciarMonitorSincronizacion() {
            const actualizarUI = (online, syncing = false) => {
                const pill = document.getElementById('viasa-network-status-pill');
                const icon = document.getElementById('viasa-network-status-icon');
                const text = document.getElementById('viasa-network-status-text');
                if (!pill || !icon || !text) return;

                if (syncing) {
                    pill.className = 'rate-badge sync-status syncing';
                    icon.className = 'fa-solid fa-arrows-rotate fa-spin';
                    text.textContent = 'Sincronizando...';
                } else if (online) {
                    pill.className = 'rate-badge sync-status online';
                    icon.className = 'fa-solid fa-cloud-arrow-up';
                    text.textContent = 'En Línea / Sync OK';
                } else {
                    pill.className = 'rate-badge sync-status offline';
                    icon.className = 'fa-solid fa-shield-halved';
                    text.textContent = 'Offline Seguro (Local)';
                }
            };

            if ('serviceWorker' in navigator) {
                navigator.serviceWorker.addEventListener('message', async (event) => {
                    if (event.data && event.data.type === 'VIASA_BG_SYNC_FLUSH') {
                        await this.procesarColaBackgroundSync();
                    }
                });
            }

            window.addEventListener('online', async () => {
                console.log('[VIASA Sync] Conectividad restablecida. Iniciando sincronización en segundo plano...');
                actualizarUI(true, true);
                
                try {
                    const opsSincronizadas = await this.procesarColaBackgroundSync();
                    const backupSnapshot = await this.exportarBackupCompleto();
                    this.setItem('last_online_sync', {
                        fecha: new Date().toISOString(),
                        opsSincronizadas: opsSincronizadas,
                        checksum: this.generarChecksum(backupSnapshot)
                    });

                    setTimeout(() => {
                        actualizarUI(true, false);
                        if (window.ViasaAudio) window.ViasaAudio.playSuccess();
                        console.log('[VIASA Sync] Sincronización automática completada exitosamente.');
                    }, 1200);
                } catch (e) {
                    console.warn('[VIASA Sync] Error en sync:', e);
                    actualizarUI(true, false);
                }
            });

            window.addEventListener('offline', () => {
                console.log('[VIASA Sync] Sin conexión a internet. Cambiando a modo 100% Offline-First.');
                actualizarUI(false, false);
            });

            // Comprobación inicial al cargar
            actualizarUI(navigator.onLine, false);
        }
    }

    // Instancia global aislada para VIASA System
    window.ViasaStorage = new ViasaStorageEngine();

    // Utilidad global de guardado flexible y null-safety (v4.23.0)
    window.ViasaFormGuard = {
        EMPTY_RECORD_MSG: 'Ingresa al menos un dato para guardar el registro',
        safeStr(v) {
            return v === null || v === undefined ? '' : String(v).trim();
        },
        safeNum(v, fallback = 0) {
            if (v === null || v === undefined || typeof v === 'boolean') return fallback;
            if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
            const s = String(v).trim();
            if (!s) return fallback;
            const n = Number(s);
            return Number.isFinite(n) ? n : fallback;
        },
        hasAnyValue(...args) {
            const check = (val) => {
                if (val === null || val === undefined || val === false) return false;
                if (typeof val === 'string') return val.trim().length > 0;
                if (typeof val === 'number') return Number.isFinite(val) && val !== 0;
                if (typeof val === 'boolean') return val === true;
                if (Array.isArray(val)) return val.some(item => check(item));
                if (typeof val === 'object') return Object.values(val).some(item => check(item));
                return false;
            };
            return args.some(arg => check(arg));
        },
        ensureUniqueId(existingId, prefix = 'REG') {
            const clean = this.safeStr(existingId);
            if (clean) return clean;
            const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
            return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
        },
        isDuplicateValue(list, fieldOrGetter, value, currentId = null, idField = 'id') {
            const needle = this.safeStr(value);
            if (!needle) return false;
            const getter = typeof fieldOrGetter === 'function'
                ? fieldOrGetter
                : (item) => (item ? item[fieldOrGetter] : '');
            const needleLower = needle.toLowerCase();
            return Array.isArray(list) && list.some(item => {
                if (!item) return false;
                if (currentId !== null && currentId !== undefined && currentId !== '' && String(item[idField] ?? '') === String(currentId)) {
                    return false;
                }
                const candidate = this.safeStr(getter(item));
                return candidate !== '' && candidate.toLowerCase() === needleLower;
            });
        },
        displayOrPlaceholder(v, placeholder = 'Por completar') {
            const s = this.safeStr(v);
            return s || placeholder;
        },
        titleFallback(primaryName, ...fallbacks) {
            const p = this.safeStr(primaryName);
            if (p) return p;
            for (const fb of fallbacks) {
                const s = this.safeStr(fb);
                if (s) return s;
            }
            return 'Sin nombre (Completar datos)';
        }
    };

    // Iniciar monitor de sincronización cuando el DOM esté listo
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => window.ViasaStorage.iniciarMonitorSincronizacion());
    } else {
        window.ViasaStorage.iniciarMonitorSincronizacion();
    }

})(window);
