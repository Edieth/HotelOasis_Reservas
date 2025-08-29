const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const bcrypt = require('bcrypt');

const app = express();
app.use(cors());
app.use(express.json()); // Para leer datos JSON en peticiones

// Conexión a MySQL
const db = mysql.createConnection({
    host: '127.17.0.1',  // Cambiar si tu servidor no es local
    user: 'root',       // Usuario de MySQL
    password: 'Utn123**',       // Contraseña (en XAMPP normalmente está vacía)
    database: 'hotel_oasis'
});

// Verificar conexión
db.connect(err => {
    if (err) {
        console.error('Error de conexión a MySQL:', err);
        return;
    }
    console.log('Conectado a MySQL.');
});

// Ruta de prueba
app.get('/', (req, res) => {
    res.send('API del Hotel Oasis funcionando correctamente!');
});
// Ruta para obtener todas las habitaciones
app.get('/habitaciones', (req, res) => {
    const sql = 'SELECT * FROM habitaciones';
    db.query(sql, (err, result) => {
        if (err) {
            console.error('Error al obtener habitaciones:', err);
            return res.status(500).json({ error: 'Error al obtener habitaciones' });
        }
        res.json(result);
    });
});

// Ruta para obtener todas las reservas
app.get('/reservas', (req, res) => {
    const sql = 'SELECT * FROM reservas';
    db.query(sql, (err, result) => {
        if (err) {
            console.error('Error al obtener reservas:', err);
            return res.status(500).json({ error: 'Error al obtener reservas' });
        }
        res.json(result);
    });
});

