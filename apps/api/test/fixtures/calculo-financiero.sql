-- Datos sintéticos para pruebas, evaluación del asesor (#29) y demo (#32).
-- Ejecutar sobre una base vacía con las migraciones del proyecto aplicadas.
-- Taller Demo, octubre 2026: ingresos 500.10, egresos 120.40,
-- resultado de caja 379.70 y saldo de cierre 1539.95.

insert into empresa (id, nombre) values
  ('00000000-0000-4000-8000-000000000001', 'Taller Demo'),
  ('00000000-0000-4000-8000-000000000002', 'Comercio de Prueba'),
  ('00000000-0000-4000-8000-000000000003', 'Empresa sin Movimientos');

insert into cuenta (id, empresa_id, tipo, nombre, saldo_inicial, fecha_saldo_inicial) values
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'banco', 'Banco',               1000.00, '2026-10-01'),
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001', 'efectivo', 'Caja',             250.10, '2026-09-30'),
  ('00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000001', 'mercadopago', 'Mercado Pago',     null, null),
  ('00000000-0000-4000-8000-000000000014', '00000000-0000-4000-8000-000000000001', 'banco', 'Cuenta de diciembre',   40.00, '2026-12-01'),
  ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000002', 'banco', 'Banco del comercio',       0.00, '2026-09-30');

insert into categoria (id, empresa_id, nombre, tipo) values
  ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000001', 'Servicios', 'egreso'),
  ('00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000001', 'Insumos', 'egreso'),
  ('00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000002', 'Gastos del comercio', 'egreso');

insert into contacto (id, empresa_id, nombre, tipo) values
  ('00000000-0000-4000-8000-000000000041', '00000000-0000-4000-8000-000000000001', 'Proveedor Norte', 'proveedor'),
  ('00000000-0000-4000-8000-000000000042', '00000000-0000-4000-8000-000000000002', 'Proveedor del comercio', 'proveedor'),
  ('00000000-0000-4000-8000-000000000043', '00000000-0000-4000-8000-000000000001', 'Cliente Sur', 'cliente');

insert into movimiento (empresa_id, cuenta_id, fecha, monto, descripcion, hash_dedup, origen, categoria_id, contacto_id)
select c.empresa_id, c.id, datos.fecha::date, datos.monto, datos.descripcion, datos.hash,
  'manual', datos.categoria_id::uuid, datos.contacto_id::uuid
from (values
  ('00000000-0000-4000-8000-000000000011', '2026-09-29',            30.21, 'Venta anterior al saldo inicial',     'demo-01', null, null),
  ('00000000-0000-4000-8000-000000000011', '2026-10-01',           100.00, 'Venta del día del saldo inicial',     'demo-02', null, null),
  ('00000000-0000-4000-8000-000000000011', '2026-10-02',           400.10, 'Venta de octubre',                    'demo-03', null, null),
  ('00000000-0000-4000-8000-000000000011', '2026-10-03',           -80.25, 'Servicio técnico',                    'demo-04', '00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000041'),
  ('00000000-0000-4000-8000-000000000011', '2026-10-04',           -20.10, 'Servicio sin proveedor registrado',   'demo-05', '00000000-0000-4000-8000-000000000031', null),
  ('00000000-0000-4000-8000-000000000012', '2026-10-05',            -9.90, 'Insumos pagados en efectivo',         'demo-06', '00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000041'),
  ('00000000-0000-4000-8000-000000000013', '2026-10-06',           -10.15, 'Gasto sin categoría',                 'demo-07', null, null),
  ('00000000-0000-4000-8000-000000000011', '2026-11-01',            25.05, 'Venta de noviembre',                  'demo-08', null, null),
  ('00000000-0000-4000-8000-000000000012', '2026-11-02',            -5.25, 'Insumos de noviembre',                'demo-09', '00000000-0000-4000-8000-000000000032', null),
  ('00000000-0000-4000-8000-000000000011', '2026-11-30',          -100.00, 'Gasto de fin de mes',                 'demo-10', null, null),
  ('00000000-0000-4000-8000-000000000021', '2026-10-02',  999999999999.99, 'Ingreso de precisión 1',              'demo-01', null, null),
  ('00000000-0000-4000-8000-000000000021', '2026-10-03',  999999999999.99, 'Ingreso de precisión 2',              'demo-02', null, null),
  ('00000000-0000-4000-8000-000000000021', '2026-10-04',            -0.01, 'Gasto del comercio',                  'demo-03', '00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000042')
) as datos (cuenta_id, fecha, monto, descripcion, hash, categoria_id, contacto_id)
join cuenta c on c.id = datos.cuenta_id::uuid;

insert into "import" (id, empresa_id, cuenta_id, r2_key, nombre_archivo, estado) values (
  '00000000-0000-4000-8000-000000000051', '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000011', 'demo/pendiente.csv', 'pendiente.csv', 'listo'
);

insert into import_fila (empresa_id, import_id, numero_fila, fecha, monto, descripcion, hash_dedup) values (
  '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000051',
  2, '2026-10-10', -5000.00, 'Gasto todavía sin confirmar', 'demo-pendiente-01'
);
