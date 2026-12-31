// Comprobación de una ficha del equipo (crear y editar usan la misma).
const NICK_RE = /^[A-Za-z0-9_]+$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const TEAMS = ['staff', 'dev'];

export function validateMember(body) {
  const mc_nick = (body?.mc_nick || '').trim();
  const rank_label = (body?.rank_label || '').trim();
  const rank_color = (body?.rank_color || '').trim();
  const function_text = (body?.function_text || '').trim();
  const team = (body?.team || '').trim();
  const position = Number.isFinite(body?.position) ? Math.trunc(body.position) : 0;

  if (!mc_nick || mc_nick.length > 16 || !NICK_RE.test(mc_nick)) {
    return { error: 'Nick de Minecraft inválido.' };
  }
  if (!rank_label || rank_label.length > 40) return { error: 'Rango inválido.' };
  if (!COLOR_RE.test(rank_color)) return { error: 'Color inválido (usa formato #RRGGBB).' };
  if (function_text.length > 140) return { error: 'Función inválida.' };
  if (!TEAMS.includes(team)) return { error: 'Equipo inválido.' };

  return { value: { mc_nick, rank_label, rank_color, function_text, team, position } };
}