// Ruta para crear una nueva reserva con precio e IVA actual
app.post('/reservas', (req, res) => {
    const {
        id_habitacion,
        nombre_cliente,
        cedula,
        telefono,
        correo,
        cantidad_personas,
        fecha_entrada,
        fecha_salida,
        deposito,
        comentario
    } = req.body;

    // 1. Obtener el precio vigente de la habitación
    const sqlPrecio = `
        SELECT precio FROM historial_precios
        WHERE id_habitacion = ? AND (fecha_fin IS NULL OR fecha_fin > NOW())
        ORDER BY fecha_inicio DESC
        LIMIT 1;
    `;

    db.query(sqlPrecio, [id_habitacion], (err, precioResult) => {
        if (err) {
            console.error('Error al obtener precio de la habitación:', err);
            return res.status(500).json({ error: 'Error al obtener precio de la habitación' });
        }

        if (precioResult.length === 0) {
            return res.status(404).json({ error: 'No se encontró precio vigente para esta habitación' });
        }

        const precio_base = precioResult[0].precio;

        // 2. Obtener el IVA vigente
        const sqlIVA = `
            SELECT porcentaje FROM impuestos
            WHERE fecha_fin IS NULL OR fecha_fin > NOW()
            ORDER BY fecha_inicio DESC
            LIMIT 1;
        `;

        db.query(sqlIVA, (err, ivaResult) => {
            if (err) {
                console.error('Error al obtener IVA vigente:', err);
                return res.status(500).json({ error: 'Error al obtener IVA vigente' });
            }

            const iva_aplicado = ivaResult.length > 0 ? ivaResult[0].porcentaje : 0;
            const total_pagado = precio_base + (precio_base * iva_aplicado / 100);

            // 3. Insertar la reserva con precio e IVA aplicados
            const sqlInsert = `
                INSERT INTO reservas 
                (id_habitacion, nombre_cliente, cedula, telefono, correo, cantidad_personas, fecha_entrada, fecha_salida, deposito, comentario, precio_base, iva_aplicado, total_pagado)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;

            db.query(
                sqlInsert,
                [id_habitacion, nombre_cliente, cedula, telefono, correo, cantidad_personas, fecha_entrada, fecha_salida, deposito, comentario, precio_base, iva_aplicado, total_pagado],
                (err, result) => {
                    if (err) {
                        console.error('Error al crear reserva:', err);
                        return res.status(500).json({ error: 'Error al crear reserva' });
                    }
                    res.json({
                        message: 'Reserva creada con éxito',
                        id_reserva: result.insertId,
                        precio_base,
                        iva_aplicado,
                        total_pagado
                    });
                }
            );
        });
    });
});


    // Ruta para login de usuarios (admin o recep)
app.post('/usuarios/login', (req, res) => {
    const { usuario, password } = req.body;

    const sql = 'SELECT * FROM usuarios WHERE usuario = ? AND password = ?';
    db.query(sql, [usuario, password], (err, result) => {
        if (err) {
            console.error('Error en el login:', err);
            return res.status(500).json({ error: 'Error en el servidor' });
        }
        if (result.length > 0) {
            res.json({ message: 'Login exitoso', usuario: result[0].usuario });
        } else {
            res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
        }
    });
});

// Actualizar el precio de una habitación (admin)
app.post('/admin/actualizar-precio', (req, res) => {
    const { id_habitacion, nuevo_precio } = req.body;

    if (!id_habitacion || !nuevo_precio) {
        return res.status(400).json({ error: 'Debe enviar id_habitacion y nuevo_precio' });
    }

    // 1. Cerrar el precio anterior
    const sqlCerrarPrecio = `
        UPDATE historial_precios
        SET fecha_fin = NOW()
        WHERE id_habitacion = ? AND fecha_fin IS NULL;
    `;

    db.query(sqlCerrarPrecio, [id_habitacion], (err) => {
        if (err) {
            console.error('Error al cerrar el precio anterior:', err);
            return res.status(500).json({ error: 'Error al cerrar precio anterior' });
        }

        // 2. Insertar el nuevo precio
        const sqlInsertarPrecio = `
            INSERT INTO historial_precios (id_habitacion, precio)
            VALUES (?, ?);
        `;

        db.query(sqlInsertarPrecio, [id_habitacion, nuevo_precio], (err) => {
            if (err) {
                console.error('Error al insertar el nuevo precio:', err);
                return res.status(500).json({ error: 'Error al insertar nuevo precio' });
            }

            res.json({ message: 'Precio actualizado con éxito', id_habitacion, nuevo_precio });
        });
    });
});

// Actualizar IVA (admin)
app.post('/admin/actualizar-iva', (req, res) => {
    const { nuevo_iva } = req.body;

    if (!nuevo_iva) {
        return res.status(400).json({ error: 'Debe enviar nuevo_iva' });
    }

    // 1. Cerrar el IVA anterior
    const sqlCerrarIVA = `
        UPDATE impuestos
        SET fecha_fin = NOW()
        WHERE fecha_fin IS NULL;
    `;

    db.query(sqlCerrarIVA, (err) => {
        if (err) {
            console.error('Error al cerrar el IVA anterior:', err);
            return res.status(500).json({ error: 'Error al cerrar IVA anterior' });
        }

        // 2. Insertar el nuevo IVA
        const sqlInsertarIVA = `
            INSERT INTO impuestos (porcentaje)
            VALUES (?);
        `;

        db.query(sqlInsertarIVA, [nuevo_iva], (err) => {
            if (err) {
                console.error('Error al insertar el nuevo IVA:', err);
                return res.status(500).json({ error: 'Error al insertar nuevo IVA' });
            }

            res.json({ message: 'IVA actualizado con éxito', nuevo_iva });
        });
    });
});

// Obtener historial de precios e IVA
app.get('/admin/historial', (req, res) => {
    const sqlHistorialPrecios = `
        SELECT hp.id_historial, h.nombre AS habitacion, hp.precio, hp.fecha_inicio, hp.fecha_fin
        FROM historial_precios hp
        JOIN habitaciones h ON h.id_habitacion = hp.id_habitacion
        ORDER BY hp.fecha_inicio DESC;
    `;

    const sqlHistorialIVA = `
        SELECT id_impuesto, porcentaje, fecha_inicio, fecha_fin
        FROM impuestos
        ORDER BY fecha_inicio DESC;
    `;

    db.query(sqlHistorialPrecios, (err, preciosResult) => {
        if (err) {
            console.error('Error al obtener historial de precios:', err);
            return res.status(500).json({ error: 'Error al obtener historial de precios' });
        }

        db.query(sqlHistorialIVA, (err, ivaResult) => {
            if (err) {
                console.error('Error al obtener historial de IVA:', err);
                return res.status(500).json({ error: 'Error al obtener historial de IVA' });
            }

            res.json({
                precios: preciosResult,
                iva: ivaResult
            });
        });
    });
});

// Endpoint de reportes con rango de fechas y cantidad de personas
app.get('/reportes', (req, res) => {
    const { fecha_inicio, fecha_fin } = req.query;

    // Validación de parámetros
    if (!fecha_inicio || !fecha_fin) {
        return res.status(400).json({ error: 'Debe enviar fecha_inicio y fecha_fin como parámetros.' });
    }

    const sql = `
        SELECT 
            r.id_reserva,
            h.nombre AS habitacion,
            r.nombre_cliente,
            r.fecha_entrada,
            r.fecha_salida,
            r.cantidad_personas,
            r.precio_base,
            r.iva_aplicado,
            r.total_pagado
        FROM reservas r
        JOIN habitaciones h ON r.id_habitacion = h.id_habitacion
        WHERE r.fecha_entrada BETWEEN ? AND ?
        ORDER BY r.fecha_entrada ASC;
    `;

    db.query(sql, [fecha_inicio, fecha_fin], (err, reservas) => {
        if (err) {
            console.error('Error al obtener reportes:', err);
            return res.status(500).json({ error: 'Error al obtener reportes.' });
        }

        const total_reservas = reservas.length;
        const total_ingresos = reservas.reduce((sum, r) => sum + parseFloat(r.total_pagado), 0);
        const total_huespedes = reservas.reduce((sum, r) => sum + (r.cantidad_personas || 0), 0);

        // Habitación más reservada y más ocupada
        let habitacionMasReservada = null;
        let habitacionMasOcupada = null;
        if (reservas.length > 0) {
            const conteoReservas = {};
            const conteoPersonas = {};

            reservas.forEach(r => {
                conteoReservas[r.habitacion] = (conteoReservas[r.habitacion] || 0) + 1;
                conteoPersonas[r.habitacion] = (conteoPersonas[r.habitacion] || 0) + r.cantidad_personas;
            });

            habitacionMasReservada = Object.entries(conteoReservas)
                .sort((a, b) => b[1] - a[1])[0][0];

            habitacionMasOcupada = Object.entries(conteoPersonas)
                .sort((a, b) => b[1] - a[1])[0][0];
        }

        res.json({
            rango: { fecha_inicio, fecha_fin },
            total_reservas,
            total_huespedes,
            total_ingresos,
            habitacion_mas_reservada: habitacionMasReservada,
            habitacion_mas_ocupada: habitacionMasOcupada,
            reservas
        });
    });
});

// Ruta para registrar nuevos usuarios (con rol, pregunta y respuesta de seguridad)
app.post('/usuarios/registro', async (req, res) => {
    const { usuario, password, rol, pregunta_seguridad, respuesta_seguridad } = req.body;

    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const hashedRespuesta = await bcrypt.hash(respuesta_seguridad, 10);

        const sql = `
            INSERT INTO usuarios (usuario, password, rol, pregunta_seguridad, respuesta_seguridad)
            VALUES (?, ?, ?, ?, ?)
        `;

        db.query(sql, [usuario, hashedPassword, rol, pregunta_seguridad, hashedRespuesta], (err, result) => {
            if (err) {
                console.error('Error al registrar usuario:', err);
                return res.status(500).json({ error: 'Error al registrar usuario' });
            }

            res.status(201).json({ message: 'Usuario registrado correctamente' });
        });
    } catch (error) {
        console.error('Error en el registro:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// Obtener la pregunta de seguridad de un usuario
app.get('/usuarios/pregunta/:usuario', (req, res) => {
    const { usuario } = req.params;

    const sql = 'SELECT pregunta_seguridad FROM usuarios WHERE usuario = ?';
    db.query(sql, [usuario], (err, result) => {
        if (err) {
            console.error('Error al obtener la pregunta:', err);
            return res.status(500).json({ error: 'Error en el servidor' });
        }

        if (result.length === 0) {
            return res.status(404).json({ error: 'Usuario no encontrado' });
        }

        res.json({ pregunta: result[0].pregunta_seguridad });
    });
});

// Verificar respuesta de seguridad y permitir cambio de contraseña
app.post('/usuarios/verificar-respuesta', async (req, res) => {
    const { usuario, respuesta_seguridad, nueva_password } = req.body;

    const sql = 'SELECT respuesta_seguridad FROM usuarios WHERE usuario = ?';
    db.query(sql, [usuario], async (err, result) => {
        if (err) {
            console.error('Error al verificar respuesta:', err);
            return res.status(500).json({ error: 'Error en el servidor' });
        }

        if (result.length === 0) {
            return res.status(404).json({ error: 'Usuario no encontrado' });
        }

        const hashedRespuesta = result[0].respuesta_seguridad;
        const coincide = await bcrypt.compare(respuesta_seguridad, hashedRespuesta);

        if (!coincide) {
            return res.status(401).json({ error: 'Respuesta incorrecta' });
        }

        // Encriptar la nueva contraseña
        const nuevaPasswordHash = await bcrypt.hash(nueva_password, 10);
        const updateSql = 'UPDATE usuarios SET password = ? WHERE usuario = ?';

        db.query(updateSql, [nuevaPasswordHash, usuario], (updateErr) => {
            if (updateErr) {
                console.error('Error al actualizar contraseña:', updateErr);
                return res.status(500).json({ error: 'Error al actualizar contraseña' });
            }

            res.json({ message: 'Contraseña actualizada correctamente' });
        });
    });
});

// Obtener todos los usuarios (solo para uso administrativo)
app.get('/usuarios', (req, res) => {
    const sql = 'SELECT id, usuario, rol, pregunta_seguridad FROM usuarios';
    db.query(sql, (err, result) => {
        if (err) {
            console.error('Error al obtener usuarios:', err);
            return res.status(500).json({ error: 'Error al obtener usuarios' });
        }
        res.json(result);
    });
});

// Eliminar un usuario por ID
app.delete('/usuarios/:id', (req, res) => {
    const { id } = req.params;

    const sql = 'DELETE FROM usuarios WHERE id = ?';
    db.query(sql, [id], (err, result) => {
        if (err) {
            console.error('Error al eliminar usuario:', err);
            return res.status(500).json({ error: 'Error al eliminar usuario' });
        }

        res.json({ message: 'Usuario eliminado correctamente' });
    });
});

// Editar un usuario por ID
app.put('/usuarios/:id', async (req, res) => {
    const { id } = req.params;
    const { usuario, rol, pregunta_seguridad, respuesta_seguridad } = req.body;

    try {
        const hashedRespuesta = await bcrypt.hash(respuesta_seguridad, 10);

        const sql = `
            UPDATE usuarios 
            SET usuario = ?, rol = ?, pregunta_seguridad = ?, respuesta_seguridad = ?
            WHERE id = ?
        `;
        db.query(sql, [usuario, rol, pregunta_seguridad, hashedRespuesta, id], (err, result) => {
            if (err) {
                console.error('Error al actualizar usuario:', err);
                return res.status(500).json({ error: 'Error al actualizar usuario' });
            }

            res.json({ message: 'Usuario actualizado correctamente' });
        });
    } catch (error) {
        console.error('Error al encriptar respuesta:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});




// Servidor en puerto 3000
app.listen(3000, () => {
    console.log('Servidor API ejecutándose en http://localhost:3000');
});
