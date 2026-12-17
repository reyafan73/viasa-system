'use strict';

/**
 * Generador del Catálogo Maestro Real de Víveres y Alta Rotación
 * Panadería y Pastelería Nueva Viasa, C.A. - RIF: J-31163165-8
 * Genera:
 *   - data/viveres_nueva_viasa_seed.json
 *   - data/viveres_nueva_viasa_seed.js (UMD navegador + Node)
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');

const FAMILIAS = [
    { id: 'fam_salsas_aderezos', codigo: 'F01', nombre: 'Margarinas, Salsas, Aderezos y Vinagres', icono: '🫙', color: '#b45309' },
    { id: 'fam_leches_desayunos', codigo: 'F02', nombre: 'Leches, Cereales, Café, Azúcar y Desayunos', icono: '🥛', color: '#0f2537' },
    { id: 'fam_harinas_despensa', codigo: 'F03', nombre: 'Harinas, Arroz, Pastas, Aceites y Enlatados', icono: '🌾', color: '#854d0e' },
    { id: 'fam_bebidas', codigo: 'F04', nombre: 'Bebidas Refrigeradas, Jugos, Maltas, Energizantes y Aguas', icono: '🥤', color: '#0284c7' },
    { id: 'fam_golosinas_snacks', codigo: 'F05', nombre: 'Golosinas, Chocolates, Galletas y Snacks de Mostrador', icono: '🍫', color: '#7c2d12' },
    { id: 'fam_charcuteria_refrigerados', codigo: 'F06', nombre: 'Charcutería, Quesos, Huevos y Refrigerados', icono: '🧀', color: '#991b1b' },
    { id: 'fam_heladeria_congelados', codigo: 'F07', nombre: 'Heladería y Congelados', icono: '🍦', color: '#0e7490' },
    { id: 'fam_limpieza_hogar', codigo: 'F08', nombre: 'Limpieza del Hogar y Papelería', icono: '🧴', color: '#047857' },
    { id: 'fam_higiene_personal', codigo: 'F09', nombre: 'Higiene y Cuidado Personal', icono: '🧼', color: '#6d28d9' },
    { id: 'fam_mascotas', codigo: 'F10', nombre: 'Mascotas', icono: '🐾', color: '#a16207' }
];

// Formato compacto: [familia_id, marca, nombre, presentacion, unidad, precio_usd, margen_pct, condicion_iva, stock_actual, stock_minimo, search_query]
const RAW_ITEMS = [
    // =========================================================================
    // 1. MARGARINAS, SALSAS, ADEREZOS Y VINAGRES (60 SKUs)
    // =========================================================================
    ['fam_salsas_aderezos', 'Mavesa', 'Margarina Mavesa Tradicional 250g', '250g', 'UND', 1.95, 28, 'EXENTO_0', 36, 10, 'Margarina Mavesa'],
    ['fam_salsas_aderezos', 'Mavesa', 'Margarina Mavesa Tradicional 500g', '500g', 'UND', 3.50, 28, 'EXENTO_0', 28, 8, 'Margarina Mavesa 500g'],
    ['fam_salsas_aderezos', 'Mavesa', 'Margarina Mavesa Familiar 1 Kg', '1 Kg', 'UND', 6.60, 26, 'EXENTO_0', 16, 4, 'Margarina Mavesa 1kg'],
    ['fam_salsas_aderezos', 'Nelly', 'Margarina Nelly con Sal 250g', '250g', 'UND', 1.80, 28, 'EXENTO_0', 24, 6, 'Margarina Nelly'],
    ['fam_salsas_aderezos', 'Nelly', 'Margarina Nelly con Sal 500g', '500g', 'UND', 3.20, 28, 'EXENTO_0', 18, 6, 'Margarina Nelly 500g'],
    ['fam_salsas_aderezos', 'Chiffon', 'Margarina Chiffon 250g', '250g', 'UND', 1.85, 28, 'EXENTO_0', 20, 6, 'Margarina Chiffon'],
    ['fam_salsas_aderezos', 'Chiffon', 'Margarina Chiffon 500g', '500g', 'UND', 3.30, 28, 'EXENTO_0', 14, 5, 'Margarina Chiffon 500g'],

    ['fam_salsas_aderezos', 'Mavesa', 'Mayonesa Mavesa Tradicional Vidrio 175g', '175g Vidrio', 'UND', 1.45, 30, 'GENERAL_16', 32, 8, 'Mayonesa Mavesa 175g'],
    ['fam_salsas_aderezos', 'Mavesa', 'Mayonesa Mavesa Doy-Pack 175g', '175g Doy-Pack', 'UND', 1.35, 30, 'GENERAL_16', 40, 10, 'Mayonesa Mavesa Doy Pack'],
    ['fam_salsas_aderezos', 'Mavesa', 'Mayonesa Mavesa Tradicional Vidrio 445g', '445g Vidrio', 'UND', 2.75, 30, 'GENERAL_16', 36, 10, 'Mayonesa Mavesa 445g'],
    ['fam_salsas_aderezos', 'Mavesa', 'Mayonesa Mavesa Plástico Doy-Pack 445g', '445g Doy-Pack', 'UND', 2.60, 30, 'GENERAL_16', 34, 10, 'Mayonesa Mavesa 445g'],
    ['fam_salsas_aderezos', 'Mavesa', 'Mayonesa Mavesa Familiar 910g', '910g Frasco', 'UND', 4.95, 28, 'GENERAL_16', 18, 6, 'Mayonesa Mavesa 910g'],
    ['fam_salsas_aderezos', 'Mavesa', 'Mayonesa Mavesa Light 445g', '445g Light', 'UND', 2.80, 30, 'GENERAL_16', 14, 4, 'Mayonesa Mavesa Light'],

    ['fam_salsas_aderezos', 'Kraft', 'Mayonesa Kraft Real 175g', '175g Frasco', 'UND', 1.65, 30, 'GENERAL_16', 24, 6, 'Mayonesa Kraft Real'],
    ['fam_salsas_aderezos', 'Kraft', 'Mayonesa Kraft Real 445g', '445g Frasco', 'UND', 3.30, 30, 'GENERAL_16', 22, 6, 'Mayonesa Kraft Real 445g'],
    ['fam_salsas_aderezos', 'Kraft', 'Mayonesa Kraft Real 910g', '910g Frasco', 'UND', 5.90, 28, 'GENERAL_16', 12, 4, 'Mayonesa Kraft 910g'],
    ['fam_salsas_aderezos', 'Kraft', 'Mayonesa Kraft Light 445g', '445g Light', 'UND', 3.40, 30, 'GENERAL_16', 12, 4, 'Mayonesa Kraft Light'],

    ['fam_salsas_aderezos', 'Heinz', 'Mayonesa Heinz Frasco 175g', '175g Frasco', 'UND', 1.55, 30, 'GENERAL_16', 24, 6, 'Mayonesa Heinz'],
    ['fam_salsas_aderezos', 'Heinz', 'Mayonesa Heinz Doy-Pack 200g', '200g Doy-Pack', 'UND', 1.50, 30, 'GENERAL_16', 30, 8, 'Mayonesa Heinz Doy Pack'],
    ['fam_salsas_aderezos', 'Heinz', 'Mayonesa Heinz Frasco 445g', '445g Frasco', 'UND', 3.00, 30, 'GENERAL_16', 26, 8, 'Mayonesa Heinz 445g'],
    ['fam_salsas_aderezos', 'Heinz', 'Mayonesa Heinz Doy-Pack 445g', '445g Doy-Pack', 'UND', 2.80, 30, 'GENERAL_16', 28, 8, 'Mayonesa Heinz 445g'],
    ['fam_salsas_aderezos', 'Heinz', 'Mayonesa Heinz Familiar 890g', '890g Frasco', 'UND', 5.40, 28, 'GENERAL_16', 12, 4, 'Mayonesa Heinz 890g'],

    ['fam_salsas_aderezos', 'La Comadre', 'Mayonesa La Comadre Doy-Pack 220g', '220g Doy-Pack', 'UND', 1.40, 30, 'GENERAL_16', 24, 6, 'Mayonesa La Comadre'],
    ['fam_salsas_aderezos', 'La Comadre', 'Mayonesa La Comadre 445g', '445g Envase', 'UND', 2.40, 30, 'GENERAL_16', 20, 6, 'Mayonesa La Comadre 445g'],
    ['fam_salsas_aderezos', 'Torre del Oro', 'Mayonesa Torre del Oro 445g', '445g Envase', 'UND', 2.35, 30, 'GENERAL_16', 20, 6, 'Mayonesa Torre del Oro'],
    ['fam_salsas_aderezos', 'Fritz', 'Mayonesa Fritz 445g', '445g Envase', 'UND', 2.50, 30, 'GENERAL_16', 22, 6, 'Mayonesa Fritz'],
    ['fam_salsas_aderezos', 'Fritz', 'Mayonesa Fritz Industrial Galón 3.5 Kg', 'Galón 3.5 Kg', 'UND', 12.50, 26, 'GENERAL_16', 8, 2, 'Mayonesa Fritz Galon'],

    ['fam_salsas_aderezos', 'Heinz', 'Salsa de Tomate Ketchup Heinz Vidrio 198g', '198g Vidrio', 'UND', 1.90, 30, 'GENERAL_16', 30, 8, 'Heinz Tomato Ketchup'],
    ['fam_salsas_aderezos', 'Heinz', 'Salsa de Tomate Ketchup Heinz Vidrio 397g', '397g Vidrio', 'UND', 2.90, 30, 'GENERAL_16', 36, 10, 'Heinz Tomato Ketchup 397g'],
    ['fam_salsas_aderezos', 'Heinz', 'Salsa de Tomate Ketchup Heinz Doy-Pack 397g', '397g Doy-Pack', 'UND', 2.50, 30, 'GENERAL_16', 34, 10, 'Ketchup Heinz Doy Pack'],
    ['fam_salsas_aderezos', 'Heinz', 'Salsa de Tomate Ketchup Heinz 567g', '567g Envase', 'UND', 3.60, 28, 'GENERAL_16', 20, 6, 'Heinz Tomato Ketchup 567g'],

    ['fam_salsas_aderezos', 'Pampero', 'Salsa de Tomate Ketchup Pampero 198g', '198g', 'UND', 1.40, 30, 'GENERAL_16', 26, 8, 'Salsa de tomate Pampero'],
    ['fam_salsas_aderezos', 'Pampero', 'Salsa de Tomate Ketchup Pampero 397g', '397g', 'UND', 2.10, 30, 'GENERAL_16', 28, 8, 'Salsa de tomate Pampero 397g'],
    ['fam_salsas_aderezos', 'Pampero', 'Salsa de Tomate Ketchup Pampero 567g', '567g', 'UND', 2.90, 28, 'GENERAL_16', 16, 5, 'Salsa de tomate Pampero'],

    ['fam_salsas_aderezos', 'Fritz', 'Salsa de Tomate Ketchup Fritz Doy-Pack 250g', '250g Doy-Pack', 'UND', 1.50, 30, 'GENERAL_16', 24, 6, 'Ketchup Fritz'],
    ['fam_salsas_aderezos', 'Fritz', 'Salsa de Tomate Ketchup Fritz Doy-Pack 500g', '500g Doy-Pack', 'UND', 2.50, 30, 'GENERAL_16', 20, 6, 'Ketchup Fritz'],
    ['fam_salsas_aderezos', 'Fritz', 'Salsa de Tomate Ketchup Fritz 1 Kg', '1 Kg', 'UND', 4.50, 28, 'GENERAL_16', 12, 4, 'Ketchup Fritz 1kg'],

    ['fam_salsas_aderezos', 'La Giralda', 'Salsa para Pasta Tradicional Frasco 400g', 'Frasco 400g', 'UND', 4.50, 30, 'GENERAL_16', 16, 4, 'Salsa para pasta tomate frasco'],
    ['fam_salsas_aderezos', 'Barilla', 'Salsa para Pasta / Napolitana Frasco Grande 680g', 'Frasco 680g', 'UND', 7.99, 28, 'GENERAL_16', 10, 3, 'Barilla Tomato Sauce'],

    ['fam_salsas_aderezos', 'Heinz', 'Mostaza Heinz Clásica 225g', '225g', 'UND', 1.60, 30, 'GENERAL_16', 22, 6, 'Heinz Yellow Mustard'],
    ['fam_salsas_aderezos', 'Heinz', 'Mostaza Heinz Clásica 397g', '397g', 'UND', 2.30, 30, 'GENERAL_16', 18, 5, 'Heinz Mustard 397g'],
    ['fam_salsas_aderezos', 'Frenchs', 'Mostaza French\'s Classic Yellow 226g', '226g', 'UND', 1.90, 30, 'GENERAL_16', 16, 4, 'Frenchs Classic Yellow Mustard'],
    ['fam_salsas_aderezos', 'Fritz', 'Mostaza Fritz Tradicional 250g', '250g', 'UND', 1.40, 30, 'GENERAL_16', 20, 6, 'Mostaza Fritz'],

    ['fam_salsas_aderezos', 'Fritz', 'Salsa Tártara Fritz 250g', '250g', 'UND', 1.70, 30, 'GENERAL_16', 20, 6, 'Salsa Tartara Fritz'],
    ['fam_salsas_aderezos', 'Fritz', 'Salsa Rosada Fritz 250g', '250g', 'UND', 1.70, 30, 'GENERAL_16', 20, 6, 'Salsa Rosada Fritz'],
    ['fam_salsas_aderezos', 'Fritz', 'Salsa de Maíz Dulce Fritz 250g', '250g', 'UND', 1.75, 30, 'GENERAL_16', 18, 5, 'Salsa de Maiz Fritz'],
    ['fam_salsas_aderezos', 'Fritz', 'Salsa de Queso Cheddar Fritz 250g', '250g', 'UND', 1.85, 30, 'GENERAL_16', 18, 5, 'Salsa Cheddar Fritz'],
    ['fam_salsas_aderezos', 'Fritz', 'Salsa de Ajo Fritz 250g', '250g', 'UND', 1.65, 30, 'GENERAL_16', 22, 6, 'Salsa de Ajo Fritz'],
    ['fam_salsas_aderezos', 'Fritz', 'Salsa BBQ Fritz 250g', '250g', 'UND', 1.75, 30, 'GENERAL_16', 18, 5, 'Salsa BBQ Fritz'],

    ['fam_salsas_aderezos', 'Iberia', 'Salsa Inglesa Iberia 150ml', '150ml', 'UND', 1.30, 30, 'GENERAL_16', 24, 6, 'Salsa Inglesa Iberia'],
    ['fam_salsas_aderezos', 'Iberia', 'Salsa Inglesa Iberia 300ml', '300ml', 'UND', 2.20, 30, 'GENERAL_16', 16, 4, 'Salsa Inglesa Iberia 300ml'],
    ['fam_salsas_aderezos', 'Iberia', 'Salsa de Soya Iberia 150ml', '150ml', 'UND', 1.35, 30, 'GENERAL_16', 22, 6, 'Salsa de Soya Iberia'],
    ['fam_salsas_aderezos', 'Iberia', 'Salsa de Ajo Iberia 150ml', '150ml', 'UND', 1.35, 30, 'GENERAL_16', 22, 6, 'Salsa de Ajo Iberia'],

    ['fam_salsas_aderezos', 'Mavesa', 'Vinagre Blanco de Alcohol 500ml', '500ml', 'UND', 1.70, 30, 'GENERAL_16', 24, 6, 'Vinagre blanco 500ml'],
    ['fam_salsas_aderezos', 'Mavesa', 'Vinagre Blanco de Alcohol 1 L', '1 Litro', 'UND', 2.90, 28, 'GENERAL_16', 18, 5, 'Vinagre blanco 1 litro'],

    ['fam_salsas_aderezos', 'Maggi', 'Cubitos de Caldo Maggi Caja 2 und', '2 und', 'CAJA', 0.55, 32, 'GENERAL_16', 60, 15, 'Caldo Maggi cubitos'],
    ['fam_salsas_aderezos', 'Maggi', 'Cubitos de Caldo Maggi Caja 8 und', '8 und', 'CAJA', 1.85, 30, 'GENERAL_16', 32, 8, 'Caldo Maggi 8 cubitos'],
    ['fam_salsas_aderezos', 'La Comadre', 'Adobo Completo La Comadre 100g', '100g', 'UND', 1.10, 32, 'GENERAL_16', 30, 8, 'Adobo La Comadre'],
    ['fam_salsas_aderezos', 'Iberia', 'Adobo Completo Iberia 200g', '200g', 'UND', 1.80, 30, 'GENERAL_16', 24, 6, 'Adobo Iberia'],
    ['fam_salsas_aderezos', 'Bahía', 'Sal Refinada de Mesa Bahía 1 Kg', '1 Kg', 'UND', 0.90, 28, 'EXENTO_0', 48, 12, 'Sal refinada 1kg'],

    // =========================================================================
    // 2. LECHES, CEREALES, CAFÉ, AZÚCAR Y DESAYUNOS (52 SKUs)
    // =========================================================================
    ['fam_leches_desayunos', 'Kaly', 'Leche en Polvo Completa Kaly Sobre 120g', '120g Sobre', 'UND', 1.98, 28, 'EXENTO_0', 40, 10, 'Leche en polvo Kaly'],
    ['fam_leches_desayunos', 'Kaly', 'Leche en Polvo Completa Kaly Sobre 200g', '200g Sobre', 'UND', 3.20, 28, 'EXENTO_0', 30, 8, 'Leche en polvo Kaly 200g'],
    ['fam_leches_desayunos', 'La Campiña', 'Leche en Polvo La Campiña 400g', '400g', 'UND', 4.50, 26, 'EXENTO_0', 28, 8, 'Leche La Campina 400g'],
    ['fam_leches_desayunos', 'La Campiña', 'Leche en Polvo La Campiña 900g', '900g', 'UND', 9.80, 25, 'EXENTO_0', 14, 4, 'Leche La Campina 900g'],
    ['fam_leches_desayunos', 'Los Andes', 'Leche en Polvo Los Andes 400g', '400g', 'UND', 4.40, 26, 'EXENTO_0', 24, 6, 'Leche Los Andes polvo'],
    ['fam_leches_desayunos', 'Los Andes', 'Leche en Polvo Los Andes 900g', '900g', 'UND', 9.50, 25, 'EXENTO_0', 12, 4, 'Leche Los Andes 900g'],
    ['fam_leches_desayunos', 'La Purísima', 'Leche en Polvo La Purísima 400g', '400g', 'UND', 4.40, 26, 'EXENTO_0', 22, 6, 'Leche La Purisima'],
    ['fam_leches_desayunos', 'La Purísima', 'Leche en Polvo La Purísima 900g', '900g', 'UND', 9.50, 25, 'EXENTO_0', 12, 4, 'Leche La Purisima 900g'],
    ['fam_leches_desayunos', 'Campestre', 'Leche en Polvo Campestre 400g', '400g', 'UND', 4.40, 26, 'EXENTO_0', 20, 6, 'Leche en polvo Campestre'],
    ['fam_leches_desayunos', 'Campestre', 'Leche en Polvo Campestre 900g', '900g', 'UND', 9.50, 25, 'EXENTO_0', 10, 3, 'Leche en polvo Campestre 900g'],

    ['fam_leches_desayunos', 'Los Andes', 'Leche Líquida UHT Los Andes Completa 1 L', '1 Litro', 'UND', 2.20, 28, 'EXENTO_0', 36, 10, 'Leche liquida Los Andes'],
    ['fam_leches_desayunos', 'Los Andes', 'Leche Líquida UHT Los Andes Descremada 1 L', '1 Litro', 'UND', 2.25, 28, 'EXENTO_0', 24, 6, 'Leche descremada Los Andes'],
    ['fam_leches_desayunos', 'Los Andes', 'Leche Líquida UHT Los Andes Deslactosada 1 L', '1 Litro', 'UND', 2.30, 28, 'EXENTO_0', 20, 6, 'Leche deslactosada Los Andes'],
    ['fam_leches_desayunos', 'La Purísima', 'Leche Líquida UHT La Purísima Completa 1 L', '1 Litro', 'UND', 2.15, 28, 'EXENTO_0', 24, 6, 'Leche liquida La Purisima'],
    ['fam_leches_desayunos', 'San Simón', 'Leche Líquida UHT San Simón Completa 1 L', '1 Litro', 'UND', 2.10, 28, 'EXENTO_0', 24, 6, 'Leche liquida San Simon'],

    ['fam_leches_desayunos', 'Natulac', 'Leche Condensada Natulac Doy-Pack 200g', '200g Doy-Pack', 'UND', 1.80, 30, 'GENERAL_16', 24, 6, 'Leche condensada Natulac'],
    ['fam_leches_desayunos', 'Nestlé', 'Leche Condensada Nestlé La Lechera Lata 397g', '397g Lata', 'UND', 3.20, 28, 'GENERAL_16', 22, 6, 'Nestle La Lechera Leche Condensada'],

    ['fam_leches_desayunos', 'Toddy', 'Bebida Achocolatada Toddy Sobre 100g', '100g Sobre', 'UND', 1.90, 30, 'GENERAL_16', 32, 8, 'Toddy chocolate'],
    ['fam_leches_desayunos', 'Toddy', 'Bebida Achocolatada Toddy Bolsa 200g', '200g Bolsa', 'UND', 3.50, 28, 'GENERAL_16', 24, 6, 'Toddy 200g'],
    ['fam_leches_desayunos', 'Toddy', 'Bebida Achocolatada Toddy Pote 400g', '400g Pote', 'UND', 6.50, 28, 'GENERAL_16', 16, 4, 'Toddy 400g'],

    ['fam_leches_desayunos', 'Nesquik', 'Achocolatado Nestlé Nesquik 200g', '200g', 'UND', 3.30, 28, 'GENERAL_16', 20, 5, 'Nesquik Chocolate 200g'],
    ['fam_leches_desayunos', 'Nesquik', 'Achocolatado Nestlé Nesquik 400g', '400g', 'UND', 5.90, 28, 'GENERAL_16', 14, 4, 'Nesquik Chocolate 400g'],
    ['fam_leches_desayunos', 'Chocolisto', 'Achocolatado Chocolisto 200g', '200g', 'UND', 3.30, 28, 'GENERAL_16', 18, 5, 'Chocolisto 200g'],
    ['fam_leches_desayunos', 'Ovomaltina', 'Achocolatado Ovomaltina 400g', '400g', 'UND', 5.90, 28, 'GENERAL_16', 12, 3, 'Ovomaltina'],

    ['fam_leches_desayunos', 'Flips', 'Cereal Flips Chocolate 220g', '220g', 'CAJA', 4.99, 28, 'GENERAL_16', 22, 6, 'Flips Chocolate'],
    ['fam_leches_desayunos', 'Flips', 'Cereal Flips Dulce de Leche 220g', '220g', 'CAJA', 4.99, 28, 'GENERAL_16', 20, 6, 'Flips Dulce de Leche'],
    ['fam_leches_desayunos', 'Kelloggs', 'Cereal Kellogg\'s Corn Flakes El Original 300g', '300g', 'CAJA', 3.80, 28, 'GENERAL_16', 18, 5, 'Kelloggs Corn Flakes'],
    ['fam_leches_desayunos', 'Kelloggs', 'Cereal Kellogg\'s Zucaritas 300g', '300g', 'CAJA', 4.50, 28, 'GENERAL_16', 18, 5, 'Kelloggs Zucaritas'],
    ['fam_leches_desayunos', 'Maizoritos', 'Cereal Maizoritos Azucarados 300g', '300g', 'CAJA', 3.20, 28, 'GENERAL_16', 18, 5, 'Maizoritos'],
    ['fam_leches_desayunos', 'Quaker', 'Avena en Hojuelas Quaker 400g', '400g', 'UND', 1.80, 28, 'EXENTO_0', 30, 8, 'Avena Quaker 400g'],
    ['fam_leches_desayunos', 'Quaker', 'Avena en Hojuelas Quaker 800g', '800g', 'UND', 3.40, 28, 'EXENTO_0', 18, 5, 'Avena Quaker 800g'],

    ['fam_leches_desayunos', 'Fama de América', 'Café Molido Fama de América 100g', '100g', 'UND', 1.60, 28, 'EXENTO_0', 40, 10, 'Cafe Fama de America'],
    ['fam_leches_desayunos', 'Fama de América', 'Café Molido Fama de América 200g', '200g', 'UND', 3.10, 28, 'EXENTO_0', 36, 10, 'Cafe Fama de America 200g'],
    ['fam_leches_desayunos', 'Fama de América', 'Café Molido Fama de América 250g', '250g', 'UND', 3.80, 28, 'EXENTO_0', 28, 8, 'Cafe Fama de America 250g'],
    ['fam_leches_desayunos', 'Fama de América', 'Café Molido Fama de América 500g', '500g', 'UND', 7.20, 26, 'EXENTO_0', 20, 6, 'Cafe Fama de America 500g'],
    ['fam_leches_desayunos', 'Café Madrid', 'Café Molido Madrid 100g', '100g', 'UND', 1.55, 28, 'EXENTO_0', 36, 10, 'Cafe Madrid'],
    ['fam_leches_desayunos', 'Café Madrid', 'Café Molido Madrid 200g', '200g', 'UND', 3.00, 28, 'EXENTO_0', 32, 8, 'Cafe Madrid 200g'],
    ['fam_leches_desayunos', 'Café Madrid', 'Café Molido Madrid 250g', '250g', 'UND', 3.70, 28, 'EXENTO_0', 24, 6, 'Cafe Madrid 250g'],
    ['fam_leches_desayunos', 'Café Madrid', 'Café Molido Madrid 500g', '500g', 'UND', 7.00, 26, 'EXENTO_0', 18, 5, 'Cafe Madrid 500g'],
    ['fam_leches_desayunos', 'Café Venezuela', 'Café Molido Venezuela 200g', '200g', 'UND', 2.90, 28, 'EXENTO_0', 24, 6, 'Cafe Venezuela'],
    ['fam_leches_desayunos', 'Café Venezuela', 'Café Molido Venezuela 500g', '500g', 'UND', 6.80, 26, 'EXENTO_0', 14, 4, 'Cafe Venezuela 500g'],
    ['fam_leches_desayunos', 'Flor de Arauca', 'Café Molido Flor de Arauca 200g', '200g', 'UND', 2.95, 28, 'EXENTO_0', 22, 6, 'Cafe Flor de Arauca'],
    ['fam_leches_desayunos', 'Flor de Arauca', 'Café Molido Flor de Arauca 500g', '500g', 'UND', 6.90, 26, 'EXENTO_0', 14, 4, 'Cafe Flor de Arauca 500g'],
    ['fam_leches_desayunos', 'Amanecer', 'Café Molido Amanecer Gourmet 200g', '200g', 'UND', 3.10, 28, 'EXENTO_0', 24, 6, 'Cafe Amanecer'],
    ['fam_leches_desayunos', 'Amanecer', 'Café Molido Amanecer Gourmet 500g', '500g', 'UND', 7.20, 26, 'EXENTO_0', 16, 4, 'Cafe Amanecer 500g'],
    ['fam_leches_desayunos', 'Nescafé', 'Café Instantáneo Nescafé Tradición 50g', '50g Frasco', 'UND', 3.50, 28, 'GENERAL_16', 20, 5, 'Nescafe Tradicion'],

    ['fam_leches_desayunos', 'Konfit', 'Azúcar Refinada Konfit 1 Kg', '1 Kg', 'UND', 1.70, 26, 'EXENTO_0', 48, 12, 'Azucar Konfit'],
    ['fam_leches_desayunos', 'Montalbán', 'Azúcar Refinada Montalbán 1 Kg', '1 Kg', 'UND', 1.65, 26, 'EXENTO_0', 48, 12, 'Azucar Montalban'],
    ['fam_leches_desayunos', 'El Palmar', 'Azúcar Refinada El Palmar 1 Kg', '1 Kg', 'UND', 1.65, 26, 'EXENTO_0', 40, 10, 'Azucar El Palmar'],
    ['fam_leches_desayunos', 'Montalbán', 'Azúcar Morena Montalbán 1 Kg', '1 Kg', 'UND', 1.75, 26, 'EXENTO_0', 24, 6, 'Azucar Morena 1kg'],
    ['fam_leches_desayunos', 'Nevazúcar', 'Azúcar Pulverizada Nevazúcar 500g', '500g', 'UND', 1.30, 28, 'EXENTO_0', 24, 6, 'Nevazucar 500g'],
    ['fam_leches_desayunos', 'El Cañaveral', 'Papelón Granulado / Panela 500g', '500g', 'UND', 1.40, 28, 'EXENTO_0', 24, 6, 'Papelon granulado'],

    // =========================================================================
    // 3. HARINAS, ARROZ, PASTAS, ACEITES Y ENLATADOS (45 SKUs)
    // =========================================================================
    ['fam_harinas_despensa', 'P.A.N.', 'Harina de Maíz Precocida P.A.N. Blanca 1 Kg', '1 Kg', 'UND', 1.35, 26, 'EXENTO_0', 80, 20, 'Harina PAN Blanca'],
    ['fam_harinas_despensa', 'P.A.N.', 'Harina de Maíz Precocida P.A.N. Amarilla 1 Kg', '1 Kg', 'UND', 1.40, 26, 'EXENTO_0', 50, 12, 'Harina PAN Amarilla'],
    ['fam_harinas_despensa', 'P.A.N.', 'Harina P.A.N. Mezcla Dulce Cachapas 1 Kg', '1 Kg', 'UND', 1.50, 26, 'EXENTO_0', 30, 8, 'Harina PAN Mezcla Dulce'],
    ['fam_harinas_despensa', 'Juana', 'Harina de Maíz Precocida Juana Blanca 1 Kg', '1 Kg', 'UND', 1.20, 26, 'EXENTO_0', 48, 12, 'Harina Juana'],
    ['fam_harinas_despensa', 'Juana', 'Harina de Maíz Precocida Juana Amarilla 1 Kg', '1 Kg', 'UND', 1.25, 26, 'EXENTO_0', 30, 8, 'Harina Juana Amarilla'],
    ['fam_harinas_despensa', 'Doña Emilia', 'Harina de Maíz Precocida Doña Emilia 1 Kg', '1 Kg', 'UND', 1.15, 26, 'EXENTO_0', 40, 10, 'Harina Dona Emilia'],

    ['fam_harinas_despensa', 'Robin Hood', 'Harina de Trigo Robin Hood Todo Uso 1 Kg', '1 Kg', 'UND', 1.55, 26, 'EXENTO_0', 36, 10, 'Harina Robin Hood Todo Uso'],
    ['fam_harinas_despensa', 'Robin Hood', 'Harina de Trigo Robin Hood Leudante 1 Kg', '1 Kg', 'UND', 1.65, 26, 'EXENTO_0', 36, 10, 'Harina Robin Hood Leudante'],
    ['fam_harinas_despensa', 'Mary', 'Harina de Trigo Mary Todo Uso 1 Kg', '1 Kg', 'UND', 1.45, 26, 'EXENTO_0', 32, 8, 'Harina de trigo Mary'],
    ['fam_harinas_despensa', 'Mary', 'Harina de Trigo Mary Leudante 1 Kg', '1 Kg', 'UND', 1.55, 26, 'EXENTO_0', 32, 8, 'Harina Mary Leudante'],
    ['fam_harinas_despensa', 'Blancaflor', 'Harina de Trigo Blancaflor Leudante 1 Kg', '1 Kg', 'UND', 1.55, 26, 'EXENTO_0', 24, 6, 'Harina Blancaflor'],

    ['fam_harinas_despensa', 'Mary', 'Arroz Blanco Mary Tradicional 1 Kg', '1 Kg', 'UND', 1.35, 26, 'EXENTO_0', 56, 14, 'Arroz Mary Tradicional'],
    ['fam_harinas_despensa', 'Mary', 'Arroz Blanco Mary Superior 1 Kg', '1 Kg', 'UND', 1.55, 26, 'EXENTO_0', 44, 10, 'Arroz Mary Superior'],
    ['fam_harinas_despensa', 'Primor', 'Arroz Blanco Primor Clásico 1 Kg', '1 Kg', 'UND', 1.40, 26, 'EXENTO_0', 48, 12, 'Arroz Primor Clasico'],
    ['fam_harinas_despensa', 'Primor', 'Arroz Blanco Primor Esmeralda 1 Kg', '1 Kg', 'UND', 1.60, 26, 'EXENTO_0', 36, 8, 'Arroz Primor Esmeralda'],
    ['fam_harinas_despensa', 'Santoni', 'Arroz Blanco Santoni Tipo I 1 Kg', '1 Kg', 'UND', 1.30, 26, 'EXENTO_0', 40, 10, 'Arroz Santoni'],

    ['fam_harinas_despensa', 'Primor', 'Pasta Larga Primor Espagueti 1 Kg', '1 Kg', 'UND', 1.90, 26, 'EXENTO_0', 36, 10, 'Pasta Primor Espagueti'],
    ['fam_harinas_despensa', 'Primor', 'Pasta Larga Primor Espagueti 500g', '500g', 'UND', 1.05, 26, 'EXENTO_0', 40, 10, 'Pasta Primor 500g'],
    ['fam_harinas_despensa', 'Primor', 'Pasta Corta Primor Pluma 500g', '500g', 'UND', 1.05, 26, 'EXENTO_0', 32, 8, 'Pasta Primor Pluma'],
    ['fam_harinas_despensa', 'Primor', 'Pasta Corta Primor Tornillo 500g', '500g', 'UND', 1.05, 26, 'EXENTO_0', 32, 8, 'Pasta Primor Tornillo'],
    ['fam_harinas_despensa', 'Mary', 'Pasta Larga Mary Espagueti 1 Kg', '1 Kg', 'UND', 1.85, 26, 'EXENTO_0', 32, 8, 'Pasta Mary Espagueti'],
    ['fam_harinas_despensa', 'Mary', 'Pasta Larga Mary Vermicelli 500g', '500g', 'UND', 1.00, 26, 'EXENTO_0', 32, 8, 'Pasta Mary Vermicelli'],
    ['fam_harinas_despensa', 'Mary', 'Pasta Corta Mary Codito 500g', '500g', 'UND', 1.00, 26, 'EXENTO_0', 28, 8, 'Pasta Mary Codito'],
    ['fam_harinas_despensa', 'Ronco', 'Pasta Larga Ronco Espagueti 1 Kg', '1 Kg', 'UND', 1.80, 26, 'EXENTO_0', 36, 10, 'Pasta Ronco Espagueti'],
    ['fam_harinas_despensa', 'Ronco', 'Pasta Corta Ronco Pluma 500g', '500g', 'UND', 0.98, 26, 'EXENTO_0', 30, 8, 'Pasta Ronco Pluma'],
    ['fam_harinas_despensa', 'Capri', 'Pasta Larga Capri Espagueti 1 Kg', '1 Kg', 'UND', 1.75, 26, 'EXENTO_0', 28, 8, 'Pasta Capri Espagueti'],
    ['fam_harinas_despensa', 'Capri', 'Pasta Corta Capri Tornillo 500g', '500g', 'UND', 0.95, 26, 'EXENTO_0', 28, 8, 'Pasta Capri Tornillo'],
    ['fam_harinas_despensa', 'Sindoni', 'Pasta Larga Sindoni Espagueti 1 Kg', '1 Kg', 'UND', 1.75, 26, 'EXENTO_0', 28, 8, 'Pasta Sindoni Espagueti'],

    ['fam_harinas_despensa', 'Mary', 'Caraotas Negras Mary Empacadas 500g', '500g', 'UND', 1.45, 28, 'EXENTO_0', 30, 8, 'Caraotas Negras Mary'],
    ['fam_harinas_despensa', 'Pantera', 'Lentejas Pantera Empacadas 500g', '500g', 'UND', 1.60, 28, 'EXENTO_0', 24, 6, 'Lentejas Pantera'],
    ['fam_harinas_despensa', 'Mary', 'Arvejas Verdes Mary Empacadas 500g', '500g', 'UND', 1.50, 28, 'EXENTO_0', 22, 6, 'Arvejas Mary'],

    ['fam_harinas_despensa', 'Mazeite', 'Aceite de Maíz Mazeite 1 L', '1 Litro', 'UND', 2.90, 26, 'EXENTO_0', 36, 10, 'Aceite Mazeite'],
    ['fam_harinas_despensa', 'Vatel', 'Aceite Vegetal Vatel 1 L', '1 Litro', 'UND', 2.60, 26, 'EXENTO_0', 36, 10, 'Aceite Vatel'],
    ['fam_harinas_despensa', 'Coposa', 'Aceite Vegetal Coposa 900ml', '900ml', 'UND', 2.50, 26, 'EXENTO_0', 30, 8, 'Aceite Coposa'],
    ['fam_harinas_despensa', 'Diana', 'Aceite Vegetal Diana 900ml', '900ml', 'UND', 2.40, 26, 'EXENTO_0', 28, 8, 'Aceite Diana'],

    ['fam_harinas_despensa', 'Eveba', 'Sardinas Eveba en Salsa de Tomate 170g', '170g Lata', 'UND', 1.20, 28, 'EXENTO_0', 40, 10, 'Sardinas Eveba tomate'],
    ['fam_harinas_despensa', 'Margarita', 'Sardinas Margarita en Aceite Vegetal 170g', '170g Lata', 'UND', 1.25, 28, 'EXENTO_0', 36, 10, 'Sardinas Margarita'],
    ['fam_harinas_despensa', 'Margarita', 'Atún Margarita en Aceite 140g', '140g Lata', 'UND', 1.90, 28, 'EXENTO_0', 36, 10, 'Atun Margarita aceite'],
    ['fam_harinas_despensa', 'Margarita', 'Atún Margarita en Agua 140g', '140g Lata', 'UND', 1.90, 28, 'EXENTO_0', 28, 8, 'Atun Margarita agua'],
    ['fam_harinas_despensa', 'Eveba', 'Atún Eveba en Aceite Vegetal 170g', '170g Lata', 'UND', 2.30, 28, 'EXENTO_0', 28, 8, 'Atun Eveba'],
    ['fam_harinas_despensa', 'Underwood', 'Diablitos Underwood Jamón Endiablado 54g', '54g Lata', 'UND', 1.10, 30, 'GENERAL_16', 40, 10, 'Diablitos Underwood'],
    ['fam_harinas_despensa', 'Underwood', 'Diablitos Underwood Jamón Endiablado 110g', '110g Lata', 'UND', 1.80, 30, 'GENERAL_16', 32, 8, 'Diablitos Underwood 110g'],
    ['fam_harinas_despensa', 'Rikesa', 'Queso Fundido Rikesa Cheddar 200g', '200g Frasco', 'UND', 2.50, 30, 'GENERAL_16', 24, 6, 'Rikesa Cheddar'],
    ['fam_harinas_despensa', 'Rikesa', 'Queso Fundido Rikesa Cheddar 300g', '300g Frasco', 'UND', 3.50, 28, 'GENERAL_16', 18, 5, 'Rikesa Cheddar 300g'],
    ['fam_harinas_despensa', 'Del Monte', 'Maíz Dulce en Granos Del Monte 300g', '300g Lata', 'UND', 1.80, 30, 'GENERAL_16', 24, 6, 'Del Monte Maiz Dulce'],

    // =========================================================================
    // 4. BEBIDAS REFRIGERADAS, JUGOS, MALTAS, ENERGIZANTES Y AGUAS (49 SKUs)
    // =========================================================================
    ['fam_bebidas', 'Minalba', 'Agua Mineral Minalba 355ml', '355ml', 'UND', 0.60, 35, 'GENERAL_16', 72, 18, 'Agua Minalba'],
    ['fam_bebidas', 'Minalba', 'Agua Mineral Minalba 600ml', '600ml', 'UND', 0.80, 35, 'GENERAL_16', 72, 18, 'Agua Minalba 600ml'],
    ['fam_bebidas', 'Minalba', 'Agua Mineral Minalba 1.5 L', '1.5 Litros', 'UND', 1.20, 32, 'GENERAL_16', 48, 12, 'Agua Minalba 1.5L'],
    ['fam_bebidas', 'Nevada', 'Botellón de Agua Mineral Nevada 5 L', '5 Litros', 'UND', 2.80, 30, 'GENERAL_16', 24, 6, 'Agua Mineral Nevada 5L'],
    ['fam_bebidas', 'Minalba', 'Agua Mineral Minalba Con Gas 355ml', '355ml Con Gas', 'UND', 0.85, 35, 'GENERAL_16', 36, 10, 'Agua Minalba con gas'],

    ['fam_bebidas', 'Maltín Polar', 'Maltín Polar Botella Retornable/Vidrio 250ml', '250ml Botella', 'UND', 0.95, 32, 'GENERAL_16', 60, 15, 'Maltin Polar'],
    ['fam_bebidas', 'Maltín Polar', 'Maltín Polar Lata 355ml', '355ml Lata', 'UND', 1.30, 32, 'GENERAL_16', 48, 12, 'Maltin Polar Lata'],
    ['fam_bebidas', 'Maltín Polar', 'Maltín Polar Familiar PET 1.5 L', '1.5 Litros', 'UND', 2.90, 30, 'GENERAL_16', 24, 6, 'Maltin Polar 1.5L'],
    ['fam_bebidas', 'Malta Regional', 'Malta Regional Botella 250ml', '250ml Botella', 'UND', 0.90, 32, 'GENERAL_16', 40, 10, 'Malta Regional'],

    ['fam_bebidas', 'Coca-Cola', 'Refresco Coca-Cola Lata 355ml', '355ml Lata', 'UND', 1.10, 32, 'GENERAL_16', 60, 15, 'Coca-Cola 355ml'],
    ['fam_bebidas', 'Coca-Cola', 'Refresco Coca-Cola PET 500ml', '500ml PET', 'UND', 1.35, 32, 'GENERAL_16', 48, 12, 'Coca-Cola 500ml'],
    ['fam_bebidas', 'Coca-Cola', 'Refresco Coca-Cola PET 1 L', '1 Litro', 'UND', 1.80, 30, 'GENERAL_16', 36, 10, 'Coca-Cola 1L'],
    ['fam_bebidas', 'Coca-Cola', 'Refresco Coca-Cola PET 1.5 L', '1.5 Litros', 'UND', 2.35, 30, 'GENERAL_16', 36, 10, 'Coca-Cola 1.5L'],
    ['fam_bebidas', 'Coca-Cola', 'Refresco Coca-Cola PET 2 L', '2 Litros', 'UND', 2.80, 30, 'GENERAL_16', 36, 10, 'Coca-Cola 2L'],
    ['fam_bebidas', 'Coca-Cola', 'Refresco Coca-Cola Zero Azúcar 1.5 L', '1.5 Litros Zero', 'UND', 2.40, 30, 'GENERAL_16', 24, 6, 'Coca-Cola Zero'],

    ['fam_bebidas', 'Pepsi', 'Refresco Pepsi Lata 355ml', '355ml Lata', 'UND', 1.05, 32, 'GENERAL_16', 48, 12, 'Pepsi 355ml'],
    ['fam_bebidas', 'Pepsi', 'Refresco Pepsi PET 1.5 L', '1.5 Litros', 'UND', 2.20, 30, 'GENERAL_16', 36, 10, 'Pepsi 1.5L'],
    ['fam_bebidas', 'Pepsi', 'Refresco Pepsi PET 2 L', '2 Litros', 'UND', 2.65, 30, 'GENERAL_16', 36, 10, 'Pepsi 2L'],
    ['fam_bebidas', 'Pepsi', 'Refresco Pepsi Light 1.5 L', '1.5 Litros Light', 'UND', 2.25, 30, 'GENERAL_16', 20, 6, 'Pepsi Light'],

    ['fam_bebidas', 'Frescolita', 'Refresco Frescolita Lata 355ml', '355ml Lata', 'UND', 1.05, 32, 'GENERAL_16', 48, 12, 'Frescolita'],
    ['fam_bebidas', 'Frescolita', 'Refresco Frescolita PET 1.5 L', '1.5 Litros', 'UND', 2.15, 30, 'GENERAL_16', 30, 8, 'Frescolita 1.5L'],
    ['fam_bebidas', 'Frescolita', 'Refresco Frescolita PET 2 L', '2 Litros', 'UND', 2.60, 30, 'GENERAL_16', 24, 6, 'Frescolita 2L'],

    ['fam_bebidas', 'Chinotto', 'Refresco Chinotto Lima-Limón Lata 355ml', '355ml Lata', 'UND', 1.05, 32, 'GENERAL_16', 36, 10, 'Chinotto'],
    ['fam_bebidas', 'Chinotto', 'Refresco Chinotto Lima-Limón PET 1.5 L', '1.5 Litros', 'UND', 2.15, 30, 'GENERAL_16', 24, 6, 'Chinotto 1.5L'],
    ['fam_bebidas', '7Up', 'Refresco 7Up Lima-Limón PET 1.5 L', '1.5 Litros', 'UND', 2.15, 30, 'GENERAL_16', 24, 6, '7Up'],
    ['fam_bebidas', 'Golden', 'Refresco Golden Naranja 1.5 L', '1.5 Litros Naranja', 'UND', 2.05, 30, 'GENERAL_16', 24, 6, 'Golden Naranja'],
    ['fam_bebidas', 'Golden', 'Refresco Golden Uva 1.5 L', '1.5 Litros Uva', 'UND', 2.05, 30, 'GENERAL_16', 20, 6, 'Golden Uva'],
    ['fam_bebidas', 'Golden', 'Refresco Golden Piña 1.5 L', '1.5 Litros Piña', 'UND', 2.05, 30, 'GENERAL_16', 20, 6, 'Golden Pina'],
    ['fam_bebidas', 'Glup', 'Refresco Glup Cola Negra 2 L', '2 Litros', 'UND', 1.85, 30, 'GENERAL_16', 24, 6, 'Refresco Glup 2L'],

    ['fam_bebidas', 'El Chichero', 'Chicha El Chichero Personal 250ml', '250ml', 'UND', 1.20, 32, 'GENERAL_16', 36, 10, 'Chicha El Chichero'],
    ['fam_bebidas', 'El Chichero', 'Chicha El Chichero Cartón 1 L', '1 Litro', 'UND', 3.20, 30, 'GENERAL_16', 20, 6, 'Chicha El Chichero 1L'],

    ['fam_bebidas', 'Natulac', 'Néctar de Frutas Natulac 1 L', '1 Litro', 'UND', 2.60, 30, 'GENERAL_16', 24, 6, 'Nectar Natulac'],
    ['fam_bebidas', 'Natulac', 'Jugo Natulac Durazno 1 L', '1 Litro', 'UND', 2.60, 30, 'GENERAL_16', 24, 6, 'Jugo Natulac Durazno'],
    ['fam_bebidas', 'Natulac', 'Jugo Natulac Pera 1 L', '1 Litro', 'UND', 2.60, 30, 'GENERAL_16', 20, 6, 'Jugo Natulac Pera'],
    ['fam_bebidas', 'Natulac', 'Jugo Natulac Manzana 1 L', '1 Litro', 'UND', 2.60, 30, 'GENERAL_16', 20, 6, 'Jugo Natulac Manzana'],
    ['fam_bebidas', 'Natulac', 'Jugo Natulac Tetra Pak 200ml', '200ml Tetra', 'UND', 0.95, 32, 'GENERAL_16', 48, 12, 'Jugo Natulac 200ml'],

    ['fam_bebidas', 'Yukery', 'Jugo Yukery Tetra 250ml', '250ml', 'UND', 0.95, 32, 'GENERAL_16', 40, 10, 'Jugo Yukery'],
    ['fam_bebidas', 'Yukery', 'Jugo Yukery Cartón 1 L', '1 Litro', 'UND', 2.60, 30, 'GENERAL_16', 24, 6, 'Jugo Yukery 1L'],
    ['fam_bebidas', 'Frica', 'Jugo Frica Envase 1.8 L', '1.8 Litros', 'UND', 3.30, 30, 'GENERAL_16', 18, 5, 'Jugo Frica'],
    ['fam_bebidas', 'Los Andes', 'Jugo Los Andes Naranja 1 L', '1 Litro', 'UND', 2.50, 30, 'GENERAL_16', 24, 6, 'Jugo Los Andes Naranja'],
    ['fam_bebidas', 'Nestea', 'Té Helado Nestea / Lipton Limón 500ml', '500ml', 'UND', 1.60, 32, 'GENERAL_16', 36, 10, 'Nestea Limon 500ml'],

    ['fam_bebidas', 'Carabobo', 'Jugo Pasteurizado de Naranja 1 L', '1 Litro Refrigerado', 'UND', 1.90, 30, 'GENERAL_16', 24, 6, 'Jugo de naranja pasteurizado'],
    ['fam_bebidas', 'Carabobo', 'Jugo Pasteurizado de Manzana 1.5 L', '1.5 Litros Refrigerado', 'UND', 3.20, 30, 'GENERAL_16', 16, 4, 'Jugo de manzana pasteurizado'],
    ['fam_bebidas', 'Carabobo', 'Papelón con Limón Pasteurizado 1 L', '1 Litro Refrigerado', 'UND', 1.50, 32, 'GENERAL_16', 24, 6, 'Papelon con limon'],
    ['fam_bebidas', 'Carabobo', 'Galón Jugo Pasteurizado Familiar 3.78 L', 'Galón 3.78 L', 'UND', 5.90, 28, 'GENERAL_16', 10, 3, 'Galon jugo pasteurizado'],

    ['fam_bebidas', 'Gatorade', 'Bebida Hidratante Gatorade 500ml', '500ml', 'UND', 2.50, 30, 'GENERAL_16', 30, 8, 'Gatorade 500ml'],
    ['fam_bebidas', 'Powerade', 'Bebida Hidratante Powerade 500ml', '500ml', 'UND', 2.50, 30, 'GENERAL_16', 24, 6, 'Powerade 500ml'],
    ['fam_bebidas', 'Red Bull', 'Bebida Energizante Red Bull 250ml', '250ml Lata', 'UND', 2.90, 30, 'GENERAL_16', 24, 6, 'Red Bull 250ml'],
    ['fam_bebidas', 'Monster', 'Bebida Energizante Monster Energy 473ml', '473ml Lata', 'UND', 2.50, 30, 'GENERAL_16', 20, 6, 'Monster Energy'],

    // =========================================================================
    // 5. GOLOSINAS, CHOCOLATES, GALLETAS Y SNACKS DE MOSTRADOR (29 SKUs)
    // =========================================================================
    ['fam_golosinas_snacks', 'Savoy', 'Chocolate Blanco Savoy Galak 30g', '30g', 'UND', 1.20, 34, 'GENERAL_16', 40, 10, 'Savoy Galak'],
    ['fam_golosinas_snacks', 'Savoy', 'Chocolate Savoy Cri Cri con Arroz Inflado 30g', '30g', 'UND', 1.20, 34, 'GENERAL_16', 45, 10, 'Savoy Cri Cri'],
    ['fam_golosinas_snacks', 'Savoy', 'Chocolate Savoy con Leche Clásico 30g', '30g', 'UND', 1.10, 34, 'GENERAL_16', 40, 10, 'Chocolate Savoy con Leche'],
    ['fam_golosinas_snacks', 'Savoy', 'Chocolate Savoy Carré Avellanas 100g', '100g', 'UND', 2.50, 32, 'GENERAL_16', 24, 6, 'Savoy Carre'],
    ['fam_golosinas_snacks', 'Savoy', 'Galleta Cubierta Savoy Samba Fresa 32g', '32g', 'UND', 0.95, 34, 'GENERAL_16', 48, 12, 'Savoy Samba Fresa'],
    ['fam_golosinas_snacks', 'Savoy', 'Galleta Cubierta Savoy Samba Chocolate 32g', '32g', 'UND', 0.95, 34, 'GENERAL_16', 48, 12, 'Savoy Samba Chocolate'],
    ['fam_golosinas_snacks', 'Savoy', 'Bombón Savoy Toronto Unidad', 'Unidad', 'UND', 0.35, 35, 'GENERAL_16', 90, 20, 'Savoy Toronto'],
    ['fam_golosinas_snacks', 'Savoy', 'Oblea Savoy Susy Chocolate 50g', '50g', 'UND', 0.95, 34, 'GENERAL_16', 40, 10, 'Savoy Susy'],
    ['fam_golosinas_snacks', 'Savoy', 'Oblea Savoy Cocosette Coco 50g', '50g', 'UND', 0.95, 34, 'GENERAL_16', 40, 10, 'Savoy Cocosette'],

    ['fam_golosinas_snacks', 'Savoy', 'Lentejas de Chocolate Dandy Tubo 30g', '30g', 'UND', 0.90, 34, 'GENERAL_16', 36, 10, 'Savoy Dandy'],
    ['fam_golosinas_snacks', 'Tronkolate', 'Barra Rellena Tronkolate', 'Unidad', 'UND', 0.85, 34, 'GENERAL_16', 36, 10, 'Tronkolate'],
    ['fam_golosinas_snacks', 'Pik', 'Caramelo / Snack Pik', 'Unidad', 'UND', 0.50, 35, 'GENERAL_16', 40, 10, 'Snack Pik'],
    ['fam_golosinas_snacks', 'Frito-Lay', 'Doritos Queso Atrevido Pequeño 45g', '45g', 'UND', 1.20, 34, 'GENERAL_16', 36, 10, 'Doritos Nacho Cheese'],
    ['fam_golosinas_snacks', 'Frito-Lay', 'Doritos Mega Queso Grande 145g', '145g', 'UND', 2.80, 32, 'GENERAL_16', 24, 6, 'Doritos Mega Queso'],
    ['fam_golosinas_snacks', 'Nueva Viasa', 'Catalinas Artesanales de Papelón Unidad', 'Unidad', 'UND', 0.50, 35, 'EXENTO_0', 48, 12, 'Catalinas venezolanas'],
    ['fam_golosinas_snacks', 'Nueva Viasa', 'Catalinas de Papelón Paquete 6 und', 'Paquete x6', 'PAQ', 3.10, 34, 'EXENTO_0', 20, 6, 'Catalinas paquete'],

    ['fam_golosinas_snacks', 'Nabisco', 'Galletas Oreo Paquete 4 und', '4 und (36g)', 'PAQ', 0.70, 34, 'GENERAL_16', 60, 15, 'Oreo 4 galletas'],
    ['fam_golosinas_snacks', 'Nabisco', 'Galletas Oreo Tubo 108g', '108g Tubo', 'UND', 1.90, 32, 'GENERAL_16', 36, 10, 'Oreo Tubo'],
    ['fam_golosinas_snacks', 'Nabisco', 'Galletas Club Social Original Paquete', '26g Paquete', 'PAQ', 0.50, 35, 'GENERAL_16', 60, 15, 'Club Social Original'],
    ['fam_golosinas_snacks', 'Nabisco', 'Galletas Club Social Integral Paquete', '26g Paquete', 'PAQ', 0.55, 35, 'GENERAL_16', 40, 10, 'Club Social Integral'],
    ['fam_golosinas_snacks', 'Nabisco', 'Galletas Club Social 9-Pack Familiar', '9-Pack', 'PAQ', 3.20, 30, 'GENERAL_16', 20, 6, 'Club Social 9 pack'],
    ['fam_golosinas_snacks', 'Puig', 'Galletas María Puig Tubo', '170g Tubo', 'UND', 1.40, 32, 'GENERAL_16', 36, 10, 'Galletas Maria Puig'],
    ['fam_golosinas_snacks', 'Puig', 'Galletas Soda Puig Paquete', 'Paquete', 'PAQ', 1.50, 32, 'GENERAL_16', 32, 8, 'Galletas Soda Puig'],

    ['fam_golosinas_snacks', 'Halls', 'Caramelos Halls Menta Azul Barra', 'Barra 9 und', 'UND', 0.60, 35, 'GENERAL_16', 48, 12, 'Halls Mentol'],
    ['fam_golosinas_snacks', 'Halls', 'Caramelos Halls Cereza Barra', 'Barra 9 und', 'UND', 0.60, 35, 'GENERAL_16', 48, 12, 'Halls Cherry'],
    ['fam_golosinas_snacks', 'Halls', 'Caramelos Halls Negro Extra Fuerte Barra', 'Barra 9 und', 'UND', 0.60, 35, 'GENERAL_16', 48, 12, 'Halls Extra Strong'],
    ['fam_golosinas_snacks', 'Trident', 'Goma de Mascar Trident Sin Azúcar', 'Paquete', 'UND', 0.90, 34, 'GENERAL_16', 48, 12, 'Trident Gum'],
    ['fam_golosinas_snacks', 'Clorets', 'Chicles Clorets Menta', 'Paquete', 'UND', 0.60, 35, 'GENERAL_16', 48, 12, 'Clorets'],
    ['fam_golosinas_snacks', 'Bubbaloo', 'Chicle Bomba Bubbaloo Unidad', 'Unidad', 'UND', 0.20, 35, 'GENERAL_16', 120, 30, 'Bubbaloo'],

    // =========================================================================
    // 6. CHARCUTERÍA, QUESOS, HUEVOS Y REFRIGERADOS (19 SKUs)
    // =========================================================================
    ['fam_charcuteria_refrigerados', 'Granja', 'Huevos Blancos / Rojos de Gallina Unidad', 'Unidad', 'UND', 0.25, 28, 'EXENTO_0', 120, 30, 'Huevos frescos'],
    ['fam_charcuteria_refrigerados', 'Granja', 'Medio Cartón de Huevos 15 und', '15 Unidades', 'PAQ', 3.20, 26, 'EXENTO_0', 24, 6, 'Carton huevos 15'],
    ['fam_charcuteria_refrigerados', 'Granja', 'Cartón de Huevos Completo 30 und', '30 Unidades', 'CAJA', 6.00, 25, 'EXENTO_0', 20, 6, 'Carton de huevos 30'],

    ['fam_charcuteria_refrigerados', 'Lácteos Guayana', 'Queso Blanco Duro Llanero (por Kg)', '1 Kg', 'KG', 6.50, 26, 'EXENTO_0', 25, 6, 'Queso blanco duro'],
    ['fam_charcuteria_refrigerados', 'Lácteos Guayana', 'Queso Blanco Semiduro Paisa/Llanero (por Kg)', '1 Kg', 'KG', 6.80, 26, 'EXENTO_0', 22, 6, 'Queso semiduro'],
    ['fam_charcuteria_refrigerados', 'Lácteos Guayana', 'Queso de Mano Fresco Bandeja', 'Bandeja 500g', 'BAND', 4.50, 28, 'EXENTO_0', 18, 5, 'Queso de mano'],
    ['fam_charcuteria_refrigerados', 'Lácteos Guayana', 'Queso Guayanés Cremoso Bandeja', 'Bandeja 500g', 'BAND', 4.50, 28, 'EXENTO_0', 18, 5, 'Queso guayanes'],
    ['fam_charcuteria_refrigerados', 'Torondoy', 'Queso Amarillo Bola / Rebanado Torondoy (Kg)', '1 Kg', 'KG', 12.50, 26, 'GENERAL_16', 12, 3, 'Queso amarillo Torondoy'],
    ['fam_charcuteria_refrigerados', 'Paisa', 'Queso Crema / Natilla / Suero Lácteo 250g', '250g', 'UND', 2.50, 28, 'EXENTO_0', 20, 6, 'Queso crema Paisa'],

    ['fam_charcuteria_refrigerados', 'Plumrose', 'Jamón de Pierna Cocido Plumrose (por Kg)', '1 Kg', 'KG', 9.50, 28, 'GENERAL_16', 15, 4, 'Jamon de pierna Plumrose'],
    ['fam_charcuteria_refrigerados', 'Plumrose', 'Jamón de Espalda Cocido (por Kg)', '1 Kg', 'KG', 7.50, 28, 'GENERAL_16', 16, 4, 'Jamon de espalda'],
    ['fam_charcuteria_refrigerados', 'Plumrose', 'Pechuga de Pavo Ahumada (por Kg)', '1 Kg', 'KG', 11.50, 28, 'GENERAL_16', 10, 3, 'Pechuga de pavo'],
    ['fam_charcuteria_refrigerados', 'Plumrose', 'Mortadela / Bologna Especial (por Kg)', '1 Kg', 'KG', 5.50, 28, 'EXENTO_0', 20, 5, 'Mortadela bologna'],
    ['fam_charcuteria_refrigerados', 'Plumrose', 'Salchichas Tipo Wiener Plumrose Paquete', 'Paquete 225g', 'PAQ', 3.20, 28, 'GENERAL_16', 24, 6, 'Salchichas Plumrose'],
    ['fam_charcuteria_refrigerados', 'Oscar Mayer', 'Salchichas Oscar Mayer Paquete', 'Paquete 225g', 'PAQ', 3.40, 28, 'GENERAL_16', 20, 6, 'Oscar Mayer Wieners'],
    ['fam_charcuteria_refrigerados', 'Masa Fácil', 'Bandeja de Tequeños Congelados x12', 'Bandeja x12', 'BAND', 4.00, 30, 'GENERAL_16', 18, 5, 'Tequenos bandeja'],
    ['fam_charcuteria_refrigerados', 'Masa Fácil', 'Bandeja de Pastelitos / Discos Masa Fácil', 'Bandeja', 'BAND', 3.80, 30, 'GENERAL_16', 18, 5, 'Masa facil pastelitos'],
    ['fam_charcuteria_refrigerados', 'Migurt', 'Yogurt Líquido / Cremoso Vaso 150g', '150g Vaso', 'UND', 1.20, 30, 'GENERAL_16', 30, 8, 'Yogurt Migurt'],
    ['fam_charcuteria_refrigerados', 'Migurt', 'Yogurt Bebible Botella Familiar 1 L', '1 Litro', 'UND', 3.50, 28, 'GENERAL_16', 14, 4, 'Yogurt 1 litro'],

    // =========================================================================
    // 7. HELADERÍA Y CONGELADOS (8 SKUs)
    // =========================================================================
    ['fam_heladeria_congelados', 'Cali', 'Paleta Cremosa Cali / Tío Rico', 'Unidad', 'UND', 1.50, 32, 'GENERAL_16', 36, 10, 'Paleta helado'],
    ['fam_heladeria_congelados', 'Tío Rico', 'Barra Helada Cubierta de Chocolate', 'Unidad', 'UND', 2.20, 32, 'GENERAL_16', 28, 8, 'Helado Magnum barra chocolate'],
    ['fam_heladeria_congelados', 'Tío Rico', 'Cono / Barquilla Helada Cornetto', 'Unidad', 'UND', 1.90, 32, 'GENERAL_16', 30, 8, 'Helado cono barquilla'],
    ['fam_heladeria_congelados', 'Cali', 'Vasito Individual Vainilla / Chocolate', '120ml Vasito', 'UND', 1.30, 32, 'GENERAL_16', 32, 8, 'Helado vasito vainilla chocolate'],
    ['fam_heladeria_congelados', 'Cali', 'Vasito Individual Fresa / Mantecado', '120ml Vasito', 'UND', 1.30, 32, 'GENERAL_16', 32, 8, 'Helado vasito fresa'],
    ['fam_heladeria_congelados', 'Cali', 'Tina de Helado Mediana 900ml–1 L', '1 Litro', 'UND', 4.50, 30, 'GENERAL_16', 16, 4, 'Tina helado 1 litro'],
    ['fam_heladeria_congelados', 'Tío Rico', 'Tina de Helado Familiar 1.8–2 L', '2 Litros', 'UND', 7.50, 28, 'GENERAL_16', 12, 3, 'Tina helado familiar'],
    ['fam_heladeria_congelados', 'Hielo Cristal', 'Hielo en Cubos Bolsa 3 Kg', 'Bolsa 3 Kg', 'BOLSA', 1.50, 35, 'GENERAL_16', 30, 8, 'Bolsa de hielo'],

    // =========================================================================
    // 8. LIMPIEZA DEL HOGAR Y PAPELERÍA (27 SKUs)
    // =========================================================================
    ['fam_limpieza_hogar', 'Las Llaves', 'Detergente en Polvo Las Llaves 400g', '400g', 'UND', 1.50, 30, 'GENERAL_16', 36, 10, 'Detergente Las Llaves'],
    ['fam_limpieza_hogar', 'Las Llaves', 'Detergente en Polvo Las Llaves 900g', '900g', 'UND', 2.90, 28, 'GENERAL_16', 28, 8, 'Detergente Las Llaves 900g'],
    ['fam_limpieza_hogar', 'Las Llaves', 'Detergente en Polvo Las Llaves 2 Kg', '2 Kg', 'UND', 6.20, 26, 'GENERAL_16', 14, 4, 'Detergente Las Llaves 2kg'],
    ['fam_limpieza_hogar', 'Ace', 'Detergente en Polvo Ace Limpieza 400g', '400g', 'UND', 1.70, 30, 'GENERAL_16', 28, 8, 'Detergente Ace'],
    ['fam_limpieza_hogar', 'Ace', 'Detergente en Polvo Ace Limpieza 900g', '900g', 'UND', 3.30, 28, 'GENERAL_16', 20, 6, 'Detergente Ace 900g'],
    ['fam_limpieza_hogar', 'Ariel', 'Detergente en Polvo Ariel 400g', '400g', 'UND', 1.80, 30, 'GENERAL_16', 28, 8, 'Detergente Ariel'],
    ['fam_limpieza_hogar', 'Ariel', 'Detergente en Polvo Ariel 900g', '900g', 'UND', 3.60, 28, 'GENERAL_16', 20, 6, 'Detergente Ariel 900g'],
    ['fam_limpieza_hogar', 'Rindex', 'Detergente en Polvo Rindex 500g', '500g', 'UND', 1.60, 30, 'GENERAL_16', 24, 6, 'Detergente Rindex'],
    ['fam_limpieza_hogar', 'Bold', 'Detergente en Polvo Bold 3 1 Kg', '1 Kg', 'UND', 3.00, 28, 'GENERAL_16', 18, 5, 'Detergente Bold'],

    ['fam_limpieza_hogar', 'Suavitel', 'Suavizante de Telas Suavitel 1 L', '1 Litro', 'UND', 2.60, 30, 'GENERAL_16', 20, 6, 'Suavitel 1L'],
    ['fam_limpieza_hogar', 'Downy', 'Suavizante Concentrado Downy 1 L', '1 Litro', 'UND', 3.20, 30, 'GENERAL_16', 16, 4, 'Downy suavizante'],
    ['fam_limpieza_hogar', 'Las Llaves', 'Detergente Líquido Las Llaves 1 L', '1 Litro', 'UND', 3.00, 30, 'GENERAL_16', 20, 6, 'Detergente liquido Las Llaves'],

    ['fam_limpieza_hogar', 'Las Llaves', 'Jabón en Panela Las Llaves Azul 250g', '250g Panela', 'UND', 1.10, 30, 'GENERAL_16', 40, 10, 'Jabon Las Llaves azul'],
    ['fam_limpieza_hogar', 'Las Llaves', 'Jabón en Panela Las Llaves Blanco 250g', '250g Panela', 'UND', 1.10, 30, 'GENERAL_16', 36, 10, 'Jabon Las Llaves blanco'],
    ['fam_limpieza_hogar', 'Axion', 'Lavaplatos Axion Crema Limón 250g', '250g', 'UND', 1.40, 30, 'GENERAL_16', 32, 8, 'Axion crema lavaplatos'],
    ['fam_limpieza_hogar', 'Axion', 'Lavaplatos Axion Crema Limón 500g', '500g', 'UND', 2.40, 30, 'GENERAL_16', 24, 6, 'Axion crema 500g'],
    ['fam_limpieza_hogar', 'Axion', 'Lavaplatos Líquido Axion / Brisol 500ml', '500ml', 'UND', 2.20, 30, 'GENERAL_16', 24, 6, 'Axion liquido lavaplatos'],

    ['fam_limpieza_hogar', 'Clorox', 'Cloro Blanqueador Clorox 1 L', '1 Litro', 'UND', 1.70, 30, 'GENERAL_16', 30, 8, 'Clorox 1L'],
    ['fam_limpieza_hogar', 'Nevex', 'Cloro Blanqueador Nevex 1 L', '1 Litro', 'UND', 1.60, 30, 'GENERAL_16', 28, 8, 'Cloro Nevex 1L'],
    ['fam_limpieza_hogar', 'Mistolin', 'Desinfectante Mistolin Lavanda 1 L', '1 Litro', 'UND', 1.75, 30, 'GENERAL_16', 28, 8, 'Mistolin Lavanda'],
    ['fam_limpieza_hogar', 'Fabuloso', 'Limpiador Multiusos Fabuloso 1 L', '1 Litro', 'UND', 1.90, 30, 'GENERAL_16', 28, 8, 'Fabuloso limpiador'],

    ['fam_limpieza_hogar', 'Rosal', 'Papel Higiénico Rosal Rollo Individual', '1 Rollo', 'UND', 0.50, 32, 'GENERAL_16', 80, 20, 'Papel higienico Rosal'],
    ['fam_limpieza_hogar', 'Rosal', 'Papel Higiénico Rosal Paquete 4 Rollos', 'Paquete x4', 'PAQ', 1.80, 30, 'GENERAL_16', 36, 10, 'Papel higienico Rosal 4 rollos'],
    ['fam_limpieza_hogar', 'Rosal', 'Servilletas de Papel Rosal/Z 100 und', '100 und', 'PAQ', 1.10, 32, 'GENERAL_16', 40, 10, 'Servilletas Rosal'],
    ['fam_limpieza_hogar', 'Sutil', 'Toallín Absorbente de Cocina Rollo', '1 Rollo', 'UND', 1.60, 30, 'GENERAL_16', 28, 8, 'Toalla cocina papel'],
    ['fam_limpieza_hogar', 'Glade', 'Ambientador en Aerosol Glade 360ml', '360ml Aerosol', 'UND', 3.50, 30, 'GENERAL_16', 16, 4, 'Glade aerosol'],
    ['fam_limpieza_hogar', 'Raid', 'Insecticida en Aerosol Raid / Baygon 360ml', '360ml Aerosol', 'UND', 4.50, 30, 'GENERAL_16', 16, 4, 'Raid insecticida aerosol'],

    // =========================================================================
    // 9. HIGIENE Y CUIDADO PERSONAL (19 SKUs)
    // =========================================================================
    ['fam_higiene_personal', 'Protex', 'Jabón de Tocador Protex Antibacterial 110g', '110g Unidad', 'UND', 1.20, 30, 'GENERAL_16', 40, 10, 'Jabon Protex'],
    ['fam_higiene_personal', 'Palmolive', 'Jabón de Tocador Palmolive Clásico 110g', '110g Unidad', 'UND', 1.10, 30, 'GENERAL_16', 40, 10, 'Jabon Palmolive'],
    ['fam_higiene_personal', 'Dove', 'Jabón de Tocador Dove Original 90g', '90g Unidad', 'UND', 1.80, 30, 'GENERAL_16', 32, 8, 'Jabon Dove'],
    ['fam_higiene_personal', 'Las Llaves', 'Jabón de Tocador Las Llaves Suave 110g', '110g Unidad', 'UND', 0.95, 30, 'GENERAL_16', 40, 10, 'Jabon de tocador Las Llaves'],

    ['fam_higiene_personal', 'Colgate', 'Crema Dental Colgate Triple Acción 75ml', '75ml', 'UND', 1.60, 30, 'GENERAL_16', 36, 10, 'Colgate Triple Accion 75ml'],
    ['fam_higiene_personal', 'Colgate', 'Crema Dental Colgate Triple Acción 150ml', '150ml', 'UND', 2.60, 30, 'GENERAL_16', 24, 6, 'Colgate Triple Accion 150ml'],
    ['fam_higiene_personal', 'Alident', 'Crema Dental Alident Menta Fresca 100ml', '100ml', 'UND', 1.40, 30, 'GENERAL_16', 24, 6, 'Crema dental Alident'],

    ['fam_higiene_personal', 'Rexona', 'Desodorante Rexona Roll-on 50ml', '50ml Roll-on', 'UND', 3.20, 30, 'GENERAL_16', 24, 6, 'Rexona Roll-on'],
    ['fam_higiene_personal', 'Lady Speed Stick', 'Desodorante Lady Speed Stick Barra/Gel', '45g', 'UND', 3.10, 30, 'GENERAL_16', 22, 6, 'Lady Speed Stick'],
    ['fam_higiene_personal', 'Dove', 'Desodorante Dove Roll-on 50ml', '50ml Roll-on', 'UND', 3.80, 30, 'GENERAL_16', 18, 5, 'Dove desodorante roll-on'],
    ['fam_higiene_personal', 'Old Spice', 'Desodorante Old Spice Barra 50g', '50g Barra', 'UND', 3.60, 30, 'GENERAL_16', 18, 5, 'Old Spice deodorant'],
    ['fam_higiene_personal', 'Balance', 'Desodorante en Crema Sobre 10g', '10g Sobre', 'UND', 0.70, 34, 'GENERAL_16', 60, 15, 'Desodorante sobre'],

    ['fam_higiene_personal', 'Pantene', 'Champú Pantene Pro-V Sobre 18ml', '18ml Sobre', 'UND', 0.60, 34, 'GENERAL_16', 60, 15, 'Pantene shampoo'],
    ['fam_higiene_personal', 'Pantene', 'Champú Pantene Pro-V Frasco 400ml', '400ml Frasco', 'UND', 4.20, 28, 'GENERAL_16', 16, 4, 'Pantene Pro-V 400ml'],
    ['fam_higiene_personal', 'Head & Shoulders', 'Champú Head & Shoulders Sobre 18ml', '18ml Sobre', 'UND', 0.65, 34, 'GENERAL_16', 60, 15, 'Head and Shoulders'],
    ['fam_higiene_personal', 'Head & Shoulders', 'Champú Head & Shoulders Frasco 375ml', '375ml Frasco', 'UND', 4.50, 28, 'GENERAL_16', 16, 4, 'Head and Shoulders 375ml'],
    ['fam_higiene_personal', 'Sedal', 'Champú Sedal Ceramidas Frasco 340ml', '340ml Frasco', 'UND', 3.60, 28, 'GENERAL_16', 18, 5, 'Shampoo Sedal'],
    ['fam_higiene_personal', 'Nivea', 'Crema Corporal Hidratante 250ml', '250ml Frasco', 'UND', 3.50, 30, 'GENERAL_16', 16, 4, 'Nivea Body Lotion'],
    ['fam_higiene_personal', 'Nosotras', 'Toallas Sanitarias Paquete 8–10 und', 'Paquete x10', 'PAQ', 1.60, 30, 'GENERAL_16', 32, 8, 'Toallas sanitarias Nosotras'],

    // =========================================================================
    // 10. MASCOTAS (1 SKU)
    // =========================================================================
    ['fam_mascotas', 'Don Kat', 'Alimento para Gatos Don Kat Maxibolsa 1 Kg', 'Maxibolsa 1 Kg', 'BOLSA', 4.20, 28, 'GENERAL_16', 18, 4, 'Don Kat alimento gatos']
];

function r2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

const famMap = new Map(FAMILIAS.map(f => [f.id, f]));
const famCounters = {};
const catalog = RAW_ITEMS.map((row, index) => {
    const [familia_id, marca, nombre, presentacion, unidad, precio_sugerido_usd, margen_pct, condicion_iva, stock_actual, stock_minimo, search_query] = row;
    const fam = famMap.get(familia_id);
    if (!fam) throw new Error(`Familia desconocida: ${familia_id}`);

    famCounters[familia_id] = (famCounters[familia_id] || 0) + 1;
    const seq = famCounters[familia_id];
    const sku_interno = `VIV-${fam.codigo}-${String(seq).padStart(3, '0')}`;
    const id = `VIV-${String(index + 1).padStart(3, '0')}`;
    const costo_usd = r2(precio_sugerido_usd * (1 - (margen_pct / 100)));
    const exentoIVA = condicion_iva === 'EXENTO_0';
    const condicionFiscal = condicion_iva === 'EXENTO_0' ? 'EXENTO' : (condicion_iva === 'REDUCIDO_8' ? 'REDUCIDO_8' : 'GRAVABLE_16');
    let origenComercial = 'viveres';
    if (familia_id === 'fam_charcuteria_refrigerados') {
        origenComercial = 'charcuteria';
    } else if (familia_id === 'fam_heladeria_congelados') {
        origenComercial = 'heladeria';
    } else if (/^Catalinas\b/i.test(String(nombre || ''))) {
        origenComercial = 'pasteleria';
    }

    return {
        id,
        sku_interno,
        sku: sku_interno,
        codigo_barras: '',
        codigoBarras: '',
        barcode: '',
        codigo_qr: `VIASA|SKU:${sku_interno}`,
        nombre,
        marca,
        presentacion,
        unidad,
        familia_id,
        familia: fam.nombre,
        familia_icono: fam.icono,
        categoria: origenComercial === 'charcuteria' ? 'cat_charcuteria' : (origenComercial === 'heladeria' ? 'cat_heladeria' : (origenComercial === 'pasteleria' ? 'cat_pasteleria' : 'cat_viveres')),
        origen: origenComercial,
        costo_usd,
        costoUSD: costo_usd,
        margen_pct,
        precio_sugerido_usd: r2(precio_sugerido_usd),
        precioUSD: r2(precio_sugerido_usd),
        condicion_iva,
        condicionFiscal,
        exentoIVA,
        stock_actual,
        stock: stock_actual,
        stock_minimo,
        stockMinimo: stock_minimo,
        imagen_url: `/media/products/${sku_interno}.webp`,
        imagen: `/media/products/${sku_interno}.webp`,
        fotoUrl: `/media/products/${sku_interno}.webp`,
        barcode_url: `/media/barcodes/${sku_interno}.svg`,
        qr_url: `/media/qrcodes/${sku_interno}.svg`,
        media_storage: 'cloud',
        icono: fam.icono,
        destino: 'pos',
        activo: true,
        search_query
    };
});

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

const payload = {
    version: '1.5.0',
    empresa: 'Panadería y Pastelería Nueva Viasa, C.A.',
    rif: 'J-31163165-8',
    generadoEn: new Date().toISOString(),
    totalSkus: catalog.length,
    familias: FAMILIAS.map(f => ({
        ...f,
        count: famCounters[f.id] || 0
    })),
    productos: catalog
};

fs.writeFileSync(path.join(DATA_DIR, 'viveres_nueva_viasa_seed.json'), JSON.stringify(payload, null, 2), 'utf8');

const umdJs = `/**
 * ==============================================================================
 * VIASA SYSTEM V1.5 - CATÁLOGO MAESTRO REAL DE VÍVERES PANADERÍA NUEVA VIASA
 * ==============================================================================
 * Total SKUs individuales: ${catalog.length} | 10 Familias Comerciales
 * Generado automáticamente desde data/viveres_nueva_viasa_seed.json
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        const res = factory();
        root.VIASA_VIVERES_FAMILIAS = res.familias;
        root.VIASA_VIVERES_SEED = res.productos;
        root.VIASA_VIVERES_META = { version: res.version, totalSkus: res.totalSkus };
    }
}(typeof self !== 'undefined' ? self : this, function () {
    return ${JSON.stringify(payload, null, 2)};
}));
`;

fs.writeFileSync(path.join(DATA_DIR, 'viveres_nueva_viasa_seed.js'), umdJs, 'utf8');

console.log('=== RESUMEN SEED VIVERES NUEVA VIASA ===');
payload.familias.forEach((f, idx) => {
    console.log(`${idx + 1}. [${f.codigo}] ${f.nombre}: ${f.count} SKUs`);
});
console.log(`TOTAL SKUs: ${payload.totalSkus}`);
