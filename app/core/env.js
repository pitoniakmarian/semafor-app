// Prostredie appky: z adresy stránky určí vlastníka repozitára a vetvu semafor-data.
// Čisté funkcie bez DOM, aby ich vedel testovať node --test.

export const REPO_DAT = 'semafor-data';

// Verzia pod /test/ číta vetvu "test" v semafor-data, ostrá verzia vetvu "main".
export function vetvaZAdresy(pathname) {
  const casti = String(pathname || '/').split('/').filter(Boolean);
  return casti.includes('test') ? 'test' : 'main';
}

// GitHub Pages: <vlastník>.github.io → vlastník. Inde (lokálny server) null.
export function vlastnikZAdresy(hostname) {
  const m = /^([a-z0-9-]+)\.github\.io$/i.exec(String(hostname || ''));
  return m ? m[1].toLowerCase() : null;
}

export function prostredie(location, ulozenyVlastnik = null) {
  const vetva = vetvaZAdresy(location.pathname);
  return {
    vetva,
    test: vetva === 'test',
    vlastnik: vlastnikZAdresy(location.hostname) || ulozenyVlastnik || null,
    repo: REPO_DAT,
  };
}
