// Tienda (estructura preparada, sin pagos): validación compartida por el panel.
export const TIPOS = ['capa', 'gorro', 'alas', 'estandarte', 'etiqueta', 'otro'];

export function validarProducto(b, parcial = false) {
  const v = {};
  if (!parcial || b.slug !== undefined) {
    const s = String(b.slug || '').toLowerCase().trim();
    if (!/^[a-z0-9-]{2,40}$/.test(s)) return { error: 'El identificador tiene que tener letras minúsculas, números o guiones (2-40).' };
    v.slug = s;
  }
  if (!parcial || b.nombre !== undefined) {
    const n = String(b.nombre || '').trim();
    if (!n || n.length > 60) return { error: 'Escribe el nombre (máx. 60).' };
    v.nombre = n;
  }
  if (b.descripcion !== undefined) {
    const d = String(b.descripcion || '').trim();
    if (d.length > 500) return { error: 'Descripción demasiado larga (máx. 500).' };
    v.descripcion = d;
  }
  if (b.tipo !== undefined) {
    if (!TIPOS.includes(b.tipo)) return { error: 'Tipo no válido.' };
    v.tipo = b.tipo;
  }
  if (b.cosmetico !== undefined) {
    const c = String(b.cosmetico || '').trim();
    if (c && !/^[a-z0-9_]{2,40}$/.test(c)) return { error: 'Id de cosmético no válido (el del launcher, p. ej. capa_camuflaje).' };
    v.cosmetico = c || null;
  }
  if (b.imagen !== undefined) {
    const i = String(b.imagen || '').trim();
    if (i && !/^(https:\/\/media\.desafioxtremo\.site\/|\/assets\/)[^\s"'<>]+$/.test(i)) return { error: 'La imagen tiene que estar en la web (subida al panel o en /assets).' };
    v.imagen = i || null;
  }
  if (b.precio_centimos !== undefined) {
    if (b.precio_centimos === null || b.precio_centimos === '') v.precio_centimos = null;
    else {
      const p = Number(b.precio_centimos);
      if (!Number.isInteger(p) || p < 0 || p > 100000) return { error: 'Precio no válido.' };
      v.precio_centimos = p;
    }
  }
  if (b.visible !== undefined) v.visible = b.visible ? 1 : 0;
  if (b.orden !== undefined) v.orden = Math.max(0, Math.min(999, Number(b.orden) || 0));
  return { value: v };
}
