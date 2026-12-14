// Deja pasar solo a quien tiene sesión iniciada.
// Guarda el id del usuario en req.usuarioId para filtrar todas las consultas.
export function requiereLogin(req, res, next) {
    const usuarioId = req.session?.usuarioId;
    if (!Number.isInteger(usuarioId)) {
        return res.status(401).json({ error: "Inicia sesión para continuar." });
    }
    req.usuarioId = usuarioId;
    next();
}
