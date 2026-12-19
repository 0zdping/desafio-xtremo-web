const DISCORD_API = 'https://discord.com/api/v10';

export function buildDiscordAuthorizeUrl(env, state) {
  const url = new URL('https://discord.com/oauth2/authorize');
  url.searchParams.set('client_id', env.DISCORD_CLIENT_ID);
  url.searchParams.set('redirect_uri', env.DISCORD_REDIRECT_URI);
  url.searchParams.set('response_type', 'code');
  // guilds.members.read: solo para saber si estás en el Discord del Desafío (inscripción y sorteo).
  // Con él se pregunta por ESE servidor y nada más: nunca se lee la lista de tus servidores.
  url.searchParams.set('scope', 'identify guilds.members.read');
  url.searchParams.set('state', state);
  url.searchParams.set('prompt', 'none');
  return url.toString();
}

export async function exchangeCodeForToken(env, code) {
  const body = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    client_secret: env.DISCORD_CLIENT_SECRET,
    grant_type: 'authorization_code',
    code,
    redirect_uri: env.DISCORD_REDIRECT_URI,
  });

  const res = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!res.ok) {
    throw new Error(`Discord token exchange failed: ${res.status}`);
  }
  return res.json();
}

export async function fetchDiscordUser(accessToken) {
  const res = await fetch(`${DISCORD_API}/users/@me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Discord user fetch failed: ${res.status}`);
  }
  const data = await res.json();
  return { id: data.id, username: data.username, avatar: data.avatar };
}

/** ¿Está en el servidor de Discord del Desafío? true / false, o null si Discord no contesta
 *  (o el permiso no se concedió): en ese caso se deja el valor que hubiera. */
export async function esMiembroDelServidor(accessToken, guildId) {
  try {
    const res = await fetch(`${DISCORD_API}/users/@me/guilds/${guildId}/member`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.ok) return true;
    if (res.status === 404 || res.status === 10004) return false;
    return null;
  } catch {
    return null;
  }
}

export function discordAvatarUrl(user) {
  if (!user.avatar) return null;
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`;
}

/** El token de Discord solo se usa durante el login (quién eres y si estás en el servidor): luego
 *  se revoca para que no quede ningún token tuyo vivo en ninguna parte. Nunca rompe el login. */
export async function revocarToken(env, accessToken) {
  try {
    await fetch(`${DISCORD_API}/oauth2/token/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID,
        client_secret: env.DISCORD_CLIENT_SECRET,
        token: accessToken,
        token_type_hint: 'access_token',
      }),
    });
  } catch {
    // si Discord no responde, el token caduca solo
  }
}
