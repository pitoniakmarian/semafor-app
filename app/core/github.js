// Čítanie súborov zo súkromného repozitára semafor-data cez GitHub REST API (Contents).
// fetch sa podáva zvonka, aby sa dal v testoch nahradiť.

const API = 'https://api.github.com';

export class ChybaGitHub extends Error {
  constructor(druh, sprava, status = null) {
    super(sprava);
    this.druh = druh;     // 'token' | 'pristup' | 'limit' | 'siet' | 'data'
    this.status = status;
  }
}

export function chybaZOdpovede(status, cesta) {
  if (status === 401) return new ChybaGitHub('token', 'Token je neplatný alebo expirovaný.', status);
  if (status === 403 || status === 429) return new ChybaGitHub('limit', 'GitHub odmietol požiadavku (chýbajúce právo alebo limit požiadaviek).', status);
  if (status === 404) return new ChybaGitHub('pristup', `Nenájdené: ${cesta}. Token nemá prístup k repozitáru alebo súbor či vetva neexistuje.`, status);
  return new ChybaGitHub('data', `GitHub vrátil chybu ${status} pre ${cesta}.`, status);
}

export function klient({ token, vlastnik, repo, vetva, fetchFn = globalThis.fetch }) {
  const hlavicky = (accept) => ({
    Accept: accept,
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  });

  async function ziadost(url, accept, cesta) {
    let odp;
    try {
      odp = await fetchFn(url, { headers: hlavicky(accept), cache: 'no-store' });
    } catch (e) {
      throw new ChybaGitHub('siet', 'Bez spojenia s GitHubom.');
    }
    if (!odp.ok) throw chybaZOdpovede(odp.status, cesta);
    return odp;
  }

  const obsah = (cesta) =>
    `${API}/repos/${vlastnik}/${repo}/contents/${cesta.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(vetva)}`;

  return {
    // Overí token: repozitár musí byť čitateľný. Vráti expiráciu tokenu, ak ju GitHub pošle.
    async overPristup() {
      const odp = await ziadost(`${API}/repos/${vlastnik}/${repo}`, 'application/vnd.github+json', repo);
      return { expiracia: odp.headers.get('github-authentication-token-expiration') };
    },
    // Zoznam súborov v priečinku.
    async zoznam(cesta) {
      const odp = await ziadost(obsah(cesta), 'application/vnd.github+json', cesta);
      const data = await odp.json();
      if (!Array.isArray(data)) throw new ChybaGitHub('data', `${cesta} nie je priečinok.`);
      return data.map((p) => ({ nazov: p.name, cesta: p.path, typ: p.type, velkost: p.size }));
    },
    // Surový obsah súboru ako text (raw médium funguje aj pre súbory nad 1 MB).
    async text(cesta) {
      const odp = await ziadost(obsah(cesta), 'application/vnd.github.raw+json', cesta);
      return odp.text();
    },
    // Založí NOVÝ súbor (zápis do denníka). Bez `sha`, takže GitHub existujúci súbor odmietne (422):
    // uložený zápis sa cez appku nedá prepísať (úloha 41e).
    async vytvor(cesta, text, sprava) {
      const bajty = new TextEncoder().encode(text);
      let bin = '';
      for (const b of bajty) bin += String.fromCharCode(b);
      let odp;
      try {
        odp = await fetchFn(obsah(cesta).replace(/\?ref=.*$/, ''), {
          method: 'PUT',
          headers: { ...hlavicky('application/vnd.github+json'), 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: sprava, content: btoa(bin), branch: vetva }),
        });
      } catch (e) {
        throw new ChybaGitHub('siet', 'Bez spojenia s GitHubom. Zápis sa neuložil.');
      }
      if (odp.status === 422 || odp.status === 409) throw new ChybaGitHub('existuje', `Súbor ${cesta} už existuje. Uložený zápis sa neprepisuje; oprava je nová verzia.`, odp.status);
      if (odp.status === 403) throw new ChybaGitHub('limit', 'GitHub zápis odmietol: token potrebuje právo Contents: Read and write.', odp.status);
      if (!odp.ok) throw chybaZOdpovede(odp.status, cesta);
      const data = await odp.json();
      return { cesta, commit: data?.commit?.sha ?? null };
    },
    // Posledný commit, ktorý zmenil cestu (na dátum posledného importu).
    async poslednaZmena(cesta) {
      const url = `${API}/repos/${vlastnik}/${repo}/commits?path=${encodeURIComponent(cesta)}&sha=${encodeURIComponent(vetva)}&per_page=1`;
      const odp = await ziadost(url, 'application/vnd.github+json', cesta);
      const [c] = await odp.json();
      return c ? { datum: c.commit.committer.date, sprava: c.commit.message.split('\n')[0] } : null;
    },
  };
}
