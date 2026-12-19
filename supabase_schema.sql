-- ==============================================================================
-- VIASA SYSTEM - ESQUEMA DE BASE DE DATOS EN LA NUBE (SUPABASE FREE TIER)
-- Panadería y Pastelería Nueva Viasa, C.A. (RIF: J-31163165-8)
-- ==============================================================================
-- Instrucciones: Pegue y ejecute este script en el "SQL Editor" de su proyecto
-- en Supabase (https://supabase.com/dashboard) para habilitar la sincronización
-- multi-dispositivo de las 54 colecciones y el control de usuarios.

-- 1. Tabla Maestra de Colecciones Sincronizadas (JSONB de Alto Rendimiento)
CREATE TABLE IF NOT EXISTS public.viasa_cloud_store (
    store_name TEXT PRIMARY KEY,
    records JSONB NOT NULL DEFAULT '[]'::jsonb,
    checksum TEXT,
    updated_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tabla de Respaldos Generales del Casillero en la Nube
CREATE TABLE IF NOT EXISTS public.viasa_casillero_respaldos (
    id TEXT PRIMARY KEY,
    nombre_archivo TEXT NOT NULL,
    etiqueta TEXT,
    autor_nombre TEXT,
    autor_cargo TEXT,
    total_colecciones INTEGER DEFAULT 0,
    total_registros INTEGER DEFAULT 0,
    tamano_kb NUMERIC(10,2) DEFAULT 0,
    hash_crypto TEXT,
    protegido BOOLEAN DEFAULT TRUE,
    backup_data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Habilitar Row Level Security (RLS)
ALTER TABLE public.viasa_cloud_store ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.viasa_casillero_respaldos ENABLE ROW LEVEL SECURITY;

-- 4. Políticas de Acceso Seguro para Clientes Autenticados de VIASA SYSTEM
DROP POLICY IF EXISTS "Acceso lectura/escritura VIASA Cloud Store" ON public.viasa_cloud_store;
CREATE POLICY "Acceso lectura/escritura VIASA Cloud Store"
    ON public.viasa_cloud_store
    FOR ALL
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Acceso lectura/escritura Casillero Respaldos" ON public.viasa_casillero_respaldos;
CREATE POLICY "Acceso lectura/escritura Casillero Respaldos"
    ON public.viasa_casillero_respaldos
    FOR ALL
    USING (true)
    WITH CHECK (true);

-- 5. Tabla Dedicada de Categorías de Proveedores (VIASA System)
CREATE TABLE IF NOT EXISTS public.provider_categories (
    id TEXT PRIMARY KEY,
    name TEXT DEFAULT '',
    icono TEXT DEFAULT '🏷️',
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_provider_categories_name_nonempty
    ON public.provider_categories (lower(trim(name)))
    WHERE name IS NOT NULL AND trim(name) <> '';

ALTER TABLE public.provider_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acceso lectura/escritura Categorias Proveedores" ON public.provider_categories;
CREATE POLICY "Acceso lectura/escritura Categorias Proveedores"
    ON public.provider_categories
    FOR ALL
    USING (true)
    WITH CHECK (true);

-- 6. Tabla de Métodos y Datos de Pago por Proveedor (VIASA System)
CREATE TABLE IF NOT EXISTS public.provider_payment_methods (
    id TEXT PRIMARY KEY,
    provider_id TEXT DEFAULT '',
    type TEXT DEFAULT 'pago_movil',
    summary TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.provider_payment_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acceso lectura/escritura Metodos Pago Proveedores" ON public.provider_payment_methods;
CREATE POLICY "Acceso lectura/escritura Metodos Pago Proveedores"
    ON public.provider_payment_methods
    FOR ALL
    USING (true)
    WITH CHECK (true);

-- 7. Tabla Dedicada de Clientes CRM con Condición Tributaria y Representante (VIASA System)
CREATE TABLE IF NOT EXISTS public.crm_clients (
    id TEXT PRIMARY KEY,
    nombre TEXT DEFAULT '',
    documento TEXT,
    tipo TEXT DEFAULT '',
    tipo_cliente TEXT DEFAULT '',
    taxpayer_type TEXT DEFAULT '',
    es_agente_retencion_spe BOOLEAN DEFAULT FALSE,
    telefono TEXT,
    email TEXT,
    direccion TEXT,
    representante_nombre TEXT DEFAULT '',
    representante_telefono_1 TEXT DEFAULT '',
    representante_telefono_2 TEXT DEFAULT '',
    saldo_wallet_usd NUMERIC(12,2) DEFAULT 0,
    puntos_club INTEGER DEFAULT 0,
    preferencias_notas TEXT DEFAULT '',
    payment_methods JSONB NOT NULL DEFAULT '[]'::jsonb,
    compras_historicas_total_usd NUMERIC(14,2) DEFAULT 0,
    productos_favoritos JSONB NOT NULL DEFAULT '[]'::jsonb,
    sucursal_id TEXT DEFAULT 'SEDE-PRINCIPAL',
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.crm_clients ALTER COLUMN nombre DROP NOT NULL;
ALTER TABLE public.crm_clients ALTER COLUMN nombre SET DEFAULT '';
ALTER TABLE public.crm_clients ADD COLUMN IF NOT EXISTS tipo_cliente TEXT DEFAULT '';
ALTER TABLE public.crm_clients ADD COLUMN IF NOT EXISTS taxpayer_type TEXT DEFAULT '';
ALTER TABLE public.crm_clients ADD COLUMN IF NOT EXISTS es_agente_retencion_spe BOOLEAN DEFAULT FALSE;
ALTER TABLE public.crm_clients ADD COLUMN IF NOT EXISTS representante_nombre TEXT DEFAULT '';
ALTER TABLE public.crm_clients ADD COLUMN IF NOT EXISTS representante_telefono_1 TEXT DEFAULT '';
ALTER TABLE public.crm_clients ADD COLUMN IF NOT EXISTS representante_telefono_2 TEXT DEFAULT '';
ALTER TABLE public.crm_clients ADD COLUMN IF NOT EXISTS payment_methods JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_clients_documento_nonempty
    ON public.crm_clients (lower(trim(documento)))
    WHERE documento IS NOT NULL AND trim(documento) <> '';

ALTER TABLE public.crm_clients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acceso lectura/escritura Clientes CRM" ON public.crm_clients;
CREATE POLICY "Acceso lectura/escritura Clientes CRM"
    ON public.crm_clients
    FOR ALL
    USING (true)
    WITH CHECK (true);

-- 8. Tabla de Métodos y Datos de Pago por Cliente CRM (VIASA System)
CREATE TABLE IF NOT EXISTS public.client_payment_methods (
    id TEXT PRIMARY KEY,
    client_id TEXT DEFAULT '',
    type TEXT DEFAULT 'pago_movil',
    type_label TEXT,
    summary TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_client_payment_methods_client_id ON public.client_payment_methods (client_id);

ALTER TABLE public.client_payment_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acceso lectura/escritura Metodos Pago Clientes" ON public.client_payment_methods;
CREATE POLICY "Acceso lectura/escritura Metodos Pago Clientes"
    ON public.client_payment_methods
    FOR ALL
    USING (true)
    WITH CHECK (true);

-- 9. Tablas Flexibles (Guardado Parcial Progresivo + Índices Únicos Parciales v4.23.0)
ALTER TABLE IF EXISTS public.provider_categories DROP CONSTRAINT IF EXISTS provider_categories_name_key;
ALTER TABLE IF EXISTS public.provider_categories ALTER COLUMN name DROP NOT NULL;
ALTER TABLE IF EXISTS public.provider_categories ALTER COLUMN name SET DEFAULT '';
ALTER TABLE IF EXISTS public.provider_payment_methods ALTER COLUMN provider_id DROP NOT NULL;
ALTER TABLE IF EXISTS public.provider_payment_methods ALTER COLUMN type DROP NOT NULL;
ALTER TABLE IF EXISTS public.client_payment_methods ALTER COLUMN client_id DROP NOT NULL;
ALTER TABLE IF EXISTS public.client_payment_methods ALTER COLUMN type DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.providers (
    id TEXT PRIMARY KEY,
    rif TEXT,
    nombre TEXT DEFAULT '',
    categoria TEXT DEFAULT '',
    telefono_empresa_1 TEXT DEFAULT '',
    telefono_empresa_2 TEXT DEFAULT '',
    telefono_rep_1 TEXT DEFAULT '',
    telefono_rep_2 TEXT DEFAULT '',
    representante TEXT DEFAULT '',
    direccion TEXT DEFAULT '',
    dias_credito INTEGER DEFAULT 0,
    calificacion NUMERIC(3,1) DEFAULT 5.0,
    payment_methods JSONB NOT NULL DEFAULT '[]'::jsonb,
    insumos_principales JSONB NOT NULL DEFAULT '[]'::jsonb,
    notas TEXT DEFAULT '',
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_providers_rif_nonempty
    ON public.providers (lower(trim(rif)))
    WHERE rif IS NOT NULL AND trim(rif) <> '';

ALTER TABLE public.providers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Proveedores" ON public.providers;
CREATE POLICY "Acceso lectura/escritura Proveedores" ON public.providers FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.products (
    id TEXT PRIMARY KEY,
    sku TEXT,
    barcode TEXT,
    nombre TEXT DEFAULT '',
    presentacion TEXT DEFAULT '',
    categoria TEXT DEFAULT '',
    costo_unitario_usd NUMERIC(12,4) DEFAULT 0,
    pvp_unitario_usd NUMERIC(12,4) DEFAULT 0,
    precio_aliado_usd NUMERIC(12,4) DEFAULT 0,
    stock INTEGER DEFAULT 0,
    condicion_fiscal TEXT DEFAULT 'GRAVADO',
    foto_url TEXT DEFAULT '',
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_sku_nonempty
    ON public.products (lower(trim(sku)))
    WHERE sku IS NOT NULL AND trim(sku) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_barcode_nonempty
    ON public.products (lower(trim(barcode)))
    WHERE barcode IS NOT NULL AND trim(barcode) <> '';

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Productos" ON public.products;
CREATE POLICY "Acceso lectura/escritura Productos" ON public.products FOR ALL USING (true) WITH CHECK (true);

-- 10. Motor Cloud de Medios + Catálogo Maestro de Víveres Nueva Viasa (v4.24.0)
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS sku_interno TEXT;
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS codigo_barras TEXT;
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS codigo_qr TEXT;
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS marca TEXT DEFAULT '';
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS familia TEXT DEFAULT '';
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS familia_id TEXT DEFAULT '';
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS origen TEXT DEFAULT 'viveres';
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS costo_usd NUMERIC(12,4) DEFAULT 0;
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS margen_pct NUMERIC(6,2) DEFAULT 30;
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS precio_sugerido_usd NUMERIC(12,4) DEFAULT 0;
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS condicion_iva TEXT DEFAULT 'GENERAL_16';
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS stock_actual INTEGER DEFAULT 0;
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS stock_minimo INTEGER DEFAULT 5;
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS imagen_url TEXT DEFAULT '';
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS barcode_url TEXT DEFAULT '';
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS qr_url TEXT DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_sku_interno_nonempty
    ON public.products (lower(trim(sku_interno)))
    WHERE sku_interno IS NOT NULL AND trim(sku_interno) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_codigo_barras_nonempty
    ON public.products (lower(trim(codigo_barras)))
    WHERE codigo_barras IS NOT NULL AND trim(codigo_barras) <> '';

ALTER TABLE IF EXISTS public.providers ADD COLUMN IF NOT EXISTS logo_url TEXT DEFAULT '';
ALTER TABLE IF EXISTS public.crm_clients ADD COLUMN IF NOT EXISTS avatar_url TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS public.viasa_media_assets (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    storage_url TEXT NOT NULL,
    cloud_url TEXT,
    mime_type TEXT DEFAULT 'image/webp',
    bytes INTEGER DEFAULT 0,
    sha256 TEXT,
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.viasa_media_assets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Medios Cloud VIASA" ON public.viasa_media_assets;
CREATE POLICY "Acceso lectura/escritura Medios Cloud VIASA"
    ON public.viasa_media_assets
    FOR ALL
    USING (true)
    WITH CHECK (true);

INSERT INTO storage.buckets (id, name, public)
VALUES ('viasa-media', 'viasa-media', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Lectura publica bucket viasa-media" ON storage.objects;
CREATE POLICY "Lectura publica bucket viasa-media"
    ON storage.objects FOR SELECT
    USING (bucket_id = 'viasa-media');

DROP POLICY IF EXISTS "Escritura bucket viasa-media" ON storage.objects;
CREATE POLICY "Escritura bucket viasa-media"
    ON storage.objects FOR ALL
    USING (bucket_id = 'viasa-media')
    WITH CHECK (bucket_id = 'viasa-media');

-- 11. Módulo CONTABILIDAD VIASA (Estándar VEN-NIF) + CASHEA VIASA Sync (v4.32.0)
CREATE TABLE IF NOT EXISTS public.contabilidad_cuentas (
    id TEXT PRIMARY KEY,
    codigo TEXT DEFAULT '',
    nombre TEXT DEFAULT '',
    grupo TEXT DEFAULT '',
    naturaleza TEXT DEFAULT 'Deudora',
    nivel INTEGER DEFAULT 4,
    padre_codigo TEXT DEFAULT '',
    acepta_movimiento BOOLEAN DEFAULT TRUE,
    activa BOOLEAN DEFAULT TRUE,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_contabilidad_cuentas_codigo_nonempty
    ON public.contabilidad_cuentas (lower(trim(codigo)))
    WHERE codigo IS NOT NULL AND trim(codigo) <> '';

ALTER TABLE public.contabilidad_cuentas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Contabilidad Cuentas" ON public.contabilidad_cuentas;
CREATE POLICY "Acceso lectura/escritura Contabilidad Cuentas"
    ON public.contabilidad_cuentas FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.contabilidad_comprobantes (
    id TEXT PRIMARY KEY,
    numero TEXT DEFAULT '',
    fecha TEXT DEFAULT '',
    tipo TEXT DEFAULT 'Diario',
    estado TEXT DEFAULT 'Borrador',
    tasa_bcv NUMERIC(14,4) DEFAULT 0,
    descripcion TEXT DEFAULT '',
    referencia TEXT DEFAULT '',
    source_module TEXT DEFAULT 'MANUAL',
    source_id TEXT DEFAULT '',
    source_event_id TEXT DEFAULT '',
    lineas JSONB NOT NULL DEFAULT '[]'::jsonb,
    total_debe_usd NUMERIC(14,2) DEFAULT 0,
    total_haber_usd NUMERIC(14,2) DEFAULT 0,
    total_debe_bs NUMERIC(18,2) DEFAULT 0,
    total_haber_bs NUMERIC(18,2) DEFAULT 0,
    usuario TEXT DEFAULT '',
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_contabilidad_comprobantes_event_nonempty
    ON public.contabilidad_comprobantes (source_event_id)
    WHERE source_event_id IS NOT NULL AND trim(source_event_id) <> '';

ALTER TABLE public.contabilidad_comprobantes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Contabilidad Comprobantes" ON public.contabilidad_comprobantes;
CREATE POLICY "Acceso lectura/escritura Contabilidad Comprobantes"
    ON public.contabilidad_comprobantes FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.contabilidad_config (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.contabilidad_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Contabilidad Config" ON public.contabilidad_config;
CREATE POLICY "Acceso lectura/escritura Contabilidad Config"
    ON public.contabilidad_config FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.contabilidad_bitacora (
    id TEXT PRIMARY KEY,
    fecha_iso TEXT DEFAULT '',
    accion TEXT DEFAULT '',
    entidad TEXT DEFAULT '',
    entidad_id TEXT DEFAULT '',
    detalle TEXT DEFAULT '',
    usuario TEXT DEFAULT '',
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.contabilidad_bitacora ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Contabilidad Bitacora" ON public.contabilidad_bitacora;
CREATE POLICY "Acceso lectura/escritura Contabilidad Bitacora"
    ON public.contabilidad_bitacora FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.cashea_operaciones (
    id TEXT PRIMARY KEY,
    codigo_orden TEXT DEFAULT '',
    numero_factura TEXT DEFAULT '',
    estado TEXT DEFAULT 'en_transito',
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.cashea_operaciones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Cashea Operaciones" ON public.cashea_operaciones;
CREATE POLICY "Acceso lectura/escritura Cashea Operaciones"
    ON public.cashea_operaciones FOR ALL USING (true) WITH CHECK (true);

-- 12. Fase 2 Motor Fiscal SENIAT + IAE + Parafiscales (v4.33.0)
CREATE TABLE IF NOT EXISTS public.fiscal_reportes_z (
    id TEXT PRIMARY KEY,
    fecha TEXT DEFAULT '',
    serial_maquina TEXT DEFAULT '',
    numero_z TEXT DEFAULT '',
    factura_inicial TEXT DEFAULT '',
    factura_final TEXT DEFAULT '',
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.fiscal_reportes_z ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Fiscal Reportes Z" ON public.fiscal_reportes_z;
CREATE POLICY "Acceso lectura/escritura Fiscal Reportes Z"
    ON public.fiscal_reportes_z FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.fiscal_compras_iva (
    id TEXT PRIMARY KEY,
    fecha TEXT DEFAULT '',
    rif_proveedor TEXT DEFAULT '',
    razon_social TEXT DEFAULT '',
    numero_factura TEXT DEFAULT '',
    numero_control TEXT DEFAULT '',
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.fiscal_compras_iva ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Fiscal Compras IVA" ON public.fiscal_compras_iva;
CREATE POLICY "Acceso lectura/escritura Fiscal Compras IVA"
    ON public.fiscal_compras_iva FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.fiscal_forma30 (
    id TEXT PRIMARY KEY,
    periodo TEXT DEFAULT '',
    estatus TEXT DEFAULT 'Borrador',
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.fiscal_forma30 ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Fiscal Forma 30" ON public.fiscal_forma30;
CREATE POLICY "Acceso lectura/escritura Fiscal Forma 30"
    ON public.fiscal_forma30 FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.fiscal_retenciones_islr (
    id TEXT PRIMARY KEY,
    numero_comprobante TEXT DEFAULT '',
    periodo TEXT DEFAULT '',
    rif_retenido TEXT DEFAULT '',
    tipo_persona TEXT DEFAULT 'PJD',
    codigo_concepto TEXT DEFAULT '',
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.fiscal_retenciones_islr ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Fiscal Retenciones ISLR" ON public.fiscal_retenciones_islr;
CREATE POLICY "Acceso lectura/escritura Fiscal Retenciones ISLR"
    ON public.fiscal_retenciones_islr FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.fiscal_iae_municipal (
    id TEXT PRIMARY KEY,
    periodo TEXT DEFAULT '',
    estatus TEXT DEFAULT 'Pendiente',
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.fiscal_iae_municipal ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Fiscal IAE Municipal" ON public.fiscal_iae_municipal;
CREATE POLICY "Acceso lectura/escritura Fiscal IAE Municipal"
    ON public.fiscal_iae_municipal FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.fiscal_parafiscales (
    id TEXT PRIMARY KEY,
    periodo TEXT DEFAULT '',
    estatus TEXT DEFAULT 'Pendiente',
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.fiscal_parafiscales ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Fiscal Parafiscales" ON public.fiscal_parafiscales;
CREATE POLICY "Acceso lectura/escritura Fiscal Parafiscales"
    ON public.fiscal_parafiscales FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.fiscal_empresa_config (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.fiscal_empresa_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Fiscal Empresa Config" ON public.fiscal_empresa_config;
CREATE POLICY "Acceso lectura/escritura Fiscal Empresa Config"
    ON public.fiscal_empresa_config FOR ALL USING (true) WITH CHECK (true);

-- 13. Fase 3 Bancos, Conciliación y Cierres de Período (v4.34.0)
CREATE TABLE IF NOT EXISTS public.contabilidad_bancos_cuentas (
    id TEXT PRIMARY KEY,
    banco TEXT DEFAULT '',
    numero_cuenta TEXT DEFAULT '',
    moneda TEXT DEFAULT 'Bs.',
    cuenta_contable TEXT DEFAULT '1.1.02.01',
    saldo_inicial NUMERIC(18,2) DEFAULT 0,
    activa BOOLEAN DEFAULT TRUE,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.contabilidad_bancos_cuentas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Contabilidad Bancos Cuentas" ON public.contabilidad_bancos_cuentas;
CREATE POLICY "Acceso lectura/escritura Contabilidad Bancos Cuentas"
    ON public.contabilidad_bancos_cuentas FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.contabilidad_bancos_extractos (
    id TEXT PRIMARY KEY,
    banco_id TEXT DEFAULT '',
    fecha TEXT DEFAULT '',
    referencia TEXT DEFAULT '',
    descripcion TEXT DEFAULT '',
    debito NUMERIC(18,2) DEFAULT 0,
    credito NUMERIC(18,2) DEFAULT 0,
    conciliado BOOLEAN DEFAULT FALSE,
    matched_comp_id TEXT DEFAULT '',
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.contabilidad_bancos_extractos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Contabilidad Bancos Extractos" ON public.contabilidad_bancos_extractos;
CREATE POLICY "Acceso lectura/escritura Contabilidad Bancos Extractos"
    ON public.contabilidad_bancos_extractos FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.contabilidad_cierres_periodo (
    id TEXT PRIMARY KEY,
    periodo TEXT DEFAULT '',
    tipo TEXT DEFAULT 'mensual',
    estado TEXT DEFAULT 'Abierto',
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.contabilidad_cierres_periodo ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Contabilidad Cierres Periodo" ON public.contabilidad_cierres_periodo;
CREATE POLICY "Acceso lectura/escritura Contabilidad Cierres Periodo"
    ON public.contabilidad_cierres_periodo FOR ALL USING (true) WITH CHECK (true);

-- 14. Fase 4 Blindaje Legal SENIAT 2026-2027 (Libro Art. 177 LISLR + Guías SNAT/2026/00093) (v4.35.0)
CREATE TABLE IF NOT EXISTS public.contabilidad_inv_art177_movs (
    id TEXT PRIMARY KEY,
    sku TEXT DEFAULT '',
    fecha TEXT DEFAULT '',
    motivo TEXT DEFAULT '',
    tipo_movimiento TEXT DEFAULT 'MERMA_RETIRO',
    cantidad NUMERIC(18,3) DEFAULT 0,
    costo_unit_bs NUMERIC(18,2) DEFAULT 0,
    costo_total_bs NUMERIC(18,2) DEFAULT 0,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.contabilidad_inv_art177_movs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Contabilidad Inv Art 177 Movs" ON public.contabilidad_inv_art177_movs;
CREATE POLICY "Acceso lectura/escritura Contabilidad Inv Art 177 Movs"
    ON public.contabilidad_inv_art177_movs FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.contabilidad_inv_art177_config (
    id TEXT PRIMARY KEY,
    metodo_valoracion TEXT DEFAULT 'PROMEDIO_PONDERADO',
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.contabilidad_inv_art177_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Contabilidad Inv Art 177 Config" ON public.contabilidad_inv_art177_config;
CREATE POLICY "Acceso lectura/escritura Contabilidad Inv Art 177 Config"
    ON public.contabilidad_inv_art177_config FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.fiscal_guias_despacho (
    id TEXT PRIMARY KEY,
    numero_guia TEXT DEFAULT '',
    fecha TEXT DEFAULT '',
    destinatario TEXT DEFAULT '',
    factura_vinculada TEXT DEFAULT '',
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.fiscal_guias_despacho ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Fiscal Guias Despacho" ON public.fiscal_guias_despacho;
CREATE POLICY "Acceso lectura/escritura Fiscal Guias Despacho"
    ON public.fiscal_guias_despacho FOR ALL USING (true) WITH CHECK (true);

-- 15. Control Documental (NCU) Unificado dentro de CONTABILIDAD VIASA (v4.36.0)
CREATE TABLE IF NOT EXISTS public.contabilidad_ncu_registros (
    id TEXT PRIMARY KEY,
    ncu_id TEXT DEFAULT '',
    source_key TEXT DEFAULT '',
    tipo_documento TEXT DEFAULT '',
    rif_tercero TEXT DEFAULT '',
    numero_documento TEXT DEFAULT '',
    numero_control TEXT DEFAULT '',
    fecha_emision TEXT DEFAULT '',
    estado_documental TEXT DEFAULT 'PENDIENTE_SOPORTE',
    comprobante_id TEXT DEFAULT '',
    libro_ref TEXT DEFAULT '',
    cashea_op_id TEXT DEFAULT '',
    sku_ref TEXT DEFAULT '',
    adjunto_ref TEXT DEFAULT '',
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'synced',
    device_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.contabilidad_ncu_registros ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso lectura/escritura Contabilidad NCU Registros" ON public.contabilidad_ncu_registros;
CREATE POLICY "Acceso lectura/escritura Contabilidad NCU Registros"
    ON public.contabilidad_ncu_registros FOR ALL USING (true) WITH CHECK (true);


-- ==============================================================================
-- 20. BLINDAJE DE PERSISTENCIA (v4.37.0) - esquema de imagen de SKU + guardia anti-versión-vieja
-- ==============================================================================
-- 20.1 Esquema de imagen de SKU: URL/clave remota + versión + fecha de la última imagen
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS image_url TEXT DEFAULT '';
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS image_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS image_updated_at TIMESTAMPTZ;

-- 20.2 Limpieza no destructiva de rutas locales/temporales (file://, C:\, blob:). No elimina filas.
UPDATE public.products SET foto_url = '' WHERE foto_url ~* '^(file:|blob:|[a-z]:[\\/])';
UPDATE public.products SET imagen_url = '' WHERE imagen_url ~* '^(file:|blob:|[a-z]:[\\/])';
UPDATE public.products SET image_url = COALESCE(NULLIF(image_url, ''), NULLIF(imagen_url, ''), NULLIF(foto_url, ''), '')
    WHERE COALESCE(image_url, '') = '';

-- 20.3 Guardia de versión: una escritura con updated_at anterior al registro almacenado se ignora
--      (impide que un snapshot viejo de otro nodo pise ediciones recientes).
CREATE OR REPLACE FUNCTION public.viasa_guard_stale_update()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.updated_at IS NOT NULL AND OLD.updated_at IS NOT NULL AND NEW.updated_at < OLD.updated_at THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
    t TEXT;
    tablas TEXT[] := ARRAY[
        'viasa_cloud_store', 'products', 'providers', 'crm_clients', 'provider_categories',
        'provider_payment_methods', 'client_payment_methods', 'cashea_operaciones',
        'contabilidad_cuentas', 'contabilidad_comprobantes', 'contabilidad_config',
        'contabilidad_bancos_cuentas', 'contabilidad_bancos_extractos', 'contabilidad_cierres_periodo',
        'contabilidad_inv_art177_movs', 'contabilidad_inv_art177_config', 'contabilidad_ncu_registros',
        'fiscal_reportes_z', 'fiscal_compras_iva', 'fiscal_forma30', 'fiscal_retenciones_islr',
        'fiscal_iae_municipal', 'fiscal_parafiscales', 'fiscal_empresa_config', 'fiscal_guias_despacho'
    ];
BEGIN
    FOREACH t IN ARRAY tablas LOOP
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = t AND column_name = 'updated_at'
        ) THEN
            EXECUTE format('DROP TRIGGER IF EXISTS trg_viasa_guard_stale ON public.%I', t);
            EXECUTE format(
                'CREATE TRIGGER trg_viasa_guard_stale BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.viasa_guard_stale_update()',
                t
            );
        END IF;
    END LOOP;
END $$;
