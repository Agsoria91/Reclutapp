// Qué botones graban algo (se ocultan en la vista de solo lectura de OT).
// Se decide por el texto: es lo que el usuario ve y cambia poco.
const GRABA = /^(\+|＋|guardar|eliminar|borrar|quitar|liberar|sentar|cambiar candidato|cambiar de silla|hacer principal|sumar|agregar|nuev[oa]|alta\b|importar|reimportar|subir|aprobar|rechazar|confirmar|descartar|pasar a candidato|mover|registrar|cubrir|asignar|crear|actualizar con|cargar|abrir mes|cerrar mes|reabrir|marcar|sincronizar|buscar cambios|completar|usar el de sap|corregir|enviar|unificar|publicar|despublicar|ocultar aviso|descargar respaldo|dar acceso|referir|leer planilla|según ciclo|copiar ayer|restablecer|deshacer|cancelar silla|editar mensajes|firma y contactos|propuesta)/i;

export function esBotonQueGraba(texto) {
  const t = String(texto || '').replace(/\s+/g, ' ').trim();
  return t !== '' && GRABA.test(t);
}
